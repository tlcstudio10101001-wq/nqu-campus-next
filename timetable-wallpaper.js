/* NQU E-Campus NEXT — 手機鎖屏桌布課表生成器（純本機 Canvas 繪製，零資料上傳） */
(function (global) {
  "use strict";

  const PERIOD_SLOTS = [
    { num: 1, label: "1", start: "08:10", end: "09:00", sMin: 490, eMin: 540 },
    { num: 2, label: "2", start: "09:10", end: "10:00", sMin: 550, eMin: 600 },
    { num: 3, label: "3", start: "10:10", end: "11:00", sMin: 610, eMin: 660 },
    { num: 4, label: "4", start: "11:10", end: "12:00", sMin: 670, eMin: 720 },
    { num: 5, label: "5", start: "13:30", end: "14:20", sMin: 810, eMin: 860 },
    { num: 6, label: "6", start: "14:30", end: "15:20", sMin: 870, eMin: 920 },
    { num: 7, label: "7", start: "15:30", end: "16:20", sMin: 930, eMin: 980 },
    { num: 8, label: "8", start: "16:30", end: "17:20", sMin: 990, eMin: 1040 },
    { num: 9, label: "9", start: "17:30", end: "18:20", sMin: 1050, eMin: 1100 },
    { num: 10, label: "A", start: "18:30", end: "19:20", sMin: 1110, eMin: 1160 },
    { num: 11, label: "B", start: "19:25", end: "20:15", sMin: 1165, eMin: 1215 },
    { num: 12, label: "C", start: "20:20", end: "21:10", sMin: 1220, eMin: 1270 },
    { num: 13, label: "D", start: "21:15", end: "22:05", sMin: 1275, eMin: 1325 },
  ];

  const THEMES = {
    liquid: {
      name: "深邃海灣",
      isLight: false,
      bgStops: ["#0b1422", "#14243b", "#0e1929"],
      glows: [
        [0.18, 0.16, 0.44, "rgba(56, 189, 248, 0.24)"],
        [0.86, 0.28, 0.38, "rgba(99, 102, 241, 0.18)"],
        [0.78, 0.84, 0.44, "rgba(6, 199, 85, 0.13)"],
      ],
      panelBg: "rgba(255, 255, 255, 0.055)",
      panelBorder: "rgba(255, 255, 255, 0.18)",
      gridLine: "rgba(255, 255, 255, 0.075)",
      headerBg: "rgba(255, 255, 255, 0.06)",
      textPrimary: "#f8fafc",
      textSecondary: "rgba(226, 232, 240, 0.78)",
      textMuted: "rgba(148, 163, 184, 0.76)",
      lunchBg: "rgba(255, 255, 255, 0.035)",
      lunchText: "rgba(148, 163, 184, 0.68)",
      clockColor: "rgba(248, 250, 252, 0.86)",
      palette: [
        { bg: "rgba(56, 189, 248, 0.20)", border: "rgba(125, 211, 252, 0.46)", accent: "#38bdf8", text: "#f0f9ff", room: "#bae6fd" },
        { bg: "rgba(129, 140, 248, 0.22)", border: "rgba(165, 180, 252, 0.46)", accent: "#818cf8", text: "#eef2ff", room: "#c7d2fe" },
        { bg: "rgba(52, 211, 153, 0.19)", border: "rgba(110, 231, 183, 0.44)", accent: "#34d399", text: "#ecfdf5", room: "#a7f3d0" },
        { bg: "rgba(251, 191, 36, 0.19)", border: "rgba(253, 224, 71, 0.42)", accent: "#fbbf24", text: "#fffbeb", room: "#fde68a" },
        { bg: "rgba(244, 114, 182, 0.20)", border: "rgba(249, 168, 212, 0.44)", accent: "#f472b6", text: "#fdf2f8", room: "#fbcfe8" },
        { bg: "rgba(45, 212, 191, 0.19)", border: "rgba(94, 234, 212, 0.44)", accent: "#2dd4bf", text: "#f0fdfa", room: "#99f6e4" },
        { bg: "rgba(251, 146, 60, 0.20)", border: "rgba(253, 186, 116, 0.44)", accent: "#fb923c", text: "#fff7ed", room: "#fed7aa" },
        { bg: "rgba(192, 132, 252, 0.21)", border: "rgba(216, 180, 254, 0.45)", accent: "#c084fc", text: "#faf5ff", room: "#e9d5ff" },
      ],
    },
    frost: {
      name: "晨霧冰川",
      isLight: true,
      bgStops: ["#edf4fc", "#dfe9f6", "#e8eff8"],
      glows: [
        [0.2, 0.14, 0.45, "rgba(56, 189, 248, 0.22)"],
        [0.85, 0.3, 0.4, "rgba(167, 139, 250, 0.18)"],
        [0.75, 0.85, 0.42, "rgba(52, 211, 153, 0.14)"],
      ],
      panelBg: "rgba(255, 255, 255, 0.70)",
      panelBorder: "rgba(255, 255, 255, 0.92)",
      gridLine: "rgba(15, 23, 42, 0.08)",
      headerBg: "rgba(255, 255, 255, 0.56)",
      textPrimary: "#0f172a",
      textSecondary: "rgba(30, 41, 59, 0.78)",
      textMuted: "rgba(71, 85, 105, 0.76)",
      lunchBg: "rgba(15, 23, 42, 0.035)",
      lunchText: "rgba(71, 85, 105, 0.72)",
      clockColor: "rgba(15, 23, 42, 0.82)",
      palette: [
        { bg: "rgba(224, 242, 254, 0.92)", border: "rgba(56, 189, 248, 0.55)", accent: "#0284c7", text: "#0c4a6e", room: "#0369a1" },
        { bg: "rgba(224, 231, 255, 0.92)", border: "rgba(129, 140, 248, 0.55)", accent: "#4f46e5", text: "#312e81", room: "#4338ca" },
        { bg: "rgba(209, 250, 229, 0.92)", border: "rgba(52, 211, 153, 0.55)", accent: "#059669", text: "#064e3b", room: "#047857" },
        { bg: "rgba(254, 243, 199, 0.94)", border: "rgba(245, 158, 11, 0.52)", accent: "#d97706", text: "#78350f", room: "#b45309" },
        { bg: "rgba(252, 231, 243, 0.92)", border: "rgba(244, 114, 182, 0.52)", accent: "#db2777", text: "#831843", room: "#be185d" },
        { bg: "rgba(204, 251, 241, 0.92)", border: "rgba(45, 212, 191, 0.55)", accent: "#0d9488", text: "#134e4a", room: "#0f766e" },
        { bg: "rgba(255, 237, 213, 0.94)", border: "rgba(251, 146, 60, 0.55)", accent: "#ea580c", text: "#7c2d12", room: "#c2410c" },
        { bg: "rgba(243, 232, 255, 0.92)", border: "rgba(192, 132, 252, 0.55)", accent: "#9333ea", text: "#581c87", room: "#7e22ce" },
      ],
    },
    oled: {
      name: "暗夜純黑",
      isLight: false,
      bgStops: ["#04060a", "#080c14", "#030508"],
      glows: [
        [0.5, 0.14, 0.38, "rgba(56, 189, 248, 0.10)"],
        [0.82, 0.86, 0.36, "rgba(148, 163, 184, 0.08)"],
      ],
      panelBg: "rgba(255, 255, 255, 0.03)",
      panelBorder: "rgba(255, 255, 255, 0.14)",
      gridLine: "rgba(255, 255, 255, 0.065)",
      headerBg: "rgba(255, 255, 255, 0.04)",
      textPrimary: "#f8fafc",
      textSecondary: "rgba(226, 232, 240, 0.74)",
      textMuted: "rgba(148, 163, 184, 0.70)",
      lunchBg: "rgba(255, 255, 255, 0.025)",
      lunchText: "rgba(148, 163, 184, 0.62)",
      clockColor: "rgba(248, 250, 252, 0.88)",
      palette: [
        { bg: "rgba(14, 165, 233, 0.17)", border: "rgba(56, 189, 248, 0.45)", accent: "#38bdf8", text: "#f0f9ff", room: "#7dd3fc" },
        { bg: "rgba(99, 102, 241, 0.18)", border: "rgba(129, 140, 248, 0.45)", accent: "#818cf8", text: "#eef2ff", room: "#a5b4fc" },
        { bg: "rgba(16, 185, 129, 0.17)", border: "rgba(52, 211, 153, 0.45)", accent: "#34d399", text: "#ecfdf5", room: "#6ee7b7" },
        { bg: "rgba(245, 158, 11, 0.17)", border: "rgba(251, 191, 36, 0.45)", accent: "#fbbf24", text: "#fffbeb", room: "#fcd34d" },
        { bg: "rgba(236, 72, 153, 0.17)", border: "rgba(244, 114, 182, 0.45)", accent: "#f472b6", text: "#fdf2f8", room: "#f9a8d4" },
        { bg: "rgba(20, 184, 166, 0.17)", border: "rgba(45, 212, 191, 0.45)", accent: "#2dd4bf", text: "#f0fdfa", room: "#5eead4" },
        { bg: "rgba(249, 115, 22, 0.17)", border: "rgba(251, 146, 60, 0.45)", accent: "#fb923c", text: "#fff7ed", room: "#fdba74" },
        { bg: "rgba(168, 85, 247, 0.18)", border: "rgba(192, 132, 252, 0.45)", accent: "#c084fc", text: "#faf5ff", room: "#d8b4fe" },
      ],
    },
    dusk: {
      name: "金門晚霞",
      isLight: false,
      bgStops: ["#1a1426", "#2a1d32", "#161524"],
      glows: [
        [0.2, 0.18, 0.44, "rgba(251, 146, 60, 0.22)"],
        [0.82, 0.26, 0.4, "rgba(244, 114, 182, 0.18)"],
        [0.72, 0.85, 0.42, "rgba(217, 164, 92, 0.16)"],
      ],
      panelBg: "rgba(255, 248, 240, 0.055)",
      panelBorder: "rgba(255, 228, 196, 0.20)",
      gridLine: "rgba(255, 236, 214, 0.08)",
      headerBg: "rgba(255, 244, 230, 0.06)",
      textPrimary: "#fff7ed",
      textSecondary: "rgba(254, 215, 170, 0.82)",
      textMuted: "rgba(214, 188, 200, 0.74)",
      lunchBg: "rgba(255, 240, 224, 0.035)",
      lunchText: "rgba(214, 188, 200, 0.68)",
      clockColor: "rgba(255, 247, 237, 0.88)",
      palette: [
        { bg: "rgba(251, 146, 60, 0.22)", border: "rgba(253, 186, 116, 0.48)", accent: "#fb923c", text: "#fff7ed", room: "#fed7aa" },
        { bg: "rgba(244, 114, 182, 0.22)", border: "rgba(249, 168, 212, 0.46)", accent: "#f472b6", text: "#fdf2f8", room: "#fbcfe8" },
        { bg: "rgba(251, 191, 36, 0.20)", border: "rgba(253, 224, 71, 0.44)", accent: "#fbbf24", text: "#fffbeb", room: "#fde68a" },
        { bg: "rgba(192, 132, 252, 0.22)", border: "rgba(216, 180, 254, 0.46)", accent: "#c084fc", text: "#faf5ff", room: "#e9d5ff" },
        { bg: "rgba(56, 189, 248, 0.20)", border: "rgba(125, 211, 252, 0.44)", accent: "#38bdf8", text: "#f0f9ff", room: "#bae6fd" },
        { bg: "rgba(52, 211, 153, 0.19)", border: "rgba(110, 231, 183, 0.44)", accent: "#34d399", text: "#ecfdf5", room: "#a7f3d0" },
        { bg: "rgba(251, 113, 133, 0.22)", border: "rgba(253, 164, 175, 0.46)", accent: "#fb7185", text: "#fff1f2", room: "#fecdd3" },
        { bg: "rgba(129, 140, 248, 0.22)", border: "rgba(165, 180, 252, 0.46)", accent: "#818cf8", text: "#eef2ff", room: "#c7d2fe" },
      ],
    },
  };

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function parseTimeToMinutes(str) {
    const clean = String(str || "").trim();
    const m = clean.match(/^(\d{1,2}):?(\d{2})$/);
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(min) || h > 23 || min > 59) return null;
    return h * 60 + min;
  }

  function findClosestPeriod(mins, isEnd) {
    let best = 1;
    let bestDiff = Infinity;
    for (let i = 0; i < PERIOD_SLOTS.length; i++) {
      const p = PERIOD_SLOTS[i];
      const target = isEnd ? p.eMin : p.sMin;
      const diff = Math.abs(mins - target);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = p.num;
      }
    }
    return best;
  }

  function parseSlotPeriodRange(slot) {
    const pLabel = String(slot.periodLabel || "").trim();
    /* 例：第 2-4 節、第 3 節、第 A-C 節 */
    const rangeMatch = pLabel.match(/([0-9]+|[A-Da-d])\s*[-~～至]\s*([0-9]+|[A-Da-d])/);
    const mapCode = (c) => {
      const u = String(c).toUpperCase();
      if (u === "A") return 10;
      if (u === "B") return 11;
      if (u === "C") return 12;
      if (u === "D") return 13;
      const n = parseInt(u, 10);
      return isNaN(n) ? null : n;
    };
    if (rangeMatch) {
      const s = mapCode(rangeMatch[1]);
      const e = mapCode(rangeMatch[2]);
      if (s && e && e >= s) return { startP: s, endP: e };
    }
    const singleMatch = pLabel.match(/第?\s*([0-9]+|[A-Da-d])\s*節?/);
    if (singleMatch) {
      const s = mapCode(singleMatch[1]);
      if (s && s >= 1 && s <= 13) return { startP: s, endP: s };
    }

    const tRange = String(slot.timeRange || "").trim();
    const parts = tRange.split(/[-~～]/);
    if (parts.length >= 2) {
      const sMin = parseTimeToMinutes(parts[0]);
      const eMin = parseTimeToMinutes(parts[1]);
      if (sMin !== null && eMin !== null) {
        const startP = findClosestPeriod(sMin, false);
        const endP = Math.max(startP, findClosestPeriod(eMin, true));
        return { startP, endP };
      }
    }
    return { startP: 1, endP: 1 };
  }

  function normalizeScheduleBlocks(daySchedule) {
    const safeDays = Array.isArray(daySchedule) ? daySchedule : [];
    const hasSat = Boolean(safeDays[5] && safeDays[5].length);
    const hasSun = Boolean(safeDays[6] && safeDays[6].length);
    const visibleDays = hasSun ? 7 : hasSat ? 6 : 5;

    const blocksByDay = [];
    let minPeriod = 1;
    let maxPeriod = 8;
    const courseColorMap = new Map();
    let colorIdx = 0;

    for (let d = 0; d < visibleDays; d++) {
      const raw = Array.isArray(safeDays[d]) ? safeDays[d] : [];
      const parsed = raw
        .map((slot) => {
          const range = parseSlotPeriodRange(slot);
          return {
            name: String(slot.name || "課程").trim(),
            room: String(slot.room || "").trim(),
            teacher: String(slot.teacher || "").trim(),
            timeRange: String(slot.timeRange || "").trim(),
            startP: Math.max(1, Math.min(13, range.startP)),
            endP: Math.max(1, Math.min(13, range.endP)),
          };
        })
        .sort((a, b) => a.startP - b.startP);

      const merged = [];
      parsed.forEach((item) => {
        const prev = merged[merged.length - 1];
        if (
          prev &&
          prev.name === item.name &&
          prev.room === item.room &&
          item.startP <= prev.endP + 1 &&
          !(prev.endP === 4 && item.startP === 5)
        ) {
          prev.endP = Math.max(prev.endP, item.endP);
        } else {
          merged.push({ ...item });
        }
      });

      merged.forEach((b) => {
        if (b.endP > maxPeriod) maxPeriod = b.endP;
        if (!courseColorMap.has(b.name)) {
          courseColorMap.set(b.name, colorIdx++);
        }
        b.colorIndex = courseColorMap.get(b.name);
      });

      blocksByDay.push(merged);
    }

    return {
      visibleDays,
      minPeriod,
      maxPeriod: Math.min(13, Math.max(8, maxPeriod)),
      blocksByDay,
      totalBlocks: blocksByDay.reduce((sum, arr) => sum + arr.length, 0),
    };
  }

  function wrapCanvasText(ctx, text, maxW, maxLines) {
    const str = String(text || "").trim();
    if (!str) return [];
    const lines = [];
    let current = "";
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const next = current + ch;
      if (ctx.measureText(next).width > maxW && current.length > 0) {
        lines.push(current);
        current = ch;
        if (lines.length >= maxLines) {
          const lastIdx = lines.length - 1;
          let trimmed = lines[lastIdx];
          while (trimmed.length > 1 && ctx.measureText(trimmed + "…").width > maxW) {
            trimmed = trimmed.slice(0, -1);
          }
          lines[lastIdx] = trimmed + "…";
          return lines;
        }
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function shortenRoom(room) {
    const r = String(room || "").trim();
    if (!r) return "";
    return r
      .replace(/^理工大樓\s*/i, "理工 ")
      .replace(/^綜合大樓\s*/i, "綜合 ")
      .replace(/^人文大樓\s*/i, "人文 ")
      .replace(/^管理大樓\s*/i, "管理 ")
      .replace(/^圖資大樓\s*/i, "圖資 ")
      .replace(/^楊肅斌演講廳/i, "楊肅斌廳");
  }

  function renderWallpaperCanvas(canvas, options) {
    if (!canvas) return;
    const opts = Object.assign(
      {
        daySchedule: [],
        title: "本學期個人課表",
        theme: "liquid",
        layout: "lockscreen",
        showTimeAxis: true,
        showTeacher: false,
        showClockPreview: false,
      },
      options || {}
    );

    const layout = opts.layout || "lockscreen";
    const isIpadPortrait = layout === "ipad-portrait";
    const isIpadLandscape = layout === "ipad-landscape";
    const isPoster = layout === "poster";
    const isLock = layout === "lockscreen";
    const hasClockZone = isLock || isIpadPortrait || isIpadLandscape;

    const W = isIpadLandscape ? 2388 : isIpadPortrait ? 1668 : isPoster ? 1080 : 1170;
    const H = isIpadLandscape ? 1668 : isIpadPortrait ? 2388 : isPoster ? 1920 : 2532;
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }

    const ctx = canvas.getContext("2d");
    const theme = THEMES[opts.theme] || THEMES.liquid;
    const fontSans =
      '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

    ctx.clearRect(0, 0, W, H);

    /* 1. 背景漸層與氛圍光暈 */
    const bgGrad = ctx.createLinearGradient(0, 0, W * 0.45, H);
    bgGrad.addColorStop(0, theme.bgStops[0]);
    bgGrad.addColorStop(0.52, theme.bgStops[1]);
    bgGrad.addColorStop(1, theme.bgStops[2]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    theme.glows.forEach(([rx, ry, rr, color]) => {
      const gx = W * rx;
      const gy = H * ry;
      const gr = W * rr * 1.45;
      const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      rg.addColorStop(0, color);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    });

    /* 2. 鎖屏預覽時鐘安全區指示（支援手機與 iPad 直/橫向，匯出 PNG 時自動關閉） */
    if (hasClockZone && opts.showClockPreview) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = theme.clockColor;

      if (isLock) {
        drawRoundedRect(ctx, W / 2 - 148, 36, 296, 84, 42);
        ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
        ctx.fill();
        ctx.fillStyle = theme.clockColor;
        ctx.globalAlpha = 0.75;
        ctx.font = "600 42px " + fontSans;
        ctx.fillText("9月14日 星期一", W / 2, 198);
        ctx.globalAlpha = 0.92;
        ctx.font = "700 228px " + fontSans;
        ctx.fillText("09:41", W / 2, 248);
        ctx.globalAlpha = 0.56;
        ctx.font = "600 24px " + fontSans;
        ctx.fillText("▲ 鎖屏時鐘安全留白區（下載桌布時會自動隱藏此預覽）", W / 2, 514);
      } else if (isIpadPortrait) {
        ctx.globalAlpha = 0.74;
        ctx.font = "600 42px " + fontSans;
        ctx.fillText("9月14日 星期一", W / 2, 118);
        ctx.globalAlpha = 0.92;
        ctx.font = "700 216px " + fontSans;
        ctx.fillText("09:41", W / 2, 168);
        ctx.globalAlpha = 0.56;
        ctx.font = "600 26px " + fontSans;
        ctx.fillText("▲ iPad 直向鎖屏時鐘留白區（下載桌布時自動隱藏）", W / 2, 422);
      } else if (isIpadLandscape) {
        ctx.globalAlpha = 0.74;
        ctx.font = "600 36px " + fontSans;
        ctx.fillText("9月14日 星期一", W / 2, 56);
        ctx.globalAlpha = 0.92;
        ctx.font = "700 176px " + fontSans;
        ctx.fillText("09:41", W / 2, 96);
        ctx.globalAlpha = 0.56;
        ctx.font = "600 24px " + fontSans;
        ctx.fillText("▲ iPad 橫向鎖屏時鐘留白區（下載桌布時自動隱藏）", W / 2, 294);
      }
      ctx.restore();
    }

    /* 3. 版面計算：依手機 / 平板直向 / 平板橫向 / 9:16 滿版保留最佳安全區 */
    const data = normalizeScheduleBlocks(opts.daySchedule);
    const padX = isIpadLandscape ? 72 : isIpadPortrait ? 64 : isLock ? 46 : 44;
    const panelTop = isIpadLandscape ? 372 : isIpadPortrait ? 520 : isLock ? 620 : 186;
    const bottomSafe = isIpadLandscape ? 104 : isIpadPortrait ? 148 : isLock ? 248 : 112;
    const panelW = W - padX * 2;
    const panelH = H - panelTop - bottomSafe;

    /* 頂部學期標籤 */
    const cleanTitle = String(opts.title || "本學期個人課表")
      .replace(/（範例）/g, " · 範例")
      .trim();
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    if (hasClockZone) {
      ctx.fillStyle = theme.textMuted;
      ctx.font = "700 " + (isIpadLandscape || isIpadPortrait ? 28 : 26) + "px " + fontSans;
      ctx.fillText("NQU E-CAMPUS NEXT", padX + 8, panelTop - 42);

      ctx.textAlign = "right";
      ctx.fillStyle = theme.textSecondary;
      ctx.font = "700 " + (isIpadLandscape || isIpadPortrait ? 30 : 28) + "px " + fontSans;
      ctx.fillText(cleanTitle, W - padX - 8, panelTop - 42);
    } else {
      ctx.fillStyle = theme.textMuted;
      ctx.font = "800 26px " + fontSans;
      ctx.fillText("NQU E-CAMPUS NEXT · 國立金門大學", padX + 6, 72);

      ctx.fillStyle = theme.textPrimary;
      ctx.font = "800 46px " + fontSans;
      ctx.fillText(cleanTitle, padX + 6, 128);
    }
    ctx.restore();

    /* 4. Liquid Glass 課表主面板 */
    ctx.save();
    drawRoundedRect(ctx, padX, panelTop, panelW, panelH, 42);
    ctx.fillStyle = theme.panelBg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = theme.panelBorder;
    ctx.stroke();

    /* 頂部玻璃折射高光 */
    ctx.clip();
    const sheen = ctx.createLinearGradient(0, panelTop, 0, panelTop + 220);
    sheen.addColorStop(0, theme.isLight ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.10)");
    sheen.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(padX, panelTop, panelW, 220);

    /* 5. 網格座標計算 */
    const dayLabels = ["一", "二", "三", "四", "五", "六", "日"];
    const headerH = 74;
    const axisW = opts.showTimeAxis ? 106 : 64;
    const gridLeft = padX + axisW;
    const gridW = panelW - axisW - 14;
    const colW = gridW / data.visibleDays;

    const totalPeriods = data.maxPeriod - data.minPeriod + 1;
    const hasLunchBreak = data.minPeriod <= 4 && data.maxPeriod >= 5;
    const lunchH = hasLunchBreak ? 36 : 0;
    const bodyTop = panelTop + headerH;
    const bodyH = panelH - headerH - 18;
    const rowH = (bodyH - lunchH) / totalPeriods;

    function getPeriodTopY(pNum) {
      const idx = pNum - data.minPeriod;
      const extra = hasLunchBreak && pNum >= 5 ? lunchH : 0;
      return bodyTop + idx * rowH + extra;
    }

    /* 星期標題列 */
    ctx.fillStyle = theme.headerBg;
    ctx.fillRect(padX, panelTop, panelW, headerH);
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, bodyTop);
    ctx.lineTo(padX + panelW, bodyTop);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.textMuted;
    ctx.font = "700 23px " + fontSans;
    ctx.fillText("節次", padX + axisW / 2, panelTop + headerH / 2);

    for (let d = 0; d < data.visibleDays; d++) {
      const cx = gridLeft + colW * d + colW / 2;
      ctx.fillStyle = theme.textPrimary;
      ctx.font = "800 30px " + fontSans;
      ctx.fillText("週" + dayLabels[d], cx, panelTop + headerH / 2);

      if (d > 0) {
        ctx.strokeStyle = theme.gridLine;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(gridLeft + colW * d, panelTop + 16);
        ctx.lineTo(gridLeft + colW * d, panelTop + panelH - 16);
        ctx.stroke();
      }
    }

    /* 橫向節次格線與左側時間軸 */
    for (let p = data.minPeriod; p <= data.maxPeriod; p++) {
      const slotMeta = PERIOD_SLOTS[p - 1];
      const y = getPeriodTopY(p);

      if (p > data.minPeriod) {
        ctx.strokeStyle = theme.gridLine;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(padX + 14, y);
        ctx.lineTo(padX + panelW - 14, y);
        ctx.stroke();
      }

      const midY = y + rowH / 2;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (opts.showTimeAxis) {
        ctx.fillStyle = theme.textPrimary;
        ctx.font = "800 26px " + fontSans;
        ctx.fillText(slotMeta ? slotMeta.label : String(p), padX + axisW / 2, midY - 14);
        ctx.fillStyle = theme.textMuted;
        ctx.font = "600 18px " + fontSans;
        ctx.fillText(slotMeta ? slotMeta.start : "", padX + axisW / 2, midY + 15);
      } else {
        ctx.fillStyle = theme.textSecondary;
        ctx.font = "800 26px " + fontSans;
        ctx.fillText(slotMeta ? slotMeta.label : String(p), padX + axisW / 2, midY);
      }
    }

    /* 午休分隔條 */
    if (hasLunchBreak) {
      const lunchY = getPeriodTopY(4) + rowH;
      ctx.fillStyle = theme.lunchBg;
      ctx.fillRect(padX, lunchY, panelW, lunchH);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme.lunchText;
      ctx.font = "700 20px " + fontSans;
      ctx.fillText("午休  12:00 – 13:30", gridLeft + gridW / 2, lunchY + lunchH / 2);
    }

    /* 6. 繪製每一堂課的液態玻璃色塊 */
    const cardGapX = data.visibleDays >= 6 ? 6 : 8;
    const cardGapY = 6;

    for (let d = 0; d < data.visibleDays; d++) {
      const blocks = data.blocksByDay[d] || [];
      blocks.forEach((b) => {
        const yTop = getPeriodTopY(b.startP) + cardGapY;
        const yBottom = getPeriodTopY(b.endP) + rowH - cardGapY;
        const bx = gridLeft + colW * d + cardGapX;
        const bw = colW - cardGapX * 2;
        const bh = Math.max(48, yBottom - yTop);
        const pal = theme.palette[b.colorIndex % theme.palette.length];

        /* 課程卡片外框 */
        drawRoundedRect(ctx, bx, yTop, bw, bh, 20);
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = pal.border;
        ctx.stroke();

        /* 左側微發光色條 */
        drawRoundedRect(ctx, bx + 6, yTop + 12, 6, Math.max(20, bh - 24), 3);
        ctx.fillStyle = pal.accent;
        ctx.fill();

        /* 課程名稱與教室文字（依欄位寬度與節數自適應字級） */
        const innerX = bx + (isIpadLandscape ? 24 : 20);
        const innerW = bw - (isIpadLandscape ? 34 : 28);
        const span = b.endP - b.startP + 1;
        const isNarrow = data.visibleDays >= 6 && !isIpadLandscape && !isIpadPortrait;
        const scaleBoost = isIpadLandscape ? 1.12 : isIpadPortrait ? 1.08 : 1;
        const titleSize = Math.round((isNarrow ? 21 : span >= 2 ? 27 : 23) * scaleBoost);
        const titleLineH = Math.round(titleSize * 1.24);
        const roomSize = Math.round((isNarrow ? 18 : 21) * scaleBoost);
        const teacherSize = Math.round((isNarrow ? 16 : 18) * scaleBoost);

        const roomStr = shortenRoom(b.room);
        const hasTeacher = opts.showTeacher && b.teacher;
        const footerH = (roomStr ? roomSize + 10 : 0) + (hasTeacher ? teacherSize + 6 : 0);
        const availTitleH = Math.max(titleLineH, bh - 24 - footerH);
        const maxTitleLines = Math.max(1, Math.min(4, Math.floor(availTitleH / titleLineH)));

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = pal.text;
        ctx.font = "800 " + titleSize + "px " + fontSans;
        const titleLines = wrapCanvasText(ctx, b.name, innerW, maxTitleLines);

        const contentTotalH = titleLines.length * titleLineH + (footerH ? footerH + 6 : 0);
        let curY = yTop + Math.max(12, Math.min(20, (bh - contentTotalH) / 2));

        titleLines.forEach((line) => {
          ctx.fillText(line, innerX, curY);
          curY += titleLineH;
        });

        /* 教室資訊（最重要：靠底或緊跟標題下方，高對比易掃視） */
        if (roomStr) {
          curY += 6;
          ctx.fillStyle = pal.room;
          ctx.font = "700 " + roomSize + "px " + fontSans;
          const roomLines = wrapCanvasText(ctx, roomStr, innerW, 2);
          roomLines.forEach((rl) => {
            if (curY + roomSize <= yTop + bh - 8) {
              ctx.fillText(rl, innerX, curY);
              curY += roomSize + 4;
            }
          });
        }

        if (hasTeacher && curY + teacherSize <= yTop + bh - 8) {
          ctx.fillStyle = theme.textMuted;
          ctx.font = "600 " + teacherSize + "px " + fontSans;
          const tLine = wrapCanvasText(ctx, b.teacher, innerW, 1)[0];
          if (tLine) ctx.fillText(tLine, innerX, curY + 2);
        }
      });
    }

    if (data.totalBlocks === 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme.textMuted;
      ctx.font = "700 32px " + fontSans;
      ctx.fillText("目前尚無排課資料", gridLeft + gridW / 2, bodyTop + bodyH / 2);
    }

    ctx.restore();

    /* 7. 底部安全區簽名（避開手電筒與相機按鈕） */
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (isLock) {
      if (opts.showClockPreview) {
        /* 模擬底部手電筒與相機按鈕 */
        const btnY = H - 154;
        [152, W - 152].forEach((bx) => {
          ctx.beginPath();
          ctx.arc(bx, btnY, 54, 0, Math.PI * 2);
          ctx.fillStyle = theme.isLight ? "rgba(15,23,42,0.12)" : "rgba(255,255,255,0.14)";
          ctx.fill();
        });
        drawRoundedRect(ctx, W / 2 - 190, H - 38, 380, 12, 6);
        ctx.fillStyle = theme.isLight ? "rgba(15,23,42,0.28)" : "rgba(255,255,255,0.42)";
        ctx.fill();
      }
      ctx.fillStyle = theme.textMuted;
      ctx.font = "700 22px " + fontSans;
      ctx.fillText("金大校務 NEXT · 本機繪製・不留存個資", W / 2, panelTop + panelH + 46);
    } else if (isIpadPortrait || isIpadLandscape) {
      if (opts.showClockPreview) {
        drawRoundedRect(ctx, W / 2 - 220, H - 34, 440, 10, 5);
        ctx.fillStyle = theme.isLight ? "rgba(15,23,42,0.26)" : "rgba(255,255,255,0.38)";
        ctx.fill();
      }
      ctx.fillStyle = theme.textMuted;
      ctx.font = "700 24px " + fontSans;
      ctx.fillText("金大校務 NEXT · iPad / 平板鎖屏課表（本機繪製）", W / 2, panelTop + panelH + (isIpadLandscape ? 46 : 58));
    } else {
      ctx.fillStyle = theme.textMuted;
      ctx.font = "700 24px " + fontSans;
      ctx.fillText("金大校務 NEXT · nqu-campus-next", W / 2, H - 56);
    }
    ctx.restore();
  }

  function exportWallpaperBlob(options) {
    return new Promise((resolve) => {
      const off = document.createElement("canvas");
      renderWallpaperCanvas(off, Object.assign({}, options, { showClockPreview: false }));
      if (off.toBlob) {
        off.toBlob((blob) => resolve({ blob, dataUrl: off.toDataURL("image/png") }), "image/png");
      } else {
        resolve({ blob: null, dataUrl: off.toDataURL("image/png") });
      }
    });
  }

  global.NQUWallpaper = {
    THEMES,
    renderWallpaperCanvas,
    exportWallpaperBlob,
  };
})(window);
