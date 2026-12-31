/* NQU E-Campus NEXT — 輕量安全 PWA Service Worker（絕不快取任何帳密、成績或跨站 API） */
"use strict";

const CACHE_NAME = "nqu-next-shell-v5";
const SHELL_ASSETS = [
  "./liff.html",
  "./index.html",
  "./timetable-wallpaper.js",
  "./app.webmanifest",
  "./assets/icon.svg",
  "./assets/icon-192.png",
  "./assets/icon-512.png",
  "./assets/apple-touch-icon.png",
  "./assets/logo-glass.svg",
  "./assets/logo-transparent.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  /* 嚴格放行所有跨站請求（Cloudflare Workers / 學校系統 / LINE SDK），絕不介入或快取個資 */
  if (url.origin !== self.location.origin) return;

  /* 同源靜態殼層採 Network-First：確保每次上線更新都能立即生效，離線時才退回快取 */
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
