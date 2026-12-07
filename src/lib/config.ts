import { z } from "zod";
import { CALL_SECONDS } from "@/types/call";

const config = z.object({
  mode: z.enum(["live", "demo"]),
  secret: z.string().min(32),
  maximum: z.literal(String(CALL_SECONDS)),
  inactivity: z.literal("15"),
  grace: z.literal("10"),
});

const live = z.object({
  apiKey: z.string().trim().min(1).regex(/^[\x21-\x7E]+$/),
  agentId: z.string().trim().regex(/^[\w-]{1,100}$/),
});

export function signingSecret() {
  const secret = process.env.SESSION_SIGNING_SECRET?.trim();
  return secret && secret.length >= 32 ? secret : undefined;
}

export function callConfig() {
  const parsed = config.safeParse({
    mode: process.env.AVATAR_MODE ?? "live",
    secret: signingSecret(),
    maximum: process.env.MAX_CALL_DURATION_SECONDS ?? "150",
    inactivity: process.env.INACTIVITY_TIMEOUT_SECONDS ?? "15",
    grace: process.env.INACTIVITY_GRACE_SECONDS ?? "10",
  });
  if (!parsed.success) return;
  const { mode, secret } = parsed.data;
  if (mode === "demo") return { mode, secret } as const;

  const credentials = live.safeParse({
    apiKey: process.env.BEY_API_KEY,
    agentId: process.env.BEY_AGENT_ID,
  });
  if (credentials.success) return { mode, secret, ...credentials.data } as const;
}
