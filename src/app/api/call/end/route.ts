import type { NextRequest } from "next/server";
import { z } from "zod";
import { signingSecret } from "@/lib/config";
import { getCapability, isSameOrigin, readBody, response, sessionIdSchema, visitSchema } from "@/lib/session";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return response({ message: "Request origin was rejected." }, 403);
  const input = z.strictObject({ visit: visitSchema, id: sessionIdSchema }).safeParse(await readBody(request));
  if (!input.success) return response({ message: "Invalid call request." }, 400);

  const secret = signingSecret();
  if (!secret) return response({ message: "The assistant is not configured." }, 503);

  const { visit, id } = input.data;
  const capability = getCapability(request, visit, secret);
  if (!capability || capability.id !== id || Date.now() > capability.deadline + 60 * 60_000) {
    return response({ message: "This browser does not own the call." }, 403);
  }

  // Bey documents the participant leaving as the managed-call termination mechanism.
  // The browser closes the LiveKit connection. No remote delete endpoint is documented.
  return response({ acknowledged: true });
}
