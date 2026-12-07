import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { createManagedRoom } from "@/lib/bey";
import { callConfig } from "@/lib/config";
import {
  getCapability, isSameOrigin, readBody, releaseVisit, reserveVisit, response, setCapability, visitSchema,
} from "@/lib/session";
import { CALL_SECONDS, type CallSession } from "@/types/call";

export const runtime = "nodejs";
export const maxDuration = 15;

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return response({ message: "Request origin was rejected.", retryable: true }, 403);
  const input = z.strictObject({ visit: visitSchema }).safeParse(await readBody(request));
  if (!input.success) return response({ message: "Invalid call request.", retryable: true }, 400);

  const config = callConfig();
  if (!config) {
    return response({ message: "The assistant is not configured. Please contact the demo operator.", retryable: true }, 503);
  }

  const { visit } = input.data;
  const ip = process.env.VERCEL === "1"
    ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ?? "unknown"
    : "local";
  const reservation = getCapability(request, visit, config.secret) ? "duplicate" : reserveVisit(visit, ip);
  if (reservation === "duplicate") return response({ message: "This visit already has a call.", retryable: false }, 409);
  if (reservation === "limited") return response({ message: "Too many call attempts. Please try again shortly.", retryable: true }, 429);

  try {
    const room = config.mode === "live" ? await createManagedRoom(config.apiKey, config.agentId) : undefined;
    if (room && !room.ok) {
      if (room.retryable) releaseVisit(visit);
      return response({ message: room.message, retryable: room.retryable }, 503);
    }

    const serverNow = Date.now();
    const providerStartedAt = room && "providerStartedAt" in room ? room.providerStartedAt : undefined;
    const startedAt = Math.min(providerStartedAt ?? serverNow, serverNow);
    const timing = { startedAt, expiresAt: startedAt + CALL_SECONDS * 1_000, serverNow };
    const session: CallSession = !room
      ? { mode: "demo", id: randomUUID(), ...timing }
      : room.kind === "embed"
        ? { mode: "embed", id: room.id, embedUrl: room.embedUrl, ...timing }
        : { mode: "live", id: room.id, url: room.url, token: room.token, ...timing };

    const result = response(session, 201);
    setCapability(result, { id: session.id, visit, deadline: session.expiresAt }, config.secret,
      process.env.VERCEL === "1" || request.nextUrl.protocol === "https:");
    return result;
  } catch {
    // A lost response can still have created a provider session. Never retry automatically.
    return response({ message: "We couldn't confirm the call connection.", retryable: false }, 502);
  }
}
