"use strict";

const NQU_ORIGIN = "https://select.nqu.edu.tw";
const NQU_REFERER = "https://select.nqu.edu.tw/kmkuas/index_main.html";
const COOKIE_STORAGE_KEY = "nqu_ext_cookie_jar_v1";
const DNR_COOKIE_RULE_ID = 9001;
const DNR_BASE_HEADER_RULE_ID = 9002;

const EXT_INITIATOR = `chrome-extension://${chrome.runtime.id}`;
let ruleSyncChain = Promise.resolve();

async function loadCookieJar() {
  try {
    const res = await chrome.storage.session.get(COOKIE_STORAGE_KEY);
    const obj = res && res[COOKIE_STORAGE_KEY];
    return obj && typeof obj === "object" ? { ...obj } : {};
  } catch {
    return {};
  }
}

async function saveCookieJar(jar) {
  try {
    await chrome.storage.session.set({ [COOKIE_STORAGE_KEY]: jar });
  } catch {
    /* ignore */
  }
}

function formatCookieHeader(jar) {
  return Object.entries(jar)
    .filter(([k, v]) => k && v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function ensureBaseHeaderRule() {
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [DNR_BASE_HEADER_RULE_ID],
      addRules: [
        {
          id: DNR_BASE_HEADER_RULE_ID,
          priority: 1,
          action: {
            type: "modifyHeaders",
            requestHeaders: [
              { header: "Origin", operation: "set", value: NQU_ORIGIN },
              { header: "Referer", operation: "set", value: NQU_REFERER },
            ],
          },
          condition: {
            urlFilter: "||select.nqu.edu.tw/",
            initiatorDomains: [chrome.runtime.id],
            resourceTypes: ["xmlhttprequest", "other"],
          },
        },
      ],
    });
  } catch (err) {
    console.warn("[NQU NEXT] ensureBaseHeaderRule failed:", err);
  }
}

async function applyCookieRuleFromJar(jar) {
  const cookieHeader = formatCookieHeader(jar);
  if (!cookieHeader) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [DNR_COOKIE_RULE_ID],
    });
    return;
  }

  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [DNR_COOKIE_RULE_ID],
    addRules: [
      {
        id: DNR_COOKIE_RULE_ID,
        priority: 10,
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            { header: "Cookie", operation: "set", value: cookieHeader },
            { header: "Origin", operation: "set", value: NQU_ORIGIN },
            { header: "Referer", operation: "set", value: NQU_REFERER },
          ],
        },
        condition: {
          urlFilter: "||select.nqu.edu.tw/",
          initiatorDomains: [chrome.runtime.id],
          resourceTypes: ["xmlhttprequest", "other"],
        },
      },
    ],
  });
}

function enqueueSync(fn) {
  ruleSyncChain = ruleSyncChain.then(fn, fn);
  return ruleSyncChain;
}

/* 攔截本擴充功能向 select.nqu.edu.tw 發出請求所收到的所有 Set-Cookie（含 JSESSIONID 與 NetScaler 負載平衡 Cookie） */
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (!details || details.initiator !== EXT_INITIATOR) return;
    const setCookies = (details.responseHeaders || []).filter(
      (h) => h && h.name && h.name.toLowerCase() === "set-cookie" && h.value
    );
    if (!setCookies.length) return;

    enqueueSync(async () => {
      const jar = await loadCookieJar();
      let changed = false;
      const isAuthEndpoint = /perchk\.jsp|index_main|chk_img|validate|captcha/i.test(details.url || "");
      for (const h of setCookies) {
        const pair = String(h.value).split(";")[0].trim();
        const eqIdx = pair.indexOf("=");
        if (eqIdx <= 0) continue;
        const name = pair.slice(0, eqIdx).trim();
        const val = pair.slice(eqIdx + 1).trim();
        if (!name) continue;
        if (val === "" || /max-age=0|expires=thu, 01 jan 1970/i.test(h.value)) {
          if (name in jar && isAuthEndpoint) {
            delete jar[name];
            changed = true;
          }
        } else if (jar[name] !== val) {
          /* 登入後的公開查詢頁（如 ag203.jsp）若回傳新 JSESSIONID，絕不可覆寫已登入憑證 */
          if (!isAuthEndpoint && name in jar && /^(?:JSESSIONID|NSC_)/i.test(name)) {
            continue;
          }
          jar[name] = val;
          changed = true;
        }
      }
      if (changed) {
        await saveCookieJar(jar);
        await applyCookieRuleFromJar(jar);
      }
    });
  },
  { urls: ["https://select.nqu.edu.tw/*"] },
  ["responseHeaders", "extraHeaders"]
);

/* 服務啟動與喚醒時自動重建 session 規則，避免 Service Worker 休眠後掉規則 */
enqueueSync(async () => {
  await ensureBaseHeaderRule();
  const jar = await loadCookieJar();
  if (Object.keys(jar).length > 0) {
    await applyCookieRuleFromJar(jar);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "OPEN_NEXT_APP") {
    const appUrl = chrome.runtime.getURL("ext-app.html");
    if (msg.replaceCurrent && sender && sender.tab && typeof sender.tab.id === "number") {
      chrome.tabs.update(sender.tab.id, { url: appUrl });
    } else {
      chrome.tabs.create({ url: appUrl });
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "NQU_RESET_COOKIES") {
    enqueueSync(async () => {
      await ensureBaseHeaderRule();
      await saveCookieJar({});
      await applyCookieRuleFromJar({});
    }).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "NQU_WAIT_COOKIES") {
    /* 等待 onHeadersReceived 與 DNR updateSessionRules 完全落地，確保下一發請求必帶最新 JSESSIONID + NSC_* */
    setTimeout(() => {
      enqueueSync(async () => {
        await ensureBaseHeaderRule();
        const jar = await loadCookieJar();
        await applyCookieRuleFromJar(jar);
        return Object.keys(jar);
      }).then((names) => sendResponse({ ok: true, count: names.length, names }));
    }, 35);
    return true;
  }
});
