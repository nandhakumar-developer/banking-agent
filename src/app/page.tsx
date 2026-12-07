"use client";

import { useRef, useState } from "react";
import { Play, ShieldCheck } from "lucide-react";
import ButtonWithIcon from "@/components/ui/button-witn-icon";

export default function Home() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.ended) video.currentTime = 0;
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }

  return (
    <main className="home-page">
      <div className="home-shell">
        <section className="hero-grid" aria-labelledby="hero-title">
          <div className="hero-heading">
            <p className="hero-badge">
              <span className="hero-badge-dot" aria-hidden="true" />
              Next-generation banking assistance
            </p>

            <h1 id="hero-title" className="hero-quote">
              <span className="hero-quote-line">Intelligent Banking.</span>
              <span className="hero-quote-line hero-quote-accent">Human Conversations.</span>
            </h1>
          </div>

          <div className="video-column">
            <p className="video-label">HOW IT WORKS</p>

            <div className="video-shell">
              <div className="video-frame">
                <video
                  ref={videoRef}
                  src="/hero-vedio/hero-vedio.mp4"
                  aria-label="TMB AI banking demonstration video"
                  playsInline
                  preload="auto"
                  onClick={togglePlay}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onEnded={() => setIsPlaying(false)}
                />
                {!isPlaying && (
                  <button
                    type="button"
                    className="video-play"
                    onClick={togglePlay}
                    aria-label="Play video"
                  >
                    <Play size={21} fill="currentColor" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="hero-details">
            <p className="hero-description">
              Experience next-generation banking with our AI video call avatar, offering answers
              and personalized guidance in your preferred language.
            </p>
          </div>

          <div className="hero-actions mt-[clamp(14px,1.6vw,20px)] flex flex-wrap items-center gap-x-7 gap-y-3 min-[641px]:max-[1180px]:justify-center">
            <p className="hero-languages m-0 flex items-center gap-2 text-[13.5px] font-semibold tracking-[0.01em] text-[color:var(--navy)] max-[900px]:text-[12.5px]">
              <span lang="ta">தமிழ்</span>
              <span className="text-[color:var(--magenta)]" aria-hidden="true">·</span>
              <span>English</span>
            </p>
            <ButtonWithIcon label="Try Free" href="/assistant#start-call" />
          </div>
        </section>
      </div>

      <footer className="home-footer">
        <p className="security-notice">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>Never share your OTP, PIN, password or confidential banking information.</span>
        </p>
        <p className="home-disclaimer">
          AI demonstration for general banking questions. Answers may be inaccurate. For official
          rates, fees and policies visit{" "}
          <a href="https://www.tmb.bank.in/" target="_blank" rel="noreferrer">
            tmb.bank.in
          </a>
          .
        </p>
      </footer>
    </main>
  );
}
