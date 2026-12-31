/**
 * NQU E-Campus NEXT — 無狀態 Cloudflare Workers 全站代理引擎
 *
 * 資安與隱私設計原則：
 * 1. 完全無狀態（Stateless）：不接資料庫、不接 KV、不寫入任何學號／密碼／成績 Log。
 * 2. 嚴格上游鎖定（防 SSRF）：僅允許向 https://select.nqu.edu.tw 發出請求。
 * 3. 嚴格來源白名單（CORS）：僅允許專案 GitHub Pages 與本機開發預覽存取。
 * 4. 原封不動保留上游 Cookie（JSESSIONID 與 NetScaler NSC_*），確保驗證碼與登入 Session 穩定。
 */

const NQU_ORIGIN = "https://select.nqu.edu.tw";
const NQU_BASE = `${NQU_ORIGIN}/kmkuas`;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // Session Token 2 小時滑動過期（搭配心跳保活，切出 App 不中斷）
const MAX_JSON_BODY_BYTES = 16 * 1024; // 防止惡意超大封包

// 模擬標準桌機 Chrome，避免金大校務系統對行動版 UA 觸發異常相容分支
const COMMON_UPSTREAM_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7",
};

/* ============================================================================
 * CORS、來源白名單強制驗證與安全標頭
 * ============================================================================ */
function getAllowedOriginsList(env) {
  return (env.ALLOWED_ORIGINS || "https://tlcstudio10101001-wq.github.io")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function isOriginAllowed(origin, env) {
  if (!origin) return false;
  return getAllowedOriginsList(env).includes(origin);
}

function isDevOrigin(request) {
  const origin = request.headers.get("Origin") || "";
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin);
}

function getAllowedOrigin(request, env) {
  const origin = request.headers.get("Origin") || "";
  const list = getAllowedOriginsList(env);
  if (origin && list.includes(origin)) return origin;
  return list[0] || "https://tlcstudio10101001-wq.github.io";
}

function buildSecurityHeaders() {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    Pragma: "no-cache",
  };
}

function buildCorsHeaders(request, env) {
  return {
    "Access-Control-Allow-Origin": getAllowedOrigin(request, env),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-NQU-Session",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...buildSecurityHeaders(),
      ...buildCorsHeaders(request, env),
    },
  });
}

async function readJsonBodySafe(request) {
  const contentLen = Number(request.headers.get("Content-Length") || 0);
  if (contentLen > MAX_JSON_BODY_BYTES) {
    throw new Error("BODY_TOO_LARGE");
  }
  const text = await request.text();
  if (text.length > MAX_JSON_BODY_BYTES) {
    throw new Error("BODY_TOO_LARGE");
  }
  return JSON.parse(text);
}

/* ============================================================================
 * 安全 URL 解析（嚴格鎖定 select.nqu.edu.tw/kmkuas/ 並封鎖高風險修改密碼路徑）
 * ============================================================================ */
const BLOCKED_UPSTREAM_PATH_RE = /changepwd|sys010|logout\.jsp|relogin\.jsp/i;

function resolveSafeNquUrl(rawTarget, baseUrl = `${NQU_BASE}/`) {
  if (!rawTarget) return "";
  const trimmed = String(rawTarget).trim();
  if (!trimmed || /^(?:javascript:|mailto:|about:|#)/i.test(trimmed)) return "";
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.origin !== NQU_ORIGIN) return "";
    if (!resolved.pathname.startsWith("/kmkuas/")) return "";
    if (BLOCKED_UPSTREAM_PATH_RE.test(resolved.pathname)) return "";
    return resolved.toString();
  } catch {
    return "";
  }
}

function safePathOf(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

/* ============================================================================
 * Cookie 白名單淨化 ＋ AES-256-GCM 加密短效 Session Token（來源綁定、防篡改）
 * ============================================================================ */
const ALLOWED_COOKIE_NAME_RE = /^(?:JSESSIONID|NSC_[A-Za-z0-9._-]+)$/;
const SAFE_COOKIE_VAL_RE = /^[A-Za-z0-9._=+\-\/]{1,256}$/;

function extractSetCookies(headers) {
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const raw = headers.get("Set-Cookie");
  return raw ? [raw] : [];
}

function parseCookieHeader(cookieStr) {
  const map = new Map();
  if (!cookieStr) return map;
  cookieStr.split(";").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx <= 0) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (ALLOWED_COOKIE_NAME_RE.test(k) && SAFE_COOKIE_VAL_RE.test(v)) {
      map.set(k, v);
    }
  });
  return map;
}

