import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const visitSchema = z.uuid();
export const sessionIdSchema = z.string().regex(/^[\w-]{1,128}$/);
const cookiePath = "/api/call";

export function response(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function isSameOrigin(request: NextRequest) {
  const host = request.headers.get("host");
  const protocol = process.env.VERCEL === "1" ? "https:" : request.nextUrl.protocol;
  const browserSite = request.headers.get("sec-fetch-site");
  return !!host && (!browserSite || browserSite === "same-origin") &&
    request.headers.get("origin") === `${protocol}//${host}`;
}

export async function readBody(request: NextRequest): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return;
  const reader = request.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let bytes = 0;
  let contents = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(contents + decoder.decode());
      bytes += value.byteLength;
      if (bytes > 512) {
        await reader.cancel();
        return;
      }
      contents += decoder.decode(value, { stream: true });
    }
  } catch {
    return;
  }
}

const capability = z.object({
  visit: visitSchema,
  id: sessionIdSchema,
  deadline: z.number().int(),
});

function sign(value: string, secret: string) {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function cookieName(visit: string) {
  return `tmb-call-${visit}`;
}

export function setCapability(result: NextResponse, data: z.infer<typeof capability>, secret: string, secure: boolean) {
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  result.cookies.set(cookieName(data.visit), `${payload}.${sign(payload, secret)}`, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: cookiePath,
    // Session cookie. The signed lifetime allows cleanup well after the media deadline.
  });
}

export function getCapability(request: NextRequest, visit: string, secret: string) {
  const cookie = request.cookies.get(cookieName(visit))?.value;
  if (!cookie || cookie.length > 512) return;
  const [payload, signature, extra] = cookie.split(".");
  if (!payload || !signature || extra !== undefined) return;
  const expected = Buffer.from(sign(payload, secret));
  const received = Buffer.from(signature);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return;
  try {
    const parsed = capability.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (parsed.success && parsed.data.visit === visit) return parsed.data;
  } catch {
    return;
  }
}

const reservations = new Map<string, number>();
const rateLimits = new Map<string, { count: number; expires: number }>();

export function reserveVisit(visit: string, ip: string) {
  const now = Date.now();
  for (const [key, expiry] of reservations) if (expiry <= now) reservations.delete(key);
  for (const [key, limit] of rateLimits) if (limit.expires <= now) rateLimits.delete(key);
  if (reservations.has(visit)) return "duplicate";
  const limit = rateLimits.get(ip) ?? { count: 0, expires: now + 60_000 };
  const maxAttempts = ip === "local" ? 15 : 5;
  if (limit.count >= maxAttempts || rateLimits.size >= 5_000 || reservations.size >= 5_000) return "limited";
  limit.count++;
  rateLimits.set(ip, limit);
  reservations.set(visit, now + 10 * 60_000);
  return "reserved";
}

export function releaseVisit(visit: string) {
  reservations.delete(visit);
}
