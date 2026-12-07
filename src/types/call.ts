export const CALL_SECONDS = 150;

export type CallState = "idle" | "connecting" | "connected" | "ended" | "error";

type Session = { id: string; startedAt: number; expiresAt: number; serverNow: number };

export type CallSession =
  | (Session & { mode: "demo" })
  | (Session & { mode: "embed"; embedUrl: string })
  | (Session & { mode: "live"; url: string; token: string });

