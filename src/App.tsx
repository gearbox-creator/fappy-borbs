import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { SCENES, LEVEL_SELECT_ENTRIES } from './data/scenes';
import { GameCanvas } from './engine/GameCanvas';
import { preloadAllTextures } from './engine/assetLoader';
import { soundManager } from './audio/soundManager';
import { useWakeLock } from './hooks/useWakeLock';
import { loadProgress, recordBestScore, saveProgress } from './utils/storage';
import { ClassArchiveSplash } from './components/ClassArchiveSplash';
import type { SaveProgress, SceneId } from './types';

export function App() {
  const [sceneId, setSceneId] = useState<SceneId>('title');
  const [classOverlay, setClassOverlay] = useState<'splash' | 'archive' | null>('splash');
  const [runKey, setRunKey] = useState(0);
  const [score, setScore] = useState(0);
  const [isGameOver, setIsGameOver] = useState(false);
  const [winBanner, setWinBanner] = useState<string | null>(null);
  const [isFading, setIsFading] = useState(false);
  const [progress, setProgress] = useState<SaveProgress>(() => loadProgress());
  const [canInstall, setCanInstall] = useState<boolean>(
    () => typeof window !== 'undefined' && Boolean(window.__fappyInstallPrompt),
  );

  const fadeTimeoutRef = useRef<number | null>(null);
  const scene = SCENES[sceneId];

  // Workbox PWA update pill
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  // Hopewell Standard: keep screen awake during active gameplay & cutscenes
  const wakeLockActive = (scene.kind === 'gameplay' || scene.kind === 'cutscene') && !isGameOver;
  useWakeLock(wakeLockActive);

  // Sync mute state + preload textures + global first-gesture audio unlock (iOS Safari / Android Chrome)
  useEffect(() => {
    soundManager.setMuted(progress.muted);
    void preloadAllTextures();

    const unlockOnce = () => {
      soundManager.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('touchstart', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce);

    const onVisibility = () => {
      if (document.hidden) soundManager.pauseForBackground();
      else soundManager.resumeFromBackground();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const onInstallAvail = () => setCanInstall(Boolean(window.__fappyInstallPrompt));
    window.addEventListener('fappy-install-available', onInstallAvail);

    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('fappy-install-available', onInstallAvail);
    };
  }, []);

  // Switch music track cleanly when scene changes (wait until initial splash is dismissed)
  useEffect(() => {
    if (classOverlay !== 'splash') {
      soundManager.playMusic(scene.music);
    }
  }, [scene.music, classOverlay]);

  // Clear pending fade timer on unmount
  useEffect(() => {
    return () => {
      if (fadeTimeoutRef.current !== null) window.clearTimeout(fadeTimeoutRef.current);
    };
  }, []);

  const fadeToScene = useCallback((nextId: SceneId, bannerText?: string) => {
    if (fadeTimeoutRef.current !== null) window.clearTimeout(fadeTimeoutRef.current);
    if (bannerText) setWinBanner(bannerText);
    setIsFading(true);
    // Crisp 480ms fade-out + swap + fade-in (faithful to Fader without feeling sluggish)
    fadeTimeoutRef.current = window.setTimeout(() => {
      setSceneId(nextId);
      setScore(0);
      setIsGameOver(false);
      setWinBanner(null);
      setRunKey((k) => k + 1);
      setIsFading(false);
      fadeTimeoutRef.current = null;
    }, 520);
  }, []);

  // Escape key closes Class Archive or returns to Title Screen (faithful to GameControl.Update)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (classOverlay === 'archive') {
          e.preventDefault();
          soundManager.resumeFromBackground();
          setClassOverlay(null);
          return;
        }
        if (!classOverlay && sceneId !== 'title' && !isFading) {
          e.preventDefault();
          soundManager.unlock();
          fadeToScene('title');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sceneId, isFading, fadeToScene, classOverlay]);

  const toggleMute = () => {
    soundManager.unlock();
    const nextMuted = !progress.muted;
    soundManager.setMuted(nextMuted);
    setProgress((prev) => {
      const next = { ...prev, muted: nextMuted };
      saveProgress(next);
      return next;
    });
  };

  const toggleUnlockAll = () => {
    soundManager.unlock();
    setProgress((prev) => {
      const next = { ...prev, unlockAllOverride: !prev.unlockAllOverride };
      saveProgress(next);
      return next;
    });
  };

  const handleInstallClick = async () => {
    const promptEvt = window.__fappyInstallPrompt;
    if (!promptEvt) return;
    await promptEvt.prompt();
    await promptEvt.userChoice;
    window.__fappyInstallPrompt = null;
    setCanInstall(false);
  };

  const handleScoreChange = useCallback(
    (newScore: number) => {
      setScore(newScore);
      setProgress((prev) => recordBestScore(prev, sceneId, newScore));
    },
    [sceneId],
  );

  const handleGameOver = useCallback(
    (finalScore: number) => {
      setScore(finalScore);
      setIsGameOver(true);
      setProgress((prev) => recordBestScore(prev, sceneId, finalScore));
    },
    [sceneId],
  );

  const handleLevelComplete = useCallback(
    (finalScore: number) => {
      setScore(finalScore);
      setProgress((prev) => {
        let next = recordBestScore(prev, sceneId, finalScore);
        if (scene.unlocksLevel && scene.unlocksLevel > next.levelReached) {
          next = { ...next, levelReached: scene.unlocksLevel };
          saveProgress(next);
        }
        return next;
      });
      if (scene.nextScene) {
        const label =
          scene.id === 'unknown'
            ? 'GLITCH WARP! Jumping to Level 5!'
            : scene.id === 'level5'
              ? 'VICTORY! Friends Rescued!'
              : `${scene.title.toUpperCase()} CLEAR!`;
        fadeToScene(scene.nextScene, label);
      }
    },
    [scene, sceneId, fadeToScene],
  );

  const handleWarpUnknown = useCallback(() => {
    setProgress((prev) => {
      if (prev.unknownDiscovered) return prev;
      const next = { ...prev, unknownDiscovered: true };
      saveProgress(next);
      return next;
    });
    fadeToScene('unknown', 'SECRET WARP FOUND!');
  }, [fadeToScene]);

  const handleRestart = useCallback(() => {
    soundManager.unlock();
    setScore(0);
    setIsGameOver(false);
    setWinBanner(null);
    setRunKey((k) => k + 1);
  }, []);

  const handleContinueCutscene = useCallback(() => {
    if (scene.nextScene && !isFading) {
      soundManager.unlock();
      fadeToScene(scene.nextScene);
    }
  }, [scene.nextScene, isFading, fadeToScene]);

  return (
    <div className="app-root">
      {/* 1. TITLE SCREEN */}
      {sceneId === 'title' && (
        <main
          className="screen-backdrop"
          style={{ backgroundImage: `url('/assets/textures/title-bg.png')` }}
        >
          <button
            type="button"
            className="hud-btn corner-sound-btn"
            onClick={toggleMute}
            aria-label={progress.muted ? 'Unmute music' : 'Mute music'}
          >
            {progress.muted ? '🔇 Muted' : '🔊 Sound'}
          </button>

          <div className="screen-content">
            <span className="tagline-pill">Chase County Computer Science • Story Mode</span>

            <div className="title-hero-row">
              <img
                src="/assets/textures/bird-flap.png"
                alt="Nikequin the flying penguin"
                className="title-bird"
              />
              <h1 className="game-logo">Fappy Borbs</h1>
            </div>

            <div className="title-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  soundManager.unlock();
                  fadeToScene('levelSelect');
                }}
              >
                Click To Play
              </button>
            </div>

            <div className="title-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  soundManager.unlock();
                  setClassOverlay('archive');
                }}
              >
                📸 Class Archive
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  soundManager.unlock();
                  fadeToScene('credits');
                }}
              >
                Credits
              </button>
              {canInstall && (
                <button type="button" className="btn-secondary" onClick={handleInstallClick}>
                  📲 Install App
                </button>
              )}
            </div>
          </div>
        </main>
      )}

      {/* 2. LEVEL SELECT */}
      {sceneId === 'levelSelect' && (
        <main
          className="screen-backdrop"
          style={{ backgroundImage: `url('/assets/textures/title-bg.png')` }}
        >
          <button
            type="button"
            className="hud-btn corner-sound-btn"
            onClick={toggleMute}
            aria-label={progress.muted ? 'Unmute music' : 'Mute music'}
          >
            {progress.muted ? '🔇 Muted' : '🔊 Sound'}
          </button>

          <div className="screen-content">
            <h1 className="section-heading">Select Level</h1>

            <div className="level-grid">
              {LEVEL_SELECT_ENTRIES.map((entry) => {
                const unlocked =
                  progress.unlockAllOverride || entry.levelNum <= progress.levelReached;
                const best = progress.bestScores[entry.scoreScene] ?? 0;
                return (
                  <button
                    key={entry.levelNum}
                    type="button"
                    className="level-card"
                    disabled={!unlocked}
                    onClick={() => {
                      soundManager.unlock();
                      fadeToScene(entry.targetScene);
                    }}
                  >
                    <div
                      className="level-card-bg"
                      style={{ backgroundImage: `url('${entry.previewImage}')` }}
                    />
                    <div className="level-card-inner">
                      <span className="level-card-title">
                        {unlocked ? entry.label : `🔒 ${entry.label}`}
                      </span>
                      <span className="level-card-sub">{entry.subtitle}</span>
                      <span className="level-card-meta">
                        Goal: {entry.goalScore}
                        {best > 0 ? ` • Best: ${best}` : ''}
                      </span>
                    </div>
                  </button>
                );
              })}

              {(progress.unknownDiscovered || progress.unlockAllOverride) && (
                <button
                  type="button"
                  className="level-card level-card-glitch"
                  onClick={() => {
                    soundManager.unlock();
                    fadeToScene('unknown');
                  }}
                >
                  <div
                    className="level-card-bg"
                    style={{ backgroundImage: `url('/assets/textures/unknown-bg.png')` }}
                  />
                  <div className="level-card-inner">
                    <span className="level-card-title">Unknown Level</span>
                    <span className="level-card-sub">Inverted Glitch World</span>
                    <span className="level-card-meta">Secret Warp</span>
                  </div>
                </button>
              )}
            </div>

            <div className="level-select-footer">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  soundManager.unlock();
                  fadeToScene('title');
                }}
              >
                ← Title Screen
              </button>
              <button type="button" className="btn-secondary" onClick={toggleUnlockAll}>
                {progress.unlockAllOverride ? '🔓 All Unlocked (On)' : '🗝️ Free Play (Unlock All)'}
              </button>
            </div>
          </div>
        </main>
      )}

      {/* 3. CREDITS */}
      {sceneId === 'credits' && (
        <main
          className="screen-backdrop"
          style={{ backgroundImage: `url('/assets/textures/credits-sunset.png')` }}
        >
          <button
            type="button"
            className="hud-btn corner-sound-btn"
            onClick={toggleMute}
            aria-label={progress.muted ? 'Unmute music' : 'Mute music'}
          >
            {progress.muted ? '🔇 Muted' : '🔊 Sound'}
          </button>

          <div className="screen-content">
            <h1 className="game-logo">Fappy Borbs</h1>

            <section className="credits-card" aria-label="Game Credits">
              <div className="credit-block">
                <span className="credit-role">Game Designers</span>
                <span className="credit-names">Travis Rowley, Kalen Wallin, Shane Gerhartz</span>
              </div>
              <div className="credit-block">
                <span className="credit-role">Graphic Designers</span>
                <span className="credit-names">Nike Smith &amp; Landis Beverly</span>
              </div>
              <div className="credit-block">
                <span className="credit-role">Music Producer</span>
                <span className="credit-names">Will Kuenne</span>
              </div>
              <div className="credit-block">
                <span className="credit-role">Original Release</span>
                <span className="credit-names">Chase County Computer Science • May 2018</span>
              </div>
            </section>

            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                soundManager.unlock();
                fadeToScene('title');
              }}
            >
              Return to Title Screen
            </button>
          </div>
        </main>
      )}

      {/* 4. PLAYABLE CUTSCENES & GAMEPLAY LEVELS */}
      {(scene.kind === 'cutscene' || scene.kind === 'gameplay') && (
        <>
          <GameCanvas
            scene={scene}
            runKey={runKey}
            isFading={isFading}
            onScoreChange={handleScoreChange}
            onGameOver={handleGameOver}
            onLevelComplete={handleLevelComplete}
            onWarpUnknown={handleWarpUnknown}
            onRestartRequest={handleRestart}
            onContinueCutscene={handleContinueCutscene}
          />

          {/* Top-docked HUD */}
          <header className="hud-bar">
            <div className="hud-group">
              <button
                type="button"
                className="hud-btn"
                onClick={() => {
                  soundManager.unlock();
                  fadeToScene('levelSelect');
                }}
              >
                ☰ Levels
              </button>
              <span className="hud-level-badge">{scene.title}</span>
            </div>

            {scene.kind === 'gameplay' && (
              <div className="hud-score" aria-live="polite">
                Score: {score}
                {scene.targetScore !== null && !scene.unknownGlitchWin
                  ? ` / ${scene.targetScore}`
                  : ''}
              </div>
            )}

            <div className="hud-group">
              <button
                type="button"
                className="hud-btn"
                onClick={toggleMute}
                aria-label={progress.muted ? 'Unmute music' : 'Mute music'}
              >
                {progress.muted ? '🔇' : '🔊'}
              </button>
            </div>
          </header>

          {/* Unknown Level Inverted Gravity Banner */}
          {scene.unknownGlitchWin && !isGameOver && !winBanner && (
            <div className="glitch-banner">
              {score >= 1
                ? '⚡ GLITCH UNLOCKED! Crash (or reach 3) to warp straight to Level 5!'
                : '⚡ INVERTED GRAVITY! Tap or press Space to flap DOWN — score 1 to unlock Level 5!'}
            </div>
          )}

          {/* Cutscene Story Card */}
          {scene.kind === 'cutscene' && scene.storyText && !isGameOver && (
            <section className="story-overlay" aria-label={`${scene.title} story`}>
              <h2 className="story-title">{scene.subtitle}</h2>
              <p className="story-body">{scene.storyText}</p>
              <button type="button" className="btn-primary" onClick={handleContinueCutscene}>
                {scene.continuePrompt || 'Continue (X)'}
              </button>
              <p className="story-hint">Tip: You can tap the sky below to practice flapping!</p>
            </section>
          )}

          {/* Game Over Modal */}
          {isGameOver && !winBanner && (
            <div className="center-modal-wrap">
              <div className="modal-card" role="dialog" aria-modal="true" aria-label="Game Over">
                <h2 className="modal-heading">{scene.gameOverText}</h2>
                {scene.kind === 'gameplay' && (
                  <p className="modal-sub">
                    Score: {score}
                    {scene.targetScore !== null && !scene.unknownGlitchWin
                      ? ` / ${scene.targetScore}`
                      : ''}
                  </p>
                )}
                <p className="modal-sub">Tap or click to continue</p>
                <div className="modal-actions">
                  <button type="button" className="btn-primary" onClick={handleRestart}>
                    Try Again
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => fadeToScene('levelSelect')}
                  >
                    Level Select
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Level Clear / Warp Banner during fade */}
          {winBanner && (
            <div className="center-modal-wrap">
              <div className="modal-card win-card" role="status">
                <h2 className="modal-heading">{winBanner}</h2>
                <p className="modal-sub">Loading next stage...</p>
              </div>
            </div>
          )}
        </>
      )}

      {/* Class Dev Crew Splash / Re-Openable Archive Overlay */}
      {classOverlay && (
        <ClassArchiveSplash
          mode={classOverlay}
          onEnterGame={() => {
            setClassOverlay(null);
            soundManager.playMusic(scene.music);
          }}
        />
      )}

      {/* Scene Fade Transition Curtain */}
      <div className={`fade-curtain${isFading ? ' active' : ''}`} aria-hidden="true" />

      {/* Subtle Workbox Update Pill */}
      {needRefresh && (
        <button
          type="button"
          className="update-pill"
          onClick={() => void updateServiceWorker(true)}
        >
          Update ready — Tap to reload
        </button>
      )}
    </div>
  );
}
