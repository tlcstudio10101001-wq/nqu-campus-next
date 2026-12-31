(function () {
      "use strict";

      /* =====================================================================
       * 1. LINE LIFF 與 Cloudflare Workers 無狀態反向代理設定
       * ===================================================================== */
      const LIFF_ID = "YOUR_LIFF_ID_HERE"; // 填入 LINE Developers Console 的 LIFF ID
      const WORKER_API_BASE = "chrome-direct";
      /* Chrome Extension 本機直連適配器：直接透過 NQU_EXT_ENGINE 連線金大，零中繼代理 */
      async function nquFetch(pathAndQuery, options = {}) {
        if (window.NQU_EXT_ENGINE && window.NQU_EXT_ENGINE.isExtensionRuntime) {
          const r = await window.NQU_EXT_ENGINE.request(pathAndQuery, options);
          return {
            ok: r.status >= 200 && r.status < 300,
            status: r.status,
            async json() { return r.data; },
          };
        }
        throw new Error("EXT_NOT_INSTALLED");
      }

      const MAX_SUBJECTS = 8;

      const liffState = {
        sdkLoaded: typeof window.liff !== "undefined",
        initialized: false,
        inLineClient: /Line\//i.test(navigator.userAgent || ""),
      };

      const PRESETS = {
        honor: [
          { name: "演算法設計", credit: 3, score: 97 },
          { name: "資料庫系統", credit: 3, score: 95 },
          { name: "金門學概論", credit: 2, score: 96 },
          { name: "網頁前端實務", credit: 3, score: 94 },
        ],
        steady: [
          { name: "作業系統", credit: 3, score: 83 },
          { name: "網頁程式設計", credit: 3, score: 88 },
          { name: "通識美學賞析", credit: 2, score: 85 },
          { name: "微積分（一）", credit: 3, score: 74 },
        ],
        clutch: [
          { name: "工程數學", credit: 3, score: 61 },
          { name: "資料結構", credit: 3, score: 63 },
          { name: "計算機組織", credit: 3, score: 66 },
          { name: "桌球與體適能", credit: 1, score: 71 },
        ],
        rescue: [
          { name: "線性代數", credit: 3, score: 48 },
          { name: "離散數學", credit: 3, score: 54 },
          { name: "普通物理", credit: 3, score: 50 },
          { name: "大一英文", credit: 2, score: 60 },
        ],
      };

      const DEMO_TIMETABLE = [
        [
          { periodLabel: "第 2-4 節", timeRange: "09:10-12:00", name: "演算法設計", teacher: "範例教授", room: "理工大樓 E304" },
          { periodLabel: "第 5-7 節", timeRange: "13:30-16:20", name: "資料庫系統", teacher: "範例教授", room: "理工大樓 E202" },
        ],
        [
          { periodLabel: "第 3-4 節", timeRange: "10:10-12:00", name: "金門學概論", teacher: "範例教授", room: "綜合大樓 R105" },
        ],
        [
          { periodLabel: "第 5-7 節", timeRange: "13:30-16:20", name: "網頁前端實務", teacher: "範例教授", room: "理工大樓 E308" },
        ],
        [
          { periodLabel: "第 2-3 節", timeRange: "09:10-11:00", name: "通識美學賞析", teacher: "範例教授", room: "人文大樓 B102" },
        ],
        [
          { periodLabel: "第 6-7 節", timeRange: "14:30-16:20", name: "桌球與體適能", teacher: "範例教授", room: "體育館" },
        ],
        [],
        [],
      ];

      const DEMO_MENU_GROUPS = [
        {
          title: "全校課表查詢",
          items: [
            { code: "AG302", label: "教室課表查詢", directAction: "https://select.nqu.edu.tw/kmkuas/ag_pro/ag302.jsp" },
            { code: "AG304", label: "班級課表查詢", directAction: "https://select.nqu.edu.tw/kmkuas/ag_pro/ag304.jsp" },
            { code: "AG203", label: "年級課表／課程查詢", directAction: "https://select.nqu.edu.tw/kmkuas/ag_pro/ag203.jsp" },
          ],
        },
        {
          title: "教務與成績查詢",
          items: [
            { code: "AG008", label: "學期成績查詢" },
            { code: "AG222", label: "個人學期課表" },
            { code: "AG102", label: "歷年成績單查詢" },
            { code: "AG103", label: "歷年修課與學分" },
          ],
        },
        {
          title: "學務與出缺勤",
          items: [
            { code: "0A001", label: "缺曠課紀錄查詢" },
            { code: "CK001", label: "獎懲與操行紀錄" },
          ],
        },
      ];

      const DEMO_GENERIC_PAGES = {
        AG302: {
          title: "教室課表查詢（範例）",
          headers: ["節次", "週一", "週二", "週三", "週四", "週五"],
          rows: [
            ["第 2-4 節", "演算法設計 (E304)", "—", "作業系統 (E304)", "—", "專題研討 (E304)"],
            ["第 5-7 節", "資料庫系統 (E304)", "—", "網頁前端實務 (E304)", "—", "—"],
          ],
        },
        AG304: {
          title: "班級課表查詢（範例）",
          headers: ["節次", "科目名稱", "教室", "教師"],
          rows: [
            ["週一 2-4", "演算法設計", "理工大樓 E304", "範例教授"],
            ["週二 3-4", "金門學概論", "綜合大樓 R105", "範例教授"],
            ["週三 5-7", "網頁前端實務", "理工大樓 E308", "範例教授"],
          ],
        },
        AG203: {
          title: "年級課表／課程查詢（範例）",
          headers: ["學制／科系", "科目名稱", "學分", "上課時間"],
          rows: [
            ["日間部學士班 · 資工系", "演算法設計", "3.0", "週一 2-4"],
            ["日間部學士班 · 資工系", "資料庫系統", "3.0", "週一 5-7"],
          ],
        },
        AG102: {
          title: "歷年成績單查詢（範例）",
          headers: ["學期", "科目名稱", "學分", "必選修", "成績"],
          rows: [
            ["113-2", "作業系統", "3.0", "必修", "83"],
            ["113-2", "網頁程式設計", "3.0", "選修", "88"],
            ["113-2", "通識美學賞析", "2.0", "通識", "85"],
            ["113-1", "資料結構", "3.0", "必修", "91"],
          ],
        },
        AG103: {
          title: "歷年修課與學分摘要（範例）",
          headers: ["類別", "應修學分", "已得學分", "狀態"],
          rows: [
            ["專業必修", "68", "48", "進行中"],
            ["專業選修", "32", "21", "進行中"],
            ["通識博雅", "28", "22", "進行中"],
          ],
        },
        "0A001": {
          title: "缺曠課紀錄查詢（範例）",
          headers: ["日期", "科目名稱", "節次", "假別"],
          rows: [["本學期", "全部課程", "0 節", "全勤無缺曠 ✨"]],
        },
        CK001: {
          title: "獎懲與操行紀錄（範例）",
          headers: ["學期", "項目", "說明"],
          rows: [["114-1", "操行成績", "88 分（尚無懲處紀錄）"]],
        },
      };

      const DEMO_COURSE_LIST = [
        { code: "CS301", name: "演算法設計", credits: 3, hours: 3, type: "必修", timeStr: "週一 2-4", teacher: "範例教授", room: "理工大樓 E304" },
        { code: "CS305", name: "資料庫系統", credits: 3, hours: 3, type: "必修", timeStr: "週一 5-7", teacher: "範例教授", room: "理工大樓 E202" },
        { code: "GE108", name: "金門學概論", credits: 2, hours: 2, type: "通識", timeStr: "週二 3-4", teacher: "範例教授", room: "綜合大樓 R105" },
        { code: "CS312", name: "網頁前端實務", credits: 3, hours: 3, type: "選修", timeStr: "週三 5-7", teacher: "範例教授", room: "理工大樓 E308" },
      ];

      const IS_LOCALHOST = ["127.0.0.1", "localhost"].includes(window.location.hostname);
      const DESKTOP_BP = 880;
      const WIDE_BP = 1120;
      const isDesktopLayout = () => window.innerWidth >= DESKTOP_BP;
      const isWideDesktop = () => window.innerWidth >= WIDE_BP;
      let lastWasDesktop = isDesktopLayout();
      let lastWasWide = isWideDesktop();

      const state = {
        loggedIn: false,
        isDemo: false,
        sessionToken: "", // 僅存於記憶體，關閉頁面立即銷毀
        selectedSystem: "campus",
        activeTab: "timetable",
        semester: "114-1 學期成績",
        selectedDay: (() => {
          const d = new Date().getDay();
          return d === 0 ? 0 : Math.min(d - 1, 4);
        })(),
        ttViewMode: isWideDesktop() ? "weekly" : "daily",
        showName: true,
        nickname: "金門大學同學",
        subjects: PRESETS.honor.map((s) => ({ ...s })),
        daySchedule: DEMO_TIMETABLE,
        courseList: DEMO_COURSE_LIST,
        timetableTitle: "本學期個人課表（範例）",
        menuGroups: DEMO_MENU_GROUPS,
        menuFormAction: "",
        menuHiddenFields: {},
        lastGenericData: null,
        lastGenericForm: null,
        diagnostics: {
          login: null,
          grades: null,
          timetable: null,
          generic: null,
        },
      };

      /* DOM 節點 */
      const envStrip = document.getElementById("envStrip");
      const envText = document.getElementById("envText");
      const btnCopyUrl = document.getElementById("btnCopyUrl");
      const btnLogout = document.getElementById("btnLogout");

      const loginView = document.getElementById("loginView");
      const dashboardView = document.getElementById("dashboardView");
      const loginForm = document.getElementById("loginForm");
      const studentIdInput = document.getElementById("studentId");
      const studentPwdInput = document.getElementById("studentPwd");
      const captchaInput = document.getElementById("captchaInput");
      const captchaDisplay = document.getElementById("captchaDisplay");
      const loginError = document.getElementById("loginError");
      const btnLoginSubmit = document.getElementById("btnLoginSubmit");
      const btnQuickDemo = document.getElementById("btnQuickDemo");
      const sysTabs = Array.from(document.querySelectorAll(".sys-tab"));
      const sysTabThumb = document.getElementById("sysTabThumb");
      const dashTabThumb = document.getElementById("dashTabThumb");
      const topBarEl = document.querySelector(".top-bar");
      const shareModalSheet = document.getElementById("shareModalSheet");
      const sheetGrabber = document.getElementById("sheetGrabber");

      function positionSlidingThumb(thumbEl, activeBtn) {
        if (!thumbEl || !activeBtn) return;
        const w = activeBtn.offsetWidth;
        const x = activeBtn.offsetLeft;
        if (w <= 0) return;
        thumbEl.style.width = w + "px";
        thumbEl.style.transform = "translate3d(" + x + "px, 0, 0)";
      }

      function syncAllThumbs() {
        const activeSys = sysTabs.find((t) => t.classList.contains("active")) || sysTabs[0];
        positionSlidingThumb(sysTabThumb, activeSys);
        const activeDash = dashTabs.find((t) => t.classList.contains("active")) || dashTabs[0];
        positionSlidingThumb(dashTabThumb, activeDash);
      }

      const studentGreeting = document.getElementById("studentGreeting");
      const studentSubMeta = document.getElementById("studentSubMeta");
      const semesterSelect = document.getElementById("semesterSelect");
      const dashTabs = Array.from(document.querySelectorAll(".dash-tab"));
      const tabPanels = {
        timetable: document.getElementById("tabTimetable"),
        grades: document.getElementById("tabGrades"),
        all: document.getElementById("tabAll"),
        ecampus: document.getElementById("tabEcampus"),
      };

      const kpiAvg = document.getElementById("kpiAvg");
      const kpiPass = document.getElementById("kpiPass");
      const kpiStatus = document.getElementById("kpiStatus");
      const gradeListDisplay = document.getElementById("gradeListDisplay");
      const timetableHeading = document.getElementById("timetableHeading");
      const btnExportIcs = document.getElementById("btnExportIcs");
      const btnOpenWallpaper = document.getElementById("btnOpenWallpaper");
      const btnExportCalDesktop = document.getElementById("btnExportCalDesktop");
      const btnTtWeekly = document.getElementById("btnTtWeekly");
      const btnTtDaily = document.getElementById("btnTtDaily");
      const btnTtCourses = document.getElementById("btnTtCourses");
      const btnTtCalendar = document.getElementById("btnTtCalendar");
      const weeklyGridWrap = document.getElementById("weeklyGridWrap");
      const ttUpcomingBox = document.getElementById("ttUpcomingBox");
      const ttUpcomingList = document.getElementById("ttUpcomingList");
      const btnOpenCalInline = document.getElementById("btnOpenCalInline");
      const ttCalendarPane = document.getElementById("ttCalendarPane");
      const ttCalRibbon = document.getElementById("ttCalRibbon");
      const dayPills = document.getElementById("dayPills");
      const timetableList = document.getElementById("timetableList");
      const courseSummaryList = document.getElementById("courseSummaryList");

      const menuBrowserCard = document.getElementById("menuBrowserCard");
      const menuCountLabel = document.getElementById("menuCountLabel");
      const menuSearchInput = document.getElementById("menuSearchInput");
      const menuGroupsContainer = document.getElementById("menuGroupsContainer");
      const genericViewerCard = document.getElementById("genericViewerCard");
      const genericTitle = document.getElementById("genericTitle");
      const btnBackToMenu = document.getElementById("btnBackToMenu");
      const genericForm = document.getElementById("genericForm");
      const genericFilterWrap = document.getElementById("genericFilterWrap");
      const genericRowSearch = document.getElementById("genericRowSearch");
      const genericCardsWrap = document.getElementById("genericCardsWrap");
      const devDebugBar = document.getElementById("devDebugBar");
      const btnCopyDebug = document.getElementById("btnCopyDebug");
      const dashDebugBar = document.getElementById("dashDebugBar");
      const dashDebugStatus = document.getElementById("dashDebugStatus");
      const btnCopyDashDebug = document.getElementById("btnCopyDashDebug");
      const btnOpenShareModal = document.getElementById("btnOpenShareModal");

      const shareModal = document.getElementById("shareModal");
      const btnCloseModal = document.getElementById("btnCloseModal");
      const toggleShowName = document.getElementById("toggleShowName");
      const nameInputWrap = document.getElementById("nameInputWrap");
      const inputNickname = document.getElementById("inputNickname");
      const canvas = document.getElementById("gradeCanvas");
      const ctx = canvas.getContext("2d");
      const btnDownload = document.getElementById("btnDownload");
      const btnShare = document.getElementById("btnShare");
      const modalToast = document.getElementById("modalToast");
      const globalToast = document.getElementById("globalToast");

      /* 載入本地透明品牌浮水印（同源 SVG） */
      const watermarkImg = new Image();
      let watermarkReady = false;
      watermarkImg.onload = function () {
        watermarkReady = true;
        if (!shareModal.classList.contains("hidden")) renderGradeCard();
      };
      watermarkImg.src = "./assets/logo-transparent.svg";

      /* =====================================================================
       * 2. LINE LIFF 初始化與環境相容提示
       * ===================================================================== */
      async function initLiff() {
        const inExt = Boolean(window.NQU_EXT_ENGINE && window.NQU_EXT_ENGINE.isExtensionRuntime);
        if (inExt) {
          envStrip.classList.add("is-line");
          envText.textContent = "Chrome 擴充功能本機直連模式 · 零中繼伺服器";
        } else {
          envStrip.classList.remove("is-line");
          envText.textContent = "本機預覽模式 · 安裝 Chrome 擴充即可直連金大";
        }
      }

      document.querySelectorAll("[data-campus-link]").forEach((anchor) => {
        anchor.addEventListener("click", function (event) {
          const url = anchor.getAttribute("data-campus-link");
          if (liffState.initialized && liffState.inLineClient && window.liff && typeof window.liff.openWindow === "function") {
            event.preventDefault();
            window.liff.openWindow({ url, external: true });
          }
        });
      });

      btnCopyUrl.addEventListener("click", async function () {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText("https://tlcstudio10101001-wq.github.io/nqu-campus-next/");
            showToast(globalToast, "已複製金大校務 NEXT 官網連結，歡迎分享給同學！", false);
          }
        } catch (e) {
          showToast(globalToast, "請直接複製瀏覽器網址列分享到 LINE。", false);
        }
      });

      /* =====================================================================
       * 3. 登入頁互動（直連 Cloudflare Workers 無狀態代理，取得學校真實驗證碼）
       * ===================================================================== */
      function showLoginError(msg) {
        if (!msg) {
          loginError.classList.add("hidden");
          loginError.textContent = "";
          return;
        }
        loginError.textContent = msg;
        loginError.classList.remove("hidden");
      }

      async function loadRealCaptcha() {
        captchaDisplay.textContent = "載入中…";
        state.sessionToken = "";
        if (!WORKER_API_BASE) {
          captchaDisplay.textContent = "未設定代理";
          return;
        }
        try {
          const res = await nquFetch("/api/captcha", { method: "GET" });
          const data = await res.json();
          if (!res.ok || !data.ok || !data.captchaImage) {
            throw new Error(data.error || "無法載入驗證碼");
          }
          state.sessionToken = data.sessionToken || "";
          captchaDisplay.innerHTML = "";
          const img = document.createElement("img");
          img.src = data.captchaImage;
          img.alt = "國立金門大學校務系統驗證碼";
          captchaDisplay.appendChild(img);
        } catch (err) {
          captchaDisplay.textContent = "點此重試";
          if (err && err.message === "EXT_NOT_INSTALLED") { captchaDisplay.textContent = "擴充模式可用"; } else { showLoginError("暫時無法取得學校驗證碼，請點擊圖片重試或先點下方「試看範例畫面」。"); }
        }
      }

      captchaDisplay.addEventListener("click", function () {
        showLoginError("");
        loadRealCaptcha();
      });
      captchaDisplay.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          showLoginError("");
          loadRealCaptcha();
        }
      });

      sysTabs.forEach((tab) => {
        tab.addEventListener("click", function () {
          state.selectedSystem = tab.getAttribute("data-sys");
          sysTabs.forEach((t) => {
            const active = t === tab;
            t.classList.toggle("active", active);
            t.setAttribute("aria-selected", active ? "true" : "false");
          });
          positionSlidingThumb(sysTabThumb, tab);
          btnLoginSubmit.textContent =
            state.selectedSystem === "ecampus"
              ? "前往數位教學平臺 eCampus ↗"
              : "登入校務系統";
        });
      });

      function updateDashDebugBar() {
        if (!IS_LOCALHOST || state.isDemo || !state.loggedIn) {
          dashDebugBar.classList.add("hidden");
          return;
        }
        const menuCnt = (state.menuGroups || []).reduce((s, g) => s + (g.items?.length || 0), 0);
        const gradeCnt = (state.subjects || []).length;
        const ttCnt = (state.daySchedule || []).reduce((s, d) => s + (d?.length || 0), 0);
        dashDebugStatus.textContent = "本機診斷：選單 " + menuCnt + " 項 · 成績 " + gradeCnt + " 科 · 課表 " + ttCnt + " 節";
        dashDebugBar.classList.remove("hidden");
      }

      btnCopyDashDebug.addEventListener("click", async function () {
        const snippet = JSON.stringify(state.diagnostics, null, 2);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(snippet);
            showToast(globalToast, "已複製去個資連線診斷（不含學號、姓名、成績），可直接貼給開發者排查！", false);
          } else {
            showToast(globalToast, snippet.slice(0, 300), false);
          }
        } catch (e) {
          showToast(globalToast, "無法自動複製，請確認瀏覽器剪貼簿權限。", false);
        }
      });

      function showDashboardShell(isDemo, labelName) {
        state.loggedIn = true;
        state.isDemo = isDemo;
        state.nickname = labelName || "金門大學同學";
        inputNickname.value = state.nickname;
        studentGreeting.textContent = labelName ? labelName + "，你好" : "金大同窗，你好";
        studentSubMeta.textContent = isDemo
          ? "範例預覽資料 · 登入後即顯示您的真實成績"
          : "Chrome 本機直連金大系統 · 零中繼不存帳密";

        loginView.classList.add("hidden");
        dashboardView.classList.remove("hidden");
        document.body.classList.add("is-dashboard");
        btnLogout.classList.remove("hidden");
        switchDashTab("timetable", true);
        updateDashDebugBar();
        requestAnimationFrame(syncAllThumbs);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }

      function enterDemoMode() {
        studentPwdInput.value = "";
        showLoginError("");
        state.semester = "114-1 學期成績";
        state.subjects = PRESETS.honor.map((s) => ({ ...s }));
        state.daySchedule = DEMO_TIMETABLE;
        state.courseList = DEMO_COURSE_LIST;
        state.timetableTitle = "本學期個人課表（範例）";
        state.menuGroups = DEMO_MENU_GROUPS;
        semesterSelect.innerHTML =
          '<option value="114-1 學期成績">114-1 學期（範例）</option>' +
          '<option value="113-2 學期成績">113-2 學期（範例）</option>';
        showDashboardShell(true, "金門大學同學");
        renderGradesView();
        renderTimetableView();
        renderMenuTree("");
      }

      async function fetchLiveGrades(yms) {
        const query = yms ? "?yms=" + encodeURIComponent(yms) : "";
        const res = await nquFetch("/api/grades" + query, {
          headers: { "X-NQU-Session": state.sessionToken },
        });
        const data = await res.json();
        state.diagnostics.grades = {
          httpStatus: res.status,
          ok: Boolean(data.ok),
          matchedTarget: Boolean(data.matchedTarget),
          courseCount: Array.isArray(data.courses) ? data.courses.length : 0,
          termCount: Array.isArray(data.terms) ? data.terms.length : 0,
          error: data.error || null,
          trace: data.debugTrace || null,
        };
        if (data.sessionToken) {
          state.sessionToken = data.sessionToken;
          state.lastActivityAt = Date.now();
          persistSessionState();
        }
        if (!res.ok || !data.ok) {
          if (res.status === 401) clearPersistedSession();
          updateDashDebugBar();
          const err = new Error(data.error || "成績讀取失敗");
          err.status = res.status;
          throw err;
        }
        state.semester = data.term || "本學期成績";
        state.subjects = (data.courses || []).map((c) => ({
          name: c.name,
          credit: c.credits,
          score: c.scoreNum,
          scoreRaw: c.scoreRaw,
          isPending: c.isPending,
          type: c.type,
        }));
        if (data.studentInfo) {
          const nameMatch = data.studentInfo.match(/姓名[：:\s]*([^\s]+)/);
          if (nameMatch && nameMatch[1]) {
            state.nickname = nameMatch[1];
            studentGreeting.textContent = nameMatch[1] + " 同學，你好";
          }
        }
        if (Array.isArray(data.terms) && data.terms.length > 0 && !yms) {
          semesterSelect.innerHTML = "";
          data.terms.forEach((t) => {
            const opt = document.createElement("option");
            opt.value = t.value;
            opt.textContent = t.label;
            if (t.selected) opt.selected = true;
            semesterSelect.appendChild(opt);
          });
        }
        renderGradesView();
        updateDashDebugBar();
      }

      async function fetchLiveTimetable(yms) {
        const query = yms ? "?yms=" + encodeURIComponent(yms) : "";
        const res = await nquFetch("/api/timetable" + query, {
          headers: { "X-NQU-Session": state.sessionToken },
        });
        const data = await res.json();
        state.diagnostics.timetable = {
          httpStatus: res.status,
          ok: Boolean(data.ok),
          matchedTarget: Boolean(data.matchedTarget),
          courseListCount: Array.isArray(data.courseList) ? data.courseList.length : 0,
          slotCount: Array.isArray(data.daySchedule) ? data.daySchedule.reduce((s, d) => s + (d?.length || 0), 0) : 0,
          termCount: Array.isArray(data.terms) ? data.terms.length : 0,
          error: data.error || null,
          trace: data.debugTrace || null,
        };
        if (data.sessionToken) {
          state.sessionToken = data.sessionToken;
          state.lastActivityAt = Date.now();
          persistSessionState();
        }
        if (!res.ok || !data.ok) {
          if (res.status === 401) clearPersistedSession();
          updateDashDebugBar();
          const err = new Error(data.error || "課表讀取失敗");
          err.status = res.status;
          throw err;
        }
        state.timetableTitle = data.term || "本學期個人課表";
        if (Array.isArray(data.daySchedule) && data.daySchedule.length === 7) {
          state.daySchedule = data.daySchedule;
        }
        if (Array.isArray(data.courseList)) {
          state.courseList = data.courseList;
        }
        renderTimetableView();
        updateDashDebugBar();
      }

      loginForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        showLoginError("");

        if (state.selectedSystem === "ecampus") {
          const url = "https://ecampus.nqu.edu.tw/";
          if (liffState.initialized && liffState.inLineClient && window.liff && window.liff.openWindow) {
            window.liff.openWindow({ url, external: true });
          } else {
            window.open(url, "_blank", "noopener,noreferrer");
          }
          return;
        }

        const uid = (studentIdInput.value || "").trim();
        const pwd = studentPwdInput.value || "";
        const captcha = (captchaInput.value || "").trim();

        if (!uid || !pwd || !captcha) {
          showLoginError("請完整輸入學號、密碼與圖形驗證碼（或點下方「試看範例畫面」）。");
          return;
        }

        if (!state.sessionToken) {
          showLoginError("驗證碼尚未載入完成，請點擊驗證碼圖片重新取得。");
          loadRealCaptcha();
          return;
        }

        btnLoginSubmit.disabled = true;
        btnLoginSubmit.textContent = "正在驗證登入…";

        try {
          const res = await nquFetch("/api/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              uid,
              pwd,
              captcha,
              sessionToken: state.sessionToken,
            }),
          });
          /* 立即清除密碼欄位，絕不殘留於 DOM */
          studentPwdInput.value = "";
          captchaInput.value = "";

          const data = await res.json();
          if (!res.ok || !data.ok || !data.sessionToken) {
            showLoginError(data.error || "登入失敗，請確認學號、密碼與驗證碼是否正確。");
            loadRealCaptcha();
            return;
          }

          state.sessionToken = data.sessionToken;
          state.lastActivityAt = Date.now();
          state.diagnostics = {
            login: data.debugTrace || null,
            grades: null,
            timetable: null,
            generic: null,
          };
          state.subjects = [];
          state.daySchedule = [[], [], [], [], [], [], []];
          state.courseList = [];
          state.menuGroups = Array.isArray(data.menuGroups) && data.menuGroups.length > 0 ? data.menuGroups : DEMO_MENU_GROUPS;
          state.menuFormAction = data.menuFormAction || "";
          state.menuHiddenFields = data.menuHiddenFields || {};
          showDashboardShell(false, uid);
          persistSessionState();
          startKeepaliveLoop();
          renderMenuTree("");
          gradeListDisplay.innerHTML = '<li class="empty-state">正在向金大校務系統讀取成績…</li>';
          timetableList.innerHTML = '<li class="empty-state">正在載入個人課表…</li>';

          /* 依序優先請求課表、再請求成績（配合預設首頁為課表，並避免舊版 Jaguar 併發覆寫 Session） */
          try {
            await fetchLiveTimetable("");
          } catch (tErr) {
            timetableList.innerHTML =
              '<li class="empty-state">課表讀取失敗：' +
              String(tErr.message || "請重新登入").replace(/</g, "&lt;") +
              "</li>";
            showToast(globalToast, tErr.message || "課表讀取失敗，請重新登入。", false);
          }

          try {
            await fetchLiveGrades("");
          } catch (gErr) {
            gradeListDisplay.innerHTML =
              '<li class="empty-state">成績讀取失敗：' +
              String(gErr.message || "請重新登入").replace(/</g, "&lt;") +
              "</li>";
          }
          updateDashDebugBar();
        } catch (err) {
          studentPwdInput.value = "";
          showLoginError("連線學校系統時發生異常，請稍後再試或改開學校原版網站。");
          loadRealCaptcha();
        } finally {
          btnLoginSubmit.disabled = false;
          btnLoginSubmit.textContent = "登入校務系統";
        }
      });

      btnQuickDemo.addEventListener("click", enterDemoMode);

      /* =====================================================================
       * 3-B. 行動端 Session 保活與切出 App 無縫恢復（僅暫存加密 Token 於 sessionStorage，絕不存密碼）
       * ===================================================================== */
      const SESSION_CACHE_KEY = "nqu_next_enc_session_v1";
      const KEEPALIVE_INTERVAL_MS = 4 * 60 * 1000; // 每 4 分鐘輕量心跳，維持金大伺服器 Session 活躍
      const RESUME_PING_MIN_GAP_MS = 60 * 1000;    // 切回視窗超過 60 秒立即續命
      const SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000;
      let keepaliveTimer = null;

      function persistSessionState() {
        if (!state.loggedIn || state.isDemo || !state.sessionToken) return;
        try {
          sessionStorage.setItem(
            SESSION_CACHE_KEY,
            JSON.stringify({
              sessionToken: state.sessionToken,
              nickname: state.nickname || "",
              menuGroups: state.menuGroups || [],
              menuFormAction: state.menuFormAction || "",
              menuHiddenFields: state.menuHiddenFields || {},
              savedAt: Date.now(),
            })
          );
        } catch (e) {
          /* 無痕模式或儲存受限時安全降級 */
        }
      }

      function clearPersistedSession() {
        try {
          sessionStorage.removeItem(SESSION_CACHE_KEY);
        } catch (e) {}
      }

      function stopKeepaliveLoop() {
        if (keepaliveTimer) {
          clearInterval(keepaliveTimer);
          keepaliveTimer = null;
        }
      }

      async function sendKeepalivePing() {
        if (!state.loggedIn || state.isDemo || !state.sessionToken || !WORKER_API_BASE) return;
        try {
          const res = await nquFetch("/api/keepalive", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-NQU-Session": state.sessionToken,
            },
            body: "{}",
          });
          if (res.status === 401) {
            clearPersistedSession();
            stopKeepaliveLoop();
            return;
          }
          const data = await res.json();
          if (res.ok && data.ok && data.sessionToken) {
            state.sessionToken = data.sessionToken;
            state.lastActivityAt = Date.now();
            persistSessionState();
          }
        } catch (e) {
          /* 行動網路短暫中斷時靜默略過，不誤登出 */
        }
      }

      function startKeepaliveLoop() {
        stopKeepaliveLoop();
        keepaliveTimer = setInterval(function () {
          if (document.visibilityState === "visible") {
            sendKeepalivePing();
          }
        }, KEEPALIVE_INTERVAL_MS);
      }

      /* 手機切換 App 或鎖屏後再切回視窗時，主動幫學校 Session 續命，絕不誤登出 */
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible" && state.loggedIn && !state.isDemo && state.sessionToken) {
          const elapsed = Date.now() - (state.lastActivityAt || 0);
          if (elapsed >= RESUME_PING_MIN_GAP_MS) {
            sendKeepalivePing();
          }
        }
      });

      window.addEventListener("pageshow", function () {
        if (state.loggedIn && !state.isDemo && state.sessionToken) {
          const elapsed = Date.now() - (state.lastActivityAt || 0);
          if (elapsed >= RESUME_PING_MIN_GAP_MS) {
            sendKeepalivePing();
          }
        }
      });

      async function tryRestoreSession() {
        let saved = null;
        try {
          const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
          if (raw) saved = JSON.parse(raw);
        } catch (e) {
          saved = null;
        }
        if (!saved || !saved.sessionToken || Date.now() - (saved.savedAt || 0) > SESSION_MAX_AGE_MS) {
          clearPersistedSession();
          loadRealCaptcha();
          return;
        }

        state.sessionToken = saved.sessionToken;
        state.lastActivityAt = Date.now();
        state.menuGroups = Array.isArray(saved.menuGroups) && saved.menuGroups.length > 0 ? saved.menuGroups : DEMO_MENU_GROUPS;
        state.menuFormAction = saved.menuFormAction || "";
        state.menuHiddenFields = saved.menuHiddenFields || {};
        state.subjects = [];
        state.daySchedule = [[], [], [], [], [], [], []];
        state.courseList = [];
        showDashboardShell(false, saved.nickname || "金門大學同學");
        renderMenuTree("");
        gradeListDisplay.innerHTML = '<li class="empty-state">正在恢復您的登入工作階段…</li>';
        timetableList.innerHTML = '<li class="empty-state">正在載入個人課表…</li>';

        try {
          await fetchLiveTimetable("");
          startKeepaliveLoop();
          try {
            await fetchLiveGrades("");
          } catch (gErr) {
            gradeListDisplay.innerHTML = '<li class="empty-state">成績讀取失敗，請稍後重試。</li>';
          }
          updateDashDebugBar();
        } catch (err) {
          clearPersistedSession();
          stopKeepaliveLoop();
          state.loggedIn = false;
          state.sessionToken = "";
          dashboardView.classList.add("hidden");
          document.body.classList.remove("is-dashboard");
          loginView.classList.remove("hidden");
          btnLogout.classList.add("hidden");
          requestAnimationFrame(syncAllThumbs);
          loadRealCaptcha();
          showToast(globalToast, "上次登入工作階段已逾時，請重新登入。", false);
        }
      }

      async function notifyUpstreamLogout(token, useKeepalive) {
        if (!token || !WORKER_API_BASE) return;
        try {
          await nquFetch("/api/logout", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-NQU-Session": token,
            },
            body: "{}",
            keepalive: Boolean(useKeepalive),
          });
        } catch (e) {
          /* 離線時略過網路異常 */
        }
      }

      btnLogout.addEventListener("click", async function () {
        const tokenToRevoke = state.loggedIn && !state.isDemo ? state.sessionToken : "";
        stopKeepaliveLoop();
        clearPersistedSession();
        state.loggedIn = false;
        state.isDemo = false;
        state.sessionToken = "";
        state.subjects = [];
        state.daySchedule = [[], [], [], [], [], [], []];
        state.courseList = [];
        state.menuGroups = DEMO_MENU_GROUPS;
        state.lastGenericData = null;
        state.lastGenericForm = null;
        state.activeMenuCode = "";
        genericCardsWrap.innerHTML =
          '<div class="empty-state">從左側選單點選任一校務功能（如教室課表、班級課表、歷年成績），查詢表單與結果會直接顯示在這裡。</div>';
        genericForm.classList.add("hidden");
        genericFilterWrap.classList.add("hidden");
        studentPwdInput.value = "";
        captchaInput.value = "";
        closeShareModal();
        dashboardView.classList.add("hidden");
        document.body.classList.remove("is-dashboard");
        loginView.classList.remove("hidden");
        btnLogout.classList.add("hidden");
        requestAnimationFrame(syncAllThumbs);
        if (tokenToRevoke) {
          await notifyUpstreamLogout(tokenToRevoke, false);
          showToast(globalToast, "已向金大校務系統安全登出並清除本機工作階段。", false);
        }
        loadRealCaptcha();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });

      /* =====================================================================
       * 4. 登入後務實成績與課表介面（含 iOS 方向感彈性過場與滑動玻璃鏡片）
       * ===================================================================== */
      const TAB_ORDER = ["timetable", "grades", "all", "ecampus"];
      function switchDashTab(tabKey, skipAnim) {
        const prevIdx = TAB_ORDER.indexOf(state.activeTab);
        const nextIdx = TAB_ORDER.indexOf(tabKey);
        const dirClass = nextIdx >= prevIdx ? "tab-anim-right" : "tab-anim-left";
        state.activeTab = tabKey;

        let activeBtn = null;
        dashTabs.forEach((btn) => {
          const active = btn.getAttribute("data-tab") === tabKey;
          btn.classList.toggle("active", active);
          btn.setAttribute("aria-selected", active ? "true" : "false");
          if (active) activeBtn = btn;
        });
        positionSlidingThumb(dashTabThumb, activeBtn);

        Object.keys(tabPanels).forEach((k) => {
          const panel = tabPanels[k];
          const isTarget = k === tabKey;
          panel.classList.remove("tab-anim-right", "tab-anim-left");
          panel.classList.toggle("hidden", !isTarget);
          if (isTarget && !skipAnim) {
            void panel.offsetWidth;
            panel.classList.add(dirClass);
          }
        });
        if (tabKey === "all") {
          syncAllTabSplitLayout();
        }
      }

      dashTabs.forEach((btn) => {
        btn.addEventListener("click", function () {
          switchDashTab(btn.getAttribute("data-tab"));
        });
      });

      semesterSelect.addEventListener("change", async function () {
        const val = semesterSelect.value;
        if (state.isDemo) {
          state.semester = val;
          state.subjects = val.includes("113-2")
            ? PRESETS.steady.map((s) => ({ ...s }))
            : PRESETS.honor.map((s) => ({ ...s }));
          renderGradesView();
          return;
        }
        gradeListDisplay.innerHTML = '<li class="empty-state">正在切換學期成績…</li>';
        try {
          await fetchLiveGrades(val);
        } catch (err) {
          showToast(globalToast, err.message || "切換學期失敗，請重新登入。", false);
        }
      });

      function renderTimetableView() {
        const desktop = isDesktopLayout();
        const wide = isWideDesktop();
        let effectiveMode = state.ttViewMode;
        if (desktop && effectiveMode === "calendar") effectiveMode = wide ? "weekly" : "daily";
        if (!wide && effectiveMode === "weekly") effectiveMode = "daily";
        const isCalMobile = !desktop && effectiveMode === "calendar";

        timetableHeading.textContent = isCalMobile
          ? "2027 校務行事曆（115 學年度）"
          : (state.timetableTitle || "本學期個人課表");
        btnExportIcs.textContent = isCalMobile
          ? "📅 全部加到手機行事曆"
          : desktop
            ? "📅 匯出課表行事曆"
            : "📅 加到手機行事曆";
        if (btnOpenWallpaper) {
          btnOpenWallpaper.classList.toggle("hidden", isCalMobile);
        }

        if (btnTtWeekly) btnTtWeekly.classList.toggle("active", effectiveMode === "weekly");
        btnTtDaily.classList.toggle("active", effectiveMode === "daily");
        btnTtCourses.classList.toggle("active", effectiveMode === "courses");
        btnTtCalendar.classList.toggle("active", isCalMobile);
        if (weeklyGridWrap) weeklyGridWrap.classList.toggle("hidden", effectiveMode !== "weekly");
        dayPills.classList.toggle("hidden", effectiveMode !== "daily");
        timetableList.classList.toggle("hidden", effectiveMode !== "daily");
        ttUpcomingBox.classList.toggle("hidden", desktop || effectiveMode !== "daily");
        courseSummaryList.classList.toggle("hidden", effectiveMode !== "courses");
        ttCalendarPane.classList.toggle("hidden", !desktop && !isCalMobile);

        if (desktop || isCalMobile) {
          renderCalendarView();
        }
        if (isCalMobile) {
          return;
        }

        const dayNames = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
        const hasWeekend = (state.daySchedule[5] && state.daySchedule[5].length) || (state.daySchedule[6] && state.daySchedule[6].length);
        const visibleDays = hasWeekend ? 7 : 5;

        if (effectiveMode === "weekly" && weeklyGridWrap) {
          weeklyGridWrap.innerHTML = "";
          weeklyGridWrap.classList.toggle("is-7day", visibleDays === 7);
          const todayIdx = (() => {
            const g = new Date().getDay();
            return g === 0 ? 6 : g - 1;
          })();
          for (let d = 0; d < visibleDays; d++) {
            const col = document.createElement("div");
            col.className = "wk-day-col" + (d === todayIdx ? " is-today-col" : "");
            const slots = state.daySchedule[d] || [];

            const head = document.createElement("div");
            head.className = "wk-day-head";
            const dayLbl = document.createElement("span");
            dayLbl.textContent = dayNames[d] + (d === todayIdx ? " · 今日" : "");
            const cntLbl = document.createElement("span");
            cntLbl.className = "wk-day-count";
            cntLbl.textContent = slots.length ? slots.length + " 堂" : "空堂";
            head.appendChild(dayLbl);
            head.appendChild(cntLbl);
            col.appendChild(head);

            if (!slots.length) {
              const empty = document.createElement("div");
              empty.className = "wk-empty";
              empty.textContent = "無排課 ☕";
              col.appendChild(empty);
            } else {
              slots.forEach((slot) => {
                const card = document.createElement("div");
                card.className = "wk-course-card";
                const tEl = document.createElement("span");
                tEl.className = "wk-course-time";
                tEl.textContent = slot.timeRange || slot.periodLabel || "課堂";
                const nEl = document.createElement("div");
                nEl.className = "wk-course-name";
                nEl.textContent = slot.name || "課程";
                const mEl = document.createElement("div");
                mEl.className = "wk-course-meta";
                mEl.textContent = [slot.room, slot.teacher].filter(Boolean).join(" · ");
                card.appendChild(tEl);
                card.appendChild(nEl);
                if (mEl.textContent) card.appendChild(mEl);
                col.appendChild(card);
              });
            }
            weeklyGridWrap.appendChild(col);
          }
          return;
        }

        if (effectiveMode === "courses") {
          courseSummaryList.innerHTML = "";
          if (!state.courseList || !state.courseList.length) {
            courseSummaryList.innerHTML = '<li class="empty-state">目前沒有修課明細資料。</li>';
            return;
          }
          state.courseList.forEach((c) => {
            const li = document.createElement("li");
            li.className = "grade-row";
            const left = document.createElement("div");
            left.className = "grade-course";
            const strong = document.createElement("strong");
            strong.textContent = c.name || "未命名課程";
            const sub = document.createElement("span");
            sub.textContent = [c.timeStr, c.room, c.teacher].filter(Boolean).join(" · ");
            left.appendChild(strong);
            left.appendChild(sub);

            const right = document.createElement("div");
            right.className = "grade-score-wrap";
            const tag = document.createElement("span");
            tag.className = "score-tag score-pass";
            tag.textContent = (c.type || "課程") + " " + (c.credits || 0) + "學分";
            right.appendChild(tag);

            li.appendChild(left);
            li.appendChild(right);
            courseSummaryList.appendChild(li);
          });
          return;
        }

        if (state.selectedDay >= visibleDays) state.selectedDay = 0;

        dayPills.innerHTML = "";
        for (let d = 0; d < visibleDays; d++) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "day-pill" + (d === state.selectedDay ? " active" : "");
          btn.textContent = dayNames[d];
          btn.addEventListener("click", function () {
            state.selectedDay = d;
            renderTimetableView();
          });
          dayPills.appendChild(btn);
        }

        const slots = state.daySchedule[state.selectedDay] || [];
        timetableList.innerHTML = "";
        if (!slots.length) {
          timetableList.innerHTML = '<li class="empty-state">' + dayNames[state.selectedDay] + "沒有排課，好好休息一下 ☕</li>";
          return;
        }
        slots.forEach((slot) => {
          const li = document.createElement("li");
          li.className = "timeline-item";
          const timeDiv = document.createElement("div");
          timeDiv.className = "time-slot";
          timeDiv.textContent = slot.timeRange || slot.periodLabel || "課堂";
          const detailDiv = document.createElement("div");
          detailDiv.className = "course-detail";
          const strong = document.createElement("strong");
          strong.textContent = slot.name || "課程";
          const sub = document.createElement("span");
          sub.textContent = [slot.room, slot.teacher, slot.periodLabel].filter(Boolean).join(" · ");
          detailDiv.appendChild(strong);
          detailDiv.appendChild(sub);
          li.appendChild(timeDiv);
          li.appendChild(detailDiv);
          timetableList.appendChild(li);
        });
      }

      if (btnTtWeekly) {
        btnTtWeekly.addEventListener("click", function () {
          state.ttViewMode = "weekly";
          renderTimetableView();
        });
      }
      btnTtDaily.addEventListener("click", function () {
        state.ttViewMode = "daily";
        renderTimetableView();
      });
      btnTtCourses.addEventListener("click", function () {
        state.ttViewMode = "courses";
        renderTimetableView();
      });
      btnTtCalendar.addEventListener("click", function () {
        state.ttViewMode = "calendar";
        renderTimetableView();
      });
      btnOpenCalInline.addEventListener("click", function () {
        state.ttViewMode = "calendar";
        renderTimetableView();
      });
      ttCalRibbon.addEventListener("click", function () {
        if (isDesktopLayout()) {
          calState.mode = calState.mode === "list" ? "month" : "list";
          renderCalendarView();
          return;
        }
        state.ttViewMode = state.ttViewMode === "calendar" ? "daily" : "calendar";
        renderTimetableView();
      });

      /* 匯出課表為 .ics 行事曆（移植自 content.js，支援冒號與純數字時段） */
      function exportScheduleToICS() {
        const icsDays = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
        const now = new Date();
        const baseMonday = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + (now.getDay() === 0 ? -6 : 1 - now.getDay())
        );
        const pad = (n) => String(n).padStart(2, "0");
        const fmtDate = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
        const events = [];

        (state.daySchedule || []).forEach((slots, dayIdx) => {
          if (!slots || !slots.length) return;
          const dateStr = fmtDate(new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + dayIdx));
          const merged = [];
          slots.forEach((s) => {
            const prev = merged[merged.length - 1];
            if (prev && prev.name === s.name && prev.room === s.room) {
              prev.endTimeRange = s.timeRange || prev.endTimeRange;
            } else {
              merged.push({ ...s, startTimeRange: s.timeRange, endTimeRange: s.timeRange });
            }
          });
          merged.forEach((m) => {
            const sRaw = (m.startTimeRange || "0810-0900").split("-")[0].replace(/:/g, "").trim();
            const eRaw = ((m.endTimeRange || "0810-0900").split("-")[1] || "0900").replace(/:/g, "").trim();
            if (sRaw.length < 4 || eRaw.length < 4) return;
            events.push(
              [
                "BEGIN:VEVENT",
                "SUMMARY:" + (m.name || "課程"),
                "DTSTART;TZID=Asia/Taipei:" + dateStr + "T" + sRaw.slice(0, 2) + sRaw.slice(2, 4) + "00",
                "DTEND;TZID=Asia/Taipei:" + dateStr + "T" + eRaw.slice(0, 2) + eRaw.slice(2, 4) + "00",
                "RRULE:FREQ=WEEKLY;BYDAY=" + icsDays[dayIdx] + ";COUNT=18",
                "LOCATION:" + (m.room || ""),
                "DESCRIPTION:授課教師：" + (m.teacher || ""),
                "END:VEVENT",
              ].join("\r\n")
            );
          });
        });

        if (!events.length) {
          showToast(globalToast, "目前課表沒有可匯出的課程時段。", false);
          return;
        }
        const icsContent = [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//NQU E-Campus NEXT//ZH",
          ...events,
          "END:VCALENDAR",
        ].join("\r\n");
        const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "金門大學個人課表.ics";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        showToast(globalToast, "已下載「金門大學個人課表」，直接點開就能匯入 iPhone / Google 行事曆！", false);
      }

      btnExportIcs.addEventListener("click", function () {
        if (!isDesktopLayout() && state.ttViewMode === "calendar") {
          downloadCalendarIcs(NQU_CALENDAR_2027, "金門大學-2027-校務行事曆.ics");
        } else {
          exportScheduleToICS();
        }
      });

      if (btnExportCalDesktop) {
        btnExportCalDesktop.addEventListener("click", function () {
          downloadCalendarIcs(NQU_CALENDAR_2027, "金門大學-2027-校務行事曆.ics");
        });
      }

      /* =====================================================================
       * 4-B. 全站動態選單與通用查詢／卡片表格引擎（對應 content.js 模組 0-B / 0-C / C）
       * ===================================================================== */
      function isHiddenMenuLabel(label, code) {
        return /校內住[宿舍]申請|校內宿舍申請|宿舍申請|住宿申請/.test(label || "") || /^BK211$/i.test(code || "");
      }

      function renderMenuTree(keyword) {
        const kw = (keyword || "").trim().toLowerCase();
        menuGroupsContainer.innerHTML = "";
        let total = 0;

        (state.menuGroups || []).forEach((group) => {
          const matched = (group.items || []).filter(
            (it) =>
              !isHiddenMenuLabel(it.label, it.code) &&
              (!kw || it.label.toLowerCase().includes(kw) || it.code.toLowerCase().includes(kw))
          );
          if (!matched.length) return;
          total += matched.length;

          const wrap = document.createElement("div");
          const title = document.createElement("div");
          title.className = "menu-group-title";
          title.textContent = group.title || "校務功能";
          const grid = document.createElement("div");
          grid.className = "menu-items-grid";

          matched.forEach((item) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "menu-item-btn" + (state.activeMenuCode === item.code ? " is-active" : "");
            btn.setAttribute("data-menu-code", item.code);
            const strong = document.createElement("strong");
            strong.textContent = item.label;
            const codeSpan = document.createElement("span");
            codeSpan.textContent = item.code;
            btn.appendChild(strong);
            btn.appendChild(codeSpan);
            btn.addEventListener("click", () => openMenuItem(item));
            grid.appendChild(btn);
          });

          wrap.appendChild(title);
          wrap.appendChild(grid);
          menuGroupsContainer.appendChild(wrap);
        });

        menuCountLabel.textContent = total + " 項功能";
        if (total === 0) {
          menuGroupsContainer.innerHTML = '<div class="empty-state">找不到符合的功能，請換個關鍵字試試。</div>';
        }
      }

      menuSearchInput.addEventListener("input", function () {
        renderMenuTree(menuSearchInput.value);
      });

      function pickGenericCardTitle(headers, cells) {
        const titleColIdx = (headers || []).findIndex((h) =>
          /科目名稱|課程名稱|中文課名|課名|假別|獎懲|事由|項目|名稱/.test(h || "")
        );
        if (titleColIdx >= 0 && cells[titleColIdx]) return cells[titleColIdx];
        return cells[1] || cells[0] || "資料項目";
      }

      function renderGenericCards(headers, rows, filterKeyword, container, maxShow) {
        const target = container || genericCardsWrap;
        const limit = maxShow || 40;
        const kw = (filterKeyword || "").trim().toLowerCase();
        const filtered = kw
          ? rows.filter((r) => r.join(" ").toLowerCase().includes(kw))
          : rows;

        if (!container) target.innerHTML = "";
        if (!filtered.length) {
          const empty = document.createElement("div");
          empty.className = "empty-state";
          empty.textContent = "沒有符合條件的資料列。";
          target.appendChild(empty);
          return;
        }

        const slice = filtered.slice(0, limit);
        slice.forEach((cells) => {
          const card = document.createElement("div");
          card.className = "generic-card";
          const title = document.createElement("div");
          title.className = "generic-card-title";
          title.textContent = pickGenericCardTitle(headers, cells);
          card.appendChild(title);

          const kv = document.createElement("div");
          kv.className = "generic-kv";
          cells.forEach((val, i) => {
            if (!val) return;
            const row = document.createElement("div");
            row.className = "generic-kv-row";
            const kSpan = document.createElement("span");
            kSpan.textContent = headers[i] || "欄位 " + (i + 1);
            const vStrong = document.createElement("strong");
            vStrong.textContent = val;
            row.appendChild(kSpan);
            row.appendChild(vStrong);
            kv.appendChild(row);
          });
          card.appendChild(kv);
          target.appendChild(card);
        });

        if (filtered.length > limit) {
          const moreBtn = document.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "generic-submit";
          moreBtn.style.marginTop = "8px";
          moreBtn.textContent = "載入更多（已顯示 " + limit + " / 共 " + filtered.length + " 筆）";
          moreBtn.addEventListener("click", function () {
            if (!container) {
              renderGenericCards(headers, rows, filterKeyword, null, limit + 60);
            } else {
              moreBtn.remove();
              renderGenericCards(headers, rows.slice(limit), filterKeyword, target, 60);
            }
          });
          target.appendChild(moreBtn);
        }
      }

      function renderGenericDrillLinks(links, filterKeyword) {
        const kw = (filterKeyword || "").trim().toLowerCase();
        const matched = kw
          ? links.filter((l) => (l.label || "").toLowerCase().includes(kw))
          : links;
        genericCardsWrap.innerHTML = "";
        if (!matched.length) {
          genericCardsWrap.innerHTML = '<div class="empty-state">找不到符合的項目，請換個關鍵字試試。</div>';
          return;
        }
        const hint = document.createElement("div");
        hint.className = "menu-group-title";
        hint.style.margin = "2px 0 10px";
        hint.textContent = "請點選要查看的項目（共 " + matched.length + " 項）";
        genericCardsWrap.appendChild(hint);

        const grid = document.createElement("div");
        grid.className = "menu-items-grid";
        matched.forEach((lk) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "menu-item-btn";
          const strong = document.createElement("strong");
          strong.textContent = lk.label;
          const sp = document.createElement("span");
          sp.textContent = "查看明細 →";
          btn.appendChild(strong);
          btn.appendChild(sp);
          btn.addEventListener("click", function () {
            callUniversalNqu({
              action: lk.action,
              method: lk.method || "POST",
              referer: lk.refererUrl || state.lastGenericData?.pageUrl,
              params: lk.params || {},
            });
          });
          grid.appendChild(btn);
        });
        genericCardsWrap.appendChild(grid);
      }

      function renderGenericSections(sections, filterKeyword, notice) {
        const kw = (filterKeyword || "").trim().toLowerCase();
        genericCardsWrap.innerHTML = "";

        if (notice) {
          const note = document.createElement("div");
          note.className = "empty-state";
          note.style.marginBottom = "10px";
          note.style.color = "#fde68a";
          note.textContent = "ℹ️ 系統提示：" + notice;
          genericCardsWrap.appendChild(note);
        }

        let renderedCount = 0;
        (sections || []).forEach((sec) => {
          if (sec.kind === "kv" && Array.isArray(sec.keyValues) && sec.keyValues.length > 0) {
            const matchedKv = kw
              ? sec.keyValues.filter((kv) => (kv.label + " " + kv.value).toLowerCase().includes(kw))
              : sec.keyValues;
            if (!matchedKv.length) return;
            renderedCount += matchedKv.length;
            const card = document.createElement("div");
            card.className = "generic-card";
            if (sec.title) {
              const t = document.createElement("div");
              t.className = "generic-card-title";
              t.textContent = sec.title;
              card.appendChild(t);
            }
            const kvWrap = document.createElement("div");
            kvWrap.className = "generic-kv";
            matchedKv.forEach((item) => {
              const row = document.createElement("div");
              row.className = "generic-kv-row";
              const kSpan = document.createElement("span");
              kSpan.textContent = item.label;
              const vStrong = document.createElement("strong");
              vStrong.textContent = item.value;
              row.appendChild(kSpan);
              row.appendChild(vStrong);
              kvWrap.appendChild(row);
            });
            card.appendChild(kvWrap);
            genericCardsWrap.appendChild(card);
          } else if (sec.kind === "table" && Array.isArray(sec.rows) && sec.rows.length > 0) {
            const matchedRows = kw
              ? sec.rows.filter((r) => r.join(" ").toLowerCase().includes(kw))
              : sec.rows;
            if (!matchedRows.length) return;
            renderedCount += matchedRows.length;
            if (sec.title || sections.length > 1) {
              const secHead = document.createElement("div");
              secHead.className = "menu-group-title";
              secHead.style.margin = "6px 0 8px";
              secHead.textContent = (sec.title || "查詢結果") + " · 共 " + matchedRows.length + " 筆";
              genericCardsWrap.appendChild(secHead);
            }
            const box = document.createElement("div");
            box.style.display = "flex";
            box.style.flexDirection = "column";
            box.style.gap = "10px";
            renderGenericCards(sec.headers || [], matchedRows, "", box, 40);
            genericCardsWrap.appendChild(box);
          }
        });

        if (renderedCount === 0 && !notice) {
          genericCardsWrap.innerHTML = '<div class="empty-state">沒有符合條件的資料列。</div>';
        }
      }

      function renderGenericScheduleMatrix(daySchedule) {
        const dayNames = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
        const hasWeekend = (daySchedule[5] && daySchedule[5].length) || (daySchedule[6] && daySchedule[6].length);
        const visibleDays = hasWeekend ? 7 : 5;
        let activeDay = daySchedule.findIndex((d, i) => i < visibleDays && d && d.length > 0);
        if (activeDay < 0) activeDay = 0;

        const renderDay = () => {
          genericCardsWrap.innerHTML = "";
          const pills = document.createElement("div");
          pills.className = "day-pills";
          pills.style.padding = "0 0 10px 0";
          for (let d = 0; d < visibleDays; d++) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "day-pill" + (d === activeDay ? " active" : "");
            b.textContent = dayNames[d] + ((daySchedule[d] || []).length ? " (" + daySchedule[d].length + ")" : "");
            b.addEventListener("click", () => {
              activeDay = d;
              renderDay();
            });
            pills.appendChild(b);
          }
          genericCardsWrap.appendChild(pills);

          const slots = daySchedule[activeDay] || [];
          if (!slots.length) {
            const empty = document.createElement("div");
            empty.className = "empty-state";
            empty.textContent = dayNames[activeDay] + "沒有排課。";
            genericCardsWrap.appendChild(empty);
            return;
          }
          const ul = document.createElement("ul");
          ul.className = "timeline-list";
          slots.forEach((slot) => {
            const li = document.createElement("li");
            li.className = "timeline-item";
            const timeDiv = document.createElement("div");
            timeDiv.className = "time-slot";
            timeDiv.textContent = slot.timeRange || slot.periodLabel || "課堂";
            const detailDiv = document.createElement("div");
            detailDiv.className = "course-detail";
            const strong = document.createElement("strong");
            strong.textContent = slot.name || "課程";
            const sub = document.createElement("span");
            sub.textContent = [slot.room, slot.teacher, slot.periodLabel].filter(Boolean).join(" · ");
            detailDiv.appendChild(strong);
            detailDiv.appendChild(sub);
            li.appendChild(timeDiv);
            li.appendChild(detailDiv);
            ul.appendChild(li);
          });
          genericCardsWrap.appendChild(ul);
        };
        renderDay();
      }

      function syncAllTabSplitLayout() {
        if (isDesktopLayout()) {
          menuBrowserCard.classList.remove("hidden");
          genericViewerCard.classList.remove("hidden");
        } else if (state.lastGenericData) {
          menuBrowserCard.classList.add("hidden");
          genericViewerCard.classList.remove("hidden");
        } else {
          menuBrowserCard.classList.remove("hidden");
          genericViewerCard.classList.add("hidden");
        }
      }

      function renderGenericResult(payload) {
        state.lastGenericData = payload;
        if (!isDesktopLayout()) {
          menuBrowserCard.classList.add("hidden");
        } else {
          menuBrowserCard.classList.remove("hidden");
        }
        genericViewerCard.classList.remove("hidden");
        genericTitle.textContent = payload.title || "校務資料檢視";

        /* 動態查詢表單（若結果頁未重繪表單，保留上一次的篩選條件方便連續切換教室/班級/年級） */
        const activeForm =
          payload.form && Array.isArray(payload.form.fields) && payload.form.fields.length > 0
            ? payload.form
            : state.lastGenericForm;
        if (payload.form && Array.isArray(payload.form.fields) && payload.form.fields.length > 0) {
          state.lastGenericForm = payload.form;
        }

        genericForm.innerHTML = "";
        if (activeForm && Array.isArray(activeForm.fields) && activeForm.fields.length > 0) {
          genericForm.classList.remove("hidden");
          activeForm.fields.forEach((f) => {
            const div = document.createElement("div");
            div.className = "generic-field";
            const label = document.createElement("label");
            label.textContent = f.label || f.name;
            div.appendChild(label);

            if (f.type === "select") {
              const sel = document.createElement("select");
              sel.name = f.name;
              (f.options || []).forEach((opt) => {
                const o = document.createElement("option");
                o.value = opt.value;
                o.textContent = opt.label;
                if (opt.selected) o.selected = true;
                sel.appendChild(o);
              });
              if (f.hasOnChange && activeForm.fields.filter((x) => x.type === "select").length >= 2) {
                sel.addEventListener("change", async function () {
                  const params = { ...(activeForm.hidden || {}) };
                  new FormData(genericForm).forEach((v, k) => {
                    params[k] = String(v);
                  });
                  await callUniversalNqu({
                    action: activeForm.refererUrl || activeForm.action,
                    method: activeForm.method || "POST",
                    referer: activeForm.refererUrl || payload.pageUrl,
                    params,
                  });
                });
              }
              div.appendChild(sel);
            } else {
              const inp = document.createElement("input");
              inp.type = "text";
              inp.name = f.name;
              inp.value = f.value || "";
              div.appendChild(inp);
            }
            genericForm.appendChild(div);
          });
          const submitBtn = document.createElement("button");
          submitBtn.type = "submit";
          submitBtn.className = "generic-submit";
          submitBtn.textContent = "依條件查詢";
          genericForm.appendChild(submitBtn);

          genericForm.onsubmit = async function (ev) {
            ev.preventDefault();
            const params = { ...(activeForm.hidden || {}) };
            if (activeForm.submitButton && activeForm.submitButton.name) {
              params[activeForm.submitButton.name] = activeForm.submitButton.value || "查詢";
            }
            new FormData(genericForm).forEach((v, k) => {
              params[k] = String(v);
              const fld = activeForm.fields.find((x) => x.name === k);
              if (fld && fld.type === "select") {
                (fld.options || []).forEach((o) => {
                  o.selected = o.value === String(v);
                });
              } else if (fld) {
                fld.value = String(v);
              }
            });
            await callUniversalNqu({
              action: activeForm.action,
              method: activeForm.method || "POST",
              referer: activeForm.refererUrl || payload.pageUrl,
              params,
            });
          };
        } else {
          genericForm.classList.add("hidden");
        }

        /* 週課表矩陣優先轉為單日時間軸，其次呈現三層點選按鈕（如班級課表清單）、多區塊資訊卡／資料表卡片 */
        const drillLinks = Array.isArray(payload.drillLinks) ? payload.drillLinks : [];
        const sections = Array.isArray(payload.sections) ? payload.sections : [];
        const headers = payload.table?.headers || [];
        const rows = payload.table?.rows || [];
        if (Array.isArray(payload.scheduleMatrix) && payload.scheduleMatrix.some((d) => d && d.length > 0)) {
          genericFilterWrap.classList.add("hidden");
          renderGenericScheduleMatrix(payload.scheduleMatrix);
        } else if (drillLinks.length > 0) {
          genericFilterWrap.classList.remove("hidden");
          genericRowSearch.value = "";
          genericRowSearch.oninput = () => renderGenericDrillLinks(drillLinks, genericRowSearch.value);
          renderGenericDrillLinks(drillLinks, "");
        } else if (sections.length > 0) {
          genericFilterWrap.classList.remove("hidden");
          genericRowSearch.value = "";
          genericRowSearch.oninput = () => renderGenericSections(sections, genericRowSearch.value, payload.notice);
          renderGenericSections(sections, "", payload.notice);
        } else if (rows.length > 0) {
          genericFilterWrap.classList.remove("hidden");
          genericRowSearch.value = "";
          genericRowSearch.oninput = () => renderGenericCards(headers, rows, genericRowSearch.value);
          renderGenericCards(headers, rows, "");
        } else {
          genericFilterWrap.classList.add("hidden");
          genericCardsWrap.innerHTML =
            '<div class="empty-state">' +
            (activeForm
              ? "請選擇上方查詢條件後按下「依條件查詢」。"
              : payload.plainText
                ? payload.plainText.replace(/</g, "&lt;")
                : "此頁面尚未回傳表格資料，請從上方條件查詢或改開學校原版系統。") +
            "</div>";
        }

        devDebugBar.classList.toggle("hidden", !IS_LOCALHOST || !payload.debugMeta);
      }

      async function callUniversalNqu(reqBody) {
        if (!isDesktopLayout()) {
          menuBrowserCard.classList.add("hidden");
        } else {
          menuBrowserCard.classList.remove("hidden");
        }
        genericViewerCard.classList.remove("hidden");
        genericForm.classList.add("hidden");
        genericFilterWrap.classList.add("hidden");
        genericCardsWrap.innerHTML = '<div class="empty-state">正在向校務系統載入頁面…</div>';

        try {
          const res = await nquFetch("/api/nqu", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-NQU-Session": state.sessionToken,
            },
            body: JSON.stringify(reqBody),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            genericCardsWrap.innerHTML = '<div class="empty-state">' + (data.error || "無法載入此頁面") + "</div>";
            return;
          }
          if (data.sessionToken) {
            state.sessionToken = data.sessionToken;
            state.lastActivityAt = Date.now();
            persistSessionState();
          }

          if (data.viewType === "grades") {
            state.semester = data.term || state.semester;
            state.subjects = (data.courses || []).map((c) => ({
              name: c.name,
              credit: c.credits,
              score: c.scoreNum,
              scoreRaw: c.scoreRaw,
              isPending: c.isPending,
              type: c.type,
            }));
            renderGradesView();
            switchDashTab("grades");
            return;
          }
          if (data.viewType === "timetable") {
            state.timetableTitle = data.term || state.timetableTitle;
            if (Array.isArray(data.daySchedule)) state.daySchedule = data.daySchedule;
            if (Array.isArray(data.courseList)) state.courseList = data.courseList;
            renderTimetableView();
            switchDashTab("timetable");
            return;
          }

          if (data.debugMeta) {
            state.diagnostics.generic = data.debugMeta;
          }
          renderGenericResult(data);
        } catch (err) {
          genericCardsWrap.innerHTML = '<div class="empty-state">讀取校務頁面時發生錯誤，請稍後再試。</div>';
        }
      }

      function openMenuItem(item) {
        const code = (item.code || "").toUpperCase();
        state.activeMenuCode = item.code;
        document.querySelectorAll(".menu-item-btn").forEach((el) => {
          el.classList.toggle("is-active", el.getAttribute("data-menu-code") === item.code);
        });
        state.lastGenericForm = null;
        if (code === "AG008") {
          switchDashTab("grades");
          return;
        }
        if (code === "AG222") {
          switchDashTab("timetable");
          return;
        }

        if (state.isDemo) {
          const mock = DEMO_GENERIC_PAGES[code] || {
            title: item.label + "（範例）",
            headers: ["功能代碼", "狀態"],
            rows: [[item.code, "實際登入後將即時抓取學校資料"]],
          };
          renderGenericResult({
            title: mock.title,
            table: { headers: mock.headers, rows: mock.rows },
            debugMeta: IS_LOCALHOST ? { mode: "demo", code: item.code, tableHeaders: mock.headers } : null,
          });
          return;
        }

        if (item.directAction) {
          callUniversalNqu({
            action: item.directAction,
            method: "GET",
            params: {},
          });
          return;
        }

        callUniversalNqu({
          fncid: item.code,
          action: state.menuFormAction || undefined,
          params: state.menuHiddenFields || {},
        });
      }

      /* 本週課表頁下方「教室課表／班級課表／年級課表」三大快捷鍵 */
      document.querySelectorAll("[data-tt-quick]").forEach((btn) => {
        btn.addEventListener("click", function () {
          const kind = btn.getAttribute("data-tt-quick");
          const allItems = (state.menuGroups || []).flatMap((g) => g.items || []);
          const configs = {
            classroom: {
              find: (it) => /教室.*課/.test(it.label) || /^AG302$/i.test(it.code),
              fallback: { code: "AG302", label: "教室課表查詢", directAction: "https://select.nqu.edu.tw/kmkuas/ag_pro/ag302.jsp" },
            },
            class: {
              find: (it) => /班級.*課/.test(it.label) || /^AG304$/i.test(it.code),
              fallback: { code: "AG304", label: "班級課表查詢", directAction: "https://select.nqu.edu.tw/kmkuas/ag_pro/ag304.jsp" },
            },
            grade: {
              find: (it) => /年級.*課/.test(it.label),
              fallback: { code: "AG203", label: "年級課表／課程查詢", directAction: "https://select.nqu.edu.tw/kmkuas/ag_pro/ag203.jsp" },
            },
          };
          const cfg = configs[kind];
          if (!cfg) return;
          const targetItem = allItems.find(cfg.find) || cfg.fallback;
          switchDashTab("all");
          openMenuItem(targetItem);
        });
      });

      btnBackToMenu.addEventListener("click", function () {
        state.lastGenericForm = null;
        state.lastGenericData = null;
        state.activeMenuCode = "";
        document.querySelectorAll(".menu-item-btn.is-active").forEach((el) => el.classList.remove("is-active"));
        if (!isDesktopLayout()) {
          genericViewerCard.classList.add("hidden");
        }
        menuBrowserCard.classList.remove("hidden");
      });

      btnCopyDebug.addEventListener("click", async function () {
        const meta = state.lastGenericData?.debugMeta;
        if (!meta) return;
        const snippet = JSON.stringify(meta, null, 2);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(snippet);
            showToast(globalToast, "已複製去個資頁面結構（不含任何個人資料），可直接貼給開發者微調！", false);
          }
        } catch (e) {
          showToast(globalToast, snippet, false);
        }
      });

      function clampScore(value) {
        const num = Number(value);
        if (!Number.isFinite(num)) return 0;
        return Math.max(0, Math.min(100, Math.round(num)));
      }

      function computeSummary(subjects) {
        const graded = subjects.filter((s) => !s.isPending && Number.isFinite(Number(s.score)));
        if (!graded.length) {
          return {
            avg: 0,
            allPass: false,
            passCount: 0,
            totalCount: subjects.length,
            badge: "等待成績送出",
            comment: "本學期成績尚未送出。",
            toneColor: "#38bdf8",
          };
        }
        const scores = graded.map((s) => clampScore(s.score));
        const avg = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
        const passCount = scores.filter((n) => n >= 60).length;
        const allPass = passCount === scores.length;

        if (avg >= 90 && allPass) {
          return { avg, allPass, passCount, totalCount: scores.length, badge: "金門學霸認證", comment: "", toneColor: "#fcd34d" };
        }
        if (avg >= 80 && allPass) {
          return { avg, allPass, passCount, totalCount: scores.length, badge: "質感穩健歐趴", comment: "", toneColor: "#4ade80" };
        }
        if (avg >= 70 && allPass) {
          return { avg, allPass, passCount, totalCount: scores.length, badge: "實力安全下莊", comment: "", toneColor: "#38bdf8" };
        }
        if (avg >= 60 && allPass) {
          return { avg, allPass, passCount, totalCount: scores.length, badge: "低空歐趴王", comment: "", toneColor: "#fbbf24" };
        }
        if (avg >= 60 && !allPass) {
          return { avg, allPass, passCount, totalCount: scores.length, badge: "差臨門一腳", comment: "", toneColor: "#fb923c" };
        }
        return { avg, allPass, passCount, totalCount: scores.length, badge: "逆風翻盤預備", comment: "", toneColor: "#f87171" };
      }

      function scoreColor(score) {
        if (score >= 90) return "#fcd34d";
        if (score >= 80) return "#4ade80";
        if (score >= 60) return "#38bdf8";
        return "#f87171";
      }

      function renderGradesView() {
        const summary = computeSummary(state.subjects);
        kpiAvg.textContent = summary.totalCount > 0 ? summary.avg.toFixed(1) : "--";
        kpiPass.textContent = summary.passCount + " / " + summary.totalCount;
        kpiStatus.textContent = summary.totalCount === 0 ? "尚無" : summary.allPass ? "All Pass" : "待補強";
        kpiStatus.style.color = summary.allPass ? "#4ade80" : "#fca5a5";

        gradeListDisplay.innerHTML = "";
        if (!state.subjects.length) {
          gradeListDisplay.innerHTML = '<li class="empty-state">本學期目前查無成績資料。</li>';
          return;
        }
        state.subjects.forEach((item) => {
          const isPending = Boolean(item.isPending || item.score === null || item.score === undefined);
          const sc = isPending ? null : clampScore(item.score);
          const li = document.createElement("li");
          li.className = "grade-row";

          const left = document.createElement("div");
          left.className = "grade-course";
          const title = document.createElement("strong");
          title.textContent = (item.name || "未命名科目").trim();
          const sub = document.createElement("span");
          sub.textContent = (item.credit || 3) + " 學分 · " + (item.type || "學期總成績");
          left.appendChild(title);
          left.appendChild(sub);

          const right = document.createElement("div");
          right.className = "grade-score-wrap";
          const num = document.createElement("span");
          num.className = "score-num";
          num.style.color = isPending ? "#fde68a" : scoreColor(sc);
          num.textContent = isPending ? "*" : String(sc);
          const tag = document.createElement("span");
          tag.className = "score-tag " + (isPending ? "score-pending" : sc >= 60 ? "score-pass" : "score-fail");
          tag.textContent = isPending ? "未送出" : sc >= 60 ? "及格" : "加油";
          right.appendChild(num);
          right.appendChild(tag);

          li.appendChild(left);
          li.appendChild(right);
          gradeListDisplay.appendChild(li);
        });
      }

      /* =====================================================================
       * 4-C. 2027（民國 116 年）金大官方行事曆引擎（僅保留明年起日程，與課表交融）
       * ===================================================================== */
      const NQU_CALENDAR_2027 = [
        /* 2027 年 1 月（115-1 期末收尾與寒假） */
        { sem: "115-1", start: "2027-01-01", end: "2027-01-01", week: "第 17 週", cat: "holiday", title: "中華民國開國紀念日（元旦放假）" },
        { sem: "115-1", start: "2027-01-04", end: "2027-01-08", week: "第 18 週", cat: "campus", title: "教師彈性補充教學" },
        { sem: "115-1", start: "2027-01-08", end: "2027-01-08", week: "第 18 週", cat: "exam", title: "教師學期成績輸入截止" },
        { sem: "115-1", start: "2027-01-11", end: "2027-01-11", week: "寒假", cat: "milestone", title: "寒假開始；12:00 學生宿舍閉館" },
        { sem: "115-1", start: "2027-01-31", end: "2027-01-31", week: "寒假", cat: "milestone", title: "115 學年度第 1 學期結束；碩（博）士學位考成績截止" },

        /* 2027 年 2–7 月（115-2 下學期完整官方日程） */
        { sem: "115-2", start: "2027-02-01", end: "2027-02-01", week: "寒假", cat: "milestone", title: "115 學年度第 2 學期開始" },
        { sem: "115-2", start: "2027-02-04", end: "2027-02-10", week: "寒假", cat: "holiday", title: "農曆春節連假（小年夜、除夕、初一至初三及補假）" },
        { sem: "115-2", start: "2027-02-15", end: "2027-02-26", week: "寒假", cat: "deadline", title: "受理科目學分抵免申請" },
        { sem: "115-2", start: "2027-02-19", end: "2027-02-19", week: "寒假", cat: "deadline", title: "本學期學雜費繳費截止日" },
        { sem: "115-2", start: "2027-02-20", end: "2027-02-20", week: "寒假", cat: "campus", title: "08:00 學生宿舍開館" },
        { sem: "115-2", start: "2027-02-22", end: "2027-02-22", week: "第 1 週", cat: "milestone", title: "第 2 學期上課開始、受理校際選課／隨班附讀／學位考試申請" },
        { sem: "115-2", start: "2027-02-22", end: "2027-03-05", week: "第 1 週", cat: "deadline", title: "受理校內各項獎助學金申請" },
        { sem: "115-2", start: "2027-02-26", end: "2027-02-26", week: "第 1 週", cat: "deadline", title: "學生就學貸款存執聯（第二聯）收件截止" },
        { sem: "115-2", start: "2027-02-28", end: "2027-03-01", week: "第 2 週", cat: "holiday", title: "和平紀念日連假（2/28 放假、3/1 補假）" },
        { sem: "115-2", start: "2027-03-02", end: "2027-03-12", week: "第 2 週", cat: "deadline", title: "受理國內暨大陸地區交換學生申請" },
        { sem: "115-2", start: "2027-03-05", end: "2027-03-05", week: "第 2 週", cat: "deadline", title: "隨班附讀、校內各項獎助學金申請截止" },
        { sem: "115-2", start: "2027-03-15", end: "2027-03-26", week: "第 4 週", cat: "deadline", title: "受理 116 學年度第 1 學期轉系申請" },
        { sem: "115-2", start: "2027-03-22", end: "2027-04-11", week: "第 5 週", cat: "campus", title: "網路期初教學評量開放填寫" },
        { sem: "115-2", start: "2027-03-29", end: "2027-04-23", week: "第 6 週", cat: "campus", title: "受理學生宿舍下學期住宿登記" },
        { sem: "115-2", start: "2027-04-03", end: "2027-04-03", week: "第 6 週", cat: "deadline", title: "休、退學學生退 2/3 學雜費截止" },
        { sem: "115-2", start: "2027-04-04", end: "2027-04-09", week: "第 7 週", cat: "holiday", title: "清明兒童節暨校慶／畢典補假（連放 6 天春假！）" },
        { sem: "115-2", start: "2027-04-23", end: "2027-04-23", week: "第 9 週", cat: "deadline", title: "學生宿舍下學期住宿登記截止" },
        { sem: "115-2", start: "2027-04-26", end: "2027-04-29", week: "第 10 週", cat: "deadline", title: "受理提前畢業申請" },
        { sem: "115-2", start: "2027-04-26", end: "2027-05-07", week: "第 10 週", cat: "exam", title: "教師登錄學生學期預警名單" },
        { sem: "115-2", start: "2027-04-29", end: "2027-04-29", week: "第 10 週", cat: "campus", title: "公告學生宿舍住宿抽籤序號" },
        { sem: "115-2", start: "2027-04-30", end: "2027-04-30", week: "第 10 週", cat: "deadline", title: "碩（博）士生申請學位考試截止" },
        { sem: "115-2", start: "2027-04-30", end: "2027-05-01", week: "第 10 週", cat: "holiday", title: "勞動節連假（4/30 補假、5/1 放假）" },
        { sem: "115-2", start: "2027-05-01", end: "2027-05-20", week: "第 10 週", cat: "campus", title: "受理學生技能成績優良獎勵申請" },
        { sem: "115-2", start: "2027-05-03", end: "2027-05-07", week: "第 11 週", cat: "deadline", title: "受理輔系、雙主修申請" },
        { sem: "115-2", start: "2027-05-10", end: "2027-05-14", week: "第 12 週", cat: "deadline", title: "課程停修申請" },
        { sem: "115-2", start: "2027-05-10", end: "2027-05-31", week: "第 12 週", cat: "campus", title: "受理學生學術成績優良獎勵申請" },
        { sem: "115-2", start: "2027-05-10", end: "2027-06-04", week: "第 12 週", cat: "deadline", title: "受理下學期學雜費減免申請" },
        { sem: "115-2", start: "2027-05-15", end: "2027-05-15", week: "第 12 週", cat: "deadline", title: "休、退學學生退 1/3 學雜費截止" },
        { sem: "115-2", start: "2027-05-17", end: "2027-06-06", week: "第 13 週", cat: "campus", title: "網路期末教學評量開放填寫" },
        { sem: "115-2", start: "2027-05-29", end: "2027-05-29", week: "第 14 週", cat: "milestone", title: "畢業典禮（已於 116/4/9 補行放假）" },
        { sem: "115-2", start: "2027-06-04", end: "2027-06-04", week: "第 15 週", cat: "deadline", title: "下學期學雜費減免申請截止" },
        { sem: "115-2", start: "2027-06-06", end: "2027-06-06", week: "第 16 週", cat: "deadline", title: "本學期辦理休學申請截止" },
        { sem: "115-2", start: "2027-06-07", end: "2027-06-11", week: "第 16 週", cat: "exam", title: "第 2 學期期末考週（以教師課程規劃為主）" },
        { sem: "115-2", start: "2027-06-09", end: "2027-06-09", week: "第 16 週", cat: "holiday", title: "端午節（放假）" },
        { sem: "115-2", start: "2027-06-14", end: "2027-06-18", week: "第 17 週", cat: "campus", title: "教師彈性補充教學；6/14 起受理學生暑假住宿申請" },
        { sem: "115-2", start: "2027-06-18", end: "2027-06-18", week: "第 17 週", cat: "deadline", title: "受理次學期復學申請截止" },
        { sem: "115-2", start: "2027-06-21", end: "2027-06-25", week: "第 18 週", cat: "campus", title: "教師彈性補充教學" },
        { sem: "115-2", start: "2027-06-25", end: "2027-06-25", week: "第 18 週", cat: "exam", title: "教師學期成績輸入截止" },
        { sem: "115-2", start: "2027-06-28", end: "2027-06-28", week: "暑假", cat: "milestone", title: "暑假開始；12:00 學生宿舍閉館" },
        { sem: "115-2", start: "2027-07-31", end: "2027-07-31", week: "暑假", cat: "milestone", title: "115 學年度第 2 學期結束，學年終了" },
      ];

      const CAL_CAT_META = {
        holiday:   { label: "放假", color: "#fb7185" },
        exam:      { label: "考試・成績", color: "#fcd34d" },
        deadline:  { label: "截止・申請", color: "#38bdf8" },
        milestone: { label: "重要里程碑", color: "#4ade80" },
        campus:    { label: "校園・宿舍", color: "#c4b5fd" },
      };

      const calWeekBadge = document.getElementById("calWeekBadge");
      const calNextTitle = document.getElementById("calNextTitle");
      const calNextSub = document.getElementById("calNextSub");
      const calCountdownNum = document.getElementById("calCountdownNum");
      const calCountdownUnit = document.getElementById("calCountdownUnit");
      const calListWrap = document.getElementById("calListWrap");
      const calMonthWrap = document.getElementById("calMonthWrap");
      const calMonthLabel = document.getElementById("calMonthLabel");
      const calDaysGrid = document.getElementById("calDaysGrid");
      const calSelectedDayDetail = document.getElementById("calSelectedDayDetail");
      const btnCalPrevMonth = document.getElementById("btnCalPrevMonth");
      const btnCalNextMonth = document.getElementById("btnCalNextMonth");
      const calModeBtns = Array.from(document.querySelectorAll("[data-cal-mode]"));
      const calFilterBtns = Array.from(document.querySelectorAll("[data-cal-cat]"));

      function toIsoDate(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return y + "-" + m + "-" + day;
      }

      function parseIsoDate(iso) {
        const parts = iso.split("-").map(Number);
        return new Date(parts[0], parts[1] - 1, parts[2]);
      }

      function diffDaysIso(fromIso, toIso) {
        const ms = parseIsoDate(toIso).getTime() - parseIsoDate(fromIso).getTime();
        return Math.round(ms / 86400000);
      }

      function formatCalRange(startIso, endIso) {
        const s = startIso.split("-");
        const e = endIso.split("-");
        if (startIso === endIso) return Number(s[1]) + "/" + Number(s[2]);
        if (s[1] === e[1]) return Number(s[1]) + "/" + Number(s[2]) + "–" + Number(e[2]);
        return Number(s[1]) + "/" + Number(s[2]) + "–" + Number(e[1]) + "/" + Number(e[2]);
      }

      function computeNquAcademicWeek(todayIso) {
        if (todayIso >= "2027-01-01" && todayIso <= "2027-01-09") {
          const w = todayIso <= "2027-01-02" ? 17 : 18;
          return "115-1 期末 · 第 " + w + " 週";
        }
        if (todayIso >= "2027-01-10" && todayIso <= "2027-02-20") {
          return "2027 寒假期間 · 準備下學期";
        }
        if (todayIso >= "2027-02-21" && todayIso <= "2027-06-26") {
          const w = Math.floor(diffDaysIso("2027-02-21", todayIso) / 7) + 1;
          return "115-2 下學期 · 第 " + w + " 週";
        }
        if (todayIso >= "2027-06-27" && todayIso <= "2027-07-31") {
          return "2027 暑假期間";
        }
        return "2027 金大校務行事曆（115 學年度）";
      }

      const calTodayIso = toIsoDate(new Date());
      const calState = {
        mode: "list",
        cat: "all",
        viewYear: 2027,
        viewMonth: calTodayIso >= "2027-01-01" && calTodayIso <= "2027-07-31" ? new Date().getMonth() : 1,
        selectedDate: calTodayIso >= "2027-01-01" && calTodayIso <= "2027-07-31" ? calTodayIso : "2027-02-22",
      };

      function escapeIcsText(str) {
        return String(str || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
      }

      function addOneDayIcs(iso) {
        const d = parseIsoDate(iso);
        d.setDate(d.getDate() + 1);
        return toIsoDate(d).replace(/-/g, "");
      }

      function downloadCalendarIcs(events, filename) {
        if (!events || !events.length) return;
        const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
        const lines = [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//NQU E-Campus NEXT//2027 Academic Calendar//ZH",
          "CALSCALE:GREGORIAN",
          "X-WR-CALNAME:國立金門大學 2027 校務行事曆",
        ];
        events.forEach((ev, idx) => {
          const dtStart = ev.start.replace(/-/g, "");
          const dtEnd = addOneDayIcs(ev.end || ev.start);
          lines.push(
            "BEGIN:VEVENT",
            "UID:nqu2027-" + dtStart + "-" + idx + "@nqu-campus-next",
            "DTSTAMP:" + stamp,
            "DTSTART;VALUE=DATE:" + dtStart,
            "DTEND;VALUE=DATE:" + dtEnd,
            "SUMMARY:" + escapeIcsText("【金大】" + ev.title),
            "DESCRIPTION:" + escapeIcsText(ev.sem + "（" + ev.week + "）｜資料來源：國立金門大學 115 學年度官方行事曆"),
            "END:VEVENT"
          );
        });
        lines.push("END:VCALENDAR");
        const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1200);
        showToast(globalToast, "已下載行事曆檔案，直接點開即可匯入 iPhone / Google 行事曆！", false);
      }

      function renderCalendarHero() {
        calWeekBadge.textContent = computeNquAcademicWeek(calTodayIso);
        const upcoming = NQU_CALENDAR_2027.filter((ev) => ev.end >= calTodayIso);
        const target =
          upcoming.find((ev) => ev.cat === "holiday" || ev.cat === "exam" || ev.cat === "milestone") ||
          upcoming[0] ||
          NQU_CALENDAR_2027[0];

        if (!target) return;
        const days = diffDaysIso(calTodayIso, target.start);
        calNextTitle.textContent = target.title;
        calNextSub.textContent =
          formatCalRange(target.start, target.end) +
          "（" +
          target.week +
          "）· " +
          (isDesktopLayout() ? "點擊切換清單／月曆檢視" : "點此檢視完整 2027 行事曆");

        if (days <= 0 && target.end >= calTodayIso) {
          calCountdownNum.textContent = "進行中";
          calCountdownUnit.textContent = "今天";
        } else if (days > 0) {
          calCountdownNum.textContent = String(days);
          calCountdownUnit.textContent = "天後";
        } else {
          calCountdownNum.textContent = "2027";
          calCountdownUnit.textContent = "行事曆";
        }

        /* 同步在單日課表下方顯示最近 2 筆 2027 重要校務預告 */
        if (ttUpcomingList) {
          ttUpcomingList.innerHTML = "";
          const topTwo = (upcoming.length ? upcoming : NQU_CALENDAR_2027).slice(0, 2);
          topTwo.forEach((ev) => ttUpcomingList.appendChild(buildCalEventRowEl(ev)));
        }
      }

      function buildCalEventRowEl(ev) {
        const li = document.createElement("li");
        const isPast = ev.end < calTodayIso;
        const daysAway = diffDaysIso(calTodayIso, ev.start);
        const isUpcoming = !isPast && daysAway <= 14;
        li.className =
          "cal-event-row cat-" + ev.cat + (isUpcoming ? " is-upcoming" : "") + (isPast ? " is-past" : "");

        const dateCol = document.createElement("div");
        dateCol.className = "cal-date-col";
        const dateStr = document.createElement("span");
        dateStr.className = "cal-date-str";
        dateStr.textContent = formatCalRange(ev.start, ev.end);
        const weekStr = document.createElement("span");
        weekStr.className = "cal-week-str";
        weekStr.textContent = ev.week;
        dateCol.appendChild(dateStr);
        dateCol.appendChild(weekStr);

        const bodyCol = document.createElement("div");
        bodyCol.className = "cal-body-col";
        const titleEl = document.createElement("div");
        titleEl.className = "cal-event-title";
        titleEl.textContent = ev.title;

        const metaEl = document.createElement("div");
        metaEl.className = "cal-event-meta";
        const tagEl = document.createElement("span");
        tagEl.className = "cal-tag cal-tag-" + ev.cat;
        tagEl.textContent = (CAL_CAT_META[ev.cat] && CAL_CAT_META[ev.cat].label) || "事項";
        metaEl.appendChild(tagEl);

        if (!isPast && daysAway <= 0) {
          const soon = document.createElement("span");
          soon.className = "cal-soon-tag";
          soon.textContent = "● 進行中";
          metaEl.appendChild(soon);
        } else if (daysAway > 0 && daysAway <= 14) {
          const soon = document.createElement("span");
          soon.className = "cal-soon-tag";
          soon.textContent = "倒數 " + daysAway + " 天";
          metaEl.appendChild(soon);
        }
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "cal-add-btn";
        addBtn.textContent = "+ 加行事曆";
        addBtn.title = "將這筆日程加到手機行事曆";
        addBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          downloadCalendarIcs([ev], "NQU-" + ev.start + ".ics");
        });
        metaEl.appendChild(addBtn);

        bodyCol.appendChild(titleEl);
        bodyCol.appendChild(metaEl);

        li.appendChild(dateCol);
        li.appendChild(bodyCol);
        return li;
      }

      function renderCalendarList() {
        const filtered = NQU_CALENDAR_2027.filter(
          (ev) => calState.cat === "all" || ev.cat === calState.cat
        );
        calListWrap.innerHTML = "";
        if (!filtered.length) {
          calListWrap.innerHTML = '<div class="empty-state">此分類暫無 2027 行事曆項目</div>';
          return;
        }

        const groups = new Map();
        filtered.forEach((ev) => {
          const ym = ev.start.slice(0, 7);
          if (!groups.has(ym)) groups.set(ym, []);
          groups.get(ym).push(ev);
        });

        groups.forEach((items, ym) => {
          const [y, m] = ym.split("-");
          const box = document.createElement("div");
          box.className = "cal-month-group";
          const head = document.createElement("div");
          head.className = "cal-month-title";
          head.innerHTML =
            "<span>" + Number(y) + " 年 " + Number(m) + " 月</span><span>" + items.length + " 項</span>";
          const ul = document.createElement("ul");
          ul.className = "cal-event-list";
          items.forEach((ev) => ul.appendChild(buildCalEventRowEl(ev)));
          box.appendChild(head);
          box.appendChild(ul);
          calListWrap.appendChild(box);
        });
      }

      function renderCalendarMonthGrid() {
        const y = calState.viewYear;
        const m = calState.viewMonth;
        calMonthLabel.textContent = y + " 年 " + (m + 1) + " 月";
        calDaysGrid.innerHTML = "";

        const firstDay = new Date(y, m, 1).getDay();
        const totalDays = new Date(y, m + 1, 0).getDate();
        const activeEvents = NQU_CALENDAR_2027.filter(
          (ev) => calState.cat === "all" || ev.cat === calState.cat
        );

        for (let i = 0; i < firstDay; i++) {
          const blank = document.createElement("span");
          blank.className = "cal-day-cell is-empty";
          calDaysGrid.appendChild(blank);
        }

        for (let day = 1; day <= totalDays; day++) {
          const iso = y + "-" + String(m + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
          const dow = (firstDay + day - 1) % 7;
          const dayEvs = activeEvents.filter((ev) => iso >= ev.start && iso <= ev.end);

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cal-day-cell";
          if (dow === 0 || dow === 6) btn.classList.add("is-weekend");
          if (dayEvs.length) btn.classList.add("has-events");
          if (iso === calTodayIso) btn.classList.add("is-today");
          if (iso === calState.selectedDate) btn.classList.add("is-selected");

          const num = document.createElement("span");
          num.textContent = String(day);
          btn.appendChild(num);

          const dots = document.createElement("span");
          dots.className = "cal-day-dots";
          const seenCats = [];
          dayEvs.forEach((ev) => {
            if (!seenCats.includes(ev.cat) && seenCats.length < 3) {
              seenCats.push(ev.cat);
              const dot = document.createElement("i");
              dot.style.background = (CAL_CAT_META[ev.cat] && CAL_CAT_META[ev.cat].color) || "#38bdf8";
              dots.appendChild(dot);
            }
          });
          btn.appendChild(dots);

          btn.addEventListener("click", function () {
            calState.selectedDate = iso;
            renderCalendarMonthGrid();
          });
          calDaysGrid.appendChild(btn);
        }

        const selectedEvs = activeEvents.filter(
          (ev) => calState.selectedDate >= ev.start && calState.selectedDate <= ev.end
        );
        calSelectedDayDetail.innerHTML = "";
        const dayTitle = document.createElement("div");
        dayTitle.className = "cal-month-title";
        dayTitle.textContent = calState.selectedDate.replace(/-/g, "/") + " 校務日程";
        calSelectedDayDetail.appendChild(dayTitle);

        if (!selectedEvs.length) {
          const empty = document.createElement("div");
          empty.className = "empty-state";
          empty.style.padding = "12px 6px";
          empty.textContent = "本日無特別校務行事曆事項";
          calSelectedDayDetail.appendChild(empty);
        } else {
          const ul = document.createElement("ul");
          ul.className = "cal-event-list";
          selectedEvs.forEach((ev) => ul.appendChild(buildCalEventRowEl(ev)));
          calSelectedDayDetail.appendChild(ul);
        }
      }

      function renderCalendarView() {
        renderCalendarHero();
        calModeBtns.forEach((b) => b.classList.toggle("active", b.getAttribute("data-cal-mode") === calState.mode));
        calFilterBtns.forEach((b) => b.classList.toggle("active", b.getAttribute("data-cal-cat") === calState.cat));

        const isMonth = calState.mode === "month";
        calListWrap.classList.toggle("hidden", isMonth);
        calMonthWrap.classList.toggle("hidden", !isMonth);
        if (isMonth) {
          renderCalendarMonthGrid();
        } else {
          renderCalendarList();
        }
      }

      calModeBtns.forEach((btn) => {
        btn.addEventListener("click", function () {
          calState.mode = btn.getAttribute("data-cal-mode");
          renderCalendarView();
        });
      });

      calFilterBtns.forEach((btn) => {
        btn.addEventListener("click", function () {
          calState.cat = btn.getAttribute("data-cal-cat");
          renderCalendarView();
        });
      });

      btnCalPrevMonth.addEventListener("click", function () {
        if (calState.viewYear === 2027 && calState.viewMonth <= 0) return;
        const d = new Date(calState.viewYear, calState.viewMonth - 1, 1);
        calState.viewYear = d.getFullYear();
        calState.viewMonth = d.getMonth();
        renderCalendarView();
      });

      btnCalNextMonth.addEventListener("click", function () {
        if (calState.viewYear === 2027 && calState.viewMonth >= 6) return;
        const d = new Date(calState.viewYear, calState.viewMonth + 1, 1);
        calState.viewYear = d.getFullYear();
        calState.viewMonth = d.getMonth();
        renderCalendarView();
      });

      renderCalendarView();

      /* =====================================================================
       * 5. 成績分享卡彈窗（僅開放客製是否顯示名稱，其餘均由系統自動決定）
       * ===================================================================== */
      function syncNameControl() {
        toggleShowName.checked = state.showName;
        nameInputWrap.classList.toggle("hidden", !state.showName);
      }

      function openShareModal() {
        inputNickname.value = state.nickname;
        syncNameControl();
        if (shareModalSheet) {
          shareModalSheet.classList.remove("is-dragging", "is-snapping");
          shareModalSheet.style.transform = "";
        }
        shareModal.style.opacity = "";
        shareModal.classList.remove("hidden");
        renderGradeCard();
      }

      function closeShareModal() {
        if (shareModalSheet) {
          shareModalSheet.classList.remove("is-dragging", "is-snapping");
          shareModalSheet.style.transform = "";
        }
        shareModal.style.opacity = "";
        shareModal.classList.add("hidden");
      }

      btnOpenShareModal.addEventListener("click", openShareModal);
      btnCloseModal.addEventListener("click", closeShareModal);
      shareModal.addEventListener("click", function (e) {
        if (e.target === shareModal) closeShareModal();
      });
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && !shareModal.classList.contains("hidden")) {
          closeShareModal();
        }
      });

      /* iOS 原生下拉手勢關閉分享抽屜（Swipe-down to dismiss） */
      if (shareModalSheet) {
        let dragStartY = 0;
        let dragDeltaY = 0;
        let draggingSheet = false;

        shareModalSheet.addEventListener("touchstart", function (e) {
          if (e.touches.length !== 1) return;
          const onHandle = e.target.closest("#sheetGrabber, .modal-head");
          if (!onHandle && shareModalSheet.scrollTop > 2) return;
          dragStartY = e.touches[0].clientY;
          dragDeltaY = 0;
          draggingSheet = true;
          shareModalSheet.classList.remove("is-snapping");
          shareModalSheet.classList.add("is-dragging");
        }, { passive: true });

        shareModalSheet.addEventListener("touchmove", function (e) {
          if (!draggingSheet || e.touches.length !== 1) return;
          const dy = e.touches[0].clientY - dragStartY;
          if (dy > 0) {
            dragDeltaY = dy;
            shareModalSheet.style.transform = "translate3d(0, " + dy + "px, 0)";
            shareModal.style.opacity = String(Math.max(0.35, 1 - dy / 360));
          } else {
            dragDeltaY = 0;
            shareModalSheet.style.transform = "";
          }
        }, { passive: true });

        function endSheetDrag() {
          if (!draggingSheet) return;
          draggingSheet = false;
          shareModalSheet.classList.remove("is-dragging");
          if (dragDeltaY > 88) {
            closeShareModal();
          } else {
            shareModalSheet.classList.add("is-snapping");
            shareModalSheet.style.transform = "translate3d(0, 0, 0)";
            shareModal.style.opacity = "1";
            setTimeout(() => {
              shareModalSheet.classList.remove("is-snapping");
              shareModalSheet.style.transform = "";
              shareModal.style.opacity = "";
            }, 340);
          }
          dragDeltaY = 0;
        }
        shareModalSheet.addEventListener("touchend", endSheetDrag, { passive: true });
        shareModalSheet.addEventListener("touchcancel", endSheetDrag, { passive: true });
      }

      /* 頂部列捲動動態收合 ＋ 玻璃卡片觸控高光追隨 ＋ 視窗縮放同步滑動膠囊 */
      window.addEventListener("scroll", function () {
        if (topBarEl) {
          topBarEl.classList.toggle("is-scrolled", (window.scrollY || 0) > 24);
        }
      }, { passive: true });

      window.addEventListener("resize", function () {
        const nowDesktop = isDesktopLayout();
        const nowWide = isWideDesktop();
        if (nowDesktop !== lastWasDesktop || nowWide !== lastWasWide) {
          if (nowWide && !lastWasWide && state.ttViewMode === "daily") {
            state.ttViewMode = "weekly";
          }
          lastWasDesktop = nowDesktop;
          lastWasWide = nowWide;
          renderTimetableView();
          syncAllTabSplitLayout();
        }
        requestAnimationFrame(syncAllThumbs);
      }, { passive: true });
      requestAnimationFrame(syncAllThumbs);

      document.querySelectorAll(".login-card, .kpi-card, .card-box, .share-guide-bar, .tt-quick-card, .ecampus-row, .tt-cal-ribbon, .cal-grid-card").forEach((card) => {
        card.classList.add("lg-touch-glass");
        card.addEventListener("pointermove", function (e) {
          if (e.pointerType === "touch") return;
          const rect = card.getBoundingClientRect();
          card.style.setProperty("--gx", (e.clientX - rect.left) + "px");
          card.style.setProperty("--gy", (e.clientY - rect.top) + "px");
          card.style.setProperty("--ga", "1");
        }, { passive: true });
        card.addEventListener("pointerdown", function (e) {
          const rect = card.getBoundingClientRect();
          card.style.setProperty("--gx", (e.clientX - rect.left) + "px");
          card.style.setProperty("--gy", (e.clientY - rect.top) + "px");
          card.style.setProperty("--ga", "1");
        }, { passive: true });
        card.addEventListener("pointerleave", function () {
          card.style.setProperty("--ga", "0");
        }, { passive: true });
        card.addEventListener("pointerup", function () {
          setTimeout(() => card.style.setProperty("--ga", "0"), 220);
        }, { passive: true });
      });

      toggleShowName.addEventListener("change", function () {
        state.showName = toggleShowName.checked;
        syncNameControl();
        renderGradeCard();
      });

      inputNickname.addEventListener("input", function () {
        state.nickname = inputNickname.value;
        renderGradeCard();
      });

      /* =====================================================================
       * 6. 純前端 HTML5 Canvas 繪圖（1080 × 1350 深石板灰質感成績卡）
       * ===================================================================== */
      function drawRoundedRect(c, x, y, w, h, r) {
        const radius = Math.min(r, w / 2, h / 2);
        c.beginPath();
        c.moveTo(x + radius, y);
        c.arcTo(x + w, y, x + w, y + h, radius);
        c.arcTo(x + w, y + h, x, y + h, radius);
        c.arcTo(x, y + h, x, y, radius);
        c.arcTo(x, y, x + w, y, radius);
        c.closePath();
      }

      function wrapCanvasText(c, text, maxWidth) {
        const chars = Array.from(text || "");
        const lines = [];
        let current = "";
        for (const ch of chars) {
          const next = current + ch;
          if (c.measureText(next).width > maxWidth && current) {
            lines.push(current);
            current = ch;
          } else {
            current = next;
          }
        }
        if (current) lines.push(current);
        return lines;
      }

      function fitCanvasFontSize(ctx, text, maxW, startPx, minPx, weight, fontFamily) {
        let size = startPx;
        while (size > minPx) {
          ctx.font = weight + " " + size + "px " + fontFamily;
          if (ctx.measureText(text).width <= maxW) break;
          size -= 1;
        }
        ctx.font = weight + " " + size + "px " + fontFamily;
        return size;
      }

      function truncateCanvasText(ctx, text, maxW) {
        const str = String(text || "");
        if (ctx.measureText(str).width <= maxW) return str;
        const ell = "…";
        let end = str.length;
        while (end > 0 && ctx.measureText(str.slice(0, end) + ell).width > maxW) {
          end -= 1;
        }
        return str.slice(0, end) + ell;
      }

      function renderGradeCard() {
        const W = canvas.width;
        const H = canvas.height;
        const summary = computeSummary(state.subjects);
        const fontSans = '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

        ctx.clearRect(0, 0, W, H);

        /* 深石板灰漸層底色 */
        const bgGrad = ctx.createLinearGradient(0, 0, W, H);
        bgGrad.addColorStop(0, "#111a26");
        bgGrad.addColorStop(0.52, "#1c2a3c");
        bgGrad.addColorStop(1, "#121b27");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, W, H);

        /* 低調環境氛圍光暈 */
        const glows = [
          [180, 170, 380, "rgba(30, 136, 229, 0.22)"],
          [910, 240, 340, "rgba(220, 60, 30, 0.14)"],
          [860, 1140, 400, "rgba(6, 199, 85, 0.15)"],
        ];
        glows.forEach(([gx, gy, gr, color]) => {
          const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
          rg.addColorStop(0, color);
          rg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = rg;
          ctx.fillRect(0, 0, W, H);
        });

        /* 液態玻璃外框高光＋頂部三色微飾條 */
        const pad = 38;
        drawRoundedRect(ctx, pad, pad, W - pad * 2, H - pad * 2, 42);
        const glassBorderGrad = ctx.createLinearGradient(0, pad, W, H - pad);
        glassBorderGrad.addColorStop(0, "rgba(255, 255, 255, 0.36)");
        glassBorderGrad.addColorStop(0.45, "rgba(255, 255, 255, 0.14)");
        glassBorderGrad.addColorStop(1, "rgba(125, 211, 252, 0.22)");
        ctx.lineWidth = 3;
        ctx.strokeStyle = glassBorderGrad;
        ctx.stroke();

        /* 頂部柔和液態折射光澤 */
        ctx.save();
        drawRoundedRect(ctx, pad + 2, pad + 2, W - (pad + 2) * 2, 240, 40);
        const sheenGrad = ctx.createLinearGradient(0, pad, 0, pad + 240);
        sheenGrad.addColorStop(0, "rgba(255, 255, 255, 0.085)");
        sheenGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = sheenGrad;
        ctx.fill();
        ctx.restore();

        const topBarGrad = ctx.createLinearGradient(120, 0, W - 120, 0);
        topBarGrad.addColorStop(0, "#dc3c1e");
        topBarGrad.addColorStop(0.5, "#d9a45c");
        topBarGrad.addColorStop(1, "#1e88e5");
        drawRoundedRect(ctx, 120, pad - 2, W - 240, 6, 3);
        ctx.fillStyle = topBarGrad;
        ctx.fill();

        if (watermarkReady) {
          ctx.save();
          ctx.globalAlpha = 0.065;
          const wmW = 680;
          const wmH = wmW * (280 / 760);
          ctx.drawImage(watermarkImg, (W - wmW) / 2, H - wmH - 185, wmW, wmH);
          ctx.restore();
        }

        const contentX = 96;
        const contentW = W - contentX * 2;
        const semesterText = (state.semester || "114-1 學期成績").trim();
        const nicknameText = (state.nickname || "金門大學同學").trim();

        const avgBoxW = 240;
        const avgBoxH = 148;
        const avgBoxX = W - contentX - avgBoxW;
        const avgBoxY = 104;
        const headerLeftMaxW = avgBoxX - contentX - 28;

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#7dd3fc";
        fitCanvasFontSize(ctx, "NQU E-CAMPUS NEXT · 成績戰報卡", headerLeftMaxW, 24, 18, "800", fontSans);
        ctx.fillText("NQU E-CAMPUS NEXT · 成績戰報卡", contentX, 108);

        ctx.fillStyle = "#f8fafc";
        fitCanvasFontSize(ctx, semesterText, headerLeftMaxW, 48, 30, "800", fontSans);
        ctx.fillText(truncateCanvasText(ctx, semesterText, headerLeftMaxW), contentX, 148);

        ctx.fillStyle = "#cbd5e1";
        const subtitleLine =
          state.showName && nicknameText
            ? nicknameText + " · 國立金門大學"
            : "國立金門大學 · NQU";
        fitCanvasFontSize(ctx, subtitleLine, headerLeftMaxW, 26, 19, "600", fontSans);
        ctx.fillText(truncateCanvasText(ctx, subtitleLine, headerLeftMaxW), contentX, 214);

        drawRoundedRect(ctx, avgBoxX, avgBoxY, avgBoxW, avgBoxH, 28);
        ctx.fillStyle = "rgba(32, 46, 64, 0.88)";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 21px " + fontSans;
        ctx.fillText("學期平均", avgBoxX + avgBoxW / 2, avgBoxY + 20);

        const avgDisplay = summary.avg.toFixed(1);
        ctx.fillStyle = summary.toneColor;
        fitCanvasFontSize(ctx, avgDisplay, avgBoxW - 32, 64, 44, "800", fontSans);
        ctx.fillText(avgDisplay, avgBoxX + avgBoxW / 2, avgBoxY + 54);

        const commentY = 276;
        const commentH = 152;
        drawRoundedRect(ctx, contentX, commentY, contentW, commentH, 24);
        ctx.fillStyle = "rgba(15, 23, 34, 0.68)";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "rgba(248, 250, 252, 0.12)";
        ctx.stroke();

        drawRoundedRect(ctx, contentX + 18, commentY + 24, 7, commentH - 48, 4);
        ctx.fillStyle = summary.toneColor;
        ctx.fill();

        const avgStr = summary.avg.toFixed(1);
        const heroHeadline =
          summary.avg >= 80 && summary.allPass
            ? "我在金門大學拿了 " + avgStr + " 分好成績！"
            : summary.allPass
              ? "我在金門大學平均 " + avgStr + " 分歐趴！"
              : "我在金門大學這學期平均 " + avgStr + " 分";
        const heroSubline =
          summary.avg >= 80 && summary.allPass
            ? "你也來試試看吧 · 過關 " + summary.passCount + "/" + summary.totalCount + " 科 🔥"
            : summary.allPass
              ? "你也來試試看吧 · 過關 " + summary.passCount + "/" + summary.totalCount + " 科 ✨"
              : "下學期一起逆襲 · 你也來試試看吧 🔥";

        const commentTextMaxW = contentW - 72;
        ctx.save();
        drawRoundedRect(ctx, contentX, commentY, contentW, commentH, 24);
        ctx.clip();
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#f8fafc";
        fitCanvasFontSize(ctx, heroHeadline, commentTextMaxW, 36, 24, "800", fontSans);
        ctx.fillText(truncateCanvasText(ctx, heroHeadline, commentTextMaxW), contentX + 42, commentY + 28);

        ctx.fillStyle = summary.toneColor;
        fitCanvasFontSize(ctx, heroSubline, commentTextMaxW, 29, 20, "800", fontSans);
        ctx.fillText(truncateCanvasText(ctx, heroSubline, commentTextMaxW), contentX + 42, commentY + 88);
        ctx.restore();

        const listStartY = 456;
        const listBottomY = 1148;
        const availH = listBottomY - listStartY;
        const items = state.subjects.slice(0, MAX_SUBJECTS);
        const count = Math.max(items.length, 1);
        const rowGap = count > 6 ? 12 : 16;
        const rowH = Math.min(108, Math.floor((availH - rowGap * (count - 1)) / count));

        items.forEach((item, idx) => {
          const isPending = Boolean(item.isPending || item.score === null || item.score === undefined);
          const score = isPending ? 0 : clampScore(item.score);
          const color = isPending ? "#fde68a" : scoreColor(score);
          const ry = listStartY + idx * (rowH + rowGap);

          drawRoundedRect(ctx, contentX, ry, contentW, rowH, 20);
          ctx.fillStyle = "rgba(32, 46, 64, 0.78)";
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = "rgba(248, 250, 252, 0.09)";
          ctx.stroke();

          const barX = contentX + 28;
          const barY = ry + rowH * 0.68;
          const barW = contentW - 196;
          const barH = rowH < 78 ? 9 : 11;

          const subjName = (item.name || "未命名科目").trim();
          const titleFontSize = rowH < 78 ? 23 : 27;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#f8fafc";
          ctx.font = "700 " + titleFontSize + "px " + fontSans;
          ctx.fillText(truncateCanvasText(ctx, subjName, barW - 8), contentX + 28, ry + rowH * 0.36);

          drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
          ctx.fillStyle = "rgba(15, 23, 34, 0.75)";
          ctx.fill();

          if (!isPending) {
            const fillW = Math.max(barH, (barW * score) / 100);
            drawRoundedRect(ctx, barX, barY, fillW, barH, barH / 2);
            ctx.fillStyle = color;
            ctx.fill();
          }

          ctx.textAlign = "right";
          ctx.fillStyle = color;
          ctx.font = "800 " + (rowH < 78 ? 34 : 42) + "px " + fontSans;
          ctx.fillText(isPending ? "*" : String(score), contentX + contentW - 28, ry + rowH * 0.44);

          ctx.fillStyle = isPending ? "#fde68a" : score >= 60 ? "#94a3b8" : "#fca5a5";
          ctx.font = "700 17px " + fontSans;
          ctx.fillText(isPending ? "未送出" : score >= 60 ? "PASS" : "加油", contentX + contentW - 28, ry + rowH * 0.78);
        });

        const footY = 1200;
        ctx.strokeStyle = "rgba(248, 250, 252, 0.12)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(contentX, footY);
        ctx.lineTo(contentX + contentW, footY);
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#f8fafc";
        fitCanvasFontSize(ctx, "NQU E-Campus NEXT 金大校務NEXT", contentW, 24, 18, "800", fontSans);
        ctx.fillText("NQU E-Campus NEXT 金大校務NEXT", contentX, footY + 20);

        const footSub = "搜「金門大學校務系統」滑開 LINE 馬上查 · 本機繪製不上傳個資";
        ctx.fillStyle = "#94a3b8";
        fitCanvasFontSize(ctx, footSub, contentW, 19, 14, "600", fontSans);
        ctx.fillText(footSub, contentX, footY + 56);
      }

      /* =====================================================================
       * 7. PNG 下載與分享
       * ===================================================================== */
      function showToast(el, message, isGoldStyle) {
        el.textContent = message;
        el.classList.toggle("toast-gold", Boolean(isGoldStyle));
        el.classList.add("show");
        clearTimeout(el._timer);
        el._timer = setTimeout(() => el.classList.remove("show"), 5500);
      }

      btnDownload.addEventListener("click", function () {
        const filename = "nqu-grade-card.png";

        if (canvas.toBlob) {
          canvas.toBlob(function (blob) {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            showToast(modalToast, "已開始下載高畫質成績卡（" + filename + "）！", false);
          }, "image/png");
        }
      });

      btnShare.addEventListener("click", async function () {
        const summary = computeSummary(state.subjects);
        const avgStr = summary.avg.toFixed(1);
        const shareText =
          summary.avg >= 80 && summary.allPass
            ? "我在金門大學拿了 " +
              avgStr +
              " 分好成績！滑開 LINE 查分還能一鍵做出專屬成績卡，你也來試試看吧 🔥"
            : summary.allPass
              ? "我在金門大學平均 " +
                avgStr +
                " 分平安歐趴！滑開 LINE 查分還能順手做成績卡，你也來試試看吧 ✨"
              : "我在金門大學這學期平均 " +
                avgStr +
                " 分，下學期準備逆風翻盤！滑開 LINE 查分超順手，你也來試試看吧 🔥";

        try {
          if (navigator.share) {
            await navigator.share({ title: "NQU E-Campus NEXT 成績分享卡", text: shareText, url: window.location.href });
          } else if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(shareText + " " + window.location.href);
          }
        } catch (e) {
          /* ignore */
        }

        showToast(modalToast, "已準備好分享文案！也可以按左側「下載 PNG 圖片」直接發限動或傳給同學。", false);
      });

      /* 手機鎖屏桌布課表生成器 */
      const wallpaperModal = document.getElementById("wallpaperModal");
      const btnCloseWallpaperModal = document.getElementById("btnCloseWallpaperModal");
      const wallpaperCanvas = document.getElementById("wallpaperCanvas");
      const wpThemeGroup = document.getElementById("wpThemeGroup");
      const wpLayoutGroup = document.getElementById("wpLayoutGroup");
      const wpChkClock = document.getElementById("wpChkClock");
      const wpChkTime = document.getElementById("wpChkTime");
      const wpChkTeacher = document.getElementById("wpChkTeacher");
      const btnDownloadWallpaper = document.getElementById("btnDownloadWallpaper");
      const btnShareWallpaper = document.getElementById("btnShareWallpaper");
      const wallpaperToast = document.getElementById("wallpaperToast");

      const wpState = {
        theme: "liquid",
        layout: "lockscreen",
        showClockPreview: true,
        showTimeAxis: true,
        showTeacher: false,
      };

      function getWallpaperOptions(forExport) {
        return {
          daySchedule: state.daySchedule || DEMO_TIMETABLE,
          title: state.timetableTitle || "本學期個人課表",
          theme: wpState.theme,
          layout: wpState.layout,
          showTimeAxis: wpState.showTimeAxis,
          showTeacher: wpState.showTeacher,
          showClockPreview: forExport ? false : wpState.showClockPreview,
        };
      }

      function renderWallpaperPreview() {
        if (!wallpaperCanvas || !window.NQUWallpaper) return;
        window.NQUWallpaper.renderWallpaperCanvas(wallpaperCanvas, getWallpaperOptions(false));
      }

      function openWallpaperModal() {
        if (!wallpaperModal) return;
        wallpaperModal.classList.remove("hidden");
        renderWallpaperPreview();
      }

      function closeWallpaperModal() {
        if (!wallpaperModal) return;
        wallpaperModal.classList.add("hidden");
      }

      if (btnOpenWallpaper) btnOpenWallpaper.addEventListener("click", openWallpaperModal);
      if (btnCloseWallpaperModal) btnCloseWallpaperModal.addEventListener("click", closeWallpaperModal);
      if (wallpaperModal) {
        wallpaperModal.addEventListener("click", function (e) {
          if (e.target === wallpaperModal) closeWallpaperModal();
        });
      }
      document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && wallpaperModal && !wallpaperModal.classList.contains("hidden")) {
          closeWallpaperModal();
        }
      });

      if (wpThemeGroup) {
        wpThemeGroup.querySelectorAll("[data-wp-theme]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            wpState.theme = btn.getAttribute("data-wp-theme") || "liquid";
            wpThemeGroup.querySelectorAll("[data-wp-theme]").forEach(function (b) {
              b.classList.toggle("active", b === btn);
            });
            renderWallpaperPreview();
          });
        });
      }

      if (wpLayoutGroup) {
        wpLayoutGroup.querySelectorAll("[data-wp-layout]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            wpState.layout = btn.getAttribute("data-wp-layout") || "lockscreen";
            wpLayoutGroup.querySelectorAll("[data-wp-layout]").forEach(function (b) {
              b.classList.toggle("active", b === btn);
            });
            if (wpChkClock && wpChkClock.parentElement) {
              wpChkClock.parentElement.style.opacity = wpState.layout === "poster" ? "0.45" : "1";
            }
            renderWallpaperPreview();
          });
        });
      }

      if (wpChkClock) wpChkClock.addEventListener("change", function () { wpState.showClockPreview = wpChkClock.checked; renderWallpaperPreview(); });
      if (wpChkTime) wpChkTime.addEventListener("change", function () { wpState.showTimeAxis = wpChkTime.checked; renderWallpaperPreview(); });
      if (wpChkTeacher) wpChkTeacher.addEventListener("change", function () { wpState.showTeacher = wpChkTeacher.checked; renderWallpaperPreview(); });

      if (btnDownloadWallpaper) {
        btnDownloadWallpaper.addEventListener("click", async function () {
          if (!window.NQUWallpaper) return;
          const res = await window.NQUWallpaper.exportWallpaperBlob(getWallpaperOptions(true));
          const a = document.createElement("a");
          a.href = res.blob ? URL.createObjectURL(res.blob) : res.dataUrl;
          a.download = "金門大學課表桌布-" + wpState.theme + ".png";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          if (res.blob) setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
          showToast(wallpaperToast, "已下載高畫質課表桌布（已自動移除模擬時鐘），傳到手機就能設為鎖定畫面！", false);
        });
      }

      if (btnShareWallpaper) {
        btnShareWallpaper.addEventListener("click", async function () {
          if (!window.NQUWallpaper) return;
          const res = await window.NQUWallpaper.exportWallpaperBlob(getWallpaperOptions(true));
          if (res.blob && navigator.canShare && navigator.share) {
            try {
              const file = new File([res.blob], "NQU-Timetable-Wallpaper.png", { type: "image/png" });
              if (navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: "金門大學課表桌布", text: "用金大校務 NEXT 一鍵產生的手機鎖屏課表桌布！" });
                return;
              }
            } catch (err) {
              if (err && err.name === "AbortError") return;
            }
          }
          const a = document.createElement("a");
          a.href = res.blob ? URL.createObjectURL(res.blob) : res.dataUrl;
          a.download = "金門大學課表桌布-" + wpState.theme + ".png";
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          if (res.blob) setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
          showToast(wallpaperToast, "已下載高畫質課表桌布，傳到手機就能設為鎖定畫面！", false);
        });
      }

      /* 啟動（優先無縫恢復同分頁內的加密工作階段） */
      initLiff();
      tryRestoreSession();
    })();
