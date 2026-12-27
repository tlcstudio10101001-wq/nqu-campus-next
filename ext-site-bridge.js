/**
 * NQU E-Campus NEXT — 官網 × Chrome 擴充功能智慧橋接腳本
 *
 * 當使用者在電腦桌機（>= 880px）造訪專案官網或網頁版入口且已安裝本擴充功能時：
 * 1. 造訪官網 index.html：自動將入口按鈕升級為「開啟本機直連電腦工作台」，點擊直接啟動 ext-app.html（零代理、全幅寬螢幕）
 * 2. 直接造訪 liff.html（未帶 ?web=1）：自動無縫切換至本機直連版 ext-app.html，避免桌機誤落手機頁或走外部代理
 */
(() => {
  "use strict";

  const isDesktop = () => window.innerWidth >= 880;
  const path = (window.location.pathname || "").toLowerCase();
  const search = window.location.search || "";

  function openExtApp(replaceCurrent) {
    try {
      chrome.runtime.sendMessage({
        type: "OPEN_NEXT_APP",
        replaceCurrent: Boolean(replaceCurrent),
      });
    } catch {
      /* ignore */
    }
  }

  /* 情況 A：電腦版使用者已安裝擴充功能，直接開到 liff.html 時自動切入本機直連桌面工作台 */
  if (path.endsWith("/liff.html") && isDesktop() && !search.includes("web=1")) {
    chrome.storage.local.get({ enabled: true, autoRedirectNext: true }, (prefs) => {
      if (prefs.enabled && prefs.autoRedirectNext) {
        openExtApp(true);
      }
    });
    return;
  }

  /* 情況 B：在專案官網首頁（index.html 或目錄根路徑），偵測已安裝擴充後智慧升級桌機按鈕 */
  if (isDesktop() && (path.endsWith("/") || path.endsWith("/index.html") || path.endsWith("/nqu-campus-next"))) {
    const wireBtn = (selector, labelText) => {
      const el = document.querySelector(selector);
      if (!el) return;
      el.textContent = labelText;
      el.setAttribute("data-ext-upgraded", "1");
      el.addEventListener("click", (e) => {
        if (!isDesktop()) return;
        e.preventDefault();
        openExtApp(false);
      });
    };

    wireBtn(".ios-nav-cta", "🖥️ 開啟電腦工作台 →");
    wireBtn(".platform-btn-primary", "🖥️ 已安裝擴充版 · 開啟本機直連桌面工作台 →");
    wireBtn(".platform-btn-secondary", "✨ 直接開啟 Chrome 獨立工作台 →");
  }
})();
