/**
 * Apex Racer - Service Worker
 * Lets the installed app start and run offline. Files are served from the phone's cache
 * immediately and refreshed from the web in the background, so a new version arrives
 * on the next launch after it is published (no manual version bumps needed).
 */

// v10: Horizontal OBB rival collision & road-surface floor clamping + Stage 3 scenery
const CACHE_NAME = 'apex-racer-v13';

// Precached for offline play. HDR skies (1-5 MB each), car models (0.3-1.6 MB each), and Stage 3
// track textures/scenery GLBs are cached on first use so phones only store the _lo tier they load.
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'vendor/three-r187/build/three.module.js',
  'vendor/three-r187/build/three.core.js',
  'vendor/three-r187/addons/postprocessing/EffectComposer.js',
  'vendor/three-r187/addons/postprocessing/RenderPass.js',
  'vendor/three-r187/addons/postprocessing/ShaderPass.js',
  'vendor/three-r187/addons/postprocessing/UnrealBloomPass.js',
  'vendor/three-r187/addons/postprocessing/OutputPass.js',
  'vendor/three-r187/addons/postprocessing/SMAAPass.js',
  'vendor/three-r187/addons/postprocessing/Pass.js',
  'vendor/three-r187/addons/postprocessing/MaskPass.js',
  'vendor/three-r187/addons/shaders/CopyShader.js',
  'vendor/three-r187/addons/shaders/LuminosityHighPassShader.js',
  'vendor/three-r187/addons/shaders/OutputShader.js',
  'vendor/three-r187/addons/shaders/SMAAShader.js',
  'vendor/three-r187/addons/loaders/HDRLoader.js',
  'vendor/three-r187/addons/loaders/GLTFLoader.js',
  'vendor/three-r187/addons/loaders/DRACOLoader.js',
  'vendor/three-r187/addons/libs/draco/gltf/draco_wasm_wrapper.js',
  'vendor/three-r187/addons/libs/draco/gltf/draco_decoder.wasm',
  'vendor/three-r187/addons/utils/BufferGeometryUtils.js',
  'vendor/three-r187/addons/utils/SkeletonUtils.js',
  'js/three-setup.js',
  'js/audio.js',
  'js/controls.js',
  'js/physics.js',
  'js/car.js',
  'js/scenery.js',
  'js/marinabay.js',
  'js/track.js',
  'js/ai.js',
  'js/environment.js',
  'js/speedfx.js',
  'js/postprocessing.js',
  'js/hud.js',
  'js/main.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Stale-while-revalidate for the game's own files (bypassing browser heuristic HTTP cache on revalidate)
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(request, { ignoreSearch: true }).then(cached => {
        const network = fetch(request, { cache: 'no-cache' })
          .then(response => {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    )
  );
});
