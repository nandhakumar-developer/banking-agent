import { randomUUID } from "node:crypto";
import { z } from "zod";

const roomSchema = z.object({
  id: z.string().regex(/^[\w-]{1,128}$/),
  agent_id: z.string(),
  livekit_url: z.url({ protocol: /^(wss|https)$/ }),
  livekit_token: z.string().min(1).max(16_384),
  status: z.discriminatedUnion("type", [
    z.object({ type: z.literal("to_start") }),
    z.object({ type: z.literal("ongoing"), started_at: z.iso.datetime({ offset: true }) }),
  ]),
});

const agentSchema = z.object({
  id: z.string(),
});

async function verifyAgentEmbed(apiKey: string, agentId: string) {
  const reply = await fetch(`https://api.bey.dev/v1/agents/${encodeURIComponent(agentId)}`, {
    method: "GET",
    headers: { "x-api-key": apiKey },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(9_000),
  });
  if (!reply.ok) {
    await reply.body?.cancel();
    return;
  }
  const agent = agentSchema.safeParse(await reply.json());
  if (!agent.success || agent.data.id !== agentId) return;
  return {
    ok: true,
    kind: "embed",
    id: randomUUID(),
    embedUrl: `https://bey.chat/${encodeURIComponent(agentId)}`,
  } as const;
}

export async function createManagedRoom(apiKey: string, agentId: string) {
  const reply = await fetch("https://api.bey.dev/v1/livekit-rooms", {
    method: "POST",
    headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ agent_id: agentId }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(9_000),
  });
  if (!reply.ok) {
    await reply.body?.cancel();
    if (reply.status === 402) {
      const embed = await verifyAgentEmbed(apiKey, agentId);
      if (embed) return embed;
    }
    const configuration = [401, 403, 404, 422].includes(reply.status);
    const busy = reply.status === 402 || reply.status === 429;
    return {
      ok: false,
      retryable: configuration || busy,
      message: configuration
        ? "The live assistant is not configured correctly. Please try again when it is available."
        : busy ? "The assistant is currently at capacity. Please try again shortly."
        : "We couldn't confirm the call connection.",
    } as const;
  }

  const room = roomSchema.parse(await reply.json());
  if (room.agent_id !== agentId) throw new Error("Unexpected provider agent");
  return {
    ok: true,
    kind: "live",
    id: room.id,
    url: room.livekit_url,
    token: room.livekit_token,
    providerStartedAt: room.status.type === "ongoing" ? Date.parse(room.status.started_at) : undefined,
  } as const;
}
