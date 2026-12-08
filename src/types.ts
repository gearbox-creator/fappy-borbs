export type SceneId =
  | 'title'
  | 'levelSelect'
  | 'intro'
  | 'level1'
  | 'transition1'
  | 'level2'
  | 'transition2'
  | 'level3'
  | 'transition3'
  | 'level4'
  | 'level5'
  | 'unknown'
  | 'credits';

export type MusicTrack = 'title' | 'world';

export type SceneKind = 'menu' | 'cutscene' | 'gameplay' | 'credits';

export interface LevelSceneConfig {
  id: SceneId;
  title: string;
  subtitle: string;
  kind: SceneKind;
  music: MusicTrack;
  skies: string[];
  ground: string;
  topColumn?: string;
  bottomColumn?: string;
  flipTopColumn?: boolean;
  /** Exact Unity GameControl.scrollSpeed (units/sec, negative = scrolls left) */
  scrollSpeed: number;
  /** Exact Unity Bird.upForce (+200 normal, -200 inverted in Unknown Level) */
  upForce: number;
  /** Exact Unity Rigidbody2D.gravityScale (+0.66 normal, -0.66 inverted in Unknown Level) */
  gravityScale: number;
  /** Exact Unity ColumnPool settings */
  spawnRate: number;
  columnMin: number;
  columnMax: number;
  /** Gap height in world units between top and bottom column colliders */
  gapHeight: number;
  /** Column sprite display width in world units */
  columnWidth: number;
  /** Score required to complete this level (null for cutscenes/menus) */
  targetScore: number | null;
  /** Next scene upon completion or pressing X in a cutscene */
  nextScene?: SceneId;
  /** PlayerPrefs levelReached value unlocked on completion */
  unlocksLevel?: number;
  /** Original story text for Intro / Transitions */
  storyText?: string;
  /** Original cutscene button label */
  continuePrompt?: string;
  /** Original Game Over text */
  gameOverText: string;
  /** Level 1 hidden warp cube -> Unknown Level */
  hasUnknownWarp?: boolean;
  /** Level 4 Boss Fight (Blackshane + rasengon aura) */
  hasBoss?: boolean;
  /** Unknown Level glitch quirk: original GameControl triggers Level 5 on gameOver && score >= 1 */
  unknownGlitchWin?: boolean;
}

export interface SaveProgress {
  levelReached: number;
  unknownDiscovered: boolean;
  unlockAllOverride: boolean;
  bestScores: Partial<Record<SceneId, number>>;
  muted: boolean;
}
