import { useEffect, useRef } from 'react';
import { getCachedImage, loadImage } from './assetLoader';
import { soundManager } from '../audio/soundManager';
import type { LevelSceneConfig } from '../types';

interface ColumnPair {
  x: number;
  gapY: number;
  scored: boolean;
}

interface BossFireball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  spin: number;
}

interface FlameEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
}

interface GameCanvasProps {
  scene: LevelSceneConfig;
  runKey: number;
  isFading: boolean;
  onScoreChange: (score: number) => void;
  onGameOver: (score: number) => void;
  onLevelComplete: (score: number) => void;
  onWarpUnknown: () => void;
  onRestartRequest: () => void;
  onContinueCutscene: () => void;
}

const FIXED_DT = 1 / 60;
const WORLD_HEIGHT = 10;
const GROUND_TOP_Y = -3.35;
const CEILING_Y = 4.65;

export function GameCanvas({
  scene,
  runKey,
  isFading,
  onScoreChange,
  onGameOver,
  onLevelComplete,
  onWarpUnknown,
  onRestartRequest,
  onContinueCutscene,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const callbacksRef = useRef({
    onScoreChange,
    onGameOver,
    onLevelComplete,
    onWarpUnknown,
    onRestartRequest,
    onContinueCutscene,
  });
  callbacksRef.current = {
    onScoreChange,
    onGameOver,
    onLevelComplete,
    onWarpUnknown,
    onRestartRequest,
    onContinueCutscene,
  };

  const isFadingRef = useRef(isFading);
  isFadingRef.current = isFading;

  useEffect(() => {
    // Ensure current scene textures are loaded
    const urls = [
      '/assets/textures/bird-idle.png',
      '/assets/textures/bird-flap.png',
      '/assets/textures/bird-die.png',
      '/assets/textures/chest.png',
      ...scene.skies,
      scene.ground,
    ];
    if (scene.topColumn) urls.push(scene.topColumn);
    if (scene.bottomColumn) urls.push(scene.bottomColumn);
    if (scene.hasBoss) {
      urls.push('/assets/textures/blackshane.png', '/assets/textures/rasengon.png');
    }
    urls.forEach((u) => {
      void loadImage(u).catch(() => {});
    });
  }, [scene]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const inverted = scene.gravityScale < 0;
    const gravity = -9.81 * scene.gravityScale;
    const flapVelocity = scene.upForce / 50; // +4.0 u/s normal, -4.0 u/s inverted
    const maxFallSpeed = 9.5;

    // Mutable simulation state inside rAF loop
    let started = false;
    let isDead = false;
    let completed = false;
    let score = 0;
    let birdY = inverted ? 0.2 : 0.56;
    let birdVy = 0;
    let flapAnimTimer = 0;
    let elapsed = 0;
    let scrollOffset = 0;
    let spawnTimer = scene.spawnRate * 0.55; // First column arrives quickly
    let deathDelay = 0;
    let bossY = 0.51;
    let bossFireCooldown = 1.45;
    let bossChargeTimer = 0;
    let bossRecoil = 0;
    let emberSpawnAccum = 0;
    let columns: ColumnPair[] = [];
    let fireballs: BossFireball[] = [];
    let embers: FlameEmber[] = [];

    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    const getWorldMetrics = () => {
      const ppu = Math.min(viewH / WORLD_HEIGHT, viewW / 9.2);
      const worldW = viewW / ppu;
      const worldH = viewH / ppu;
      const birdX = -worldW * 0.22;
      return { ppu, worldW, worldH, birdX };
    };

    const doFlap = () => {
      soundManager.unlock();
      if (isFadingRef.current || completed) return;
      if (isDead) {
        if (deathDelay >= 0.28) {
          callbacksRef.current.onRestartRequest();
        }
        return;
      }
      started = true;
      birdVy = flapVelocity;
      flapAnimTimer = 0.2;
      soundManager.playFlap(inverted);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      doFlap();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        doFlap();
      } else if (
        (e.key === 'x' || e.key === 'X') &&
        scene.kind === 'cutscene' &&
        !isFadingRef.current
      ) {
        e.preventDefault();
        soundManager.unlock();
        callbacksRef.current.onContinueCutscene();
      }
    };

    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);

    const triggerDeath = () => {
      if (isDead || completed) return;
      isDead = true;
      birdVy = 0;
      deathDelay = 0;
      soundManager.playDie();

      // Exact Unity Unknown Level quirk: dying after scoring >= 1 unlocks Level 5 & fades!
      if (scene.unknownGlitchWin && score >= 1) {
        completed = true;
        soundManager.playWarp();
        callbacksRef.current.onLevelComplete(score);
        return;
      }

      callbacksRef.current.onGameOver(score);
    };

    const stepPhysics = (dt: number) => {
      elapsed += dt;
      if (flapAnimTimer > 0) flapAnimTimer = Math.max(0, flapAnimTimer - dt);

      if (isDead) {
        deathDelay += dt;
        // Let dead bird settle onto ground (or ceiling if inverted)
        if (!inverted && birdY > GROUND_TOP_Y + 0.42) {
          birdVy = Math.max(-maxFallSpeed, birdVy + gravity * dt);
          birdY = Math.max(GROUND_TOP_Y + 0.42, birdY + birdVy * dt);
        } else if (inverted && birdY < CEILING_Y - 0.42) {
          birdVy = Math.min(maxFallSpeed, birdVy + gravity * dt);
          birdY = Math.min(CEILING_Y - 0.42, birdY + birdVy * dt);
        }
        return;
      }

      if (completed) {
        // Gentle coast during 2s scene fade
        scrollOffset += -scene.scrollSpeed * dt * 0.45;
        return;
      }

      // Scroll ground/sky continuously (even while hovering before first tap)
      scrollOffset += -scene.scrollSpeed * dt;

      if (!started) {
        // Gentle waiting bob so player never dies on frame 1
        birdY = (inverted ? 0.2 : 0.56) + (prefersReducedMotion ? 0 : Math.sin(elapsed * 4) * 0.18);
        bossY += (birdY - bossY) * Math.min(1, dt * 3);
        return;
      }

      // Unity Rigidbody2D integration
      birdVy += gravity * dt;
      if (!inverted && birdVy < -maxFallSpeed) birdVy = -maxFallSpeed;
      if (inverted && birdVy > maxFallSpeed) birdVy = maxFallSpeed;
      birdY += birdVy * dt;

      // Boss smooth ominous tracking + mouth-emitted rasengon fireballs!
      if (scene.hasBoss) {
        const { worldW, birdX } = getWorldMetrics();
        const clampedTargetY = Math.max(GROUND_TOP_Y + 1.1, Math.min(CEILING_Y - 1.1, birdY));
        bossY += (clampedTargetY - bossY) * Math.min(1, dt * 2.2);
        if (bossRecoil > 0) bossRecoil = Math.max(0, bossRecoil - dt * 2.5);

        const bossX = birdX - Math.min(2.7, worldW * 0.24);
        const mouthX = bossX + 0.22;
        const mouthY = bossY - 0.34;

        // Telegraph charge-up before blowing a fireball out of Black Shane's mouth
        if (bossChargeTimer > 0) {
          bossChargeTimer -= dt;
          if (bossChargeTimer <= 0) {
            const dx = birdX - mouthX;
            const dy = birdY - mouthY;
            const rawAngle = Math.atan2(dy, Math.max(0.8, dx));
            // Keep shots aimed toward Nikequin inside a fair, dodgeable cone (±18 deg)
            const maxAngle = 0.31;
            const angle = Math.max(-maxAngle, Math.min(maxAngle, rawAngle));
            const speed = worldW < 11 ? 3.8 : 4.8; // Fair dodge window across portrait & desktop
            fireballs.push({
              x: mouthX + 0.18,
              y: mouthY,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              age: 0,
              spin: Math.random() * Math.PI * 2,
            });
            bossRecoil = 1;
            bossFireCooldown = 2.4 + Math.random() * 0.7;
            soundManager.playFireball();
          }
        } else {
          bossFireCooldown -= dt;
          if (bossFireCooldown <= 0) {
            bossChargeTimer = 0.55;
          }
        }

        // Update fireballs, spawn flame trail embers, and check fair circular hitbox against Nikequin
        const hitRadius = 0.56; // Fair hitbox (bird 0.30 + fireball inner core 0.26)
        emberSpawnAccum += dt;
        const shouldSpawnEmber = !prefersReducedMotion && emberSpawnAccum >= 0.035;
        if (shouldSpawnEmber) emberSpawnAccum = 0;

        for (let i = fireballs.length - 1; i >= 0; i--) {
          const fb = fireballs[i];
          fb.x += fb.vx * dt;
          fb.y += fb.vy * dt;
          fb.age += dt;
          fb.spin += dt * 11;

          if (shouldSpawnEmber) {
            embers.push({
              x: fb.x - 0.22 + (Math.random() - 0.5) * 0.18,
              y: fb.y + (Math.random() - 0.5) * 0.22,
              vx: -1.4 - Math.random() * 1.1,
              vy: (Math.random() - 0.5) * 0.9,
              age: 0,
              maxAge: 0.28 + Math.random() * 0.16,
              size: 0.12 + Math.random() * 0.1,
            });
          }

          const dist = Math.hypot(birdX - fb.x, birdY - fb.y);
          if (dist < hitRadius) {
            triggerDeath();
            return;
          }

          // Unity ParticleSystem startLifetime = 5s or off right edge
          if (fb.age >= 5 || fb.x > worldW * 0.5 + 2.5 || fb.y < GROUND_TOP_Y - 1 || fb.y > CEILING_Y + 2) {
            fireballs.splice(i, 1);
          }
        }

        for (let i = embers.length - 1; i >= 0; i--) {
          const em = embers[i];
          em.x += em.vx * dt;
          em.y += em.vy * dt;
          em.age += dt;
          if (em.age >= em.maxAge) embers.splice(i, 1);
        }
      }

      // Level 1 secret Unknown Level warp cube at the top ceiling!
      if (scene.hasUnknownWarp && birdY >= CEILING_Y + 0.15) {
        completed = true;
        soundManager.playWarp();
        callbacksRef.current.onWarpUnknown();
        return;
      }

      // Floor / ceiling bounds
      const birdHalfH = 0.34;
      if (birdY - birdHalfH <= GROUND_TOP_Y) {
        birdY = GROUND_TOP_Y + birdHalfH;
        triggerDeath();
        return;
      }
      if (inverted) {
        if (birdY + birdHalfH >= CEILING_Y) {
          birdY = CEILING_Y - birdHalfH;
          triggerDeath();
          return;
        }
      } else if (!scene.hasUnknownWarp && birdY + birdHalfH > 4.95) {
        birdY = 4.95 - birdHalfH;
        if (birdVy > 0) birdVy = 0;
      }

      // Gameplay column spawning & collision
      if (scene.kind === 'gameplay' && scene.topColumn && scene.bottomColumn) {
        const { worldW, birdX } = getWorldMetrics();
        spawnTimer += dt;
        if (spawnTimer >= scene.spawnRate) {
          spawnTimer = 0;
          const minGapY = Math.max(GROUND_TOP_Y + scene.gapHeight * 0.5 + 0.65, scene.columnMin);
          const maxGapY = Math.min(CEILING_Y - scene.gapHeight * 0.5 - 0.65, scene.columnMax);
          const gapY = minGapY + Math.random() * Math.max(0.2, maxGapY - minGapY);
          columns.push({
            x: worldW * 0.5 + scene.columnWidth + 0.8,
            gapY,
            scored: false,
          });
        }

        const birdHalfW = 0.44;
        const colHalfW = scene.columnWidth * 0.34; // Fair inner hitbox matching Unity BoxCollider2D

        for (let i = columns.length - 1; i >= 0; i--) {
          const col = columns[i];
          col.x += scene.scrollSpeed * dt;

          // Score trigger right behind column center (matching Column.OnTriggerEnter2D offset x=+0.7)
          if (!col.scored && col.x + 0.45 < birdX) {
            col.scored = true;
            score += 1;
            soundManager.playScore();
            callbacksRef.current.onScoreChange(score);

            if (scene.unknownGlitchWin) {
              // Original game: score 1 + die warps to Level 5; also auto-warp at score 3 so skilled players advance cleanly!
              if (score >= 3) {
                completed = true;
                soundManager.playWarp();
                callbacksRef.current.onLevelComplete(score);
                return;
              }
            } else if (scene.targetScore !== null && score >= scene.targetScore) {
              completed = true;
              soundManager.playWarp();
              callbacksRef.current.onLevelComplete(score);
              return;
            }
          }

          // AABB collision check against top and bottom pipes
          const horizOverlap = Math.abs(birdX - col.x) < birdHalfW + colHalfW;
          if (horizOverlap) {
            const topBottomEdge = col.gapY + scene.gapHeight * 0.5;
            const botTopEdge = col.gapY - scene.gapHeight * 0.5;
            if (birdY + birdHalfH > topBottomEdge || birdY - birdHalfH < botTopEdge) {
              triggerDeath();
              return;
            }
          }

          // Cull off-screen columns
          if (col.x < -worldW * 0.5 - scene.columnWidth * 2) {
            columns.splice(i, 1);
          }
        }
      }
    };

    const render = () => {
      ctx.save();
      ctx.scale(dpr, dpr);

      const { ppu, worldW, worldH, birdX } = getWorldMetrics();
      const worldToScreenX = (wx: number) => viewW * 0.5 + wx * ppu;
      const worldToScreenY = (wy: number) => viewH * 0.5 - wy * ppu;

      // Fallback sky fill
      ctx.fillStyle = scene.hasBoss ? '#2c0b05' : '#4ec0ca';
      ctx.fillRect(0, 0, viewW, viewH);

      // 1. Scrolling Sky Layer (supports 1 or 3 rotating skies like Level 5 Beach!)
      const groundTopPx = worldToScreenY(GROUND_TOP_Y);
      const skyHeightPx = Math.max(1, groundTopPx + 4);
      const skyImgs = scene.skies.map((u) => getCachedImage(u));
      const firstSky = skyImgs[0];
      if (firstSky && firstSky.naturalWidth > 0) {
        const skyTileW = (firstSky.naturalWidth / firstSky.naturalHeight) * skyHeightPx;
        const skyParallax = (scrollOffset * ppu * 0.45) % (skyTileW * skyImgs.length);
        const startIdx = Math.floor(skyParallax / skyTileW);
        let drawX = -(skyParallax % skyTileW);
        let tileCursor = startIdx;
        ctx.imageSmoothingEnabled = false;
        while (drawX < viewW + skyTileW) {
          const img = skyImgs[tileCursor % skyImgs.length] || firstSky;
          ctx.drawImage(img, Math.floor(drawX), 0, Math.ceil(skyTileW) + 1, Math.ceil(skyHeightPx));
          drawX += skyTileW;
          tileCursor++;
        }
      }

      // 2. Level 1 subtle hidden warp cue at top edge above Nikequin
      if (scene.hasUnknownWarp && !isDead) {
        const pulse = prefersReducedMotion ? 0.55 : 0.35 + 0.3 * Math.sin(elapsed * 5);
        const warpX = worldToScreenX(birdX);
        const warpY = worldToScreenY(CEILING_Y + 0.05);
        ctx.save();
        ctx.globalAlpha = pulse;
        const grad = ctx.createRadialGradient(warpX, warpY, 2, warpX, warpY, ppu * 0.9);
        grad.addColorStop(0, '#ff45ff');
        grad.addColorStop(0.5, '#00f6ff');
        grad.addColorStop(1, 'rgba(0, 246, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(warpX, warpY, ppu * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 3. Columns (Top & Bottom obstacle sprites)
      if (scene.kind === 'gameplay' && scene.topColumn && scene.bottomColumn) {
        const topImg = getCachedImage(scene.topColumn);
        const botImg = getCachedImage(scene.bottomColumn);
        const colW = scene.columnWidth * ppu;
        const colH = colW * 4; // All column sprites are 1:4 aspect (256x1024 or 512x2048)

        ctx.imageSmoothingEnabled = false;
        for (const col of columns) {
          const cx = worldToScreenX(col.x);
          const topEdgeY = worldToScreenY(col.gapY + scene.gapHeight * 0.5);
          const botEdgeY = worldToScreenY(col.gapY - scene.gapHeight * 0.5);

          // Top column
          if (topImg && topImg.naturalWidth > 0) {
            ctx.save();
            if (scene.flipTopColumn) {
              ctx.translate(cx, topEdgeY);
              ctx.scale(1, -1);
              ctx.drawImage(topImg, -colW * 0.5, 0, colW, colH);
            } else {
              // Level 5 Shark Pipe hangs downward from rope without vertical flip!
              ctx.drawImage(topImg, cx - colW * 0.5, topEdgeY - colH, colW, colH);
            }
            ctx.restore();
          }

          // Bottom column
          if (botImg && botImg.naturalWidth > 0) {
            ctx.drawImage(botImg, cx - colW * 0.5, botEdgeY, colW, colH);
          }
        }
      }

      // 4. Inverted-gravity ceiling band in Unknown Level
      if (inverted) {
        const ceilPx = worldToScreenY(CEILING_Y);
        const ceilImg = getCachedImage(scene.ground);
        if (ceilPx > 0 && ceilImg && ceilImg.naturalWidth > 0) {
          const tileW = Math.max(ceilPx * 2.5, (ceilImg.naturalWidth / ceilImg.naturalHeight) * ceilPx);
          const off = (scrollOffset * ppu) % tileW;
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          for (let dx = -off; dx < viewW + tileW; dx += tileW) {
            ctx.drawImage(ceilImg, Math.floor(dx), 0, Math.ceil(tileW) + 1, Math.ceil(ceilPx));
          }
          ctx.restore();
        }
      }

      // 5. Scrolling Ground Layer
      const groundImg = getCachedImage(scene.ground);
      const groundH = Math.max(24, viewH - groundTopPx);
      if (groundImg && groundImg.naturalWidth > 0) {
        const groundTileW = Math.max(
          viewW * 0.65,
          (groundImg.naturalWidth / groundImg.naturalHeight) * groundH,
        );
        const gOff = (scrollOffset * ppu) % groundTileW;
        ctx.imageSmoothingEnabled = false;
        for (let dx = -gOff; dx < viewW + groundTileW; dx += groundTileW) {
          ctx.drawImage(
            groundImg,
            Math.floor(dx),
            Math.floor(groundTopPx),
            Math.ceil(groundTileW) + 1,
            Math.ceil(groundH) + 2,
          );
        }
      }

      // 6. Boss Fight: Blackshane + Mouth Charge Glow + Spinning Rasengon Fireballs & Flame Trail!
      if (scene.hasBoss) {
        const bossImg = getCachedImage('/assets/textures/blackshane.png');
        const orbImg = getCachedImage('/assets/textures/rasengon.png');
        const bossWorldX = birdX - Math.min(2.7, worldW * 0.24) - bossRecoil * 0.18;
        const bossWorldY = bossY + (prefersReducedMotion ? 0 : Math.sin(elapsed * 3.2) * 0.16);
        const bx = worldToScreenX(bossWorldX);
        const by = worldToScreenY(bossWorldY);

        // Subtle fiery halo behind Black Shane
        if (orbImg && orbImg.naturalWidth > 0) {
          const auraSize = ppu * 2.25;
          ctx.save();
          ctx.translate(bx, by);
          if (!prefersReducedMotion) ctx.rotate(elapsed * 2.4);
          ctx.globalAlpha = 0.42;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(orbImg, -auraSize * 0.5, -auraSize * 0.5, auraSize, auraSize);
          ctx.restore();
        }

        if (bossImg && bossImg.naturalWidth > 0) {
          const bw = ppu * 1.95;
          const bh = bw * (bossImg.naturalHeight / bossImg.naturalWidth);
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(bossImg, bx - bw * 0.5, by - bh * 0.5, bw, bh);
          ctx.restore();
        }

        // Fiery charge-up telegraph at Black Shane's mouth right before blowing a fireball
        if (bossChargeTimer > 0 && !isDead) {
          const chargeProgress = 1 - bossChargeTimer / 0.55;
          const mx = worldToScreenX(bossWorldX + 0.22);
          const my = worldToScreenY(bossWorldY - 0.34);
          const radius = ppu * (0.18 + chargeProgress * 0.38);
          ctx.save();
          const grad = ctx.createRadialGradient(mx, my, 2, mx, my, radius);
          grad.addColorStop(0, 'rgba(255, 252, 180, 0.95)');
          grad.addColorStop(0.5, 'rgba(255, 128, 16, 0.8)');
          grad.addColorStop(1, 'rgba(230, 40, 0, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(mx, my, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Pixel flame trail embers behind flying fireballs
        for (const em of embers) {
          const life = 1 - em.age / em.maxAge;
          const ex = worldToScreenX(em.x);
          const ey = worldToScreenY(em.y);
          const pxSize = Math.max(3, Math.round(em.size * ppu * life));
          ctx.save();
          ctx.globalAlpha = life * 0.88;
          ctx.fillStyle = life > 0.55 ? '#ffe066' : life > 0.25 ? '#ff7b00' : '#d62828';
          ctx.fillRect(Math.round(ex - pxSize * 0.5), Math.round(ey - pxSize * 0.5), pxSize, pxSize);
          ctx.restore();
        }

        // Flying spinning Rasengon fireballs blown from Black Shane's mouth
        for (const fb of fireballs) {
          const fx = worldToScreenX(fb.x);
          const fy = worldToScreenY(fb.y);
          const fbSize = ppu * 0.92;

          // Warm outer flame glow
          ctx.save();
          const glow = ctx.createRadialGradient(fx, fy, fbSize * 0.1, fx, fy, fbSize * 0.72);
          glow.addColorStop(0, 'rgba(255, 224, 102, 0.65)');
          glow.addColorStop(0.55, 'rgba(255, 94, 0, 0.32)');
          glow.addColorStop(1, 'rgba(255, 60, 0, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(fx, fy, fbSize * 0.72, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          if (orbImg && orbImg.naturalWidth > 0) {
            ctx.save();
            ctx.translate(fx, fy);
            ctx.rotate(prefersReducedMotion ? 0 : fb.spin);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(orbImg, -fbSize * 0.5, -fbSize * 0.5, fbSize, fbSize);
            ctx.restore();
          }
        }
      }

      // 7. Nikequin (BirdHero — 3-frame Idle/Flap/Die sprite)
      const birdUrl = isDead
        ? '/assets/textures/bird-die.png'
        : flapAnimTimer > 0
          ? '/assets/textures/bird-flap.png'
          : '/assets/textures/bird-idle.png';
      const birdImg = getCachedImage(birdUrl);
      if (birdImg && birdImg.naturalWidth > 0) {
        const bx = worldToScreenX(birdX);
        const by = worldToScreenY(birdY);
        const size = ppu * 1.65;
        const tilt = isDead
          ? inverted
            ? -0.75
            : 0.75
          : started
            ? Math.max(-0.42, Math.min(0.55, -birdVy * 0.08))
            : 0;

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(tilt);
        if (inverted) ctx.scale(1, -1);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(birdImg, -size * 0.5, -size * 0.5, size, size);
        ctx.restore();
      }

      // 8. Gentle "Tap or Press Space to Flap" hint before first flap
      if (!started && !isDead && !completed && scene.kind === 'gameplay') {
        const promptY = worldToScreenY(birdY - (inverted ? -1.45 : 1.45));
        const bx = worldToScreenX(birdX);
        ctx.save();
        ctx.font = `700 ${Math.max(14, Math.round(ppu * 0.34))}px "Luckiest Guy", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        const label = inverted ? 'TAP / SPACE TO FLAP DOWN!' : 'TAP / SPACE TO FLAP!';
        ctx.strokeText(label, Math.max(120, Math.min(viewW - 120, bx + ppu * 1.4)), promptY);
        ctx.fillStyle = inverted ? '#ff6bff' : '#ffe44d';
        ctx.fillText(label, Math.max(120, Math.min(viewW - 120, bx + ppu * 1.4)), promptY);
        ctx.restore();
      }

      // Unused worldH lint-safe sanity
      void worldH;

      ctx.restore();
    };

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let pausedForHidden = document.hidden;

    const frame = (now: number) => {
      if (pausedForHidden) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      accumulator += dt;
      while (accumulator >= FIXED_DT) {
        stepPhysics(FIXED_DT);
        accumulator -= FIXED_DT;
      }
      render();
      rafId = requestAnimationFrame(frame);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        pausedForHidden = true;
        cancelAnimationFrame(rafId);
      } else {
        pausedForHidden = false;
        lastTime = performance.now();
        accumulator = 0;
        rafId = requestAnimationFrame(frame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    if (!pausedForHidden) {
      rafId = requestAnimationFrame(frame);
    }

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [scene, runKey]);

  return (
    <canvas
      ref={canvasRef}
      className="game-canvas"
      aria-label={`${scene.title} gameplay canvas`}
    />
  );
}
