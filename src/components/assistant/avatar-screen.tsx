import type { Ref } from "react";

type Props = {
  video: Ref<HTMLVideoElement>;
  audio: Ref<HTMLAudioElement>;
  videoReady: boolean;
  embedUrl: string | null;
  onPlaying: () => void;
};

export function AvatarScreen({ video, audio, videoReady, embedUrl, onPlaying }: Props) {
  return (
    <div className="avatar-screen">
      <video ref={video} className="avatar-video" aria-label="Live AI avatar" aria-hidden={!videoReady || !!embedUrl}
        playsInline autoPlay muted onPlaying={onPlaying} />
      <audio ref={audio} autoPlay />
      {embedUrl && (
        <iframe
          src={embedUrl}
          className="avatar-embed"
          title="TMB AI Banking Assistant"
          allow="microphone; camera; autoplay; fullscreen; display-capture"
          onLoad={onPlaying}
        />
      )}
    </div>
  );
}
