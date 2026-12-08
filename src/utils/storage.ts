import type { SaveProgress, SceneId } from '../types';

const STORAGE_KEY = 'fappy_borbs_save_v1';

const DEFAULT_SAVE: SaveProgress = {
  levelReached: 1,
  unknownDiscovered: false,
  unlockAllOverride: false,
  bestScores: {},
  muted: false,
};

export function loadProgress(): SaveProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveProgress>;
    return {
      levelReached: Math.max(1, Math.min(5, Number(parsed.levelReached) || 1)),
      unknownDiscovered: Boolean(parsed.unknownDiscovered),
      unlockAllOverride: Boolean(parsed.unlockAllOverride),
      bestScores: parsed.bestScores && typeof parsed.bestScores === 'object' ? parsed.bestScores : {},
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function saveProgress(progress: SaveProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function recordBestScore(
  prev: SaveProgress,
  sceneId: SceneId,
  score: number,
): SaveProgress {
  const currentBest = prev.bestScores[sceneId] ?? 0;
  if (score <= currentBest) return prev;
  const next: SaveProgress = {
    ...prev,
    bestScores: { ...prev.bestScores, [sceneId]: score },
  };
  saveProgress(next);
  return next;
}
