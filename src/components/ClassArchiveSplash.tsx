import { useEffect, useRef } from 'react';
import { soundManager } from '../audio/soundManager';

interface ClassArchiveSplashProps {
  mode: 'splash' | 'archive';
  onEnterGame: () => void;
}

export function ClassArchiveSplash({ mode, onEnterGame }: ClassArchiveSplashProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = true;
    void vid.play().catch(() => {});
  }, []);

  const handlePrimaryClick = () => {
    const vid = videoRef.current;
    if (vid) {
      vid.pause();
    }
    // Unlock Web Audio & HTMLAudio synchronously inside the user gesture for iOS Safari / Android Chrome
    soundManager.unlock();
    soundManager.resumeFromBackground();
    onEnterGame();
  };

  return (
    <div
      className="class-splash-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Fappy Borbs Class Dev Crew Archive"
    >
      <div className="class-splash-card">
        <div className="class-splash-header">
          <span className="class-date-pill">Chase County Computer Science · April 25, 2018</span>
          <div className="class-title-row">
            <img
              src="/assets/textures/bird-flap.png"
              alt="Nikequin"
              className="class-mini-bird"
            />
            <h1 className="class-splash-title">Fappy Borbs</h1>
          </div>
          <p className="class-splash-subtitle">
            Originally built in class · Restored as a playable PWA
          </p>
        </div>

        <div className="class-media-stage">
          <figure className="class-photo-frame">
            <img
              src="/assets/class/0425181452.jpg"
              alt="Chase County Computer Science dev crew working together around a table on laptops"
              className="class-photo-img"
              loading="eager"
              decoding="async"
            />
            <figcaption className="class-media-caption">The Dev Crew</figcaption>
          </figure>

          <figure className="class-video-frame">
            <video
              ref={videoRef}
              src="/assets/class/0425181448.mp4"
              className="class-video-el"
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              aria-label="Original 5-second class victory dance clip"
            />
            <figcaption className="class-media-caption">Victory Dance!</figcaption>
          </figure>
        </div>

        <div className="class-splash-footer">
          <button type="button" className="btn-primary class-play-btn" onClick={handlePrimaryClick}>
            {mode === 'splash' ? 'PLAY GAME' : 'BACK TO TITLE'}
          </button>
          <p className="class-credits-line">
            Travis Rowley · Kalen Wallin · Shane Gerhartz · Nike Smith · Landis Beverly · Will Kuenne
          </p>
        </div>
      </div>
    </div>
  );
}
