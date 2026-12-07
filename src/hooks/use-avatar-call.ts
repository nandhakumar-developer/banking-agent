import { useCallback, useEffect, useRef, useState } from "react";
import type { createLiveConnection } from "@/lib/livekit";
import type { CallSession, CallState } from "@/types/call";

type Deadline = { monotonic: number; wall: number };
type Attempt = {
  visit: string;
  stopped: boolean;
  stream?: MediaStream;
  micEvents?: AbortController;
  session?: CallSession;
  connection?: ReturnType<typeof createLiveConnection>;
  clock?: Deadline;
  liveReady?: boolean;
  hasConnected?: boolean;
  connectionTimer?: ReturnType<typeof setTimeout>;
  demoTimer?: ReturnType<typeof setTimeout>;
  announced?: boolean;
};

function remainingMs(deadline: Deadline) {
  return Math.min(deadline.monotonic - performance.now(), deadline.wall - Date.now());
}

function acknowledgeEnd(attempt: Attempt) {
  if (!attempt.session || attempt.announced) return;
  attempt.announced = true;
  const body = JSON.stringify({ id: attempt.session.id, visit: attempt.visit });
  void fetch("/api/call/end", {
    method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true,
  }).catch(() => undefined);
}

function cleanup(attempt: Attempt) {
  attempt.stopped = true;
  clearTimeout(attempt.connectionTimer);
  clearTimeout(attempt.demoTimer);
  attempt.micEvents?.abort();
  attempt.stream?.getTracks().forEach((track) => track.stop());
  attempt.connection?.close();
  acknowledgeEnd(attempt);
}

function failure(error: unknown) {
  if (error instanceof DOMException && ["NotAllowedError", "PermissionDeniedError", "SecurityError"].includes(error.name)) {
    return "Microphone access was denied. Allow access in your browser, then return to the welcome page to try again.";
  }
  return "We couldn't access a microphone. Check your device and browser permissions.";
}

