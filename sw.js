/*
 * 飕飕丨个人导航 · Service Worker
 * 策略：网络优先。联网时请求原样走 GitHub Pages，行为与未装 SW 完全一致；
 * 仅当断网 / 请求失败时回退到缓存，保证离线也能打开导航页与 Angus 工具集。
 * 资源有变更时请同时更新 VERSION。
 */
'use strict';

const VERSION = 'sousou-pwa-20270102c';
const CACHE = VERSION;

const PRECACHE = [
  './',
  './index.html',
  './tool.html',
  './office.html',
  './manifest.webmanifest',
  './css/font-awesome.min.css',
  './css/m_dh.style.css',
  './css/office-tool.css',
  './css/semantic.min.css',
  './css/tool-theme.css',
  './css/tool-tw.css',
  './css/tool.css',
  './js/checkIE.js',
  './js/checkOs.js',
  './js/search.js',
  './js/superplaceholder.js',
  './js/theme-boot.js',
  './js/theme.js',
  './js/tool-theme.js',
  './js/toolset.js',
  './img/apple-touch-icon.png',
  './img/app-icon.svg',
  './img/brand-mark.svg',
  './img/cc-by-nc-sa.svg',
  './img/favicon-32.png',
  './img/icon-bg6.webp',
  './img/icon-left-font-monochrome-black.png',
  './img/og-cover.jpg',
  './img/wallpaper-1.svg',
  './img/wallpaper-2.svg',
  './img/wallpaper-3.svg',
  './img/zhijianhuajianghu4.png',
  './img/pwa-192.png',
  './img/pwa-512.png',
  './img/pwa-maskable-512.png',
  './fonts/fontawesome-webfont.ttf',
  './fonts/fontawesome-webfont.woff',
  './fonts/fontawesome-webfont.woff2',
  './tool/NTC热敏电阻计算器.html',
  './tool/发热片温升计算工具.html',
  './tool/图片压缩转换工具.html',
  './tool/文字加密工具.html',
  './tool/文本对比工具.html',
  './tool/电池续航计算工具.html',
  './tool/电源IC电压计算工具.html',
  './tool/鼠绘板.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // 站外请求交给浏览器自身处理
  if (url.pathname.endsWith('/sw.js')) return; // 不拦截 SW 自身脚本，避免更新被缓存套住
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const url = new URL(request.url);
  // 统一按「源 + 路径」存缓存，避免不同 ?v= 版本各存一份
  const cacheKey = new Request(url.origin + url.pathname);

  try {
    const response = await fetch(request);
    // 只缓存正常的 200 响应；404、206、重定向等原样透传给页面
    if (response && response.status === 200 && response.type === 'basic') {
      const copy = response.clone();
      caches
        .open(CACHE)
        .then((cache) => cache.put(cacheKey, copy))
        .catch(() => {});
    }
    return response;
  } catch (err) {
    // 仅在网络失败（离线）时使用缓存
    const cache = await caches.open(CACHE);
    let cached = await cache.match(request, { ignoreSearch: true });
    if (!cached && request.mode === 'navigate') {
      cached = await cache.match('./index.html');
    }
    if (cached) return cached;
    return new Response('当前处于离线状态，该资源尚未缓存。', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
