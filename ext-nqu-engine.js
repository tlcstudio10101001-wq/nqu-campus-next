/**
 * NQU E-Campus NEXT — Chrome Extension 本機直連核心引擎（零代理、不經 Cloudflare）
 *
 * 直接利用 Chrome Extension Manifest V3 的 host_permissions（select.nqu.edu.tw）
 * 以使用者瀏覽器原生的 JSESSIONID / NSC_* Cookie 直連國立金門大學校務系統，
 * 所有帳號密碼與成績資料 100% 留在使用者本機瀏覽器記憶體中，絕不經過任何第三方伺服器。
 */
(() => {
  "use strict";

  const NQU_ORIGIN = "https://select.nqu.edu.tw";
  const NQU_BASE = `${NQU_ORIGIN}/kmkuas`;
  const BLOCKED_UPSTREAM_PATH_RE = /changepwd|sys010|logout\.jsp|relogin\.jsp/i;

  function bgMsg(payload) {
    return new Promise((resolve) => {
      try {
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage(payload, (resp) => {
            void chrome.runtime.lastError;
            resolve(resp || { ok: false });
          });
          return;
        }
      } catch {
        /* ignore */
      }
      resolve({ ok: false });
    });
  }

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

  function isAuthExpiredHtml(html, finalUrl = "") {
    if (finalUrl && /index(?:_main|_sky)?\.html|\/kmkuas\/?$/i.test(safePathOf(finalUrl))) {
      return true;
    }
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
   * 1. 全站左側功能選單解析（支援 obout_treeview 巢狀 <span>、過濾無用項目）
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

      const rest = fragment.slice(m.index + m[0].length, m.index + m[0].length + 600);
      const closeRe = new RegExp(`</${tagName}\\s*>`, "i");
      const closeMatch = rest.match(closeRe);
      const rawLabel = closeMatch ? rest.slice(0, closeMatch.index) : rest.slice(0, 120);
      const label = stripTags(rawLabel);
      if (label && !isHiddenMenuItem(label)) {
        seen.add(code);
        items.push({ code, label });
      }
    }

    const linkRe = /<a\b([^>]*href\s*=\s*["']([^"']*\.jsp[^"']*)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let lm;
    while ((lm = linkRe.exec(fragment)) !== null) {
      const rawHref = lm[2].trim();
      if (/logout|relogin|index|changepwd|ag322|automan/i.test(rawHref)) continue;
      const resolved = resolveSafeNquUrl(rawHref, baseUrl);
      if (!resolved) continue;
      const label = stripTags(lm[3]);
      if (!label || isHiddenMenuItem(label)) continue;
      const codeMatch = rawHref.match(/([a-z]{2}\d{3})/i);
      const code = codeMatch ? codeMatch[1].toUpperCase() : safePathOf(resolved).replace(/^.*\//, "");
      if (!code || seen.has(code)) continue;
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

    const extraItems = extractOfDisplayItems(html, baseUrl).filter((it) => {
      if (usedCodes.has(it.code) || isHiddenMenuItem(it.label)) return false;
      usedCodes.add(it.code);
      return true;
    });
    if (extraItems.length > 0) {
      groups.push({ title: groups.length > 0 ? "其他校務功能" : "校務功能選單", items: extraItems });
    }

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
   * 2. 表單、框架與學期選單解析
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
      clyear: "年級",
      grade: "年級",
      cls_id: "班級／類別",
      room_id: "教室",
      sub_name: "科目名稱",
      teacher: "授課教師",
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
    for (const form of forms) {
      const ymsField =
        form.fields.find((f) => f.type === "select" && /yms/i.test(f.name)) ||
        form.fields.find(
          (f) => f.type === "select" && (f.options || []).some((o) => /學年|學期|^\d{3}[,#-]\d$/.test(o.label + " " + o.value))
        );
      if (ymsField && ymsField.options.length > 0) {
        return ymsField.options;
      }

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

    const namedSubmit = (form.submitButtons || []).find(
      (b) => b.name && b.type === "submit" && !/reset|清除|取消/i.test(b.value + b.name)
    );
    if (namedSubmit) {
      params[namedSubmit.name] = namedSubmit.value || "確定";
    }

    return params;
  }

  /* ============================================================================
   * 3. 成績、課表與通用表格解析（完全同步 Worker 修正版邏輯）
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

  function parseGenericContent(html) {
    const alerts = Array.from(html.matchAll(/alert\(\s*['"]([^'"]{1,80})['"]\s*\)/gi))
      .map((m) => m[1].trim())
      .filter((s) => s && !/Please Logon/i.test(s));

    const tables = extractTablesInnermostFirst(html);
    const sections = [];

    for (const tbl of tables) {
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
          (bodyRows.every((r) => {
            const k0 = r.cells[0] || "";
            const k2 = r.cells.length === 4 ? r.cells[2] || "" : "";
            return k0.length > 0 && k0.length <= 12 && (r.cells.length === 2 || k2.length <= 12);
          }) &&
            bodyRows[0].cells.some((c) => /學號|姓名|系所|部別|班級|學分|平均|操行|名次|總計/.test(c))));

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

      let headerIdx = bodyRows.findIndex(
        (r) => r.cells.length === modeCols && (r.thFlags.every(Boolean) || !r.hasColspan)
      );
      if (headerIdx < 0) headerIdx = 0;

      if (headerIdx > 0 && !sectionTitle) {
        const preText = bodyRows[0].cells.filter(Boolean).join(" · ");
        if (preText.length <= 60) sectionTitle = preText;
      }

      const headers = bodyRows[headerIdx].cells.map((h, i) => h || `欄位 ${i + 1}`);
      const dataRows = [];
      for (let i = headerIdx + 1; i < bodyRows.length; i++) {
        const cells = bodyRows[i].cells;
        if (cells.length < 2) continue;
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

    return {
      sections: sections.slice(0, 16),
      notice: alerts[0] || "",
    };
  }

  function extractDrillLinks(html, forms, pageUrl) {
    const drillForm = (forms || []).find(
      (f) => f.fields.length === 0 && Object.keys(f.hidden || {}).length > 0 && f.action && f.action !== pageUrl
    );
    if (!drillForm) return [];
    const hiddenKeys = Object.keys(drillForm.hidden || {});
    let targetField =
      hiddenKeys.find((k) => /^arg$|^arg03$|^cls_id$|^emp_id$|^room_id$/i.test(k)) ||
      hiddenKeys.find((k) => !drillForm.hidden[k]) ||
      hiddenKeys[hiddenKeys.length - 1];
    const jsAssign = html.match(/thisform\.([A-Za-z0-9_]+)\.value\s*=\s*[A-Za-z0-9_]+/i);
    if (jsAssign && jsAssign[1] && hiddenKeys.includes(jsAssign[1])) {
      targetField = jsAssign[1];
    }
    const links = [];
    const seen = new Set();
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

  /* ============================================================================
   * 4. 瀏覽器直連多步流程引擎（透過 MV3 DNR 精準固定 JSESSIONID 與 NetScaler 節點，零外部中繼）
   * ============================================================================ */
  async function sendDirectRequest(url, method, params) {
    if (method === "POST") {
      const form = new URLSearchParams();
      Object.entries(params || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null) form.set(k, String(v));
      });
      return fetch(url, {
        method: "POST",
        credentials: "omit",
        cache: "no-store",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
        redirect: "follow",
      });
    }

    const u = new URL(url);
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
    });
    return fetch(u.toString(), {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "follow",
    });
  }

  async function runNquFlow({
    initialUrl,
    initialMethod = "POST",
    initialParams = {},
    requestedYms = "",
    isTargetReady = null,
    autoSubmitForms = true,
    fallbackDirectPath = "",
    maxHops = 5,
  }) {
    let currentUrl = initialUrl;
    let html = "";
    let discoveredTerms = [];
    let topForm = null;
    const visitedSigs = new Set();

    const doFetch = async (url, method, params) => {
      const res = await sendDirectRequest(url, method, params);
      currentUrl = res.url || url;
      html = await res.text();
      const frames = extractFrames(html, currentUrl);
      const forms = parseAllForms(html, currentUrl);
      const foundTerms = extractTermOptions(forms, html);
      if (foundTerms.length > 0 && discoveredTerms.length === 0) {
        discoveredTerms = foundTerms;
      }
      return { frames, forms };
    };

    await bgMsg({ type: "NQU_WAIT_COOKIES" });
    let hopResult = await doFetch(initialUrl, initialMethod, initialParams);

    for (let hop = 1; hop <= maxHops; hop++) {
      if (isAuthExpiredHtml(html, currentUrl)) {
        return { ok: false, authExpired: true, html, currentUrl, terms: discoveredTerms, topForm };
      }
      if (isTargetReady && isTargetReady(html)) {
        return { ok: true, matched: true, html, currentUrl, terms: discoveredTerms, topForm };
      }

      const frames = hopResult?.frames || extractFrames(html, currentUrl);
      const forms = hopResult?.forms || parseAllForms(html, currentUrl);

      if (frames.length > 0) {
        const topFrame = frames.find((f) => /top|head|qry|query|cond/i.test(f.name + f.path)) || frames[0];
        const mainFrame = frames.find((f) => f !== topFrame && !/head|menu|banner/i.test(f.name + f.path));

        let frameForm = null;
        if (topFrame) {
          const tf = await doFetch(topFrame.url, "GET", {});
          if (isAuthExpiredHtml(html, currentUrl)) {
            return { ok: false, authExpired: true, html, currentUrl, terms: discoveredTerms, topForm };
          }
          frameForm = (tf?.forms || []).find((f) => f.fields.length > 0 || f.submitButtons.length > 0) || tf?.forms?.[0] || null;
          if (frameForm) topForm = frameForm;
          if (isTargetReady && isTargetReady(html)) {
            return { ok: true, matched: true, html, currentUrl, terms: discoveredTerms, topForm };
          }
        }

        const mainIsBlank = mainFrame && /blank\.htm/i.test(mainFrame.path);
        if (mainFrame && !mainIsBlank && !requestedYms) {
          const mf = await doFetch(mainFrame.url, "GET", {});
          if (isAuthExpiredHtml(html, currentUrl)) {
            return { ok: false, authExpired: true, html, currentUrl, terms: discoveredTerms, topForm };
          }
          if (isTargetReady && isTargetReady(html)) {
            return { ok: true, matched: true, html, currentUrl, terms: discoveredTerms, topForm };
          }
          if (!frameForm && mf?.forms?.length) frameForm = mf.forms[0];
        }

        const isMultiFilterForm = frameForm && frameForm.fields.length >= 2 && !isTargetReady;
        if (autoSubmitForms && frameForm && !isMultiFilterForm) {
          const params = buildAutoSubmitParams(frameForm, requestedYms);
          const sig = `${frameForm.method}:${frameForm.action}:${JSON.stringify(params)}`;
          if (!visitedSigs.has(sig)) {
            visitedSigs.add(sig);
            hopResult = await doFetch(frameForm.action, frameForm.method, params);
            continue;
          }
        }
        break;
      }

      const jsNext = extractJsRedirectUrl(html, currentUrl);
      if (jsNext && jsNext !== currentUrl && (html.length < 8000 || forms.length === 0)) {
        const sig = `GET:${jsNext}`;
        if (!visitedSigs.has(sig)) {
          visitedSigs.add(sig);
          hopResult = await doFetch(jsNext, "GET", {});
          continue;
        }
      }

      if (autoSubmitForms && forms.length > 0) {
        const actionForm =
          forms.find((f) => f.fields.some((fld) => fld.type === "select")) ||
          forms.find((f) => f.submitButtons.length > 0 || Object.keys(f.hidden).length > 0) ||
          forms[0];

        const isInteractiveMultiForm = actionForm && actionForm.fields.length >= 2 && !isTargetReady;
        if (actionForm && !isInteractiveMultiForm) {
          if (!topForm && actionForm.fields.length > 0) topForm = actionForm;
          const params = buildAutoSubmitParams(actionForm, requestedYms);
          const sig = `${actionForm.method}:${actionForm.action}:${JSON.stringify(params)}`;
          if (!visitedSigs.has(sig)) {
            visitedSigs.add(sig);
            hopResult = await doFetch(actionForm.action, actionForm.method, params);
            continue;
          }
        }
      }

      break;
    }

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
        await doFetch(directUrl, method, directParams);
      }
    }

    if (isAuthExpiredHtml(html, currentUrl)) {
      return { ok: false, authExpired: true, html, currentUrl, terms: discoveredTerms, topForm };
    }

    return {
      ok: true,
      matched: isTargetReady ? isTargetReady(html) : true,
      html,
      currentUrl,
      terms: discoveredTerms,
      topForm,
    };
  }

  /* ============================================================================
   * 5. 對外統一 API（與 Worker 介面 100% 相容，便於擴充功能 UI 無縫調用）
   * ============================================================================ */
  async function getCaptcha() {
    /* 1. 先重置隔離 Cookie Jar 與 DNR 規則，避免殘留舊節點或過期 JSESSIONID */
    await bgMsg({ type: "NQU_RESET_COOKIES" });

    /* 2. 先 GET 登入首頁取得 NetScaler 負載平衡節點 Cookie (NSC_*) 並鎖定 */
    try {
      await fetch(`${NQU_BASE}/index_main.html`, {
        method: "GET",
        credentials: "omit",
        cache: "no-store",
      });
      await bgMsg({ type: "NQU_WAIT_COOKIES" });
    } catch {
      /* 即使首頁預熱暫時失敗仍可嘗試載入驗證碼 */
    }

    /* 3. 在同一個負載平衡節點抓取驗證碼並捕獲 JSESSIONID */
    const rand = Math.random().toString().slice(2);
    const res = await fetch(`${NQU_BASE}/validateCode.jsp?it=${rand}`, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
    });
    if (!res.ok) {
      return { status: 502, data: { ok: false, error: "無法取得金大校務系統驗證碼，請稍後重試。" } };
    }
    const contentType = res.headers.get("Content-Type") || "image/jpeg";
    const imgBuf = await res.arrayBuffer();
    /* 4. 確保 background.js 已將 JSESSIONID + NSC_* 寫入 DNR session rule */
    await bgMsg({ type: "NQU_WAIT_COOKIES" });
    const dataUrl = `data:${contentType.split(";")[0]};base64,${arrayBufferToBase64(imgBuf)}`;
    return {
      status: 200,
      data: { ok: true, captchaImage: dataUrl, sessionToken: "chrome-direct-cookie" },
    };
  }

  async function login({ uid, pwd, captcha }) {
    if (!uid || !pwd || !captcha) {
      return { status: 400, data: { ok: false, error: "請填寫學號、密碼與驗證碼。" } };
    }
    /* 送出登入前確保 DNR Cookie 規則處於最新狀態（避免 Service Worker 休眠） */
    await bgMsg({ type: "NQU_WAIT_COOKIES" });

    const formBody = new URLSearchParams({
      uid: String(uid).trim(),
      pwd: String(pwd),
      etxt_code: String(captcha).trim(),
    });
    const res = await fetch(`${NQU_BASE}/perchk.jsp`, {
      method: "POST",
      credentials: "omit",
      cache: "no-store",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody.toString(),
      redirect: "follow",
    });

    await bgMsg({ type: "NQU_WAIT_COOKIES" });

    if (res.url && /index(?:_main|_sky)?\.html|\/kmkuas\/?$/i.test(safePathOf(res.url))) {
      return {
        status: 401,
        data: { ok: false, error: "校務系統拒絕本次登入（驗證碼逾時或帳密有誤），請重整驗證碼再試。" },
      };
    }

    const html = await res.text();
    let menu = parseMenuHtml(html, `${NQU_BASE}/perchk.jsp`);

    const alertMatch = html.match(/alert\(\s*['"]([^'"]+)['"]\s*\)/i);
    const redirectedToIndex = /top\.location(?:\.href)?\s*=\s*['"][^'"]*index(?:_main|_sky)?\.html['"]/i.test(html);
    if (redirectedToIndex || (alertMatch && menu.groups.length === 0)) {
      return {
        status: 401,
        data: { ok: false, error: alertMatch?.[1] || "帳號、密碼或驗證碼有誤，請重新取得驗證碼後再試。" },
      };
    }

    if (menu.groups.length === 0) {
      const frames = extractFrames(html, `${NQU_BASE}/perchk.jsp`);
      const menuFrame = frames.find((f) => /lmenu|left|menu/i.test(f.name + f.path));
      if (menuFrame) {
        const mRes = await fetch(menuFrame.url, { method: "GET", credentials: "omit", cache: "no-store" });
        menu = parseMenuHtml(await mRes.text(), menuFrame.url);
      }
    }

    return {
      status: 200,
      data: {
        ok: true,
        sessionToken: "chrome-direct-cookie",
        menuGroups: menu.groups,
        menuFormAction: menu.formAction,
        menuHiddenFields: menu.hiddenFields,
      },
    };
  }

  async function keepalive() {
    try {
      await bgMsg({ type: "NQU_WAIT_COOKIES" });
      const res = await fetch(`${NQU_BASE}/automan.jsp`, {
        method: "GET",
        credentials: "omit",
        cache: "no-store",
        redirect: "follow",
      });
      if (res.url && /index(?:_main|_sky)?\.html/i.test(safePathOf(res.url))) {
        return { status: 401, data: { ok: false, error: "工作階段已過期，請重新登入。" } };
      }
    } catch {
      /* 短暫網路波動不誤踢 */
    }
    return { status: 200, data: { ok: true, alive: true, sessionToken: "chrome-direct-cookie" } };
  }

  async function logout() {
    try {
      await fetch(`${NQU_BASE}/logout.jsp`, { method: "GET", credentials: "omit", cache: "no-store" });
    } catch {
      /* 忽略網路錯誤 */
    }
    await bgMsg({ type: "NQU_RESET_COOKIES" });
    return { status: 200, data: { ok: true, loggedOut: true } };
  }

  async function fetchGrades(yms = "") {
    const flow = await runNquFlow({
      initialUrl: `${NQU_BASE}/fnc.jsp`,
      initialMethod: "POST",
      initialParams: { fncid: "AG008" },
      requestedYms: yms,
      isTargetReady: isGradesDataHtml,
      autoSubmitForms: true,
      fallbackDirectPath: "/ag_pro/ag008.jsp",
      maxHops: 5,
    });
    if (flow.authExpired) {
      return { status: 401, data: { ok: false, error: "登入逾時或 Session 已失效，請重新登入。" } };
    }
    return {
      status: 200,
      data: {
        ok: true,
        sessionToken: "chrome-direct-cookie",
        matchedTarget: Boolean(flow.matched),
        ...parseGradesHtml(flow.html, flow.terms),
      },
    };
  }

  async function fetchTimetable(yms = "") {
    const flow = await runNquFlow({
      initialUrl: `${NQU_BASE}/fnc.jsp`,
      initialMethod: "POST",
      initialParams: { fncid: "AG222" },
      requestedYms: yms,
      isTargetReady: isTimetableDataHtml,
      autoSubmitForms: true,
      fallbackDirectPath: "/ag_pro/ag222.jsp",
      maxHops: 5,
    });
    if (flow.authExpired) {
      return { status: 401, data: { ok: false, error: "登入逾時或 Session 已失效，請重新登入。" } };
    }
    return {
      status: 200,
      data: {
        ok: true,
        sessionToken: "chrome-direct-cookie",
        matchedTarget: Boolean(flow.matched),
        ...parseTimetableHtml(flow.html, flow.terms),
      },
    };
  }

  async function fetchUniversal(body = {}) {
    const fncid = String(body.fncid || "").trim();
    const method = String(body.method || (fncid ? "POST" : "GET")).toUpperCase();
    const params = body.params && typeof body.params === "object" ? { ...body.params } : {};
    const targetUrl = resolveSafeNquUrl(body.action || `${NQU_BASE}/fnc.jsp`, `${NQU_BASE}/`);

    if (!targetUrl) {
      return {
        status: 403,
        data: { ok: false, error: "基於安全限制，不允許存取此網址或高風險功能（如修改密碼）。" },
      };
    }

    if (fncid) params.fncid = fncid;
    const ymsPair = splitYmsPair(params.yms_yms || params.yms);
    if (ymsPair) {
      if ("yms_year" in params || "yms_yms" in params) params.yms_year = ymsPair[0];
      if ("yms_sms" in params || "yms_yms" in params) params.yms_sms = ymsPair[1];
      if ("arg01" in params) params.arg01 = ymsPair[0];
      if ("arg02" in params) params.arg02 = ymsPair[1];
    }
    if ("reading" in params && !params.reading) params.reading = "reading";

    const flow = await runNquFlow({
      initialUrl: targetUrl,
      initialMethod: method,
      initialParams: params,
      autoSubmitForms: Boolean(fncid),
      maxHops: 4,
    });

    if (flow.authExpired) {
      return { status: 401, data: { ok: false, error: "登入逾時，請重新登入。" } };
    }

    const lowerPath = flow.currentUrl.toLowerCase();
    if (lowerPath.includes("ag008") && isGradesDataHtml(flow.html)) {
      return {
        status: 200,
        data: { ok: true, viewType: "grades", sessionToken: "chrome-direct-cookie", ...parseGradesHtml(flow.html, flow.terms) },
      };
    }
    if (lowerPath.includes("ag222") && isTimetableDataHtml(flow.html)) {
      return {
        status: 200,
        data: { ok: true, viewType: "timetable", sessionToken: "chrome-direct-cookie", ...parseTimetableHtml(flow.html, flow.terms) },
      };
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

    return {
      status: 200,
      data: {
        ok: true,
        viewType: "generic",
        sessionToken: "chrome-direct-cookie",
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
      },
    };
  }

  /**
   * 統一請求轉發介面：將原本發給 Cloudflare Worker 的 /api/* 請求全數轉為瀏覽器本機直連
   */
  async function request(pathAndQuery, options = {}) {
    const u = new URL(pathAndQuery, "https://local.ext");
    const pathname = u.pathname;
    let bodyObj = {};
    if (options.body && typeof options.body === "string") {
      try {
        bodyObj = JSON.parse(options.body);
      } catch {
        bodyObj = {};
      }
    } else if (options.body && typeof options.body === "object") {
      bodyObj = options.body;
    }

    if (pathname === "/api/captcha") return getCaptcha();
    if (pathname === "/api/login") return login(bodyObj);
    if (pathname === "/api/keepalive") return keepalive();
    if (pathname === "/api/logout") return logout();
    if (pathname === "/api/grades") return fetchGrades(u.searchParams.get("yms") || "");
    if (pathname === "/api/timetable") return fetchTimetable(u.searchParams.get("yms") || "");
    if (pathname === "/api/nqu") return fetchUniversal(bodyObj);

    return { status: 404, data: { ok: false, error: "不支援的本機引擎端點：" + pathname } };
  }

  window.NQU_EXT_ENGINE = {
    isExtensionRuntime: typeof chrome !== "undefined" && Boolean(chrome.runtime && chrome.runtime.id),
    request,
    getCaptcha,
    login,
    keepalive,
    logout,
    fetchGrades,
    fetchTimetable,
    fetchUniversal,
  };
})();