export function useAvatarCall() {
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const active = useRef<Attempt | null>(null);
  const leftCall = useRef(false);

  const [state, setState] = useState<CallState>("idle");
  const [error, setError] = useState("");
  const [deadline, setDeadline] = useState<Deadline>();
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);

  useEffect(() => {
    function leave() {
      const attempt = active.current;
      if (!attempt) return;
      active.current = null;
      cleanup(attempt);
    }
    function pageHide() {
      leftCall.current = !!active.current;
      leave();
    }
    function restore(event: PageTransitionEvent) {
      if (!event.persisted || !leftCall.current) return;
      setEmbedUrl(null);
      setVideoReady(false);
      setDeadline(undefined);
      setAudioBlocked(false);
      setState("ended");
    }
    window.addEventListener("pagehide", pageHide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", restore);
      leave();
    };
  }, []);

  const finish = useCallback((message?: string) => {
    const attempt = active.current;
    if (!attempt || attempt.stopped) return;
    active.current = null;
    cleanup(attempt);
    setDeadline(undefined);
    setAudioBlocked(false);
    setVideoReady(false);
    setEmbedUrl(null);
    setError(message ?? "");
    setState(message ? "error" : "ended");
  }, []);

  useEffect(() => {
    if (!deadline) return;
    function checkDeadline() {
      if (deadline && remainingMs(deadline) <= 0) finish();
    }
    const expiry = window.setTimeout(checkDeadline, Math.max(0, Math.ceil(remainingMs(deadline))));
    const interval = window.setInterval(checkDeadline, 1_000);
    document.addEventListener("visibilitychange", checkDeadline);
    return () => {
      window.clearTimeout(expiry);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkDeadline);
    };
  }, [deadline, finish]);

  const connected = useCallback(() => {
    const attempt = active.current;
    if (!attempt || attempt.stopped || !attempt.session) return;
    if (attempt.session.mode === "live" && !attempt.liveReady) return;
    clearTimeout(attempt.connectionTimer);
    if (attempt.session.mode !== "demo") setVideoReady(true);
    if (!attempt.hasConnected) {
      attempt.hasConnected = true;
      attempt.stream?.getAudioTracks().forEach((track) => { track.enabled = true; });
    }
    setState("connected");
  }, []);

  const start = useCallback(async () => {
    if (active.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access needs a secure browser connection and a supported device.");
      setState("error");
      return;
    }
    const attempt: Attempt = { visit: crypto.randomUUID(), stopped: false };
    active.current = attempt;
    setState("connecting");
    setError("");

    try {
      attempt.stream = await navigator.mediaDevices.getUserMedia({
        video: false, audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (attempt.stopped) {
        cleanup(attempt);
        return;
      }
    } catch (error) {
      if (!attempt.stopped) finish(failure(error));
      return;
    }

    const mic = attempt.stream.getAudioTracks()[0];
    if (!mic) {
      finish("No microphone is available. Connect one and try again.");
      return;
    }
    mic.enabled = false;
    attempt.micEvents = new AbortController();
    mic.addEventListener("ended", () => {
      if (!attempt.stopped) finish("The microphone disconnected.");
    }, { once: true, signal: attempt.micEvents.signal });

    try {
      const requestedAt = performance.now();
      const reply = await fetch("/api/call/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visit: attempt.visit }),
        signal: AbortSignal.timeout(14_000),
      });
      const result: CallSession | { message: string } = await reply.json();
      if (!reply.ok || !("id" in result)) {
        if (!attempt.stopped) {
          finish("message" in result ? result.message : "The assistant could not start.");
        }
        return;
      }

      attempt.session = result;
      if (attempt.stopped) {
        acknowledgeEnd(attempt);
        return;
      }

      const now = performance.now();
      // Subtract the entire request transit as a conservative allowance for clock skew and network latency.
      const reference = requestedAt;
      const monotonic = reference + (result.expiresAt - result.serverNow);
      attempt.clock = { monotonic, wall: Date.now() + (monotonic - now) };
      setDeadline(attempt.clock);
      if (monotonic <= now) {
        finish();
        return;
      }

      if (result.mode === "demo") {
        attempt.demoTimer = setTimeout(() => {
          connected();
          attempt.demoTimer = setTimeout(() => finish(), 20_000);
        }, 550);
        return;
      }

      if (result.mode === "embed") {
        // Release the parent page mic track so the embedded room can open the microphone exclusively.
        attempt.micEvents?.abort();
        attempt.stream?.getTracks().forEach((track) => track.stop());
        attempt.stream = undefined;
        attempt.connectionTimer = setTimeout(() =>
          finish("The assistant took too long to load. Please try another visit later."), 20_000);
        setEmbedUrl(result.embedUrl);
        return;
      }

      attempt.connectionTimer = setTimeout(() =>
        finish("The assistant took too long to join. Please try another visit later."), 20_000);
      const { createLiveConnection } = await import("@/lib/livekit");
      if (attempt.stopped || !video.current || !audio.current) return;

      attempt.connection = createLiveConnection({
        session: result,
        video: video.current,
        audio: audio.current,
        mic,
        remaining: () => attempt.clock ? remainingMs(attempt.clock) : 0,
        onVideoLost: () => setVideoReady(false),
        onAudioBlocked: setAudioBlocked,
        onEnd: finish,
      });
      await attempt.connection.connect();
      attempt.liveReady = true;
      if (video.current && !video.current.paused && video.current.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) connected();
    } catch {
      if (!attempt.stopped) finish("We couldn't connect to the assistant. Please try another visit later.");
    }
  }, [connected, finish]);

  function resumeAudio() {
    void active.current?.connection?.resumeAudio().then(() => setAudioBlocked(false)).catch(() => undefined);
  }

  return {
    state, start, connected, video, audio, error, audioBlocked, resumeAudio, videoReady, embedUrl,
  };
}
