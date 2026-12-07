import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import type { CallSession } from "@/types/call";

type Options = {
  session: Extract<CallSession, { mode: "live" }>;
  remaining: () => number;
  video: HTMLVideoElement;
  audio: HTMLAudioElement;
  mic: MediaStreamTrack;
  onVideoLost: () => void;
  onAudioBlocked: (blocked: boolean) => void;
  onEnd: (error?: string) => void;
};

const agentState = "lk.agent.state";
const followUp = "is there anything else i can help you with";
const farewell = "thank you for connecting with tmb have a wonderful day";
const explicitEnd = /^(?:goodbye|bye|my question is resolved|(?:thank you )?(?:you can|please) end the call)$/;
const followUpEnd = /^(?:no thank you|no thanks|that (?:is|s) all|i (?:do not|don t) have any more questions|nothing else|no more questions)(?: thank you)?$/;

export function createLiveConnection(options: Options) {
  const { session, video, audio, onAudioBlocked, onEnd } = options;
  const room = new Room({
    reconnectPolicy: {
      nextRetryDelayInMs: ({ retryCount, elapsedMs }) => {
        const delay = [0, 500, 1_500][retryCount];
        return delay !== undefined && elapsedMs + delay < 5_000 && options.remaining() > delay ? delay : null;
      },
    },
  });

  let closed = false;
  let readyToEnd = false;
  let awaitingFollowUp = false;
  let confirmed = false;
  let agentIdentity: string | undefined;
  let videoIdentity: string | undefined;
  let agentSpeechFinishedAt = -Infinity;
  let lastAudioEnd = -Infinity;
  let agentIsSpeaking = false;
  let agentPhase: string | undefined;
  let isAudioActive = false;
  let confirmationAt = Infinity;
  let goodbyeText = "";
  let farewellTimer: ReturnType<typeof setTimeout> | undefined;
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let remoteVideo: RemoteTrack | undefined;
  let remoteAudio: RemoteTrack | undefined;
  let receivedSpeechState = false;

  function maybeEnd() {
    clearTimeout(farewellTimer);
    if (!readyToEnd || agentIsSpeaking || !room.canPlaybackAudio || audio.paused) return;
    const now = performance.now();
    const endedRecently = receivedSpeechState
      ? agentSpeechFinishedAt >= confirmationAt && now - agentSpeechFinishedAt < 2_000
      : lastAudioEnd >= confirmationAt && now - lastAudioEnd < 2_000;
    if (endedRecently) farewellTimer = setTimeout(() => onEnd(), 700);
  }

  function onTranscript(identity: string, message: string) {
    if (closed) return;
    const normalized = message.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    if (!normalized) return;
    if (identity === room.localParticipant.identity) {
      if (confirmed && (explicitEnd.test(normalized) || followUpEnd.test(normalized))) return;
      confirmed = explicitEnd.test(normalized) || (awaitingFollowUp && followUpEnd.test(normalized));
      confirmationAt = confirmed ? performance.now() : Infinity;
      awaitingFollowUp = false;
      readyToEnd = false;
      goodbyeText = "";
      clearTimeout(farewellTimer);
      return;
    }

    const participant = room.remoteParticipants.get(identity);
    if (identity !== agentIdentity && identity !== videoIdentity && !participant?.attributes[agentState]) return;
    agentIdentity = identity;
    if (normalized.includes(followUp)) awaitingFollowUp = true;
    if (!confirmed) return;
    goodbyeText = `${goodbyeText} ${normalized}`.trim().slice(-280);
    if (goodbyeText.endsWith(farewell)) {
      readyToEnd = true;
      maybeEnd();
    }
  }

  room.registerTextStreamHandler("lk.transcription", async (reader, sender) => {
    const attributes = reader.info.attributes;
    if (attributes?.["lk.transcription_final"] !== "true" || !attributes["lk.transcribed_track_id"]) return;
    try {
      onTranscript(sender.identity, await reader.readAll());
    } catch {
      // A reconnect can interrupt a text stream. The hard deadline still applies.
    }
  });

  room.on(RoomEvent.TranscriptionReceived, (segments, participant) => {
    if (!participant) return;
    for (const segment of segments) if (segment.final) onTranscript(participant.identity, segment.text);
  });

  room.on(RoomEvent.ParticipantAttributesChanged, (attributes, participant) => {
    const state = attributes[agentState];
    if (!state || participant.identity === room.localParticipant.identity) return;
    agentIdentity = participant.identity;
    receivedSpeechState = true;
    if (agentPhase === "speaking" && (state === "listening" || state === "idle")) agentSpeechFinishedAt = performance.now();
    agentPhase = state;
    agentIsSpeaking = state === "speaking" || state === "thinking";
    maybeEnd();
  });

  room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    const speaking = speakers.some((speaker) =>
      speaker.identity === videoIdentity || speaker.identity === agentIdentity);
    if (!speaking && isAudioActive) lastAudioEnd = performance.now();
    isAudioActive = speaking;
    if (receivedSpeechState) return;
    agentIsSpeaking = speaking;
    maybeEnd();
  });

  room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
    if (closed) return;
    if (participant.attributes[agentState]) agentIdentity = participant.identity;
    if (track.kind === Track.Kind.Video) {
      remoteVideo?.detach(video);
      remoteVideo = track;
      videoIdentity = participant.identity;
      track.attach(video);
    }
    if (track.kind === Track.Kind.Audio) {
      remoteAudio?.detach(audio);
      remoteAudio = track;
      track.attach(audio);
    }
  });

  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    if (track === remoteVideo) {
      track.detach(video);
      remoteVideo = undefined;
      options.onVideoLost();
    }
    if (track === remoteAudio) {
      track.detach(audio);
      remoteAudio = undefined;
    }
  });

  room.on(RoomEvent.AudioPlaybackStatusChanged, (playing) => onAudioBlocked(!playing));
  room.on(RoomEvent.ParticipantDisconnected, (participant) => {
    if (participant.identity === agentIdentity || participant.identity === videoIdentity) onEnd();
  });
  room.on(RoomEvent.Disconnected, () => onEnd("The connection was interrupted."));
  room.on(RoomEvent.Reconnecting, () => {
    clearTimeout(farewellTimer);
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => onEnd("We couldn't reconnect to the assistant."), 5_000);
  });
  room.on(RoomEvent.Reconnected, () => {
    clearTimeout(reconnectTimer);
  });

  return {
    async connect() {
      await room.connect(session.url, session.token, { autoSubscribe: true, maxRetries: 0 });
      if (closed) {
        await room.disconnect();
        return;
      }
      await room.localParticipant.publishTrack(options.mic, { source: Track.Source.Microphone });
      if (!closed) onAudioBlocked(!room.canPlaybackAudio);
    },
    resumeAudio: () => room.startAudio(),
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(farewellTimer);
      clearTimeout(reconnectTimer);
      room.unregisterTextStreamHandler("lk.transcription");
      room.removeAllListeners();
      remoteVideo?.detach(video);
      remoteAudio?.detach(audio);
      void room.disconnect().catch(() => undefined);
    },
  };
}
