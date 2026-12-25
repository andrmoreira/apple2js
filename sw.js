const CACHE_NAME = 'apple2js-emu-v3';
const FILES = [
    './',
    './index.html',
    './manifest.json',
    './img/favicon.png',
    './style.css',
    './main.js',
    './src/memory.js',
    './src/bus.js',
    './src/video.js',
    './src/audio.js',
    './src/keyboard.js',
    './src/roms/apple2/rom.js',
    './src/roms/apple2plus/rom.js',
    './src/chars/apple2-char.js',
    './src/chars/apple2e-char.js',
    './src/sounds/key-tac.mp3',
    './src/sounds/disk-boot.mp3',
    './src/sounds/disk-step.mp3',
    './src/sounds/disk-motor.mp3',
    './src/savestate.js',
    './src/savemodal.js',
    './submodules/cpu6502/cpu.js',
    './submodules/apple2shader/screenEmu.js',
    './textures/Shadow%20Mask%20Aperture.png',
    './textures/Shadow%20Mask%20LCD.png',
    './textures/Shadow%20Mask%20Bayer.png',
    './textures/Shadow%20Mask%20Triad.png',
    './textures/Shadow%20Mask%20Inline.png'
];

self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(FILES);
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    if (e.request.url.endsWith('.dsk')) {
        return;
    }

    e.respondWith(
        caches.match(e.request).then((cached) => {
            if (cached) return cached;
            return fetch(e.request).then((res) => {
                if (res.ok && e.request.method === 'GET') {
                    const clone = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
                }
                return res;
            });
        }).catch(() => {
            if (e.request.mode === 'navigate') {
                return caches.match('./index.html');
            }
        })
    );
});

self.addEventListener('message', (e) => {
    if (e.data === 'SKIP_WAITING') self.skipWaiting();
});
