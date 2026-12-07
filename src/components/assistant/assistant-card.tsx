"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { MessageSquareText, X } from "lucide-react";
import { AvatarScreen } from "./avatar-screen";
import { useAvatarCall } from "@/hooks/use-avatar-call";
import {
  getSelectedStarter,
  getServerStarter,
  setSelectedStarter,
  subscribeToStarter,
} from "@/lib/starter";

export function AssistantCard() {
  const router = useRouter();
  const call = useAvatarCall();
  const { start, state } = call;
  const starter = useSyncExternalStore(
    subscribeToStarter,
    getSelectedStarter,
    getServerStarter,
  );

  useEffect(() => {
    // Wait for the mounted effect so a development-mode remount cannot consume the request.
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted || window.location.hash !== "#start-call") return;
      const { pathname, search } = window.location;
      window.history.replaceState(null, "", pathname + search);
      void start();
    });
    return () => { mounted = false; };
  }, [start]);

  useEffect(() => {
    if (state === "ended") router.replace("/");
  }, [router, state]);

  return (
    <section className="assistant-card" aria-labelledby="assistant-title">
      <h1 id="assistant-title" className="sr-only">AI banking video call</h1>
      <AvatarScreen video={call.video} audio={call.audio} onPlaying={call.connected}
        embedUrl={call.embedUrl} videoReady={call.videoReady} />
      {starter && (
        <div className="call-starter">
          <span className="call-starter-icon" aria-hidden="true">
            <MessageSquareText size={16} />
          </span>
          <p className="call-starter-copy">
            <span className="call-starter-label">Suggested question</span>
            <span className="call-starter-text">{starter}</span>
          </p>
          <button
            type="button"
            className="call-starter-dismiss"
            onClick={() => setSelectedStarter(null)}
            aria-label="Dismiss suggested question"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      <div role="status" className="sr-only">
        {state === "connecting" && "Connecting to the assistant"}
      </div>
      <div role="alert" className="call-alert">{call.error && <p>{call.error}</p>}</div>
      {call.audioBlocked && (
        <button type="button" className="enable-audio" onClick={call.resumeAudio}>Enable audio</button>
      )}
    </section>
  );
}