function mergeCookies(existingCookieHeader, responseHeaders, preserveExisting = false) {
  const jar = parseCookieHeader(existingCookieHeader);
  for (const sc of extractSetCookies(responseHeaders)) {
    const firstPart = sc.split(";")[0] || "";
    const idx = firstPart.indexOf("=");
    if (idx <= 0) continue;
    const name = firstPart.slice(0, idx).trim();
    const value = firstPart.slice(idx + 1).trim();
    if (ALLOWED_COOKIE_NAME_RE.test(name) && SAFE_COOKIE_VAL_RE.test(value)) {
      /* 登入後的下游查詢頁面（如公開的 ag203.jsp）若回傳新的 JSESSIONID，絕不可覆寫已登入憑證 */
      if (preserveExisting && jar.has(name)) continue;
      jar.set(name, value);
    }
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64u) {
  const b64 = String(b64u || "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "===".slice((b64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

let cachedSealKey = null;
let cachedSealRaw = "";

async function getSealCryptoKey(env) {
  const secret = String(env?.SESSION_SEAL_KEY || "").trim();
  if (!secret) return null;
  if (cachedSealKey && cachedSealRaw === secret) return cachedSealKey;
  const keyHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  cachedSealKey = await crypto.subtle.importKey("raw", keyHash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  cachedSealRaw = secret;
  return cachedSealKey;
}

async function sealSessionToken(cookieHeader, request, env) {
  const sanitized = mergeCookies(cookieHeader, new Headers());
  const origin = request.headers.get("Origin") || "";
  const payload = JSON.stringify({
    c: sanitized,
    o: origin,
    exp: Date.now() + SESSION_TTL_MS,
  });

  const key = await getSealCryptoKey(env);
  if (!key) {
    return "v0." + bytesToBase64Url(new TextEncoder().encode(payload));
  }

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(payload)
  );
  return "v1." + bytesToBase64Url(iv) + "." + bytesToBase64Url(new Uint8Array(cipherBuf));
}

async function unsealSessionToken(token, request, env) {
  if (!token || typeof token !== "string") return "";
  const trimmed = token.trim();
  const reqOrigin = request.headers.get("Origin") || "";

  try {
    let payloadStr = "";
    if (trimmed.startsWith("v1.")) {
      const key = await getSealCryptoKey(env);
      if (!key) return "";
      const parts = trimmed.split(".");
      if (parts.length !== 3) return "";
      const iv = base64UrlToBytes(parts[1]);
      const cipher = base64UrlToBytes(parts[2]);
      const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
      payloadStr = new TextDecoder().decode(plainBuf);
    } else if (trimmed.startsWith("v0.") && !env?.SESSION_SEAL_KEY) {
      payloadStr = new TextDecoder().decode(base64UrlToBytes(trimmed.slice(3)));
    } else {
      return "";
    }

    const data = JSON.parse(payloadStr);
    if (!data || typeof data.c !== "string" || typeof data.exp !== "number") return "";
    if (Date.now() > data.exp) return "";
    if (data.o && reqOrigin && data.o !== reqOrigin) return "";
    return mergeCookies(data.c, new Headers());
  } catch {
    return "";
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/* ============================================================================
 * HTML 清洗與巢狀安全元素解析工具（支援巢狀 <span> 與巢狀 <table>）
 * ============================================================================ */
function decodeEntities(str) {
  return (str || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\u00a0/g, " ");
}

function stripTags(html) {
  return decodeEntities(
    (html || "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function splitCellLines(tdHtml) {
  const withNewlines = (tdHtml || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(withNewlines)
    .split("\n")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function getAttr(tagHtml, attrName) {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = (tagHtml || "").match(re);
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : "";
}

/**
 * 巢狀感知 HTML 元素擷取器：正確配對最內層與外層同名標籤（如 <span>、<table>、<div>）
 */
function extractBalancedElements(html, tagName) {
  const results = [];
  const tokenRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, "gi");
  const stack = [];
  let m;
  while ((m = tokenRe.exec(html)) !== null) {
    const isClose = m[1] === "/";
    const isSelfClosing = !isClose && /\/\s*>$/.test(m[0]);
    if (isSelfClosing) continue;
    if (!isClose) {
      stack.push({
        openTag: m[0],
        start: m.index,
        contentStart: m.index + m[0].length,
        depth: stack.length,
      });
    } else if (stack.length > 0) {
      const top = stack.pop();
      results.push({
        openTag: top.openTag,
        innerHtml: html.slice(top.contentStart, m.index),
        fullHtml: html.slice(top.start, m.index + m[0].length),
        start: top.start,
        end: m.index + m[0].length,
        depth: top.depth,
      });
    }
  }
  return results;
}

function isAuthExpiredHtml(html) {
  if (!html) return false;
  if (/alert\(\s*['"]\s*Please\s*Logon\s*['"]\s*\)/i.test(html)) return true;
  if (/請重新登入|登入逾時|連線逾時|尚未登入/.test(html) && !/<table[\s\S]*<td/i.test(html)) return true;
  if (
    /top\.location(?:\.href)?\s*=\s*['"][^'"]*index(?:_main|_sky)?\.html['"]/i.test(html) &&
    !/of_display\s*\(\s*['"][A-Z0-9]+['"]\s*\)/i.test(html) &&
    !/<table[\s\S]*科目名稱|選課代碼/i.test(html)
  ) {
    return true;
  }
  return false;
}

/* ============================================================================
 * 1. 全站左側功能選單解析（支援 obout_treeview 巢狀 <span>、完整掃描不遺漏、過濾無用項目）
 * ============================================================================ */
function isHiddenMenuItem(label, code = "") {
  return /校內住[宿舍]申請|校內宿舍申請|宿舍申請|住宿申請/.test(label || "") || /^BK211$/i.test(code || "");
}

function extractOfDisplayItems(fragment, baseUrl = `${NQU_BASE}/perchk.jsp`) {
  const items = [];
  const seen = new Set();
  const tagRe = /<(div|a|td|tr|span|li)\b([^>]*\bof_display\s*\(\s*['"]([^'"]+)['"][^>]*?)>/gi;
  let m;
  while ((m = tagRe.exec(fragment)) !== null) {
    const tagName = m[1].toLowerCase();
    const code = m[3].trim();
    if (!code || seen.has(code)) continue;

    // 向下尋找對應的結尾標籤（容許內部巢狀標籤）
    const rest = fragment.slice(m.index + m[0].length, m.index + m[0].length + 600);
    const closeRe = new RegExp(`</${tagName}\\s*>`, "i");
    const closeMatch = rest.match(closeRe);
    const rawLabel = closeMatch ? rest.slice(0, closeMatch.index) : rest.slice(0, 120);
    const label = stripTags(rawLabel);
    if (label && !isHiddenMenuItem(label, code)) {
      seen.add(code);
      items.push({ code, label });
    }
  }

  // 也掃描直接以 <a href="...jsp..."> 連結的選單項目（避免部分功能沒走 of_display 而漏抓）
  const linkRe = /<a\b([^>]*href\s*=\s*["']([^"']*\.jsp[^"']*)["'][^>]*)>([\s\S]*?)<\/a>/gi;
  let lm;
  while ((lm = linkRe.exec(fragment)) !== null) {
    const rawHref = lm[2].trim();
    if (/logout|relogin|index|changepwd|ag322|automan/i.test(rawHref)) continue;
    const resolved = resolveSafeNquUrl(rawHref, baseUrl);
    if (!resolved) continue;
    const label = stripTags(lm[3]);
    const codeMatch = rawHref.match(/([a-z]{2}\d{3})/i);
    const code = codeMatch ? codeMatch[1].toUpperCase() : safePathOf(resolved).replace(/^.*\//, "");
    if (!label || !code || seen.has(code) || isHiddenMenuItem(label, code)) continue;
    seen.add(code);
    items.push({ code, label, directAction: resolved });
  }

  return items;
}

function parseMenuHtml(html, baseUrl = `${NQU_BASE}/perchk.jsp`) {
  const spans = extractBalancedElements(html, "span");
  const titleMap = new Map();

  for (const sp of spans) {
    const id = getAttr(sp.openTag, "id");
    if (/^sspan/i.test(id)) {
      const title = stripTags(sp.innerHtml);
      if (title) titleMap.set(id.toLowerCase(), title);
    }
  }

  // 由內而外排序 sblock（讓子分類保留自己的精確標題），同層依出現順序排列
  const sblocks = spans
    .filter((sp) => /^sblock/i.test(getAttr(sp.openTag, "id")))
    .sort((a, b) => b.depth - a.depth || a.start - b.start);

  const rawGroups = [];
  const usedCodes = new Set();

  for (const sb of sblocks) {
    const id = getAttr(sb.openTag, "id");
    const groupTitle = titleMap.get(id.replace(/^sblock/i, "sspan").toLowerCase()) || "校務功能";
    const rawItems = extractOfDisplayItems(sb.innerHtml, baseUrl);
    const items = rawItems.filter((it) => {
      if (usedCodes.has(it.code) || isHiddenMenuItem(it.label)) return false;
      usedCodes.add(it.code);
      return true;
    });
    if (items.length > 0) {
      rawGroups.push({ start: sb.start, title: groupTitle, items });
    }
  }

  rawGroups.sort((a, b) => a.start - b.start);
  const groups = rawGroups.map(({ title, items }) => ({ title, items }));

  // 無論 sblock 有沒有抓到，永遠補掃全頁剩餘的 of_display / jsp 連結，絕不遺漏任何功能
  const extraItems = extractOfDisplayItems(html, baseUrl).filter((it) => {
    if (usedCodes.has(it.code) || isHiddenMenuItem(it.label)) return false;
    usedCodes.add(it.code);
    return true;
  });
  if (extraItems.length > 0) {
    groups.push({ title: groups.length > 0 ? "其他校務功能" : "校務功能選單", items: extraItems });
  }

  // 統一去重並依功能性質智慧分組，避免 40+ 項目全堆在「其他校務功能」
  const allItemsMap = new Map();
  const pushUnique = (it) => {
    const key = String(it.code || "").toUpperCase();
    if (!key || isHiddenMenuItem(it.label, key)) return;
    if (!allItemsMap.has(key)) {
      allItemsMap.set(key, { ...it, code: key });
    }
  };
  groups.forEach((g) => (g.items || []).forEach(pushUnique));
  [
    { code: "AG302", label: "教室課表查詢", directAction: `${NQU_BASE}/ag_pro/ag302.jsp` },
    { code: "AG304", label: "班級課表查詢", directAction: `${NQU_BASE}/ag_pro/ag304.jsp` },
    { code: "AG203", label: "課程資料／年級課表查詢", directAction: `${NQU_BASE}/ag_pro/ag203.jsp` },
  ].forEach(pushUnique);

  const buckets = [
    { title: "課表與課程查詢", items: [] },
    { title: "成績、預警與畢業學分", items: [] },
    { title: "缺曠、獎懲與個人學籍", items: [] },
    { title: "選課與各類申請作業", items: [] },
  ];

  for (const it of allItemsMap.values()) {
    const c = it.code;
    const l = it.label || "";
    if (/^(AG222|AG302|AG304|AG203|AG300|AG204|AG103|0A003)$/.test(c) || /課表|課程資料|課程規劃|選課結果|選課資料/.test(l)) {
      buckets[0].items.push(it);
    } else if (/^(AG008|AG102|AG009|AK380|AG391|AG202|AG952|AG954|AG956|CHO_004)$/.test(c) || /成績|預警|畢業|學分|學程|抵免/.test(l)) {
      buckets[1].items.push(it);
    } else if (/^(AK002|AK010|BK001|AK012|AK013|AK214|CG003|AG950)$/.test(c) || /缺曠|獎懲|基本資料|離校|兵役|助學金資格|郵件|教師回覆/.test(l)) {
      buckets[2].items.push(it);
    } else {
      buckets[3].items.push(it);
    }
  }
  const cleanGroups = buckets.filter((b) => b.items.length > 0);

  // 解析選單送出表單（thisform）的 action（預設正確指向 fnc.jsp）
  let formAction = `${NQU_BASE}/fnc.jsp`;
  const hiddenFields = {};
  const formMatch =
    html.match(/<form[^>]*name=["']?thisform["']?[^>]*>([\s\S]*?)<\/form>/i) ||
    html.match(/<form[^>]*>([\s\S]*?)<\/form>/i);

  if (formMatch) {
    const openTag = formMatch[0].match(/<form[^>]*>/i)?.[0] || "";
    const rawAction = getAttr(openTag, "action");
    const resolved = resolveSafeNquUrl(rawAction || "fnc.jsp", baseUrl);
    if (resolved) formAction = resolved;

    const inputRe = /<input[^>]*>/gi;
    let inp;
    while ((inp = inputRe.exec(formMatch[1])) !== null) {
      const type = (getAttr(inp[0], "type") || "text").toLowerCase();
      const name = getAttr(inp[0], "name");
      const val = getAttr(inp[0], "value");
      if (type === "hidden" && name && name !== "fncid") {
        hiddenFields[name] = val;
      }
    }
  }

  const jsActionMatch = html.match(/function\s+of_display[\s\S]{0,600}?action\s*=\s*['"]([^'"]+)['"]/i);
  if (jsActionMatch) {
    const resolved = resolveSafeNquUrl(jsActionMatch[1], baseUrl);
    if (resolved) formAction = resolved;
  }

  return { groups: cleanGroups, formAction, hiddenFields };
}

/* ============================================================================
 * 2. 表單、框架與學期選單解析（支援單選 yms 與雙選 arg01/arg02）
 * ============================================================================ */
function extractFrames(html, baseUrl) {
  const frames = [];
  const re = /<(?:i?frame)\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const src = getAttr(m[0], "src");
    const name = getAttr(m[0], "name") || getAttr(m[0], "id") || "";
    const resolved = resolveSafeNquUrl(src, baseUrl);
    if (resolved) {
      frames.push({ name, url: resolved, path: safePathOf(resolved) });
    }
  }
  return frames;
}

function extractJsRedirectUrl(html, baseUrl) {
  const patterns = [
    /(?:window\.|document\.|self\.)?location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/i,
    /location\.replace\(\s*['"]([^'"]+)['"]\s*\)/i,
    /<meta[^>]*http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"'\s>]+)/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (!m || !m[1]) continue;
    const raw = m[1].trim();
    if (/index(?:_main|_sky)?\.html|logout\.jsp/i.test(raw)) continue;
    const resolved = resolveSafeNquUrl(raw, baseUrl);
    if (resolved) return resolved;
  }
  return "";
}

function inferFieldLabel(body, matchIndex, name) {
  const labelMap = {
    yms: "學年學期",
    yms_yms: "學年學期",
    arg01: "學年度",
    arg02: "學期",
    yms_year: "學年度",
    yms_sms: "學期",
    dgr_id: "學制",
    unt_id: "科系",
    dpt_id: "系所",
    sec_id: "組別",
    clyear: "年級",
    grade: "年級",
    cls_id: "班級／類別",
    room_id: "教室",
    bld_id: "大樓",
    sub_id: "科目代碼",
    sub_name: "科目名稱",
    crs_name: "課程名稱",
    teacher: "授課教師",
    emp_name: "授課教師",
    kind: "類別",
  };
  const before = body.slice(Math.max(0, matchIndex - 90), matchIndex);
  const cleanBefore = stripTags(before).replace(/^.*[\s|｜]/, "").trim();
  const labelMatch = cleanBefore.match(/([\u4e00-\u9fffA-Za-z0-9／/（）()]{2,12})\s*[：:]\s*$/);
  if (labelMatch) return labelMatch[1].replace(/\s+/g, "");
  return labelMap[(name || "").toLowerCase()] || name;
}

function parseAllForms(html, pageUrl) {
  const forms = [];
  const formRe = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let fm;
  while ((fm = formRe.exec(html)) !== null) {
    const openTag = `<form${fm[1]}>`;
    const body = fm[2];
    const formName = getAttr(openTag, "name") || getAttr(openTag, "id") || "";
    const rawAction = getAttr(openTag, "action");
    let action = resolveSafeNquUrl(rawAction || "", pageUrl);
    const method = (getAttr(openTag, "method") || "POST").toUpperCase();

    const fields = [];
    const hidden = {};
    const submitButtons = [];

    // <select>（同時相容省略 </option> 結尾標籤的舊式 HTML）
    const selectRe = /<select\b([^>]*)>([\s\S]*?)<\/select>/gi;
    let sm;
    while ((sm = selectRe.exec(body)) !== null) {
      const name = getAttr(sm[1], "name") || getAttr(sm[1], "id");
      if (!name) continue;
      const options = [];
      const optRe = /<option\b([^>]*)>([\s\S]*?)(?=<option\b|<\/option>|<\/select>|$)/gi;
      let om;
      while ((om = optRe.exec(sm[2])) !== null) {
        const val = getAttr(om[1], "value") || stripTags(om[2]);
        const label = stripTags(om[2]);
        if (!label && !val) continue;
        options.push({ value: val, label: label || val, selected: /\bselected\b/i.test(om[1]) });
      }
      if (options.length > 0) {
        const sel = options.find((o) => o.selected) || options.find((o) => o.value) || options[0];
        fields.push({
          type: "select",
          name,
          label: inferFieldLabel(body, sm.index, name),
          value: sel.value,
          hasOnChange: /\bonchange\s*=/i.test(sm[1]),
          options,
        });
      }
    }

    // <input>
    const inputRe = /<input\b[^>]*>/gi;
    let im;
    while ((im = inputRe.exec(body)) !== null) {
      const type = (getAttr(im[0], "type") || "text").toLowerCase();
      const name = getAttr(im[0], "name") || getAttr(im[0], "id");
      const value = getAttr(im[0], "value");
      const onclick = getAttr(im[0], "onclick");
      if (type === "hidden") {
        if (name) hidden[name] = value;
      } else if (type === "submit" || type === "button" || type === "image") {
        submitButtons.push({ type, name, value, onclick });
      } else if (type === "radio" || type === "checkbox") {
        if (name && /\bchecked\b/i.test(im[0])) hidden[name] = value || "on";
      } else if (type === "text" || type === "search" || type === "number") {
        if (name) fields.push({ type: "text", name, label: inferFieldLabel(body, im.index, name), value });
      }
    }

    // <button>
    const btnRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi;
    let bm;
    while ((bm = btnRe.exec(body)) !== null) {
      submitButtons.push({
        type: (getAttr(bm[1], "type") || "submit").toLowerCase(),
        name: getAttr(bm[1], "name"),
        value: getAttr(bm[1], "value") || stripTags(bm[2]),
        onclick: getAttr(bm[1], "onclick"),
      });
    }

    // 若 <form action=""> 為空，從同頁 JS 內找 action = "..."（如 ag008.jsp / ag222.jsp）
    if (!action) {
      const jsActRe = /\.action\s*=\s*['"]([^'"]+\.jsp[^'"]*)['"]/gi;
      let am;
      while ((am = jsActRe.exec(html)) !== null) {
        if (/logout|index|relogin|changepwd/i.test(am[1])) continue;
        const candidate = resolveSafeNquUrl(am[1], pageUrl);
        if (candidate) {
          action = candidate;
          break;
        }
      }
    }
    if (!action) action = pageUrl;

    forms.push({ name: formName, action, method, fields, hidden, submitButtons });
  }
  return forms;
}

function extractTermOptions(forms, html) {
  // 1. 優先找 yms 單一選單（或選項含「學年」的 select）
  for (const form of forms) {
    const ymsField =
      form.fields.find((f) => f.type === "select" && /yms/i.test(f.name)) ||
      form.fields.find(
        (f) => f.type === "select" && (f.options || []).some((o) => /學年|學期|^\d{3}[,#-]\d$/.test(o.label + " " + o.value))
      );
    if (ymsField && ymsField.options.length > 0) {
      return ymsField.options;
    }

    // 2. 若為雙下拉選單（arg01=學年度, arg02=學期），自動組合學期選項
    const yearField = form.fields.find((f) => f.type === "select" && /arg01|year|yms_y/i.test(f.name));
    const smsField = form.fields.find((f) => f.type === "select" && /arg02|sms|sem|yms_s/i.test(f.name));
    if (yearField && smsField) {
      const combined = [];
      const curY = yearField.value;
      const curS = smsField.value;
      for (const y of yearField.options.slice(0, 6)) {
        for (const s of smsField.options.slice(0, 3)) {
          if (!y.value || !s.value) continue;
          combined.push({
            value: `${y.value},${s.value}`,
            label: `${y.label.replace(/學年度?$/, "")}學年度第${s.label.replace(/^第|學期$/g, "")}學期`,
            selected: y.value === curY && s.value === curS,
          });
        }
      }
      if (combined.length > 0) return combined;
    }
  }

  // 3. 退而從裸 HTML 抓 <select name="yms">
  const selectMatch = html.match(/<select[^>]*name=["']?yms["']?[^>]*>([\s\S]*?)<\/select>/i);
  if (!selectMatch) return [];
  const options = [];
  const optRegex = /<option([^>]*)>([\s\S]*?)<\/option>/gi;
  let m;
  while ((m = optRegex.exec(selectMatch[1])) !== null) {
    const val = getAttr(m[1], "value");
    const label = stripTags(m[2]);
    if (!val || !label) continue;
    options.push({ value: val, label, selected: /\bselected\b/i.test(m[1]) });
  }
  return options;
}

function splitYmsPair(val) {
  const m = String(val || "").trim().match(/^(\d{2,3})\s*[,#\-_]\s*(\d+)$/);
  return m ? [m[1], m[2]] : null;
}

function buildAutoSubmitParams(form, requestedYms) {
  const params = { ...(form.hidden || {}) };
  const reqPair = splitYmsPair(requestedYms);
  let selectedYmsVal = "";

  for (const field of form.fields || []) {
    if (field.type === "select") {
      let chosen = field.value;
      if (requestedYms) {
        const exact = field.options.find((o) => o.value === requestedYms);
        if (exact) {
          chosen = exact.value;
        } else if (reqPair) {
          if (/arg01|year|yms_y/i.test(field.name)) {
            const matchY = field.options.find((o) => o.value === reqPair[0]);
            if (matchY) chosen = matchY.value;
          } else if (/arg02|sms|sem|yms_s/i.test(field.name)) {
            const matchS = field.options.find((o) => o.value === reqPair[1]);
            if (matchS) chosen = matchS.value;
          } else {
            const matchCombo = field.options.find((o) => {
              const p = splitYmsPair(o.value);
              return p && p[0] === reqPair[0] && p[1] === reqPair[1];
            });
            if (matchCombo) chosen = matchCombo.value;
          }
        }
      }
      params[field.name] = chosen;
      if (/yms/i.test(field.name) || splitYmsPair(chosen)) {
        selectedYmsVal = chosen;
      }
    } else if (field.type === "text") {
      params[field.name] = field.value || "";
    }
  }

  // 若選了複合值（如 yms=114,1 或 yms_yms=115#1），同時補齊 arg01/arg02 與 yms_year/yms_sms
  const activePair = splitYmsPair(selectedYmsVal || requestedYms);
  if (activePair) {
    if ("arg01" in params || /ag008|ag222/i.test(form.action)) params.arg01 = activePair[0];
    if ("arg02" in params || /ag008|ag222/i.test(form.action)) params.arg02 = activePair[1];
    if ("yms_year" in params || "yms_yms" in params) params.yms_year = activePair[0];
    if ("yms_sms" in params || "yms_yms" in params) params.yms_sms = activePair[1];
  }
  if ("reading" in params && !params.reading) {
    params.reading = "reading";
  }

  // 若 submit 按鈕本身帶 name（例如 btn="確定"），保留第一個非重置按鈕
  const namedSubmit = (form.submitButtons || []).find(
    (b) => b.name && b.type === "submit" && !/reset|清除|取消/i.test(b.value + b.name)
  );
  if (namedSubmit) {
    params[namedSubmit.name] = namedSubmit.value || "確定";
  }

  return params;
}

/* ============================================================================
 * 3. 專屬解析：學期成績 (ag008.jsp) 與 個人課表 (ag222.jsp) — 巢狀 <table> 安全
 * ============================================================================ */
function extractTablesInnermostFirst(html) {
  return extractBalancedElements(html, "table")
    .map((t) => ({ ...t, text: stripTags(t.fullHtml) }))
    .sort((a, b) => a.fullHtml.length - b.fullHtml.length);
}

function isGradesDataHtml(html) {
  const tables = extractTablesInnermostFirst(html);
  return tables.some(
    (t) =>
      t.text.includes("科目名稱") &&
      (t.text.includes("學期成績") || t.text.includes("成績") || t.text.includes("學分數"))
  );
}

function isTimetableDataHtml(html) {
  const tables = extractTablesInnermostFirst(html);
  return tables.some((t) => t.text.includes("選課代碼") && t.text.includes("科目名稱"));
}

function parseGradesHtml(html, externalTerms = []) {
  const tables = extractTablesInnermostFirst(html);
  const dataTableObj =
    tables.find(
      (t) =>
        t.text.includes("科目名稱") &&
        (t.text.includes("學期成績") || t.text.includes("成績") || t.text.includes("學分數"))
    ) ||
    tables.find((t) => t.text.includes("科目名稱")) ||
    null;

  const dataTable = dataTableObj ? dataTableObj.fullHtml : "";
  const fullText = stripTags(html);

  const termRegexMatch = fullText.match(/(\d{2,3}\s*學年度\s*第\s*\d\s*學期[^。]*?成績?|\d{2,3}\s*學年度\s*第\s*\d\s*學期)/);
  const boldMatch = html.match(/<b[^>]*>([\s\S]*?)<\/b>/i);
  const term = (termRegexMatch && termRegexMatch[1].trim()) || (boldMatch ? stripTags(boldMatch[1]) : "") || "學期成績明細";

  const captionMatch = dataTable.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i);
  const studentInfo = captionMatch
    ? stripTags(captionMatch[1]).replace(/\[\s*\*\s*\]\s*表示未傳送成績。?/g, "").trim()
    : "";

  const trList = dataTable.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  let colMap = { code: 0, name: 1, credits: 2, hours: 3, type: 4, score: 5 };
  const courses = [];

  trList.forEach((trHtml, idx) => {
    if (/<table/i.test(trHtml)) return;
    const cellMatches = trHtml.match(/<(?:td|th)[\s\S]*?<\/(?:td|th)>/gi) || [];
    const cells = cellMatches.map((c) => stripTags(c));
    if (cells.length < 4) return;

    // 偵測表頭列並動態對齊欄位索引（嚴格排除「學分數」誤判為「成績」）
    if (idx === 0 || (cells.some((c) => c.includes("科目名稱")) && cells.some((c) => c.includes("成績") || c.includes("學分")))) {
      const findIdx = (re, fallback) => {
        const i = cells.findIndex((c) => re.test(c));
        return i >= 0 ? i : fallback;
      };
      const findScoreIdx = () => {
        let i = cells.findIndex((c) => /學期成績/.test(c));
        if (i >= 0) return i;
        i = cells.findIndex((c) => /總成績|成績/.test(c) && !/學分/.test(c));
        if (i >= 0) return i;
        i = cells.findIndex((c) => /分數/.test(c) && !/學分/.test(c));
        if (i >= 0) return i;
        return Math.min(5, cells.length - 1);
      };
      colMap = {
        code: findIdx(/代碼|課號|編號/, 0),
        name: findIdx(/科目名稱|課程名稱/, 1),
        credits: findIdx(/學分/, 2),
        hours: findIdx(/時數/, 3),
        type: findIdx(/必選修|類別|修別/, 4),
        score: findScoreIdx(),
      };
      return;
    }

    const name = cells[colMap.name] || "";
    if (!name || /^(總計|合計|實得學分|操行|學期平均|備註|名次)/.test(name)) return;

    const code = cells[colMap.code] || "";
    const credits = parseFloat(cells[colMap.credits]) || 0;
    const hours = parseFloat(cells[colMap.hours]) || 0;
    const type = (cells[colMap.type] || "").replace(/[【】]/g, "");
    const scoreRaw = cells[colMap.score] !== undefined ? cells[colMap.score] : "";
    const isPending = scoreRaw === "*" || scoreRaw === "" || scoreRaw === "--" || /未送出|未登錄/.test(scoreRaw);
    const scoreNum = isPending ? null : parseFloat(scoreRaw);

    courses.push({
      code,
      name,
      credits,
      hours,
      type,
      scoreRaw,
      scoreNum: Number.isFinite(scoreNum) ? scoreNum : null,
      isPending,
    });
  });

  const localTerms = extractTermOptions(parseAllForms(html, `${NQU_BASE}/ag_pro/ag008.jsp`), html);
  const terms = externalTerms.length > 0 ? externalTerms : localTerms;

  return { term, studentInfo, terms, courses };
}

function parseTimetableHtml(html, externalTerms = []) {
  const tables = extractTablesInnermostFirst(html);
  const listTableObj = tables.find((t) => t.text.includes("選課代碼") && t.text.includes("科目名稱")) || null;
  const matrixTableObj =
    tables.find(
      (t) =>
        t !== listTableObj &&
        (t.text.includes("Monday") ||
          t.text.includes("星期一") ||
          t.text.includes("第1節") ||
          t.text.includes("第 1 節"))
    ) || null;

  const listTable = listTableObj ? listTableObj.fullHtml : "";
  const matrixTable = matrixTableObj ? matrixTableObj.fullHtml : "";

  const courseList = [];
  const listTrs = listTable.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  listTrs.forEach((trHtml, idx) => {
    if (idx === 0 || /<table/i.test(trHtml)) return;
    const tdMatches = trHtml.match(/<td[\s\S]*?<\/td>/gi) || [];
    if (tdMatches.length < 8) return;
    const tds = tdMatches.map((td) => stripTags(td));
    if (tds[0] === "選課代碼" || !tds[1]) return;
    courseList.push({
      code: tds[0] || "",
      name: tds[1] || "",
      credits: parseFloat(tds[5]) || 0,
      hours: parseFloat(tds[6]) || 0,
      type: (tds[7] || "").replace(/[【】]/g, ""),
      timeStr: tds[9] || "",
      teacher: tds[10] || "",
      room: tds[11] || "",
    });
  });

  const dayNames = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
  const daySchedule = [[], [], [], [], [], [], []];
  const matrixTrs = matrixTable.match(/<tr[\s\S]*?<\/tr>/gi) || [];

  matrixTrs.forEach((trHtml, idx) => {
    if (idx === 0 || /<table/i.test(trHtml)) return;
    const tdMatches = trHtml.match(/<(?:td|th)[\s\S]*?<\/(?:td|th)>/gi) || [];
    if (tdMatches.length < 8) return;
    const periodLines = splitCellLines(tdMatches[0]);
    if (/節次|時間|Monday|星期一/i.test(periodLines.join(" "))) return;
    const periodLabel = periodLines[0] || `第 ${idx} 節`;
    const timeRange = periodLines[1] && periodLines[1] !== "-" ? periodLines[1] : "";

    for (let d = 0; d < 7; d++) {
      const cellLines = splitCellLines(tdMatches[d + 1]);
      if (cellLines.length > 0) {
        daySchedule[d].push({
          dayIdx: d,
          dayName: dayNames[d],
          periodLabel,
          timeRange,
          name: cellLines[0] || "",
          teacher: cellLines[2] || cellLines[1] || "",
          room: cellLines[3] || "",
        });
      }
    }
  });

  const termMatch = stripTags(html).match(/(\d{2,3}\s*學年度\s*第\s*\d\s*學期)/);
  const term = termMatch ? `${termMatch[1].replace(/\s+/g, "")} 個人課表` : "本學期個人課表";
  const localTerms = extractTermOptions(parseAllForms(html, `${NQU_BASE}/ag_pro/ag222.jsp`), html);
  const terms = externalTerms.length > 0 ? externalTerms : localTerms;

  return { term, terms, courseList, daySchedule };
}

/* ============================================================================
 * 4. 通用資料表解析與完全去個資結構摘要
 * ============================================================================ */
function parseGenericTable(html) {
  const parsed = parseGenericContent(html);
  const primary = parsed.sections.find((s) => s.kind === "table" && s.rows.length > 0);
  if (primary) {
    return { headers: primary.headers, rows: primary.rows };
  }
  const kvSec = parsed.sections.find((s) => s.kind === "kv" && s.keyValues.length > 0);
  if (kvSec) {
    return {
      headers: ["項目", "內容"],
      rows: kvSec.keyValues.map((kv) => [kv.label, kv.value]),
    };
  }
  return { headers: [], rows: [] };
}

/**
 * 強化版通用內容解析：
 * 1. 自動排除內含 <select>/<input> 的查詢條件表單，絕不誤當成資料表
 * 2. 自動辨識 colspan 標題列（如 ag203「查詢課程結果」），精準對齊真正的欄位表頭
 * 3. 自動區分 Key-Value 資訊卡（學籍資料／成績摘要）與多區塊資料表（歷年成績多學期）
 * 4. 提取頁面 alert() 提示訊息（如「查無資料」）
 */
function parseGenericContent(html) {
  const alerts = Array.from(html.matchAll(/alert\(\s*['"]([^'"]{1,80})['"]\s*\)/gi))
    .map((m) => m[1].trim())
    .filter((s) => s && !/Please Logon/i.test(s));

  const tables = extractTablesInnermostFirst(html);
  const sections = [];

  for (const tbl of tables) {
    /* 略過內含表單控制項的篩選條件表格，避免把下拉選單選項當資料列 */
    if (/<select\b|<input\b[^>]*type=["']?(?:submit|button|text|password)/i.test(tbl.fullHtml)) {
      continue;
    }

    const trs = tbl.fullHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    const rawRows = [];
    for (const tr of trs) {
      if (/<table/i.test(tr)) continue;
      const cellMatches = tr.match(/<(?:td|th)[\s\S]*?<\/(?:td|th)>/gi) || [];
      const cells = cellMatches.map((c) => stripTags(c));
      const thFlags = cellMatches.map((c) => /^<th\b/i.test(c));
      const hasColspan = /\bcolspan\s*=\s*["']?([2-9]|\d{2,})/i.test(tr);
      if (cells.some((c) => c.length > 0)) {
        rawRows.push({ cells, thFlags, hasColspan });
      }
    }
    if (rawRows.length === 0) continue;

    /* 抽離最頂端的單欄標題橫幅（例如 ag203.jsp Row 0 = ["查詢課程結果"]） */
    let sectionTitle = "";
    let startIdx = 0;
    while (
      startIdx < rawRows.length - 1 &&
      rawRows[startIdx].cells.filter(Boolean).length === 1 &&
      (rawRows[startIdx].cells.length === 1 || rawRows[startIdx].hasColspan)
    ) {
      const bannerText = rawRows[startIdx].cells.find(Boolean) || "";
      if (bannerText.length <= 60) {
        sectionTitle = sectionTitle ? `${sectionTitle} · ${bannerText}` : bannerText;
      }
      startIdx += 1;
    }

    const bodyRows = rawRows.slice(startIdx).filter((r) => r.cells.length >= 2);
    if (bodyRows.length === 0) continue;

    /* 判斷是否為 Key-Value 資訊表（例如學籍基本資料：2 欄 key/val 或 4 欄 k/v/k/v 且多數奇數欄為 <th> 或短標籤） */
    const allTwoOrFour = bodyRows.every((r) => r.cells.length === 2 || r.cells.length === 4);
    const hasAlternatingTh = bodyRows.some(
      (r) =>
        (r.cells.length === 2 && r.thFlags[0] && !r.thFlags[1]) ||
        (r.cells.length === 4 && r.thFlags[0] && !r.thFlags[1] && r.thFlags[2] && !r.thFlags[3])
    );
    const looksLikeKvPairs =
      allTwoOrFour &&
      bodyRows.length >= 2 &&
      bodyRows.length <= 24 &&
      (hasAlternatingTh ||
        bodyRows.every((r) => {
          const k0 = r.cells[0] || "";
          const k2 = r.cells.length === 4 ? r.cells[2] || "" : "";
          return k0.length > 0 && k0.length <= 12 && (r.cells.length === 2 || k2.length <= 12);
        }) &&
        bodyRows[0].cells.some((c) => /學號|姓名|系所|部別|班級|學分|平均|操行|名次|總計/.test(c)));

    if (looksLikeKvPairs) {
      const keyValues = [];
      for (const r of bodyRows) {
        for (let i = 0; i + 1 < r.cells.length; i += 2) {
          const k = (r.cells[i] || "").replace(/[：:]\s*$/, "").trim();
          const v = (r.cells[i + 1] || "").trim();
          if (k && v) keyValues.push({ label: k, value: v });
        }
      }
      if (keyValues.length > 0) {
        sections.push({ title: sectionTitle || "基本資訊", kind: "kv", headers: [], rows: [], keyValues });
        continue;
      }
    }

    if (bodyRows.length < 2) continue;

    /* 找出主導欄數（modeCols），避開偶發的 colspan 小計列或頁首摘要列 */
    const colFreq = new Map();
    for (const r of bodyRows) {
      const n = r.cells.length;
      colFreq.set(n, (colFreq.get(n) || 0) + 1);
    }
    let modeCols = bodyRows[0].cells.length;
    let bestFreq = 0;
    for (const [cols, freq] of colFreq.entries()) {
      if (freq > bestFreq || (freq === bestFreq && cols > modeCols)) {
        bestFreq = freq;
        modeCols = cols;
      }
    }

    /* 找真正的表頭列：第一個符合主導欄數（或全為 <th>）的列 */
    let headerIdx = bodyRows.findIndex(
      (r) => r.cells.length === modeCols && (r.thFlags.every(Boolean) || !r.hasColspan)
    );
    if (headerIdx < 0) headerIdx = 0;

    /* 若 headerIdx 之前有少量摘要列（例如「學年：115」），納進 sectionTitle */
    if (headerIdx > 0 && !sectionTitle) {
      const preText = bodyRows[0].cells.filter(Boolean).join(" · ");
      if (preText.length <= 60) sectionTitle = preText;
    }

    const headers = bodyRows[headerIdx].cells.map((h, i) => h || `欄位 ${i + 1}`);
    const dataRows = [];
    for (let i = headerIdx + 1; i < bodyRows.length; i++) {
      const cells = bodyRows[i].cells;
      if (cells.length < 2) continue;
      /* 若整列與表頭完全重複（跨頁重複表頭），略過 */
      if (cells.length === headers.length && cells.every((c, idx) => c === headers[idx])) continue;
      dataRows.push(cells);
    }

    if (dataRows.length > 0) {
      sections.push({
        title: sectionTitle || "",
        kind: "table",
        headers,
        rows: dataRows,
        keyValues: [],
      });
    }
  }

  /* 依資訊豐富度排序：保留頁面原順序，最多回傳 16 個區塊避免過大 */
  return {
    sections: sections.slice(0, 16),
    notice: alerts[0] || "",
  };
}

/**
 * 解析三層點選頁（例如 ag304_02.jsp 班級清單 -> ag304_03.jsp、教師清單等）：
 * 當頁面內有一個隱藏欄位表單（如 hidden: arg01, arg02, arg）與可點擊的連結／儲存格時，
 * 自動轉為新版介面可直接點擊的按鈕列表。
 */
function extractDrillLinks(html, forms, pageUrl) {
  const drillForm = (forms || []).find(
    (f) => f.fields.length === 0 && Object.keys(f.hidden || {}).length > 0 && f.action && f.action !== pageUrl
  );
  if (!drillForm) return [];

  /* 推斷點擊後要填入哪個 hidden 欄位（預設找名為 arg / arg03 / cls_id / emp_id，否則找最後一個空值欄位） */
  const hiddenKeys = Object.keys(drillForm.hidden || {});
  let targetField =
    hiddenKeys.find((k) => /^arg$|^arg03$|^cls_id$|^emp_id$|^room_id$/i.test(k)) ||
    hiddenKeys.find((k) => !drillForm.hidden[k]) ||
    hiddenKeys[hiddenKeys.length - 1];

  /* 若頁面 <script> 明確寫了 thisform.<field>.value = param，優先採用 */
  const jsAssign = html.match(/thisform\.([A-Za-z0-9_]+)\.value\s*=\s*[A-Za-z0-9_]+/i);
  if (jsAssign && jsAssign[1] && hiddenKeys.includes(jsAssign[1])) {
    targetField = jsAssign[1];
  }

  const links = [];
  const seen = new Set();

  /* 掃描 <a href="javascript:fn('val')">label</a> 或 <a onclick="fn('val')">label</a> 或 <td onclick="fn('val')">label</td> */
  const clickRe = /<(a|td|span|div)\b([^>]*(?:onclick|href)\s*=\s*["'][^"']*\(\s*['"]([^'"]+)['"][^"']*["'][^>]*)>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = clickRe.exec(html)) !== null) {
    const val = (m[3] || "").trim();
    const label = stripTags(m[4]);
    if (!val || !label || label.length > 48 || seen.has(val + "|" + label)) continue;
    if (/^(查詢|列印|返回|回上頁|登出|關閉)$/.test(label)) continue;
    seen.add(val + "|" + label);
    links.push({
      label,
      action: drillForm.action,
      method: drillForm.method || "POST",
      refererUrl: pageUrl,
      params: { ...drillForm.hidden, [targetField]: val },
    });
  }
  return links.slice(0, 200);
}
/**
 * 嚴格去個資診斷結構（絕不輸出任何學號、姓名、成績、課程值或 Cookie）
 */
function buildHopSummary(hop, step, method, url, status, html, frames, forms) {
  const tables = extractTablesInnermostFirst(html);
  let headerSample = [];
  for (const t of tables) {
    const firstTr = t.fullHtml.match(/<tr[\s\S]*?<\/tr>/i);
    if (!firstTr) continue;
    const cells = (firstTr[0].match(/<(?:td|th)[\s\S]*?<\/(?:td|th)>/gi) || []).map((c) => stripTags(c)).filter(Boolean);
    if (cells.length >= 3) {
      headerSample = cells.slice(0, 8).map((s) => s.slice(0, 16));
      break;
    }
  }

  const alertMatches = Array.from(html.matchAll(/alert\(\s*['"]([^'"]{1,40})['"]\s*\)/gi)).map((m) => m[1]);

  return {
    hop,
    step,
    method,
    path: safePathOf(url),
    status,
    htmlLength: html.length,
    authExpired: isAuthExpiredHtml(html),
    frames: frames.map((f) => ({ name: f.name, path: f.path })),
    forms: forms.map((f) => ({
      name: f.name,
      actionPath: safePathOf(f.action),
      method: f.method,
      fields: f.fields.map((fld) => `${fld.type}:${fld.name}(${fld.options?.length || 0})`),
      hiddenNames: Object.keys(f.hidden || {}),
      buttons: (f.submitButtons || []).map((b) => `${b.type}:${b.name || ""}:${(b.value || "").slice(0, 12)}`),
    })),
    tableCount: tables.length,
    tableHeaderSample: headerSample,
    alerts: alertMatches.slice(0, 2),
  };
}

/* ============================================================================
 * 5. 核心多步流程追蹤引擎（處理 fnc.jsp -> frameset -> 確認頁 -> 學期選單 -> 資料頁）
 * ============================================================================ */
async function sendNquRequest(url, method, params, cookies, referer) {
  const headers = {
    ...COMMON_UPSTREAM_HEADERS,
    Referer: referer || `${NQU_BASE}/perchk.jsp`,
    Cookie: cookies,
  };

  if (method === "POST") {
    const form = new URLSearchParams();
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null) form.set(k, String(v));
    });
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    return fetch(url, { method: "POST", headers, body: form.toString(), redirect: "manual" });
  }

  const u = new URL(url);
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  });
  return fetch(u.toString(), { method: "GET", headers, redirect: "manual" });
}

async function runNquFlow({
  initialUrl,
  initialMethod = "POST",
  initialParams = {},
  cookies: initialCookies,
  referer = `${NQU_BASE}/perchk.jsp`,
  requestedYms = "",
  isTargetReady = null,
  autoSubmitForms = true,
  fallbackDirectPath = "",
  maxHops = 5,
}) {
  let cookies = initialCookies;
  let currentUrl = initialUrl;
  let currentReferer = referer;
  let html = "";
  let status = 200;
  let discoveredTerms = [];
  let topForm = null;
  let lastFrames = [];
  const trace = [];
  const visitedSigs = new Set();

  const doFetch = async (hop, step, url, method, params) => {
    let target = url;
    let res = await sendNquRequest(target, method, params, cookies, currentReferer);
    cookies = mergeCookies(cookies, res.headers, true);
    status = res.status;

    // 追蹤同源 302 轉址（如 fnc.jsp 轉向目標 JSP）
    if (status >= 300 && status < 400) {
      const loc = res.headers.get("Location") || "";
      if (/index(?:_main|_sky)?\.html|\/kmkuas\/?$/i.test(loc)) {
        html = `<script>alert('Please Logon');top.location.href='../index.html';</script>`;
        trace.push(buildHopSummary(hop, `${step}:302-to-root`, method, target, status, html, [], []));
        return;
      }
      const nextUrl = resolveSafeNquUrl(loc, target);
      if (nextUrl) {
        currentReferer = target;
        target = nextUrl;
        res = await sendNquRequest(target, "GET", {}, cookies, currentReferer);
        cookies = mergeCookies(cookies, res.headers, true);
        status = res.status;
      }
    }

    currentUrl = res.url || target;
    html = await res.text();
    const frames = extractFrames(html, currentUrl);
    const forms = parseAllForms(html, currentUrl);
    lastFrames = frames;
    const foundTerms = extractTermOptions(forms, html);
    if (foundTerms.length > 0 && discoveredTerms.length === 0) {
      discoveredTerms = foundTerms;
    }
    trace.push(buildHopSummary(hop, step, method, currentUrl, status, html, frames, forms));
    return { frames, forms };
  };

  let hopResult = await doFetch(0, "entry", initialUrl, initialMethod, initialParams);

  for (let hop = 1; hop <= maxHops; hop++) {
    if (isAuthExpiredHtml(html)) {
      return { ok: false, authExpired: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
    }
    if (isTargetReady && isTargetReady(html)) {
      return { ok: true, matched: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
    }

    const frames = hopResult?.frames || extractFrames(html, currentUrl);
    const forms = hopResult?.forms || parseAllForms(html, currentUrl);

    // 情境 1：頁面為 <frameset> / <iframe>
    if (frames.length > 0) {
      const topFrame = frames.find((f) => /top|head|qry|query|cond/i.test(f.name + f.path)) || frames[0];
      const mainFrame = frames.find((f) => f !== topFrame && !/head|menu|banner/i.test(f.name + f.path));

      let frameForm = null;
      if (topFrame) {
        currentReferer = currentUrl;
        const tf = await doFetch(hop, "frame-top", topFrame.url, "GET", {});
        if (isAuthExpiredHtml(html)) {
          return { ok: false, authExpired: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
        }
        frameForm = (tf?.forms || []).find((f) => f.fields.length > 0 || f.submitButtons.length > 0) || tf?.forms?.[0] || null;
        if (frameForm) topForm = frameForm;
        if (isTargetReady && isTargetReady(html)) {
          return { ok: true, matched: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
        }
      }

      const mainIsBlank = mainFrame && /blank\.htm/i.test(mainFrame.path);
      if (mainFrame && !mainIsBlank && !requestedYms) {
        currentReferer = currentUrl;
        const mf = await doFetch(hop, "frame-main", mainFrame.url, "GET", {});
        if (isAuthExpiredHtml(html)) {
          return { ok: false, authExpired: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
        }
        if (isTargetReady && isTargetReady(html)) {
          return { ok: true, matched: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
        }
        if (!frameForm && mf?.forms?.length) frameForm = mf.forms[0];
      }

      // 若為多條件互動查詢頁（例如教室課表/班級課表/年級課表含 2 個以上欄位），在通用模式保留表單讓使用者挑選
      const isMultiFilterForm = frameForm && frameForm.fields.length >= 2 && !isTargetReady;
      if (autoSubmitForms && frameForm && !isMultiFilterForm) {
        const params = buildAutoSubmitParams(frameForm, requestedYms);
        const sig = `${frameForm.method}:${frameForm.action}:${JSON.stringify(params)}`;
        if (!visitedSigs.has(sig)) {
          visitedSigs.add(sig);
          currentReferer = topFrame?.url || currentUrl;
          hopResult = await doFetch(hop, "frame-form-submit", frameForm.action, frameForm.method, params);
          continue;
        }
      }
      break;
    }

    // 情境 2：JS 轉址或 meta refresh
    const jsNext = extractJsRedirectUrl(html, currentUrl);
    if (jsNext && jsNext !== currentUrl && (html.length < 8000 || forms.length === 0)) {
      const sig = `GET:${jsNext}`;
      if (!visitedSigs.has(sig)) {
        visitedSigs.add(sig);
        currentReferer = currentUrl;
        hopResult = await doFetch(hop, "js-redirect", jsNext, "GET", {});
        continue;
      }
    }

    // 情境 3：中繼確認頁（如「請確認選課資料 [確定]」）或學期選擇頁（如「請選擇年度及學期 [確定送出]」）
    if (autoSubmitForms && forms.length > 0) {
      const actionForm =
        forms.find((f) => f.fields.some((fld) => fld.type === "select")) ||
        forms.find((f) => f.submitButtons.length > 0 || Object.keys(f.hidden).length > 0) ||
        forms[0];

      // 通用模式下，若表單本身含 2 個以上互動條件（如學制+科系+教室/班級），保留給使用者填選
      const isInteractiveMultiForm = actionForm && actionForm.fields.length >= 2 && !isTargetReady;
      if (actionForm && !isInteractiveMultiForm) {
        if (!topForm && actionForm.fields.length > 0) topForm = actionForm;
        const params = buildAutoSubmitParams(actionForm, requestedYms);
        const sig = `${actionForm.method}:${actionForm.action}:${JSON.stringify(params)}`;
        if (!visitedSigs.has(sig)) {
          visitedSigs.add(sig);
          currentReferer = currentUrl;
          hopResult = await doFetch(hop, "auto-form-submit", actionForm.action, actionForm.method, params);
          continue;
        }
      }
    }

    break;
  }

  // 情境 4：若主流程仍未命中目標表格，嘗試直接存取對應 JSP（帶入已發現的學期參數）
  if (isTargetReady && !isTargetReady(html) && fallbackDirectPath) {
    const directUrl = `${NQU_BASE}${fallbackDirectPath}`;
    const chosenTerm =
      requestedYms ||
      discoveredTerms.find((t) => t.selected)?.value ||
      discoveredTerms[0]?.value ||
      "";
    const pair = splitYmsPair(chosenTerm);
    const directParams = {};
    if (chosenTerm) directParams.yms = chosenTerm;
    if (pair) {
      directParams.arg01 = pair[0];
      directParams.arg02 = pair[1];
    }
    const method = Object.keys(directParams).length > 0 ? "POST" : "GET";
    const sig = `${method}:${directUrl}:${JSON.stringify(directParams)}`;
    if (!visitedSigs.has(sig)) {
      visitedSigs.add(sig);
      await doFetch(maxHops + 1, "fallback-direct", directUrl, method, directParams);
    }
  }

  if (isAuthExpiredHtml(html)) {
    return { ok: false, authExpired: true, html, currentUrl, cookies, terms: discoveredTerms, topForm, frames: lastFrames, trace };
  }

  return {
    ok: true,
    matched: isTargetReady ? isTargetReady(html) : true,
    html,
    currentUrl,
    cookies,
    terms: discoveredTerms,
    topForm,
    frames: lastFrames,
    trace,
  };
}

/* ============================================================================
 * 6. API 路由處理
 * ============================================================================ */
async function handleHealth(request, env) {
  const started = Date.now();
  try {
    const upstream = await fetch(`${NQU_BASE}/index_main.html`, {
      method: "HEAD",
      headers: { ...COMMON_UPSTREAM_HEADERS, Referer: `${NQU_BASE}/index_sky.html` },
    });
    return jsonResponse(request, env, {
      ok: upstream.ok,
      upstreamStatus: upstream.status,
      latencyMs: Date.now() - started,
      edgeColo: request.cf?.colo || "unknown",
    });
  } catch (err) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        error: "無法連線至金大校務系統（可能遭防火牆阻擋或網路逾時）",
        detail: String(err?.message || err),
        edgeColo: request.cf?.colo || "unknown",
      },
      502
    );
  }
}

async function handleCaptcha(request, env) {
  // 先訪問 index_main.html 取得 NetScaler 節點黏滯 Cookie，再在同一節點取驗證碼與 JSESSIONID
  let cookieHeader = "";
  try {
    const mainRes = await fetch(`${NQU_BASE}/index_main.html`, {
      method: "HEAD",
      headers: { ...COMMON_UPSTREAM_HEADERS, Referer: `${NQU_BASE}/index_sky.html` },
    });
    cookieHeader = mergeCookies(cookieHeader, mainRes.headers);
  } catch {
    /* 若 index_main 暫時失敗仍可由 validateCode 建立 cookie */
  }

  const rand = Math.random().toString().slice(2);
  const res = await fetch(`${NQU_BASE}/validateCode.jsp?it=${rand}`, {
    method: "GET",
    headers: {
      ...COMMON_UPSTREAM_HEADERS,
      Referer: `${NQU_BASE}/index_main.html`,
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
  });

  if (!res.ok) {
    return jsonResponse(request, env, { ok: false, error: "無法取得校務系統驗證碼" }, 502);
  }

  cookieHeader = mergeCookies(cookieHeader, res.headers);
  const contentType = res.headers.get("Content-Type") || "image/jpeg";
  const imgBuf = await res.arrayBuffer();
  const dataUrl = `data:${contentType.split(";")[0]};base64,${arrayBufferToBase64(imgBuf)}`;

  return jsonResponse(request, env, {
    ok: true,
    captchaImage: dataUrl,
    sessionToken: await sealSessionToken(cookieHeader, request, env),
  });
}

async function handleLogin(request, env) {
  let body;
  try {
    body = await readJsonBodySafe(request);
  } catch (err) {
    const msg = err?.message === "BODY_TOO_LARGE" ? "請求內容過大" : "無效的請求格式";
    return jsonResponse(request, env, { ok: false, error: msg }, 400);
  }

  const uid = String(body.uid || "").trim();
  const pwd = String(body.pwd || "");
  const captcha = String(body.captcha || "").trim();
  const existingCookies = await unsealSessionToken(body.sessionToken || "", request, env);

  if (!uid || !pwd || !captcha || !existingCookies) {
    return jsonResponse(request, env, { ok: false, error: "請填寫學號、密碼與驗證碼（若驗證碼已過期請點擊圖片重載）" }, 400);
  }

  const formBody = new URLSearchParams({ uid, pwd, etxt_code: captcha });

  const upstream = await fetch(`${NQU_BASE}/perchk.jsp`, {
    method: "POST",
    headers: {
      ...COMMON_UPSTREAM_HEADERS,
      Referer: `${NQU_BASE}/index_main.html`,
      Origin: NQU_ORIGIN,
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: existingCookies,
    },
    body: formBody.toString(),
    redirect: "manual",
  });

  let nextCookies = mergeCookies(existingCookies, upstream.headers);
  const includeDebug = isDevOrigin(request);

  // 若 perchk.jsp 直接 302 踢回首頁代表驗證失敗
  if (upstream.status >= 300 && upstream.status < 400) {
    const loc = upstream.headers.get("Location") || "";
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        error: "校務系統拒絕本次登入（可能是驗證碼逾時或重複登入），請重新整理驗證碼後再試。",
        ...(includeDebug
          ? { debugTrace: { status: upstream.status, redirectPath: safePathOf(resolveSafeNquUrl(loc, `${NQU_BASE}/`)) || loc.slice(0, 40) } }
          : {}),
      },
      401
    );
  }

  const html = await upstream.text();
  let menu = parseMenuHtml(html, `${NQU_BASE}/perchk.jsp`);

  // 檢查是否出現錯誤 alert 或被踢回 index.html
  const alertMatch = html.match(/alert\(\s*['"]([^'"]+)['"]\s*\)/i);
  const redirectedToIndex = /top\.location(?:\.href)?\s*=\s*['"][^'"]*index(?:_main|_sky)?\.html['"]/i.test(html);

  if (redirectedToIndex || (alertMatch && menu.groups.length === 0)) {
    return jsonResponse(
      request,
      env,
      {
        ok: false,
        error: alertMatch?.[1] || "帳號、密碼或驗證碼有誤，請重新取得驗證碼後再試。",
        ...(includeDebug
          ? {
              debugTrace: {
                status: upstream.status,
                htmlLength: html.length,
                redirectedToIndex,
                hasAlert: Boolean(alertMatch),
                menuGroups: menu.groups.length,
              },
            }
          : {}),
      },
      401
    );
  }

  // 若回傳 frameset，追蹤其中的 Lmenu 框架
  if (menu.groups.length === 0) {
    const frames = extractFrames(html, `${NQU_BASE}/perchk.jsp`);
    const menuFrame = frames.find((f) => /lmenu|left|menu/i.test(f.name + f.path));
    if (menuFrame) {
      const mRes = await fetch(menuFrame.url, {
        method: "GET",
        headers: { ...COMMON_UPSTREAM_HEADERS, Referer: `${NQU_BASE}/perchk.jsp`, Cookie: nextCookies },
      });
      nextCookies = mergeCookies(nextCookies, mRes.headers);
      menu = parseMenuHtml(await mRes.text(), menuFrame.url);
    }
  }

  const totalMenuItems = menu.groups.reduce((sum, g) => sum + (g.items?.length || 0), 0);
  const menuCodes = menu.groups.flatMap((g) => (g.items || []).map((it) => `${it.code}:${it.label}`)).slice(0, 60);

  return jsonResponse(request, env, {
    ok: true,
    sessionToken: await sealSessionToken(nextCookies, request, env),
    menuGroups: menu.groups,
    menuFormAction: menu.formAction,
    menuHiddenFields: menu.hiddenFields,
    ...(includeDebug
      ? {
          debugTrace: {
            status: upstream.status,
            htmlLength: html.length,
            menuGroupCount: menu.groups.length,
            menuItemCount: totalMenuItems,
            menuFormActionPath: safePathOf(menu.formAction),
            hadAlert: Boolean(alertMatch),
            menuCodes,
          },
        }
      : {}),
  });
}

async function handleKeepalive(request, env) {
  const cookies = await unsealSessionToken(request.headers.get("X-NQU-Session") || "", request, env);
  if (!cookies) {
    return jsonResponse(request, env, { ok: false, error: "工作階段已過期，請重新登入。" }, 401);
  }

  let nextCookies = cookies;
  try {
    // 呼叫金大校務系統原生的極輕量心跳頁 automan.jsp（約 450 bytes），不更動任何選單狀態即可延長伺服器端 JSESSIONID 與 NetScaler 逾時
    const res = await fetch(`${NQU_BASE}/automan.jsp`, {
      method: "GET",
      headers: {
        ...COMMON_UPSTREAM_HEADERS,
        Referer: `${NQU_BASE}/perchk.jsp`,
        Cookie: cookies,
      },
      redirect: "manual",
    });
    nextCookies = mergeCookies(cookies, res.headers);
    await res.body?.cancel();
  } catch {
    /* 若暫時網路波動，仍回傳滑動續期後的 Token，不誤踢使用者 */
  }

  return jsonResponse(request, env, {
    ok: true,
    alive: true,
    sessionToken: await sealSessionToken(nextCookies, request, env),
  });
}

async function handleLogout(request, env) {
  let token = request.headers.get("X-NQU-Session") || "";
  if (!token) {
    try {
      const body = await readJsonBodySafe(request);
      token = String(body?.sessionToken || "");
    } catch {
      /* 允許空 body */
    }
  }

  const cookies = await unsealSessionToken(token, request, env);
  if (cookies) {
    try {
      const res = await fetch(`${NQU_BASE}/logout.jsp`, {
        method: "GET",
        headers: {
          ...COMMON_UPSTREAM_HEADERS,
          Referer: `${NQU_BASE}/perchk.jsp`,
          Cookie: cookies,
        },
        redirect: "manual",
      });
      await res.body?.cancel();
    } catch {
      /* 即使上游網路異常仍回報本地登出完成 */
    }
  }

  return jsonResponse(request, env, { ok: true, loggedOut: true });
}

async function handleGrades(request, env) {
  const cookies = await unsealSessionToken(request.headers.get("X-NQU-Session") || "", request, env);
  if (!cookies) return jsonResponse(request, env, { ok: false, error: "登入已逾時或尚未登入，請重新登入。" }, 401);

  const includeDebug = isDevOrigin(request);
  const yms = new URL(request.url).searchParams.get("yms") || "";

  // 走校務系統正規入口：POST fnc.jsp (fncid=AG008) -> 自動追蹤 frameset / 學期選單 -> ag008.jsp
  const flow = await runNquFlow({
    initialUrl: `${NQU_BASE}/fnc.jsp`,
    initialMethod: "POST",
    initialParams: { fncid: "AG008" },
    cookies,
    referer: `${NQU_BASE}/perchk.jsp`,
    requestedYms: yms,
    isTargetReady: isGradesDataHtml,
    autoSubmitForms: true,
    fallbackDirectPath: "/ag_pro/ag008.jsp",
    maxHops: 5,
  });

  if (flow.authExpired) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: "登入逾時或 Session 已失效，請重新登入。", ...(includeDebug ? { debugTrace: flow.trace } : {}) },
      401
    );
  }

  const parsed = parseGradesHtml(flow.html, flow.terms);

  return jsonResponse(request, env, {
    ok: true,
    sessionToken: await sealSessionToken(flow.cookies, request, env),
    matchedTarget: Boolean(flow.matched),
    ...parsed,
    ...(includeDebug ? { debugTrace: flow.trace } : {}),
  });
}

async function handleTimetable(request, env) {
  const cookies = await unsealSessionToken(request.headers.get("X-NQU-Session") || "", request, env);
  if (!cookies) return jsonResponse(request, env, { ok: false, error: "登入已逾時或尚未登入，請重新登入。" }, 401);

  const includeDebug = isDevOrigin(request);
  const yms = new URL(request.url).searchParams.get("yms") || "";

  // 走校務系統正規入口：POST fnc.jsp (fncid=AG222) -> 自動通過確認頁與學期選單 -> ag222.jsp
  const flow = await runNquFlow({
    initialUrl: `${NQU_BASE}/fnc.jsp`,
    initialMethod: "POST",
    initialParams: { fncid: "AG222" },
    cookies,
    referer: `${NQU_BASE}/perchk.jsp`,
    requestedYms: yms,
    isTargetReady: isTimetableDataHtml,
    autoSubmitForms: true,
    fallbackDirectPath: "/ag_pro/ag222.jsp",
    maxHops: 5,
  });

  if (flow.authExpired) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: "登入逾時或 Session 已失效，請重新登入。", ...(includeDebug ? { debugTrace: flow.trace } : {}) },
      401
    );
  }

  const parsed = parseTimetableHtml(flow.html, flow.terms);

  return jsonResponse(request, env, {
    ok: true,
    sessionToken: await sealSessionToken(flow.cookies, request, env),
    matchedTarget: Boolean(flow.matched),
    ...parsed,
    ...(includeDebug ? { debugTrace: flow.trace } : {}),
  });
}

async function handleUniversalPage(request, env) {
  const cookies = await unsealSessionToken(request.headers.get("X-NQU-Session") || "", request, env);
  if (!cookies) return jsonResponse(request, env, { ok: false, error: "登入已逾時或尚未登入，請重新登入。" }, 401);

  let body;
  try {
    body = await readJsonBodySafe(request);
  } catch (err) {
    const msg = err?.message === "BODY_TOO_LARGE" ? "請求內容過大" : "無效的請求格式";
    return jsonResponse(request, env, { ok: false, error: msg }, 400);
  }

  const includeDebug = isDevOrigin(request);
  const fncid = String(body.fncid || "").trim();
  const method = String(body.method || (fncid ? "POST" : "GET")).toUpperCase();
  const params = body.params && typeof body.params === "object" ? { ...body.params } : {};
  const targetUrl = resolveSafeNquUrl(body.action || `${NQU_BASE}/fnc.jsp`, `${NQU_BASE}/`);

  if (!targetUrl) {
    return jsonResponse(request, env, { ok: false, error: "基於安全限制，代理不允許存取此網址或高風險功能（如修改密碼）。" }, 403);
  }

  if (fncid) params.fncid = fncid;

  // 若使用者送出含 yms_yms（例如 115#1）或 yms（例如 114,1）的查詢表單，自動補齊隱藏拆分欄位
  const ymsPair = splitYmsPair(params.yms_yms || params.yms);
  if (ymsPair) {
    if ("yms_year" in params || "yms_yms" in params) params.yms_year = ymsPair[0];
    if ("yms_sms" in params || "yms_yms" in params) params.yms_sms = ymsPair[1];
    if ("arg01" in params) params.arg01 = ymsPair[0];
    if ("arg02" in params) params.arg02 = ymsPair[1];
  }
  if ("reading" in params && !params.reading) {
    params.reading = "reading";
  }

  const refererUrl = resolveSafeNquUrl(body.referer || "", `${NQU_BASE}/`) || `${NQU_BASE}/perchk.jsp`;
  const flow = await runNquFlow({
    initialUrl: targetUrl,
    initialMethod: method,
    initialParams: params,
    cookies,
    referer: refererUrl,
    autoSubmitForms: Boolean(fncid),
    maxHops: 4,
  });

  if (flow.authExpired) {
    return jsonResponse(
      request,
      env,
      { ok: false, error: "登入逾時，請重新登入。", ...(includeDebug ? { debugTrace: flow.trace } : {}) },
      401
    );
  }

  const lowerPath = flow.currentUrl.toLowerCase();
  if (lowerPath.includes("ag008") && isGradesDataHtml(flow.html)) {
    return jsonResponse(request, env, {
      ok: true,
      viewType: "grades",
      sessionToken: await sealSessionToken(flow.cookies, request, env),
      ...parseGradesHtml(flow.html, flow.terms),
      ...(includeDebug ? { debugTrace: flow.trace } : {}),
    });
  }
  if (lowerPath.includes("ag222") && isTimetableDataHtml(flow.html)) {
    return jsonResponse(request, env, {
      ok: true,
      viewType: "timetable",
      sessionToken: await sealSessionToken(flow.cookies, request, env),
      ...parseTimetableHtml(flow.html, flow.terms),
      ...(includeDebug ? { debugTrace: flow.trace } : {}),
    });
  }

  const forms = parseAllForms(flow.html, flow.currentUrl);
  const activeForm = flow.topForm || forms.find((f) => f.fields.length > 0) || null;
  const drillLinks = extractDrillLinks(flow.html, forms, flow.currentUrl);
  const content = parseGenericContent(flow.html);
  const table = parseGenericTable(flow.html);
  const bTitle = flow.html.match(/<b[^>]*>([\s\S]*?)<\/b>/i);
  const hTitle = flow.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripTags(bTitle?.[1] || hTitle?.[1] || "") || (fncid ? `校務功能 (${fncid})` : "校務資料檢視");
  const hasAnyData = drillLinks.length > 0 || content.sections.length > 0 || table.rows.length > 0;
  const plainText = !hasAnyData ? stripTags(flow.html).slice(0, 600) : "";

  // 若回傳內容含週課表矩陣（教室課表／班級課表／年級課表），一併提供單日時間軸結構
  let scheduleMatrix = null;
  if (/Monday|星期一|第\s*1\s*節/.test(flow.html)) {
    const parsedTt = parseTimetableHtml(flow.html);
    if (parsedTt.daySchedule.some((d) => d.length > 0)) {
      scheduleMatrix = parsedTt.daySchedule;
    }
  }

  const primarySubmit =
    activeForm && Array.isArray(activeForm.submitButtons)
      ? activeForm.submitButtons.find((b) => b.name && !/reset|clear|清除|重設/i.test(b.name + b.value)) || null
      : null;

  return jsonResponse(request, env, {
    ok: true,
    viewType: "generic",
    sessionToken: await sealSessionToken(flow.cookies, request, env),
    title,
    pageUrl: flow.currentUrl,
    notice: content.notice,
    form: activeForm
      ? {
          action: activeForm.action,
          method: activeForm.method,
          refererUrl: flow.currentUrl,
          submitButton: primarySubmit ? { name: primarySubmit.name, value: primarySubmit.value || "查詢" } : null,
          fields: activeForm.fields,
          hidden: activeForm.hidden,
        }
      : null,
    drillLinks,
    sections: content.sections,
    table,
    scheduleMatrix,
    plainText,
    ...(includeDebug
      ? {
          debugMeta: {
            urlPath: safePathOf(flow.currentUrl),
            tableHeaders: table.headers.slice(0, 12),
            tableRowCount: table.rows.length,
            hasScheduleMatrix: Boolean(scheduleMatrix),
            trace: flow.trace,
          },
        }
      : {}),
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const { pathname } = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (origin && !isOriginAllowed(origin, env)) {
        return new Response(null, { status: 403, headers: buildSecurityHeaders() });
      }
      return new Response(null, {
        status: 204,
        headers: { ...buildSecurityHeaders(), ...buildCorsHeaders(request, env) },
      });
    }

    // 嚴格來源防護：除 /api/health 監控外，禁止非白名單網域透過代理存取校務系統
    if (pathname !== "/api/health") {
      if (origin && !isOriginAllowed(origin, env)) {
        return jsonResponse(request, env, { ok: false, error: "不允許的存取來源" }, 403);
      }
      if (request.method === "POST" && !origin) {
        return jsonResponse(request, env, { ok: false, error: "缺少合法的來源標頭" }, 403);
      }
    }

    if (pathname === "/api/health" && request.method === "GET") return handleHealth(request, env);
    if (pathname === "/api/captcha" && request.method === "GET") return handleCaptcha(request, env);
    if (pathname === "/api/login" && request.method === "POST") return handleLogin(request, env);
    if (pathname === "/api/keepalive" && request.method === "POST") return handleKeepalive(request, env);
    if (pathname === "/api/logout" && request.method === "POST") return handleLogout(request, env);
    if (pathname === "/api/grades" && request.method === "GET") return handleGrades(request, env);
    if (pathname === "/api/timetable" && request.method === "GET") return handleTimetable(request, env);
    if (pathname === "/api/nqu" && request.method === "POST") return handleUniversalPage(request, env);

    return jsonResponse(request, env, { ok: false, error: "Not Found" }, 404);
  },
};
