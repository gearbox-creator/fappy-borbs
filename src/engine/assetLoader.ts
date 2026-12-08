const imageCache = new Map<string, HTMLImageElement>();
const loadingPromises = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  const existing = loadingPromises.get(url);
  if (existing) return existing;

  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      imageCache.set(url, img);
      loadingPromises.delete(url);
      resolve(img);
    };
    img.onerror = (err) => {
      loadingPromises.delete(url);
      reject(err);
    };
    img.src = url;
  });
  loadingPromises.set(url, p);
  return p;
}

export function getCachedImage(url: string): HTMLImageElement | undefined {
  return imageCache.get(url);
}

export const CORE_TEXTURES = [
  '/assets/textures/bird-idle.png',
  '/assets/textures/bird-flap.png',
  '/assets/textures/bird-die.png',
  '/assets/textures/title-bg.png',
  '/assets/textures/credits-sunset.png',
  '/assets/textures/intro-sky.png',
  '/assets/textures/intro-ground.png',
  '/assets/textures/level1-sky.png',
  '/assets/textures/level1-ground.png',
  '/assets/textures/level1-column.png',
  '/assets/textures/level2-sky.png',
  '/assets/textures/level2-ground.png',
  '/assets/textures/level2-column.png',
  '/assets/textures/sewer-sky.png',
  '/assets/textures/sewer-ground.png',
  '/assets/textures/level3-column.png',
  '/assets/textures/lava-sky.png',
  '/assets/textures/lava-ground.png',
  '/assets/textures/level4-column.png',
  '/assets/textures/blackshane.png',
  '/assets/textures/rasengon.png',
  '/assets/textures/beach1-sky.png',
  '/assets/textures/beach2-sky.png',
  '/assets/textures/beach3-sky.png',
  '/assets/textures/beach-ground.png',
  '/assets/textures/level5-top-column.png',
  '/assets/textures/level5-bottom-column.png',
  '/assets/textures/unknown-bg.png',
  '/assets/textures/unknown-column.png',
];

export function preloadAllTextures(): Promise<void> {
  return Promise.all(CORE_TEXTURES.map((u) => loadImage(u).catch(() => undefined))).then(
    () => undefined,
  );
}
