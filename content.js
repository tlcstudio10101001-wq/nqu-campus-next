(() => {
    'use strict';
    // 僅略過純驗證碼圖片端點，完整放行登入頁 (index_main.html) 與登入後所有功能框架
    const _rawPath = (window.location.pathname || '').toLowerCase();
    if (_rawPath.includes('validatecode') || _rawPath.includes('captcha')) {
        return;
    }

    function openNextWorkspace(replaceCurrent) {
        try {
            chrome.runtime.sendMessage({ type: 'OPEN_NEXT_APP', replaceCurrent: Boolean(replaceCurrent) });
        } catch (e) { /* ignore */ }
    }

    // 行動端瀏覽器（Yandex / Edge Mobile）動態補齊 viewport 防止版面被縮小成 980px 桌機版
    if (document.head && !document.querySelector('meta[name="viewport"]')) {
        const vp = document.createElement('meta');
        vp.name = 'viewport';
        vp.content = 'width=device-width, initial-scale=1.0, maximum-scale=5.0';
        document.head.appendChild(vp);
    }


    const path = window.location.pathname;

    // 0. 外層 frameset (index_sky.html / 根目錄)：預設造訪 select.nqu.edu.tw 自動升級為完整 NEXT Liquid Glass 桌面工作台
    //    若網址帶 ?nqu_native=1（例如點「改開學校原版」）或使用者在控制中心關閉自動升級，則留在原站並套用 Liquid Glass 美化
    if (window === window.top && window.location.hostname.includes('select.nqu.edu.tw')) {
        const wantsNative = window.location.search.includes('nqu_native=1') || window.location.hash.includes('nqu_native=1');
        if (wantsNative) {
            try { sessionStorage.setItem('nqu_native_mode', '1'); } catch (e) {}
        }
        const stayNative = wantsNative || (() => { try { return sessionStorage.getItem('nqu_native_mode') === '1'; } catch (e) { return false; } })();
        if (!stayNative) {
            chrome.storage.local.get({ enabled: true, autoRedirectNext: true }, (prefs) => {
                if (prefs.enabled && prefs.autoRedirectNext) {
                    openNextWorkspace(true);
                }
            });
        }
    }

    if (path.includes('index_sky.html') || (document.body && document.body.tagName === 'FRAMESET') || document.querySelector('frameset')) {
        const fs = document.getElementById('Menufrm');
        if (fs) {
            fs.setAttribute('frameborder', '0');
            fs.setAttribute('border', '0');
            fs.setAttribute('framespacing', '0');
        }
        document.querySelectorAll('frameset').forEach(f => {
            f.setAttribute('frameborder', '0');
            f.setAttribute('border', '0');
            f.setAttribute('framespacing', '0');
        });
        document.querySelectorAll('frame').forEach(f => { f.style.border = 'none'; });
        return;
    }

    // 1. 頂部橫幅 (index_head.html / banner)
    if (path.includes('index_head.html') || window.name === 'banner') {
        chrome.storage.local.get({ enabled: true, theme: 'dark' }, (prefs) => {
            if (!prefs.enabled) return;
            renderModernBanner(prefs.theme);
        });
        return;
    }

    let isRendered = false;
    let currentTheme = 'dark';
    let customBgUrl = '';

    function getDefaultGradientCss(isDark) {
        return isDark
            ? 'radial-gradient(circle at 18% 12%, rgba(56, 189, 248, 0.42) 0%, rgba(30, 136, 229, 0.16) 28%, transparent 54%), radial-gradient(circle at 86% 20%, rgba(244, 184, 96, 0.34) 0%, rgba(235, 76, 46, 0.14) 24%, transparent 50%), radial-gradient(circle at 76% 84%, rgba(6, 199, 85, 0.3) 0%, rgba(56, 189, 248, 0.12) 26%, transparent 54%), repeating-linear-gradient(125deg, rgba(255, 255, 255, 0.04) 0 1px, transparent 1px 74px), linear-gradient(165deg, #07101c 0%, #0d1e33 52%, #081322 100%)'
            : 'radial-gradient(circle at 18% 18%, rgba(59, 130, 246, 0.16), transparent 48%), radial-gradient(circle at 84% 82%, rgba(14, 165, 233, 0.14), transparent 52%), linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 52%, #f8fafc 100%)';
    }

    function renderBackdropLayer(id, bgUrl, isDark, zIndex, lightOverlay, darkOverlay, maskId) {
        const existing = document.getElementById(id);
        if (existing) existing.remove();
        const bgWrap = document.createElement('div');
        bgWrap.id = id;
        bgWrap.style.cssText = `position:fixed; inset:0; z-index:${zIndex}; pointer-events:none; overflow:hidden;`;
        if (bgUrl) {
            bgWrap.innerHTML = `
                <img src="${bgUrl}" style="width:100%; height:100%; object-fit:cover; display:block;">
                <div ${maskId ? `id="${maskId}"` : ''} style="position:absolute; inset:0; background:${isDark ? darkOverlay : lightOverlay};"></div>
            `;
        } else {
            bgWrap.style.background = getDefaultGradientCss(isDark);
            if (maskId) {
                const mask = document.createElement('div');
                mask.id = maskId;
                mask.dataset.gradientMode = '1';
                mask.style.cssText = 'position:absolute; inset:0; background:transparent;';
                bgWrap.appendChild(mask);
            }
        }
        document.body.prepend(bgWrap);
    }

    chrome.storage.local.get({ enabled: true, theme: 'dark', customBg: '' }, (prefs) => {
        if (!prefs.enabled) return;
        currentTheme = prefs.theme;
        customBgUrl = prefs.customBg || '';

        // 0-A. 優先攔截左側功能選單 (Lmenu / perchk.jsp 含 fncid 或 sblock)，絕不讓通用表格引擎或 Labs 抽屜誤入左欄
        if (window.name === 'Lmenu' || document.getElementById('fncid') || document.querySelector('span[id^="sblock"]')) {
            renderModernSidebar(currentTheme, customBgUrl);
            return;
        }

        // 0-B. 攔截登入後的右側系統公告頁 (perchk.jsp 且無選單樹)，套用高對比深色卡片排版，避免黑字貼深藍底
        if ((window.location.pathname || '').toLowerCase().includes('perchk.jsp') && !document.querySelector('select')) {
            const isDark = currentTheme === 'dark';
            const noticeStyle = document.createElement('style');
            noticeStyle.id = 'nqu-perchk-notice-css';
            noticeStyle.textContent = `
                html, body {
                    background: ${isDark ? '#0b1120' : '#f8fafc'} !important;
                    color: ${isDark ? '#f1f5f9' : '#0f172a'} !important;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                    padding: 16px !important;
                    margin: 0 !important;
                    line-height: 1.65 !important;
                }
                table, tbody, tr, td, th, div, p, span, font, b, strong {
                    background: transparent !important;
                    background-color: transparent !important;
                    color: ${isDark ? '#f1f5f9' : '#0f172a'} !important;
                    border-color: ${isDark ? '#334155' : '#cbd5e1'} !important;
                }
                font[color="red"], font[color="#ff0000"], span[style*="red"] {
                    color: ${isDark ? '#f87171' : '#dc2626'} !important;
                }
                font[color="blue"], font[color="#0000ff"], a {
                    color: ${isDark ? '#60a5fa' : '#2563eb'} !important;
                }
            `;
            document.head.appendChild(noticeStyle);
            initNquLabsHelper(currentTheme);
            return;
        }

        // 0. 全站通用實驗性頁面輔助工具（預設低調反白收合，不遮擋主畫面）
        const isFramesetDoc = document.body && document.body.tagName === 'FRAMESET';
        const isLoginPage = !!(
            document.querySelector('input[type="password"]') ||
            document.getElementById('txtLoginId') ||
            document.querySelector('img[src*="validate" i], img[src*="captcha" i], img[src*="code" i], img[src*="chk" i]') ||
            (document.body?.innerText || '').includes('驗證碼')
        );
        const isTinyDialog = window.location.pathname.toLowerCase().includes('dialog_') || (window.opener && window.innerWidth < 680);
        const isLeftMenuFrame = window.location.pathname.toLowerCase().includes('menu') || window.name === 'menu' || (window.innerWidth > 0 && window.innerWidth < 260);

        if (!isFramesetDoc && !isLoginPage && !isTinyDialog && !isLeftMenuFrame) {
            harvestInnerFrameData();
            initNquLabsHelper(currentTheme);
            // 1. 自動連續通過「選課資料確認公告頁」與「我的課表學期查詢頁」兩道關卡
            sessionStorage.removeItem('nqu_auto_queried_ag222');
            setTimeout(() => {
                const bodyClone = document.body.cloneNode(true);
                bodyClone.querySelectorAll('#nqu-labs-drawer, #nqu-labs-fab').forEach(e => e.remove());
                const bodyTxt = bodyClone.innerText || '';
                const hasScheduleResult = bodyTxt.includes('選課代碼') && document.querySelectorAll('table').length >= 2;
                if (hasScheduleResult) return;

                // 關卡 A：卡在「請確認選課資料... [確定]」公告確認頁時，自動點擊「確定」
                if (bodyTxt.includes('請確認選課資料') || (bodyTxt.includes('選課結果') && bodyTxt.includes('教務處課務組') && bodyTxt.length < 350)) {
                    const confirmBtn = document.querySelector('input[type="submit"], input[type="button"], button:not(#nqu-labs-fab):not(.labs-icon-btn):not(.labs-chip):not(.labs-send):not(.labs-action-pill)');
                    if (confirmBtn) {
                        confirmBtn.click();
                        return;
                    }
                }

                // 關卡 B：進入「我的課表 — 請選擇年度及學期 [確定送出]」時，自動點擊「確定送出」
                if (bodyTxt.includes('我的課表') && bodyTxt.includes('請選擇年度及學期')) {
                    const submitBtn = document.querySelector('input[type="submit"], input[type="button"], button:not(#nqu-labs-fab):not(.labs-icon-btn):not(.labs-chip):not(.labs-send):not(.labs-action-pill)');
                    if (submitBtn) {
                        submitBtn.click();
                        return;
                    }
                }
            }, 220);

            // 2. 持續輪詢確保結果頁（課表/成績/選課）一旦載入完成立刻喚醒 tryRender() 渲染現代時間軸卡片
            let renderTries = 0;
            const ensureModernRender = setInterval(() => {
                renderTries++;
                if (document.getElementById('nqu-cn-root') || renderTries > 25) {
                    clearInterval(ensureModernRender);
                    return;
                }
                if (typeof tryRender === 'function') {
                    try { tryRender(); } catch (err) { console.error('[NQU E-Campus NEXT tryRender error]', err); }
                }
            }, 200);
        }

        // 1-B. eCampus 3P 數位學習平台 (ecampus.nqu.edu.tw)
        if (window.location.hostname.includes('ecampus.nqu.edu.tw')) {
            const lowerPath = window.location.pathname.toLowerCase();
            if (lowerPath.includes('coursemap') || lowerPath.includes('viewmap')) {
                renderStandaloneECampusSubpage(currentTheme, customBgUrl);
            } else if (lowerPath.includes('dialog_') || (window.opener && window.innerWidth < 680)) {
                renderModernECampusDialog(currentTheme);
            } else if (document.getElementById('txtLoginId')) {
                renderModernECampusLogin(currentTheme, customBgUrl);
            } else if (document.getElementById('ctl00_lbCurrentCourseName') || document.querySelector('.result_page')) {
                renderModernECampusCourseRoom(currentTheme, customBgUrl);
            } else {
                renderModernECampus(currentTheme, customBgUrl);
            }
            return;
        }

        // 2. 登入頁面 (/kmkuas/index_main.html)
        if (document.querySelector('input[type="password"]')) {
            renderModernLoginPage(currentTheme, customBgUrl);
            return;
        }



        // 4. 右側主顯示區 (Main / top / bottom)
        injectBaseStyles();
        tryRender();
        enhanceFilterControls();

        const observer = new MutationObserver(() => {
            if (!isRendered) {
                tryRender();
                enhanceFilterControls();
            }
        });
        if (document.body) {
            observer.observe(document.body, { childList: true, subtree: true });
        }
    });

    // ==========================================
    // 模組 0-0：頂部橫幅 (index_head.html) 極簡現代導覽列
    // ==========================================
    function renderModernBanner(theme) {
        if (document.getElementById('nqu-banner-css')) return;
        const isDark = theme === 'dark';

        const style = document.createElement('style');
        style.id = 'nqu-banner-css';
        style.textContent = `
            html {
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                background: ${isDark ? '#07101c' : '#ffffff'} !important;
            }
            body {
                width: 100% !important;
                height: 100% !important;
                margin: 0 !important;
                padding: 0 22px !important;
                background: ${isDark
                    ? 'linear-gradient(166deg, rgba(255,255,255,0.16) 0%, rgba(56,189,248,0.12) 48%, rgba(10,22,38,0.92) 100%)'
                    : 'rgba(255,255,255,0.94)'} !important;
                border-bottom: 1px solid ${isDark ? 'rgba(255,255,255,0.22)' : '#e2e8f0'} !important;
                box-shadow: ${isDark ? 'inset 0 -1px 0 rgba(125,211,252,0.2), 0 8px 24px rgba(2,6,18,0.45)' : 'none'} !important;
                font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                display: flex !important;
                align-items: center !important;
                justify-content: space-between !important;
                box-sizing: border-box !important;
                overflow: hidden !important;
            }
            #thisform {
                display: none !important;
            }
            #nqu-top-bar {
                width: 100% !important;
                display: flex !important;
                align-items: center !important;
                justify-content: space-between !important;
                gap: 16px !important;
            }
            .nqu-tb-left {
                display: flex;
                align-items: center;
                gap: 14px;
            }
            .nqu-tb-logo {
                display: flex;
                align-items: center;
                gap: 10px;
                font-size: 15px;
                font-weight: 800;
                letter-spacing: 0.01em;
                color: ${isDark ? '#f8fafc' : '#0f172a'};
            }
            .nqu-tb-emblem {
                width: 30px;
                height: 30px;
                border-radius: 8px;
                background: linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%);
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 3px 10px rgba(37, 99, 235, 0.32);
                flex-shrink: 0;
            }
            .nqu-tb-sub {
                font-size: 11px;
                font-weight: 600;
                color: ${isDark ? '#64748b' : '#94a3b8'};
                margin-left: 2px;
            }
            .nqu-tb-right {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .nqu-tb-user {
                font-size: 12px;
                font-weight: 600;
                padding: 5px 12px;
                border-radius: 999px;
                background: ${isDark ? '#1e293b' : '#f1f5f9'};
                border: 1px solid ${isDark ? '#334155' : '#e2e8f0'};
                color: ${isDark ? '#cbd5e1' : '#334155'};
                white-space: nowrap;
            }
            .nqu-tb-btn {
                height: 30px;
                padding: 0 12px;
                border-radius: 8px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                border: 1px solid ${isDark ? '#334155' : '#cbd5e1'};
                background: ${isDark ? '#1e293b' : '#ffffff'};
                color: ${isDark ? '#e2e8f0' : '#1e293b'};
                transition: all 0.15s;
                white-space: nowrap;
            }
            .nqu-tb-btn:hover {
                border-color: #2563eb;
                color: #2563eb;
            }
            .nqu-tb-btn.next-cta {
                border-color: rgba(134, 239, 172, 0.56);
                background: linear-gradient(165deg, rgba(46, 238, 126, 0.92), rgba(6, 199, 85, 0.88));
                color: #052e16;
                font-weight: 800;
                border-radius: 999px;
                padding: 0 14px;
                box-shadow: inset 0 1px 0 rgba(255,255,255,0.68), 0 4px 12px rgba(6,199,85,0.3);
            }
            .nqu-tb-btn.next-cta:hover {
                color: #052e16;
                border-color: #ffffff;
                opacity: 0.94;
            }
            .nqu-tb-btn.danger {
                border-color: rgba(239, 68, 68, 0.35);
                color: #ef4444;
                background: ${isDark ? 'rgba(239, 68, 68, 0.12)' : '#fef2f2'};
            }
            .nqu-tb-btn.danger:hover {
                background: #ef4444;
                color: #ffffff;
            }
            @media (max-width: 768px) {
                body { padding: 0 10px !important; }
                #nqu-top-bar { gap: 8px !important; overflow-x: auto !important; }
                .nqu-tb-logo span:first-of-type { white-space: nowrap !important; font-size: 13px !important; }
                .nqu-tb-sub { display: none !important; }
                .nqu-tb-user { font-size: 11px !important; padding: 4px 8px !important; }
                .nqu-tb-btn { height: 28px !important; padding: 0 8px !important; font-size: 11px !important; }
            }
        `;
        document.head.appendChild(style);

        const bar = document.createElement('div');
        bar.id = 'nqu-top-bar';
        bar.innerHTML = `
            <div class="nqu-tb-left">
                <div class="nqu-tb-logo">
                    <div class="nqu-tb-emblem" title="國立金門大學 National Quemoy University">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M3 7C6.5 7 9 5.2 12 3.5C15 5.2 17.5 7 21 7L19.5 10.5C16.8 9.8 14.5 8.8 12 7.5C9.5 8.8 7.2 9.8 4.5 10.5L3 7Z" fill="#ffffff"/>
                            <path d="M6.5 12.5V19.5H9V15.5L15 19.5H17.5V12.5H15V16.5L9 12.5H6.5Z" fill="#ffffff"/>
                        </svg>
                    </div>
                    <span>國立金門大學</span>
                    <span class="nqu-tb-sub">National Quemoy University · 校務行政系統</span>
                </div>
                <button type="button" class="nqu-tb-btn" id="nqu-btn-switch" style="display:none;">☰ 隱藏選單</button>
            </div>
            <div class="nqu-tb-right">
                <button type="button" class="nqu-tb-btn next-cta" id="nqu-btn-open-next" title="切換至金大校務 NEXT 獨立桌面工作台（含全週課表與 2027 行事曆）">✨ NEXT 工作台 ↗</button>
                <span class="nqu-tb-user" id="nqu-tb-user-info" style="display:none;"></span>
                <button type="button" class="nqu-tb-btn" id="nqu-btn-pwd" style="display:none;">🔑 修改密碼</button>
                <button type="button" class="nqu-tb-btn danger" id="nqu-btn-logout" style="display:none;">登出</button>
            </div>
        `;
        document.body.appendChild(bar);

        const btnOpenNext = document.getElementById('nqu-btn-open-next');
        if (btnOpenNext) btnOpenNext.addEventListener('click', () => openNextWorkspace(false));

        const btnSwitch = document.getElementById('nqu-btn-switch');
        const btnPwd = document.getElementById('nqu-btn-pwd');
        const btnLogout = document.getElementById('nqu-btn-logout');
        const userBadge = document.getElementById('nqu-tb-user-info');

        const origSwitch = document.getElementById('switch');
        const origPwd = document.getElementById('change_pwd');
        const origLogout = document.getElementById('relogin');

        if (origSwitch && btnSwitch) {
            btnSwitch.addEventListener('click', () => {
                origSwitch.click();
                setTimeout(() => {
                    btnSwitch.textContent = '☰ ' + (origSwitch.value || '隱藏選單').trim();
                }, 60);
            });
        }
        if (origPwd && btnPwd) btnPwd.addEventListener('click', () => origPwd.click());
        if (origLogout && btnLogout) btnLogout.addEventListener('click', () => origLogout.click());

        const syncLoginState = () => {
            const infoEl = document.getElementById('info');
            const spans = infoEl
                ? Array.from(infoEl.querySelectorAll('span')).map(s => s.innerText.replace(/\s+/g, '').trim()).filter(Boolean)
                : [];
            const items = spans.length > 0
                ? spans
                : (infoEl ? infoEl.innerText.split('\n').map(s => s.replace(/\s+/g, '').trim()).filter(Boolean) : []);

            const isLoggedIn = items.length > 0;
            if (isLoggedIn) {
                if (userBadge) {
                    userBadge.textContent = '👤 ' + items.join(' · ');
                    userBadge.style.display = 'inline-block';
                }
                if (origSwitch && btnSwitch) {
                    btnSwitch.textContent = '☰ ' + (origSwitch.value || '隱藏選單').trim();
                    btnSwitch.style.display = 'inline-block';
                }
                if (origPwd && btnPwd) btnPwd.style.display = 'inline-block';
                if (origLogout && btnLogout) btnLogout.style.display = 'inline-block';
            } else {
                if (userBadge) userBadge.style.display = 'none';
                if (btnSwitch) btnSwitch.style.display = 'none';
                if (btnPwd) btnPwd.style.display = 'none';
                if (btnLogout) btnLogout.style.display = 'none';
            }
        };

        syncLoginState();
        const infoEl = document.getElementById('info');
        if (infoEl) {
            new MutationObserver(syncLoginState).observe(infoEl, { childList: true, subtree: true, characterData: true });
        }

        chrome.storage.onChanged.addListener((changes) => {
            if (changes.theme) {
                document.getElementById('nqu-banner-css')?.remove();
                document.getElementById('nqu-top-bar')?.remove();
                renderModernBanner(changes.theme.newValue);
            }
        });
    }

    // ==========================================
    // 模組 0-A：登入頁面極簡呼吸感改造
    // ==========================================
    function renderModernLoginPage(theme, bgUrl) {
        if (document.getElementById('nqu-login-css')) return;
        const isDark = theme === 'dark';

        const mainTable = document.querySelector('#spansys > table:nth-of-type(3)');
        if (mainTable) {
            const btnTd = mainTable.querySelector('tr:nth-child(4) td');
            const infoTd = mainTable.querySelector('tr:nth-child(5) td');
            if (btnTd) {
                const warnEl = btnTd.querySelector('font, b, span');
                if (warnEl && infoTd) {
                    const warnP = document.createElement('div');
                    warnP.style.cssText = 'margin-top:8px; color:#f59e0b; font-weight:600;';
                    warnP.textContent = warnEl.innerText.trim();
                    infoTd.appendChild(warnP);
                    warnEl.style.display = 'none';
                }
                // 保留原始 input 節點在 DOM 樹中不以 innerHTML 清空，避免破壞舊版 <table><form> 表單關聯
                const btns = Array.from(btnTd.querySelectorAll('input'));
                Array.from(btnTd.childNodes).forEach(n => {
                    if (n.nodeType === 3 || n.tagName === 'BR') n.remove();
                });
                const subRow = document.createElement('div');
                subRow.id = 'nqu-sub-btns';
                btns.forEach(b => {
                    if (b.name === 'chk') {
                        b.value = '登入系統';
                        btnTd.prepend(b);
                    } else {
                        subRow.appendChild(b);
                    }
                });
                btnTd.appendChild(subRow);

                const nextLaunchBtn = document.createElement('button');
                nextLaunchBtn.type = 'button';
                nextLaunchBtn.id = 'nqu-login-open-next';
                nextLaunchBtn.textContent = '✨ 開啟金大校務 NEXT 完整工作台（全週課表・2027 行事曆）↗';
                nextLaunchBtn.addEventListener('click', () => openNextWorkspace(false));
                btnTd.appendChild(nextLaunchBtn);
            }

            if (infoTd && !infoTd.querySelector('details')) {
                const details = document.createElement('details');
                details.style.cssText = 'cursor:pointer; font-size:12px; color:#64748b; line-height:1.7;';
                const summary = document.createElement('summary');
                summary.textContent = '💡 初次登入規則、排除異常與備用站台（點擊展開）';
                summary.style.cssText = 'font-weight:600; outline:none; user-select:none; padding:4px 0;';
                details.appendChild(summary);
                while (infoTd.firstChild) {
                    details.appendChild(infoTd.firstChild);
                }
                infoTd.appendChild(details);
            }
        }

        const style = document.createElement('style');
        style.id = 'nqu-login-css';
        style.textContent = `
            html, body {
                margin: 0 !important;
                padding: 24px 16px !important;
                min-height: 100vh !important;
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                justify-content: center !important;
                background: transparent !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                box-sizing: border-box !important;
            }
            body > br, #spansys > br, #spansys > table:nth-of-type(1), #spansys > table:nth-of-type(2) {
                display: none !important;
            }
            #spansys {
                width: 100% !important;
                max-width: 420px !important;
                margin: 0 auto !important;
            }
            #spansys > table:nth-of-type(3) {
                width: 100% !important;
                background: ${isDark
                    ? 'linear-gradient(162deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.05) 34%, rgba(125,211,252,0.1) 100%), rgba(10, 24, 40, 0.34)'
                    : 'rgba(255, 255, 255, 0.88)'} !important;
                backdrop-filter: blur(16px) saturate(215%) brightness(1.06) !important;
                -webkit-backdrop-filter: blur(16px) saturate(215%) brightness(1.06) !important;
                border: 1px solid ${isDark ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.92)'} !important;
                border-radius: 26px !important;
                padding: 32px 28px 24px !important;
                box-shadow: ${isDark
                    ? 'inset 0 1.5px 0 rgba(255,255,255,0.58), inset -1px -1px 0 rgba(125,211,252,0.22), 0 24px 56px rgba(2, 6, 18, 0.52)'
                    : '0 24px 48px -12px rgba(15, 23, 42, 0.25)'} !important;
                display: block !important;
                box-sizing: border-box !important;
            }
            #spansys > table:nth-of-type(3)::before {
                content: "國立金門大學 · 校務行政系統";
                display: block;
                font-size: 20px;
                font-weight: 800;
                letter-spacing: -0.01em;
                color: ${isDark ? '#f8fafc' : '#0f172a'};
                text-shadow: ${isDark ? '0 1px 10px rgba(3,8,20,0.6)' : 'none'};
                margin-bottom: 4px;
            }
            #spansys > table:nth-of-type(3)::after {
                content: "NQU E-Campus NEXT Liquid Glass · 你的個資？不賣。";
                display: block;
                margin-top: 14px;
                padding-top: 12px;
                border-top: 1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)'};
                text-align: center;
                font-size: 11px;
                font-weight: 700;
                color: ${isDark ? 'rgba(186,230,253,0.85)' : '#475569'};
            }
            #spansys > table:nth-of-type(3) > tbody {
                display: flex !important;
                flex-direction: column !important;
                gap: 16px !important;
                margin-top: 22px !important;
            }
            #spansys > table:nth-of-type(3) tr,
            #spansys > table:nth-of-type(3) td {
                background: transparent !important;
                background-color: transparent !important;
                border: none !important;
                padding: 0 !important;
                text-align: left !important;
                width: 100% !important;
                display: block !important;
                box-shadow: none !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(1) td:nth-child(4),
            #spansys > table:nth-of-type(3) tr:nth-child(3) td:nth-child(3) strong,
            #spansys > table:nth-of-type(3) tr:nth-child(3) td:nth-child(3) br {
                display: none !important;
            }
            #spansys > table:nth-of-type(3) td:first-child font,
            #spansys > table:nth-of-type(3) td:first-child b {
                font-family: inherit !important;
                font-size: 13px !important;
                font-weight: 700 !important;
                color: ${isDark ? '#cbd5e1' : '#334155'} !important;
                display: block !important;
                margin-bottom: 6px !important;
            }
            input[name="uid"], input[name="pwd"], input[name="etxt_code"] {
                width: 100% !important;
                height: 44px !important;
                padding: 0 14px !important;
                border-radius: 14px !important;
                border: 1px solid ${isDark ? 'rgba(255,255,255,0.22)' : '#cbd5e1'} !important;
                background: ${isDark ? 'rgba(6, 14, 26, 0.42)' : 'rgba(248, 250, 252, 0.9)'} !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                font-size: 15px !important;
                box-sizing: border-box !important;
                box-shadow: ${isDark ? 'inset 0 2px 5px rgba(0,0,0,0.24)' : 'none'} !important;
                outline: none !important;
            }
            input[name="uid"]:focus, input[name="pwd"]:focus, input[name="etxt_code"]:focus {
                border-color: #7dd3fc !important;
                box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.25) !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(1) td:nth-child(3) {
                margin-top: 12px !important;
                padding-top: 2px !important;
                display: flex !important;
                align-items: center !important;
                gap: 8px !important;
                line-height: 1.4 !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(1) td:nth-child(3) input[type="checkbox"] {
                margin: 0 !important;
                width: 15px !important;
                height: 15px !important;
                cursor: pointer !important;
                flex-shrink: 0 !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(1) td:nth-child(3) font {
                font-size: 12px !important;
                line-height: 1.4 !important;
                margin: 0 !important;
                display: inline-block !important;
                color: ${isDark ? '#94a3b8' : '#64748b'} !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(3) {
                display: grid !important;
                grid-template-columns: 1fr 112px !important;
                column-gap: 10px !important;
                align-items: end !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(3) td:nth-child(1) {
                grid-column: 1 / -1 !important;
            }
            #verifyCode {
                width: 112px !important;
                height: 44px !important;
                object-fit: contain !important;
                border-radius: 12px !important;
                border: 1px solid ${isDark ? '#475569' : '#cbd5e1'} !important;
                padding: 2px !important;
                background: #ffffff !important;
                box-sizing: border-box !important;
                display: block !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(4) td {
                display: flex !important;
                flex-direction: column !important;
                gap: 10px !important;
                margin-top: 6px !important;
            }
            input[name="chk"] {
                width: 100% !important;
                height: 46px !important;
                border-radius: 999px !important;
                border: 1px solid rgba(255, 255, 255, 0.48) !important;
                background: linear-gradient(165deg, rgba(82, 204, 255, 0.92), rgba(0, 124, 212, 0.9)) !important;
                color: #ffffff !important;
                font-size: 15px !important;
                font-weight: 800 !important;
                cursor: pointer !important;
                box-shadow: inset 0 1.5px 1px rgba(255,255,255,0.68), 0 10px 24px rgba(0, 136, 232, 0.36) !important;
                margin: 0 !important;
            }
            input[name="chk"]:hover { opacity: 0.94 !important; }
            #nqu-login-open-next {
                width: 100% !important;
                padding: 10px 14px !important;
                border-radius: 999px !important;
                border: 1px solid rgba(134, 239, 172, 0.52) !important;
                background: linear-gradient(165deg, rgba(46, 238, 126, 0.92), rgba(6, 199, 85, 0.88)) !important;
                color: #052e16 !important;
                font-size: 12.5px !important;
                font-weight: 800 !important;
                cursor: pointer !important;
                font-family: inherit !important;
                box-shadow: inset 0 1px 0 rgba(255,255,255,0.68), 0 8px 20px rgba(6,199,85,0.3) !important;
            }
            #nqu-login-open-next:hover { opacity: 0.94 !important; }
            #nqu-sub-btns {
                display: grid !important;
                grid-template-columns: repeat(3, 1fr) !important;
                gap: 8px !important;
                width: 100% !important;
            }
            #nqu-sub-btns input {
                width: 100% !important;
                height: 36px !important;
                padding: 0 4px !important;
                border-radius: 10px !important;
                border: 1px solid ${isDark ? '#334155' : '#cbd5e1'} !important;
                background: ${isDark ? 'rgba(15, 23, 42, 0.7)' : 'rgba(255, 255, 255, 0.8)'} !important;
                color: ${isDark ? '#cbd5e1' : '#334155'} !important;
                font-size: 12px !important;
                font-weight: 600 !important;
                cursor: pointer !important;
                margin: 0 !important;
            }
            #nqu-sub-btns input:hover {
                border-color: #2563eb !important;
                color: #2563eb !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(5) td {
                border: none !important;
                padding-top: 20px !important;
                margin-top: 8px !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(5) font {
                font-family: inherit !important;
                font-size: 12px !important;
                line-height: 1.65 !important;
                color: ${isDark ? '#94a3b8' : '#475569'} !important;
            }
            #spansys > table:nth-of-type(3) tr:nth-child(5) a {
                color: #2563eb !important;
                text-decoration: none !important;
                font-weight: 600 !important;
            }
        `;
        document.head.appendChild(style);

        renderBackdropLayer('nqu-real-bg', bgUrl, isDark, -1, 'rgba(15,23,42,0.12)', 'rgba(9,13,22,0.35)');
    }

    // ==========================================
    // 模組 0-B：左側功能選單 (Lmenu) 現代化側邊欄
    // ==========================================
    function renderModernSidebar(theme, bgUrl) {
        const groups = [];
        const subBlocks = Array.from(document.querySelectorAll('span[id^="sblock"]'));

        subBlocks.forEach(block => {
            const subId = block.id.replace('sblock', 'sspan');
            const subTitle = document.getElementById(subId)?.innerText.trim() || '功能列表';
            const items = [];

            block.querySelectorAll('div[onclick*="of_display"]').forEach(div => {
                const onclickStr = div.getAttribute('onclick') || '';
                const codeMatch = onclickStr.match(/of_display\(['"]([^'"]+)['"]\)/);
                const lbl = div.innerText.trim();
                if (codeMatch && !/校內住宿申請|住宿申請/.test(lbl)) {
                    items.push({ code: codeMatch[1], label: lbl });
                }
            });

            if (items.length > 0) groups.push({ title: subTitle, items });
        });

        if (groups.length === 0) return;

        const quickCodes = ['AG222', 'AG008', 'AG102', 'AG103', '0A001', 'CK001'];
        const allItems = groups.flatMap(g => g.items);
        const quickItems = quickCodes.map(code => allItems.find(it => it.code === code)).filter(Boolean);

        const triggerMenuAction = (code, activeEl) => {
            document.querySelectorAll('.nqu-sb-item').forEach(el => el.classList.remove('active'));
            if (activeEl) activeEl.classList.add('active');

            const fncInput = document.getElementById('fncid');
            const form = document.getElementById('thisform');
            if (fncInput && form) {
                fncInput.value = code;
                form.submit();
            } else if (typeof window.of_display === 'function') {
                window.of_display(code);
            }
        };

        const isDark = theme === 'dark';
        const style = document.createElement('style');
        style.textContent = `
            body {
                margin: 0 !important;
                background: transparent !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
            }
            body > span { display: none !important; }
            #nqu-sidebar { padding: 12px 10px 40px; box-sizing: border-box; }
            .nqu-sb-search {
                width: 100%; padding: 8px 12px; border-radius: 10px;
                border: 1px solid ${isDark ? 'rgba(148,163,184,0.25)' : 'rgba(203,213,225,0.9)'};
                background: ${isDark ? 'rgba(30,41,59,0.85)' : 'rgba(255,255,255,0.9)'};
                color: ${isDark ? '#f8fafc' : '#0f172a'};
                font-size: 13px; box-sizing: border-box; margin-bottom: 12px; outline: none;
            }
            .nqu-sb-search:focus { border-color: #2563eb; }
            .nqu-sb-group { margin-bottom: 12px; }
            .nqu-sb-group-title {
                font-size: 11px; font-weight: 800; color: ${isDark ? '#94a3b8' : '#475569'};
                padding: 4px 8px; letter-spacing: 0.03em;
            }
            .nqu-sb-list { display: flex; flex-direction: column; gap: 3px; margin-top: 4px; }
            .nqu-sb-item {
                padding: 8px 11px; border-radius: 12px; font-size: 13px; font-weight: 600; cursor: pointer;
                display: flex; align-items: center; justify-content: space-between;
                background: ${isDark ? 'linear-gradient(160deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03)), rgba(8,18,32,0.3)' : 'rgba(255,255,255,0.72)'};
                border: 1px solid ${isDark ? 'rgba(255,255,255,0.14)' : 'rgba(203,213,225,0.6)'};
                backdrop-filter: blur(10px) saturate(180%);
                color: ${isDark ? '#e2e8f0' : '#1e293b'}; transition: all 0.14s;
            }
            .nqu-sb-item:hover {
                border-color: rgba(186,230,253,0.48);
                background: ${isDark ? 'linear-gradient(160deg, rgba(125,211,252,0.2), rgba(255,255,255,0.05)), rgba(12,28,48,0.45)' : 'rgba(255,255,255,0.95)'};
            }
            .nqu-sb-item.active {
                background: linear-gradient(165deg, rgba(82,204,255,0.88), rgba(0,124,212,0.86)) !important;
                border-color: rgba(255,255,255,0.48) !important;
                color: #ffffff !important; font-weight: 800;
            }
            .nqu-sb-code { font-size: 10px; opacity: 0.55; font-family: monospace; }
        `;
        document.head.appendChild(style);

        renderBackdropLayer('nqu-sb-real-bg', bgUrl, isDark, -1, 'rgba(248,250,252,0.72)', 'rgba(15,23,42,0.65)');

        const hiddenForm = document.getElementById('thisform');
        if (hiddenForm) document.body.appendChild(hiddenForm);

        const sidebar = document.createElement('div');
        sidebar.id = 'nqu-sidebar';
        sidebar.innerHTML = `
            <input type="text" id="nqu-sb-filter" class="nqu-sb-search" placeholder="🔍 搜尋功能（課表、成績、選課）...">
            <div id="nqu-sb-content"></div>
        `;
        document.body.appendChild(sidebar);

        const contentEl = sidebar.querySelector('#nqu-sb-content');

        function renderMenuList(keyword = '') {
            const kw = keyword.trim().toLowerCase();
            let html = '';

            if (!kw && quickItems.length > 0) {
                html += `
                    <div class="nqu-sb-group">
                        <div class="nqu-sb-group-title">⭐ 常用功能捷徑</div>
                        <div class="nqu-sb-list">
                            ${quickItems.map(it => `<div class="nqu-sb-item" data-code="${it.code}"><span>${it.label}</span><span class="nqu-sb-code">${it.code}</span></div>`).join('')}
                        </div>
                    </div>
                `;
            }

            groups.forEach(g => {
                const matched = g.items.filter(it => it.label.toLowerCase().includes(kw) || it.code.toLowerCase().includes(kw));
                if (matched.length === 0) return;
                html += `
                    <div class="nqu-sb-group">
                        <div class="nqu-sb-group-title">${g.title}</div>
                        <div class="nqu-sb-list">
                            ${matched.map(it => `<div class="nqu-sb-item" data-code="${it.code}"><span>${it.label}</span><span class="nqu-sb-code">${it.code}</span></div>`).join('')}
                        </div>
                    </div>
                `;
            });

            contentEl.innerHTML = html || `<div style="text-align:center; padding:20px; font-size:12px; color:#64748b;">找不到符合「${keyword}」的功能</div>`;
            contentEl.querySelectorAll('.nqu-sb-item').forEach(el => {
                el.addEventListener('click', () => triggerMenuAction(el.getAttribute('data-code'), el));
            });
        }

        renderMenuList();
        sidebar.querySelector('#nqu-sb-filter').addEventListener('input', (e) => renderMenuList(e.target.value));
    }

    // ==========================================
    // 模組 0-C：前置篩選層（自動區分「矮窄 top 框架」與「全螢幕置中卡片」）
    // ==========================================
    function enhanceFilterControls() {
        if (document.getElementById('nqu-cn-root')) return;
        const selects = document.querySelectorAll('select');
        if (selects.length === 0) return;

        const isCompactFrame = window.name === 'top' || window.innerHeight < 280 || document.querySelectorAll('iframe').length > 0;
        const styleId = 'nqu-filter-style';
        const existingStyle = document.getElementById(styleId);
        if (existingStyle && existingStyle.dataset.compact === String(isCompactFrame)) return;
        existingStyle?.remove();

        const isDark = currentTheme === 'dark';
        const style = document.createElement('style');
        style.id = styleId;
        style.dataset.compact = String(isCompactFrame);

        if (isCompactFrame) {
            style.textContent = `
                html, body {
                    margin: 0 !important; padding: 6px 14px !important;
                    background: ${isDark ? '#1e293b' : '#ffffff'} !important;
                    color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                    display: flex !important; align-items: center !important; min-height: 100% !important; box-sizing: border-box !important;
                }
                form, table, tbody, tr, td {
                    background: transparent !important; border: none !important; color: inherit !important;
                    margin: 0 !important; padding: 0 4px !important; width: auto !important;
                    display: inline-flex !important; flex-wrap: wrap !important; align-items: center !important; gap: 6px !important; font-size: 13px !important;
                }
                b, font { font-size: 14px !important; font-weight: 700 !important; color: ${isDark ? '#f8fafc' : '#0f172a'} !important; }
                select, input[type="text"] {
                    height: 30px !important; padding: 0 8px !important; font-size: 13px !important; font-weight: 600 !important;
                    border-radius: 7px !important; border: 1px solid ${isDark ? '#475569' : '#cbd5e1'} !important;
                    background: ${isDark ? '#0f172a' : '#f8fafc'} !important; color: ${isDark ? '#f8fafc' : '#0f172a'} !important; margin: 0 !important;
                }
                input[type="submit"], input[type="button"], button {
                    height: 30px !important; padding: 0 14px !important; font-size: 13px !important; font-weight: 700 !important;
                    border-radius: 7px !important; border: none !important; background: #2563eb !important; color: #ffffff !important; cursor: pointer !important; margin: 0 !important;
                }
            `;
        } else {
            style.textContent = `
                html, body {
                    margin: 0 !important; min-height: 90vh !important; display: flex !important; flex-direction: column !important;
                    align-items: center !important; justify-content: center !important;
                    background: ${isDark ? '#0b1120' : '#f8fafc'} !important; color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                    padding: 20px !important; box-sizing: border-box !important;
                }
                form, body > table, body > center, body > div:not(#nqu-cn-root) {
                    width: 100% !important; max-width: 440px !important;
                    background: ${isDark ? '#1e293b' : '#ffffff'} !important; border: 1px solid ${isDark ? '#334155' : '#e2e8f0'} !important;
                    border-radius: 20px !important; padding: 28px 24px !important;
                    box-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.12) !important; box-sizing: border-box !important; text-align: center !important; margin: auto !important;
                }
                form table, form tbody, form tr, form td, body > table tbody, body > table tr, body > table td {
                    background: transparent !important; border: none !important; color: inherit !important;
                    width: 100% !important; display: block !important; text-align: center !important; padding: 4px 0 !important;
                }
                b, font[size="4"], font[size="5"], font[size="6"], h1, h2, h3 {
                    font-size: 22px !important; font-weight: 800 !important; color: ${isDark ? '#f8fafc' : '#0f172a'} !important; display: block !important; margin-bottom: 10px !important;
                }
                select {
                    width: 100% !important; height: 46px !important; padding: 0 14px !important; font-size: 15px !important; font-weight: 600 !important;
                    border-radius: 12px !important; border: 1px solid ${isDark ? '#475569' : '#cbd5e1'} !important;
                    background: ${isDark ? '#0f172a' : '#f8fafc'} !important; color: ${isDark ? '#f8fafc' : '#0f172a'} !important; margin: 12px 0 16px !important; box-sizing: border-box !important;
                }
                input[type="submit"], input[type="button"], button {
                    width: 100% !important; height: 46px !important; padding: 0 20px !important; font-size: 15px !important; font-weight: 700 !important;
                    border-radius: 12px !important; border: none !important; background: #2563eb !important; color: #ffffff !important; cursor: pointer !important; margin-top: 4px !important;
                }
            `;
        }
        document.head.appendChild(style);
    }

    function tryRender() {
        if (document.getElementById('nqu-cn-root')) return;
        const lpath = (path || window.location.pathname || '').toLowerCase();
        const bodyClone = document.body.cloneNode(true); bodyClone.querySelectorAll('#nqu-labs-drawer, #nqu-labs-fab').forEach(e => e.remove()); const bodyText = bodyClone.innerText || '';
        const tables = document.querySelectorAll('table');

        if ((lpath.includes('ag222') || (bodyText.includes('選課清單') && bodyText.includes('學期課表'))) && tables.length >= 2 && bodyText.includes('選課代碼')) {
            isRendered = true;
            document.getElementById('nqu-filter-style')?.remove();
            renderSchedulePage(currentTheme);
            return;
        }
        if ((lpath.includes('ag008') || bodyText.includes('學期成績查詢')) && tables.length >= 2 && bodyText.includes('科目名稱') && bodyText.includes('學期成績')) {
            isRendered = true;
            document.getElementById('nqu-filter-style')?.remove();
            renderGradeDetailPage(currentTheme);
            return;
        }
        const hasSelectBox = document.querySelectorAll('select').length > 0;
        const hasDataKeywords = ['科目名稱', '課程名稱', '選課代碼', '學分數', '曠課', '獎懲'].some(kw => bodyText.includes(kw));
        if (!hasSelectBox && hasDataKeywords && tables.length > 0 && !lpath.includes('index_main') && !lpath.includes('perchk')) {
            isRendered = true;
            document.getElementById('nqu-filter-style')?.remove();
            renderGenericTablePage(currentTheme);
        }
    }

    // ==========================================
    // 模組 A：/kmkuas/ag_pro/ag222.jsp 個人課表
    // ==========================================
    
    // 全域備援觸發器：確保任何情況下只要出現「選課清單＋學期課表」雙表格就立即轉換成單日時間軸卡片
    (function ensureScheduleCardRender() {
        let count = 0;
        const timer = setInterval(() => {
            count++;
            if (document.getElementById('nqu-cn-root') || count > 30) {
                clearInterval(timer);
                return;
            }
            const tables = document.querySelectorAll('table');
            const clone = document.body ? document.body.cloneNode(true) : null;
            if (!clone) return;
            clone.querySelectorAll('#nqu-labs-drawer, #nqu-labs-fab').forEach(e => e.remove());
            const txt = clone.innerText || '';
            if (tables.length >= 2 && (txt.includes('選課代碼') || txt.includes('學期課表')) && (txt.includes('Monday') || txt.includes('第1節') || txt.includes('第 1 節'))) {
                clearInterval(timer);
                document.getElementById('nqu-filter-style')?.remove();
                try {
                    const isDark = document.body.getAttribute('data-theme') === 'dark' || document.documentElement.getAttribute('data-nqu-theme') === 'dark';
                    renderSchedulePage(isDark ? 'dark' : 'light');
                } catch (err) {
                    console.error('[NQU E-Campus NEXT renderSchedulePage error]', err);
                }
            }
        }, 250);
    })();

    function renderSchedulePage(theme) {
        const allTables = Array.from(document.querySelectorAll('table'));
        const listTable = allTables.find(t => (t.innerText || '').includes('選課代碼') && (t.innerText || '').includes('科目名稱')) || allTables[0];
        const matrixTable = allTables.find(t => t !== listTable && ((t.innerText || '').includes('Monday') || (t.innerText || '').includes('第1節') || (t.innerText || '').includes('第 1 節'))) || allTables[1];
        if (!listTable || !matrixTable) return;
        const courseList = [];
        let totalCredits = 0, totalHours = 0;

        Array.from(listTable.querySelectorAll('tbody tr')).forEach((tr, idx) => {
            if (idx === 0) return;
            const tds = Array.from(tr.querySelectorAll('td'));
            if (tds.length < 10) return;
            const clean = (td) => td.innerText.replace(/\u00a0/g, '').trim();
            const credits = parseFloat(clean(tds[5])) || 0;
            const hours = parseFloat(clean(tds[6])) || 0;
            totalCredits += credits; totalHours += hours;
            courseList.push({
                code: clean(tds[0]), name: clean(tds[1]), enName: clean(tds[2]),
                className: clean(tds[3]), group: clean(tds[4]), credits, hours,
                type: clean(tds[7]).replace(/[【】]/g, ''), termType: clean(tds[8]).replace(/[【】]/g, ''),
                timeStr: clean(tds[9]), teacher: clean(tds[10]), room: tds[11] ? clean(tds[11]) : '',
                syllabusTd: tds[12] || null
            });
        });

        const dayNames = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'];
        const periodRows = [];
        const daySchedule = [[], [], [], [], [], [], []];
        const colorMap = {};
        let colorCursor = 0;
        const getCourseColorIdx = (name) => {
            if (colorMap[name] === undefined) { colorMap[name] = colorCursor % 6; colorCursor++; }
            return colorMap[name];
        };

        Array.from(matrixTable.querySelectorAll('tbody tr')).forEach((tr, idx) => {
            if (idx === 0) return;
            const tds = Array.from(tr.querySelectorAll('td'));
            if (tds.length < 8) return;
            const periodLines = tds[0].innerText.replace(/\u00a0/g, '').split('\n').map(s => s.trim()).filter(Boolean);
            const periodLabel = periodLines[0] || `第 ${idx} 節`;
            const timeRange = periodLines[1] && periodLines[1] !== '-' ? periodLines[1] : '';
            const rowCells = [];
            for (let d = 0; d < 7; d++) {
                const cellLines = tds[d + 1].innerText.replace(/\u00a0/g, '').split('\n').map(s => s.trim()).filter(Boolean);
                if (cellLines.length > 0) {
                    const cName = cellLines[0] || '';
                    const slotObj = {
                        dayIdx: d, dayName: dayNames[d], periodLabel, timeRange,
                        name: cName, enName: cellLines[1] || '', teacher: cellLines[2] || '',
                        room: cellLines[3] || '', colorIdx: getCourseColorIdx(cName)
                    };
                    daySchedule[d].push(slotObj);
                    rowCells.push(slotObj);
                } else {
                    rowCells.push(null);
                }
            }
            periodRows.push({ periodLabel, timeRange, hasAnyCourse: rowCells.some(c => c !== null), cells: rowCells });
        });

        const jsDay = new Date().getDay();
        const todayIdx = jsDay === 0 ? 6 : jsDay - 1;
        let selectedDay = todayIdx;
        let activeView = 'daily';
        let showEmptyPeriods = false;
        const topText = document.body.innerText.match(/(\d{3}學年度第\d學期)/);
        const termTitle = topText ? `${topText[1]} 個人課表` : '本學期個人課表';

        const app = createAppShell(theme, {
            badge: '個人課表', title: termTitle,
            subtitle: `共修習 ${courseList.length} 門課程 ｜ 總學分 ${totalCredits.toFixed(1)} ｜ 每週 ${totalHours.toFixed(1)} 節`
        });

        const bodyEl = app.querySelector('#nqu-main-body');
        bodyEl.innerHTML = `
            <div class="nqu-toolbar">
                <div class="nqu-filter-pills" id="nqu-view-tabs">
                    <button class="nqu-pill active" data-view="daily">📱 單日時間軸</button>
                    <button class="nqu-pill" data-view="matrix">📅 週課表總覽</button>
                    <button class="nqu-pill" data-view="list">📚 修課明細 (${courseList.length})</button>
                </div>
                <div class="nqu-orig-actions">
                    <button class="nqu-btn nqu-btn-secondary" id="nqu-export-ics">📥 匯出日曆 (.ics)</button>
                </div>
            </div>
            <div id="view-daily">
                <div class="nqu-day-selector" id="nqu-day-selector"></div>
                <div id="nqu-daily-timeline" class="nqu-timeline"></div>
            </div>
            <div id="view-matrix" style="display:none;">
                <div style="margin-bottom:10px; display:flex; justify-content:flex-end;">
                    <label style="font-size:0.82rem; color:var(--muted); cursor:pointer; display:flex; align-items:center; gap:6px;">
                        <input type="checkbox" id="nqu-toggle-empty-periods"> 顯示無課的晚間/空堂節次
                    </label>
                </div>
                <div class="nqu-matrix-wrap"><table class="nqu-matrix-table" id="nqu-matrix-table"></table></div>
            </div>
            <div id="view-list" style="display:none;"><div class="nqu-course-grid" id="nqu-course-list-grid"></div></div>
        `;

        const daySelectorEl = bodyEl.querySelector('#nqu-day-selector');
        const timelineEl = bodyEl.querySelector('#nqu-daily-timeline');

        function renderDailyView() {
            daySelectorEl.innerHTML = dayNames.map((dName, idx) => {
                const count = daySchedule[idx].length;
                return `<button class="nqu-day-btn ${idx === selectedDay ? 'active' : ''}" data-day="${idx}"><span>${dName}${idx === todayIdx ? ' (今)' : ''}</span><small>${count > 0 ? `${count} 節` : '無課'}</small></button>`;
            }).join('');
            daySelectorEl.querySelectorAll('.nqu-day-btn').forEach(btn => {
                btn.addEventListener('click', () => { selectedDay = parseInt(btn.getAttribute('data-day'), 10); renderDailyView(); });
            });
            const slots = daySchedule[selectedDay];
            if (slots.length === 0) {
                timelineEl.innerHTML = `<div class="nqu-empty-box"><div style="font-size:2rem; margin-bottom:6px;">🎉</div><div style="font-weight:700;">${dayNames[selectedDay]}沒有排課</div></div>`;
                return;
            }
            const mergedSlots = [];
            slots.forEach(s => {
                const prev = mergedSlots[mergedSlots.length - 1];
                if (prev && prev.name === s.name && prev.room === s.room) {
                    prev.endPeriod = s.periodLabel;
                    if (s.timeRange && prev.timeRange) prev.displayTime = `${prev.timeRange.split('-')[0]} - ${s.timeRange.split('-')[1] || s.timeRange}`;
                    prev.periodCount += 1;
                } else {
                    mergedSlots.push({ ...s, startPeriod: s.periodLabel, endPeriod: s.periodLabel, displayTime: s.timeRange ? s.timeRange.replace('-', ' - ') : s.periodLabel, periodCount: 1 });
                }
            });
            timelineEl.innerHTML = mergedSlots.map(m => `
                <div class="nqu-timeline-card color-accent-${m.colorIdx}">
                    <div class="nqu-tl-time">
                        <div class="nqu-tl-clock">${escapeHtml(m.displayTime)}</div>
                        <div class="nqu-tl-period">${escapeHtml(m.periodCount > 1 ? `${m.startPeriod} ～ ${m.endPeriod}` : m.startPeriod)}</div>
                    </div>
                    <div class="nqu-tl-body">
                        <div class="nqu-course-title">${escapeHtml(m.name)}</div>
                        <div class="nqu-tl-meta"><span>📍 ${escapeHtml(m.room)}</span><span>👨‍🏫 ${escapeHtml(m.teacher)}</span></div>
                    </div>
                </div>
            `).join('');
        }

        const matrixTableEl = bodyEl.querySelector('#nqu-matrix-table');
        function renderMatrixView() {
            const visibleDayCount = (daySchedule[5].length > 0 || daySchedule[6].length > 0) ? 7 : 5;
            const rowsToShow = showEmptyPeriods ? periodRows : periodRows.filter(r => r.hasAnyCourse);
            let html = `<thead><tr><th style="width:95px;">節次 / 時間</th>${dayNames.slice(0, visibleDayCount).map(d => `<th>${d}</th>`).join('')}</tr></thead><tbody>`;
            rowsToShow.forEach(r => {
                html += `<tr><td class="nqu-mx-period"><strong>${escapeHtml(r.periodLabel)}</strong><span>${escapeHtml(r.timeRange)}</span></td>`;
                for (let d = 0; d < visibleDayCount; d++) {
                    const cell = r.cells[d];
                    html += cell ? `<td class="nqu-mx-cell color-bg-${cell.colorIdx}"><div class="nqu-mx-name">${escapeHtml(cell.name)}</div><div class="nqu-mx-room">📍 ${escapeHtml(cell.room)}</div><div class="nqu-mx-teacher">${escapeHtml(cell.teacher)}</div></td>` : `<td></td>`;
                }
                html += `</tr>`;
            });
            matrixTableEl.innerHTML = html + `</tbody>`;
        }

        bodyEl.querySelector('#nqu-toggle-empty-periods').addEventListener('change', (e) => { showEmptyPeriods = e.target.checked; renderMatrixView(); });

        const listGridEl = bodyEl.querySelector('#nqu-course-list-grid');
        function renderCourseListView() {
            listGridEl.innerHTML = courseList.map((c, i) => `
                <div class="nqu-course-card">
                    <div>
                        <div class="nqu-card-top">
                            <span class="nqu-type-tag ${c.type.includes('必修') ? 'tag-req' : 'tag-ele'}">${escapeHtml(c.type)} · ${c.credits.toFixed(1)} 學分</span>
                            <span style="font-size:0.78rem; color:var(--muted);">代碼 ${escapeHtml(c.code)}</span>
                        </div>
                        <div class="nqu-course-title" style="margin-top:8px;">${escapeHtml(c.name)}</div>
                        <div style="font-size:0.78rem; color:var(--muted); margin-bottom:10px;">${escapeHtml(c.enName)}</div>
                        <div class="nqu-kv-list">
                            <div class="nqu-kv-row"><span>上課時間</span><strong>${escapeHtml(c.timeStr)}</strong></div>
                            <div class="nqu-kv-row"><span>上課教室</span><strong>${escapeHtml(c.room)}</strong></div>
                            <div class="nqu-kv-row"><span>授課教師</span><strong>${escapeHtml(c.teacher)}</strong></div>
                        </div>
                    </div>
                    <div style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border); display:flex; justify-content:flex-end;">
                        <button class="nqu-btn nqu-syllabus-btn" data-idx="${i}">📄 檢視教學綱要</button>
                    </div>
                </div>
            `).join('');
            listGridEl.querySelectorAll('.nqu-syllabus-btn').forEach(btn => {
                btn.addEventListener('click', () => courseList[parseInt(btn.getAttribute('data-idx'), 10)]?.syllabusTd?.click());
            });
        }

        renderDailyView(); renderMatrixView(); renderCourseListView();
        bodyEl.querySelectorAll('#nqu-view-tabs .nqu-pill').forEach(tab => {
            tab.addEventListener('click', () => {
                bodyEl.querySelectorAll('#nqu-view-tabs .nqu-pill').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                activeView = tab.getAttribute('data-view');
                bodyEl.querySelector('#view-daily').style.display = activeView === 'daily' ? 'block' : 'none';
                bodyEl.querySelector('#view-matrix').style.display = activeView === 'matrix' ? 'block' : 'none';
                bodyEl.querySelector('#view-list').style.display = activeView === 'list' ? 'block' : 'none';
            });
        });
        bodyEl.querySelector('#nqu-export-ics').addEventListener('click', () => exportScheduleToICS(daySchedule));
    }

    function exportScheduleToICS(daySchedule) {
        const icsDays = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
        const now = new Date();
        const baseMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (now.getDay() === 0 ? -6 : 1 - now.getDay()));
        const pad = (n) => String(n).padStart(2, '0');
        const fmtDate = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
        let events = [];
        daySchedule.forEach((slots, dayIdx) => {
            if (slots.length === 0) return;
            const dateStr = fmtDate(new Date(baseMonday.getFullYear(), baseMonday.getMonth(), baseMonday.getDate() + dayIdx));
            const merged = [];
            slots.forEach(s => {
                const prev = merged[merged.length - 1];
                if (prev && prev.name === s.name && prev.room === s.room) prev.endTimeRange = s.timeRange || prev.endTimeRange;
                else merged.push({ ...s, startTimeRange: s.timeRange, endTimeRange: s.timeRange });
            });
            merged.forEach(m => {
                const sRaw = (m.startTimeRange || '0810-0900').split('-')[0].trim();
                const eRaw = (m.endTimeRange || '0810-0900').split('-')[1]?.trim() || '0900';
                if (sRaw.length < 4 || eRaw.length < 4) return;
                events.push(['BEGIN:VEVENT', `SUMMARY:${m.name}`, `DTSTART;TZID=Asia/Taipei:${dateStr}T${sRaw.slice(0,2)}${sRaw.slice(2,4)}00`, `DTEND;TZID=Asia/Taipei:${dateStr}T${eRaw.slice(0,2)}${eRaw.slice(2,4)}00`, `RRULE:FREQ=WEEKLY;BYDAY=${icsDays[dayIdx]};COUNT=18`, `LOCATION:${m.room || ''}`, `DESCRIPTION:教師：${m.teacher || ''}`, 'END:VEVENT'].join('\r\n'));
            });
        });
        const blob = new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NQU E-Campus NEXT//ZH', ...events, 'END:VCALENDAR'].join('\r\n')], { type: 'text/calendar;charset=utf-8' });
        const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = '金門大學個人課表.ics'; link.click();
    }

    // ==========================================
    // 模組 B：/kmkuas/ag_pro/ag008.jsp 學期成績明細
    // ==========================================
    function renderGradeDetailPage(theme) {
        const tables = document.querySelectorAll('table');
        const headerTable = tables[0];
        const dataTable = tables[1];
        const termText = headerTable.querySelector('b')?.innerText.trim() || '學期成績明細';
        const topCaption = dataTable.querySelector('caption[style*="top"], caption:first-of-type');
        const studentInfoRaw = topCaption ? topCaption.innerText.replace('[ * ] 表示未傳送成績。', '').trim() : '';

        const rows = Array.from(dataTable.querySelectorAll('tbody tr'));
        const courses = [];
        let totalCredits = 0, requiredCredits = 0, electiveCredits = 0, weightedSum = 0, gradedCredits = 0;

        rows.forEach((tr, idx) => {
            if (idx === 0) return;
            const tds = Array.from(tr.querySelectorAll('td')).map(td => td.innerText.replace(/\u00a0/g, '').trim());
            if (tds.length < 6) return;
            const credits = parseFloat(tds[2]) || 0;
            const hours = parseFloat(tds[3]) || 0;
            const typeRaw = tds[4].replace(/[【】]/g, '');
            const scoreRaw = tds[5];
            const isPending = scoreRaw === '*' || scoreRaw === '';
            const scoreNum = isPending ? null : parseFloat(scoreRaw);
            totalCredits += credits;
            if (typeRaw.includes('必修')) requiredCredits += credits; else electiveCredits += credits;
            if (scoreNum !== null && !isNaN(scoreNum) && credits > 0) { weightedSum += scoreNum * credits; gradedCredits += credits; }
            courses.push({ name: tds[1], credits, hours, type: typeRaw, scoreRaw, scoreNum, isPending });
        });

        const origButtons = Array.from(document.querySelectorAll('input[type="button"], input[type="submit"], button'));
        const app = createAppShell(theme, { badge: '學期成績明細', title: termText, subtitle: studentInfoRaw });
        const bodyEl = app.querySelector('#nqu-main-body');
        bodyEl.innerHTML = `
            <div class="nqu-stats-grid">
                <div class="nqu-stat-card"><div class="nqu-stat-label">修習總學分</div><div class="nqu-stat-value">${totalCredits.toFixed(1)}</div><div class="nqu-stat-sub">必修 ${requiredCredits.toFixed(1)} ／ 選修 ${electiveCredits.toFixed(1)}</div></div>
                <div class="nqu-stat-card"><div class="nqu-stat-label">已出分加權試算</div><div class="nqu-stat-value">${gradedCredits > 0 ? (weightedSum / gradedCredits).toFixed(2) : '尚未結算'}</div><div class="nqu-stat-sub">已計入 ${gradedCredits.toFixed(1)} 學分</div></div>
            </div>
            <div class="nqu-toolbar">
                <div class="nqu-filter-pills">
                    <button class="nqu-pill active" data-filter="all">全部 (${courses.length})</button>
                    <button class="nqu-pill" data-filter="required">必修</button>
                    <button class="nqu-pill" data-filter="elective">選修</button>
                </div>
                <div class="nqu-orig-actions" id="nqu-orig-actions"></div>
            </div>
            <div class="nqu-course-grid" id="nqu-course-grid"></div>
        `;
        const actionsContainer = bodyEl.querySelector('#nqu-orig-actions');
        origButtons.forEach(btn => {
            const label = btn.value || btn.innerText;
            if (!label) return;
            const modernBtn = document.createElement('button');
            modernBtn.className = 'nqu-btn nqu-btn-secondary'; modernBtn.textContent = label;
            modernBtn.addEventListener('click', () => btn.click());
            actionsContainer.appendChild(modernBtn);
        });
        const gridEl = bodyEl.querySelector('#nqu-course-grid');
        function renderCards(filterType) {
            const filtered = courses.filter(c => filterType === 'required' ? c.type.includes('必修') : (filterType === 'elective' ? !c.type.includes('必修') : true));
            gridEl.innerHTML = filtered.map(c => {
                const badge = c.isPending ? `<span class="nqu-score-badge pending">未送出 (*)</span>` : `<span class="nqu-score-badge ${c.scoreNum < 60 ? 'fail' : 'pass'}">${escapeHtml(c.scoreRaw)} 分</span>`;
                return `<div class="nqu-course-card"><div class="nqu-card-top"><span class="nqu-type-tag ${c.type.includes('必修') ? 'tag-req' : 'tag-ele'}">${escapeHtml(c.type)}</span>${badge}</div><div class="nqu-course-title">${escapeHtml(c.name)}</div><div class="nqu-card-footer"><span>學分數：<strong>${c.credits.toFixed(1)}</strong></span><span>時數：${c.hours.toFixed(1)}h</span></div></div>`;
            }).join('');
        }
        renderCards('all');
        bodyEl.querySelectorAll('.nqu-pill').forEach(pill => {
            pill.addEventListener('click', (e) => {
                bodyEl.querySelectorAll('.nqu-pill').forEach(p => p.classList.remove('active'));
                e.target.classList.add('active');
                renderCards(e.target.getAttribute('data-filter'));
            });
        });
    }

    // ==========================================
    // 模組 C：通用表格美化引擎
    // ==========================================
    function renderGenericTablePage(theme) {
        const tables = Array.from(document.querySelectorAll('table'));
        let bestTable = null, maxRows = 0;
        tables.forEach(t => { if (t.querySelectorAll('tr').length > maxRows) { maxRows = t.querySelectorAll('tr').length; bestTable = t; } });
        if (!bestTable || maxRows < 2) return;
        const rows = Array.from(bestTable.querySelectorAll('tr')).filter(r => r.innerText.trim().length > 0);
        const headers = Array.from(rows[0].querySelectorAll('td, th')).map(c => c.innerText.replace(/\u00a0/g, '').trim());
        const dataRows = rows.slice(1).map(r => Array.from(r.querySelectorAll('td, th')).map(c => c.innerText.replace(/\u00a0/g, '').trim()));
        const app = createAppShell(theme, { badge: '通用現代檢視', title: document.querySelector('b')?.innerText.trim() || '校務資料檢視', subtitle: path });
        const bodyEl = app.querySelector('#nqu-main-body');
        bodyEl.innerHTML = `<div class="nqu-toolbar"><input type="text" id="nqu-generic-search" class="nqu-search-input" placeholder="輸入關鍵字篩選..."></div><div class="nqu-course-grid" id="nqu-generic-grid"></div>`;
        const gridEl = bodyEl.querySelector('#nqu-generic-grid');
        function render(list) {
            gridEl.innerHTML = list.map(cells => `<div class="nqu-course-card"><div class="nqu-course-title" style="margin-bottom:8px;">${escapeHtml(cells[1] || cells[0])}</div><div class="nqu-kv-list">${cells.map((v, i) => v ? `<div class="nqu-kv-row"><span>${escapeHtml(headers[i] || `欄位${i+1}`)}</span><strong>${escapeHtml(v)}</strong></div>` : '').join('')}</div></div>`).join('');
        }
        render(dataRows);
        bodyEl.querySelector('#nqu-generic-search').addEventListener('input', (e) => render(dataRows.filter(r => r.join(' ').toLowerCase().includes(e.target.value.toLowerCase()))));
    }

    function createAppShell(theme, meta) {
        if (typeof injectBaseStyles === 'function') injectBaseStyles();
        const app = document.createElement('div');
        app.id = 'nqu-cn-root'; app.setAttribute('data-theme', theme);
        app.innerHTML = `<header class="nqu-header"><div class="nqu-header-left"><span class="nqu-badge">${escapeHtml(meta.badge)}</span><div><h1 class="nqu-title">${escapeHtml(meta.title)}</h1><p class="nqu-subtitle">${escapeHtml(meta.subtitle)}</p></div></div><div class="nqu-header-right"><button class="nqu-btn" id="nqu-theme-toggle">${theme === 'dark' ? '☀️ 淺色' : '🌙 深色'}</button><button class="nqu-btn" id="nqu-toggle-raw">檢視原始網頁</button></div></header><main class="nqu-container" id="nqu-main-body"></main>`;
        const restoreBtn = document.createElement('button');
        restoreBtn.id = 'nqu-restore-fab'; restoreBtn.textContent = '✨ 返回現代介面'; restoreBtn.style.display = 'none';
        document.body.appendChild(app); document.body.appendChild(restoreBtn);
        app.querySelector('#nqu-theme-toggle').addEventListener('click', (e) => {
            const next = app.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            app.setAttribute('data-theme', next); chrome.storage.local.set({ theme: next });
            e.target.textContent = next === 'dark' ? '☀️ 淺色' : '🌙 深色';
        });
        app.querySelector('#nqu-toggle-raw').addEventListener('click', () => { app.style.display = 'none'; restoreBtn.style.display = 'block'; });
        restoreBtn.addEventListener('click', () => { app.style.display = 'block'; restoreBtn.style.display = 'none'; });
        return app;
    }

    function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function injectBaseStyles() {
        if (document.getElementById('nqu-cn-styles')) return;
        const style = document.createElement('style'); style.id = 'nqu-cn-styles';
        style.textContent = `
            #nqu-cn-root { --bg:#f8fafc; --surface:#ffffff; --border:#e2e8f0; --text:#0f172a; --muted:#64748b; --primary:#2563eb; --primary-soft:#eff6ff; position:fixed; inset:0; z-index:999999; background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Noto Sans TC",sans-serif; overflow-y:auto; line-height:1.5; }
            #nqu-cn-root[data-theme="dark"] { --bg:#0b1120; --surface:#1e293b; --border:#334155; --text:#f8fafc; --muted:#94a3b8; --primary:#3b82f6; --primary-soft:rgba(59,130,246,0.15); }
            .nqu-header { position:sticky; top:0; z-index:20; background:var(--surface); border-bottom:1px solid var(--border); padding:14px 20px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; }
            .nqu-header-left { display:flex; align-items:center; gap:12px; }
            .nqu-badge { background:var(--primary-soft); color:var(--primary); font-size:0.75rem; font-weight:700; padding:4px 10px; border-radius:999px; }
            .nqu-title { margin:0; font-size:1.15rem; font-weight:800; }
            .nqu-subtitle { margin:2px 0 0; font-size:0.8rem; color:var(--muted); }
            .nqu-header-right { display:flex; gap:8px; }
            .nqu-btn { padding:7px 14px; border-radius:10px; font-size:0.85rem; font-weight:600; cursor:pointer; border:1px solid var(--border); background:var(--surface); color:var(--text); }
            .nqu-btn-secondary { background:var(--primary); color:#fff; border:none; }
            .nqu-container { max-width:1120px; margin:0 auto; padding:20px 16px 80px; }
            .nqu-stats-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:14px; margin-bottom:20px; }
            .nqu-stat-card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:16px 18px; }
            .nqu-stat-label { font-size:0.8rem; color:var(--muted); font-weight:600; }
            .nqu-stat-value { font-size:1.45rem; font-weight:800; margin:4px 0; color:var(--primary); }
            .nqu-stat-sub { font-size:0.78rem; color:var(--muted); }
            .nqu-toolbar { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:16px; }
            .nqu-filter-pills { display:flex; gap:8px; flex-wrap:wrap; }
            .nqu-pill { padding:6px 14px; border-radius:999px; font-size:0.85rem; font-weight:600; border:1px solid var(--border); background:var(--surface); color:var(--muted); cursor:pointer; }
            .nqu-pill.active { background:var(--primary); color:#fff; border-color:var(--primary); }
            .nqu-orig-actions { display:flex; gap:8px; flex-wrap:wrap; }
            .nqu-course-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(290px,1fr)); gap:14px; }
            .nqu-course-card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:16px; display:flex; flex-direction:column; justify-content:space-between; gap:10px; }
            .nqu-card-top { display:flex; justify-content:space-between; align-items:center; gap:8px; }
            .nqu-type-tag { font-size:0.75rem; font-weight:700; padding:3px 9px; border-radius:8px; }
            .tag-req { background:rgba(239,68,68,0.12); color:#ef4444; }
            .tag-ele { background:rgba(16,185,129,0.12); color:#10b981; }
            .nqu-score-badge { font-size:0.85rem; font-weight:800; padding:3px 10px; border-radius:8px; }
            .nqu-score-badge.pending { background:rgba(245,158,11,0.15); color:#d97706; }
            .nqu-score-badge.pass { background:rgba(16,185,129,0.15); color:#059669; }
            .nqu-score-badge.fail { background:rgba(239,68,68,0.15); color:#dc2626; }
            .nqu-course-title { font-size:1.05rem; font-weight:700; }
            .nqu-card-footer { display:flex; justify-content:space-between; font-size:0.82rem; color:var(--muted); border-top:1px solid var(--border); padding-top:8px; }
            .nqu-day-selector { display:grid; grid-template-columns:repeat(7,1fr); gap:8px; margin-bottom:18px; }
            @media (max-width:640px) { .nqu-day-selector { grid-template-columns:repeat(4,1fr); } }
            .nqu-day-btn { background:var(--surface); border:1px solid var(--border); color:var(--text); border-radius:12px; padding:10px 6px; display:flex; flex-direction:column; align-items:center; gap:2px; cursor:pointer; font-weight:700; font-size:0.88rem; }
            .nqu-day-btn small { font-size:0.72rem; color:var(--muted); }
            .nqu-day-btn.active { background:var(--primary); color:#fff; border-color:var(--primary); }
            .nqu-day-btn.active small { color:rgba(255,255,255,0.85); }
            .nqu-timeline { display:flex; flex-direction:column; gap:12px; }
            .nqu-timeline-card { background:var(--surface); border:1px solid var(--border); border-left-width:5px; border-radius:14px; padding:14px 16px; display:flex; flex-wrap:wrap; gap:16px; align-items:center; }
            .color-accent-0 { border-left-color:#3b82f6; } .color-accent-1 { border-left-color:#10b981; } .color-accent-2 { border-left-color:#f59e0b; } .color-accent-3 { border-left-color:#8b5cf6; } .color-accent-4 { border-left-color:#ec4899; } .color-accent-5 { border-left-color:#06b6d4; }
            .nqu-tl-time { min-width:135px; } .nqu-tl-clock { font-weight:800; font-size:1rem; color:var(--primary); } .nqu-tl-period { font-size:0.78rem; color:var(--muted); }
            .nqu-tl-body { flex:1; min-width:200px; } .nqu-tl-meta { display:flex; flex-wrap:wrap; gap:14px; font-size:0.84rem; color:var(--muted); margin-top:6px; }
            .nqu-empty-box { background:var(--surface); border:1px dashed var(--border); border-radius:16px; padding:40px 20px; text-align:center; }
            .nqu-matrix-wrap { overflow-x:auto; background:var(--surface); border:1px solid var(--border); border-radius:16px; }
            .nqu-matrix-table { width:100%; border-collapse:collapse; min-width:720px; }
            .nqu-matrix-table th,.nqu-matrix-table td { border:1px solid var(--border); padding:8px; vertical-align:top; font-size:0.8rem; }
            .nqu-matrix-table th { background:var(--primary-soft); color:var(--primary); font-weight:700; text-align:center; }
            .nqu-mx-period { text-align:center; background:var(--bg); } .nqu-mx-period strong { display:block; } .nqu-mx-period span { font-size:0.72rem; color:var(--muted); }
            .nqu-mx-name { font-weight:700; margin-bottom:3px; } .nqu-mx-room { font-size:0.74rem; color:var(--primary); } .nqu-mx-teacher { font-size:0.72rem; color:var(--muted); }
            .color-bg-0 { background:rgba(59,130,246,0.08); } .color-bg-1 { background:rgba(16,185,129,0.08); } .color-bg-2 { background:rgba(245,158,11,0.08); } .color-bg-3 { background:rgba(139,92,246,0.08); } .color-bg-4 { background:rgba(236,72,153,0.08); } .color-bg-5 { background:rgba(6,182,212,0.08); }
            .nqu-search-input { width:100%; max-width:360px; padding:9px 14px; border-radius:12px; border:1px solid var(--border); background:var(--surface); color:var(--text); }
            .nqu-kv-list { display:flex; flex-direction:column; gap:6px; font-size:0.85rem; }
            .nqu-kv-row { display:flex; justify-content:space-between; gap:10px; border-bottom:1px dashed var(--border); padding-bottom:4px; }
            .nqu-kv-row span { color:var(--muted); }
            #nqu-restore-fab { position:fixed; bottom:20px; right:20px; z-index:1000000; background:#2563eb; color:#fff; border:none; padding:12px 18px; border-radius:999px; font-weight:700; box-shadow:0 8px 20px rgba(37,99,235,0.35); cursor:pointer; }
        `;
        document.head.appendChild(style);
    }
    // ==========================================
    // 模組 0-F-0：eCampus 彈出式對話框 (dialog_*.aspx) 極簡淨化
    // ==========================================
    function renderModernECampusDialog(theme) {
        if (document.getElementById('nqu-ec-dialog-css')) return;
        const isDark = theme === 'dark';
        const style = document.createElement('style');
        style.id = 'nqu-ec-dialog-css';
        style.textContent = `
            html, body {
                margin: 0 !important;
                padding: 20px !important;
                min-height: 100vh !important;
                background: ${isDark ? '#0f172a' : '#f8fafc'} !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                justify-content: center !important;
                box-sizing: border-box !important;
            }
            form {
                width: 100% !important;
                max-width: 460px !important;
                background: ${isDark ? '#1e293b' : '#ffffff'} !important;
                border: 1px solid ${isDark ? '#334155' : '#e2e8f0'} !important;
                border-radius: 18px !important;
                padding: 24px !important;
                box-shadow: 0 12px 30px rgba(0, 0, 0, 0.2) !important;
                box-sizing: border-box !important;
                text-align: center !important;
            }
            table, tbody, tr, td {
                background: transparent !important;
                color: inherit !important;
                border-color: ${isDark ? '#334155' : '#e2e8f0'} !important;
                font-family: inherit !important;
                font-size: 14px !important;
            }
            img[src*=".gif"], img[src*=".jpg"] {
                max-width: 100% !important;
                height: auto !important;
            }
            input[type="submit"], input[type="button"], button {
                height: 36px !important;
                padding: 0 18px !important;
                margin: 6px 4px !important;
                border-radius: 10px !important;
                border: none !important;
                background: #2563eb !important;
                color: #ffffff !important;
                font-size: 13px !important;
                font-weight: 700 !important;
                cursor: pointer !important;
            }
        `;
        document.head.appendChild(style);
    }

    // ==========================================
    // 模組 0-F：eCampus 3P 課程教室全深層導覽與內容現代化引擎
    // ==========================================
    function renderModernECampusCourseRoom(theme, bgUrl) {
        if (document.getElementById('nqu-ec-room-css')) return;
        const form = document.getElementById('aspnetForm');
        const resultPage = document.querySelector('.result_page');
        if (!form || !resultPage) return;

        const courseName = document.getElementById('ctl00_lbCurrentCourseName')?.innerText.trim() || '課程教室';
        const courseCode = document.getElementById('ctl00_lbCourseNoName')?.innerText.trim() || '';
        const userName = document.getElementById('ctl00_lbAccount')?.innerText.trim() || '';
        const queryStr = window.location.search || '';
        const rawPath = document.getElementById('ctl00_lbFunctionPath')?.innerText
            .replace(/您目前的位置/g, '')
            .split(/\s+/)
            .map(s => s.trim())
            .filter(Boolean)
            .join('  /  ') || '';

        // 1. 解析一級主分頁（資訊、公告、內容、評量、工具）
        const primaryTabs = [
            { imgId: 'ctl00_button_a_01', label: '📋 資訊', key: 'classintro' },
            { imgId: 'ctl00_button_b_01', label: '📢 公告', key: 'announce' },
            { imgId: 'ctl00_button_c_01', label: '📚 內容', key: 'materials' },
            { imgId: 'ctl00_button_d_01', label: '📊 評量', key: 'scores' },
            { imgId: 'ctl00_button_g_01', label: '🧰 工具', key: 'tool' }
        ].map(t => {
            const img = document.getElementById(t.imgId);
            const a = img ? img.closest('a') : null;
            if (!a) return null;
            const href = a.getAttribute('href') || '';
            const isActive = window.location.pathname.toLowerCase().includes(t.key);
            return { label: t.label, href, isActive };
        }).filter(Boolean);

        // 2. 完整解析 SothinkMenu 樹狀結構（二級主選單 + 對應的三級真實子頁面網址）
        // eCampus 3P 常見二級項目與其預設真實頁面映射表（當隱藏子選單尚未展開時作備援）
        const fallbackRoutes = {
            '課程簡介': 'stu_classintro_intro.aspx',
            '教師資訊': 'stu_classintro_teacher.aspx',
            '開課資訊': 'stu_classintro_course.aspx',
            '最新公告': 'stu_announce_list.aspx',
            '歷史公告': 'stu_announce_history.aspx',
            '大綱': 'stu_materials_outline.aspx',
            '文件': 'stu_materials_document_list.aspx',
            '作業': 'stu_materials_homework_list.aspx',
            '討論': 'stu_materials_discuss_list.aspx',
            '測驗': 'stu_materials_exam_list.aspx',
            '問卷': 'stu_materials_questionnaire_list.aspx',
            '觀摩': 'stu_materials_inspect_list.aspx',
            '成績查詢': 'stu_scores_query.aspx',
            '學習歷程': 'stu_scores_record.aspx',
            '行事曆': 'stu_tools_calendar.aspx',
            '討論區': 'stu_tools_forum.aspx',
            '聊天室': 'stu_tools_chatroom.aspx',
            '網站地圖': 'stu_tools_sitemap.aspx'
        };

        // 嘗試從頁面全域變數 st_ms 讀取所有子選單項目與真實 URL
        const menuTree = [];
        try {
            if (window.st_ms && window.st_ms[0] && Array.isArray(window.st_ms[0].ps)) {
                const panels = window.st_ms[0].ps;
                const rootItems = panels[0]?.is || [];
                rootItems.forEach((it, idx) => {
                    const label = (it.tx || '').replace(/<[^>]+>/g, '').trim();
                    if (!label) return;
                    let directUrl = (it.lk && !it.lk.startsWith('#')) ? it.lk : '';
                    const children = [];
                    // 尋找對應的子面板 (ps[idx + 1] 或依據 sub panel 關聯)
                    const subPanel = panels[idx + 1];
                    if (subPanel && Array.isArray(subPanel.is)) {
                        subPanel.is.forEach(subIt => {
                            const subLabel = (subIt.tx || '').replace(/<[^>]+>/g, '').trim();
                            const subUrl = (subIt.lk && !subIt.lk.startsWith('#')) ? subIt.lk : '';
                            if (subLabel && subUrl) {
                                children.push({ label: subLabel, href: subUrl });
                            }
                        });
                    }
                    if (!directUrl && children.length > 0) directUrl = children[0].href;
                    if (!directUrl && fallbackRoutes[label]) directUrl = fallbackRoutes[label] + queryStr;
                    menuTree.push({
                        label,
                        href: directUrl,
                        children,
                        isActive: rawPath.includes(label) || children.some(c => window.location.pathname.toLowerCase().includes(c.href.toLowerCase().split('?')[0].split('/').pop()))
                    });
                });
            }
        } catch (err) {}

        // 若 st_ms 尚未就緒，從 DOM 節點與備援路由表組裝
        if (menuTree.length === 0) {
            const p0Cells = Array.from(document.querySelectorAll('#menu30ec0p0tb td.stctd > a.stca'));
            p0Cells.forEach((a, idx) => {
                const label = a.innerText.replace(/\s+/g, '').trim();
                if (!label) return;
                const rawHref = a.getAttribute('href') || '';
                const subDiv = document.getElementById(`menu30ec0p${idx + 1}dv`);
                const children = [];
                if (subDiv) {
                    subDiv.querySelectorAll('a.stca').forEach(subA => {
                        const sLabel = subA.innerText.replace(/\s+/g, '').trim();
                        const sHref = subA.getAttribute('href') || '';
                        if (sLabel && sHref && !sHref.startsWith('#')) {
                            children.push({ label: sLabel, href: sHref });
                        }
                    });
                }
                let finalHref = (!rawHref.startsWith('#') && rawHref) ? rawHref : '';
                if (!finalHref && children.length > 0) finalHref = children[0].href;
                if (!finalHref && fallbackRoutes[label]) finalHref = fallbackRoutes[label] + queryStr;

                menuTree.push({
                    label,
                    href: finalHref,
                    children,
                    isActive: rawPath.includes(label) || children.some(c => window.location.pathname.toLowerCase().includes(c.href.toLowerCase().split('?')[0].split('/').pop()))
                });
            });
        }

        // 找出目前作用中二級項目的第三層子分頁
        const activeBranch = menuTree.find(m => m.isActive);
        const activeSubChildren = activeBranch ? activeBranch.children : [];

        const origLogout = document.getElementById('ctl00_logout_01');

        const style = document.createElement('style');
        style.id = 'nqu-ec-room-css';
        style.textContent = `
            body.nqu-room-active {
                --bg: #f8fafc;
                --surface: rgba(255, 255, 255, 0.92);
                --card: rgba(255, 255, 255, 0.95);
                --border: #e2e8f0;
                --text: #0f172a;
                --muted: #64748b;
                --primary: #2563eb;
                --primary-soft: #eff6ff;
                margin: 0 !important;
                padding: 0 !important;
                background: transparent !important;
                color: var(--text) !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                overflow-x: hidden !important;
            }
            body.nqu-room-active[data-theme="dark"] {
                --bg: #0b1120;
                --surface: rgba(15, 23, 42, 0.9);
                --card: rgba(30, 41, 59, 0.88);
                --border: rgba(148, 163, 184, 0.22);
                --text: #f8fafc;
                --muted: #94a3b8;
                --primary: #3b82f6;
                --primary-soft: rgba(59, 130, 246, 0.16);
            }
            body.nqu-room-active .course_title,
            body.nqu-room-active .main_function,
            body.nqu-room-active .sub_function,
            body.nqu-room-active .path,
            body.nqu-room-active div[id^="menu30ec0p"] {
                display: none !important;
            }
            #nqu-room-header {
                position: sticky;
                top: 0;
                z-index: 50;
                background: var(--surface);
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                border-bottom: 1px solid var(--border);
            }
            .rm-top-row {
                max-width: 1220px;
                margin: 0 auto;
                padding: 12px 20px;
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
            }
            .rm-course-info {
                display: flex;
                align-items: center;
                gap: 10px;
                flex-wrap: wrap;
            }
            .rm-back-btn {
                height: 32px;
                padding: 0 12px;
                border-radius: 9px;
                border: 1px solid var(--border);
                background: var(--card);
                color: var(--text);
                font-size: 12px;
                font-weight: 700;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 4px;
                text-decoration: none;
            }
            .rm-back-btn:hover {
                border-color: var(--primary);
                color: var(--primary);
            }
            .rm-course-title {
                font-size: 16px;
                font-weight: 800;
                color: var(--text);
            }
            .rm-course-code {
                font-size: 11px;
                font-family: monospace;
                padding: 3px 8px;
                border-radius: 6px;
                background: var(--primary-soft);
                color: var(--primary);
                font-weight: 700;
            }
            .rm-primary-tabs {
                display: flex;
                gap: 6px;
                flex-wrap: wrap;
            }
            .rm-p-tab {
                text-decoration: none;
                font-size: 13px;
                font-weight: 600;
                padding: 6px 13px;
                border-radius: 999px;
                color: var(--muted);
                transition: all 0.15s;
            }
            .rm-p-tab:hover {
                color: var(--text);
                background: var(--primary-soft);
            }
            .rm-p-tab.active {
                background: var(--primary);
                color: #ffffff;
                font-weight: 700;
            }
            .rm-right-tools {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .rm-sub-bar {
                border-top: 1px solid var(--border);
                background: rgba(148, 163, 184, 0.06);
            }
            .rm-sub-inner {
                max-width: 1220px;
                margin: 0 auto;
                padding: 8px 20px;
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
            }
            .rm-sub-pills {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                align-items: center;
            }
            .rm-sub-btn {
                padding: 5px 12px;
                border-radius: 8px;
                font-size: 12px;
                font-weight: 600;
                border: 1px solid transparent;
                background: transparent;
                color: var(--muted);
                cursor: pointer;
                text-decoration: none;
                display: inline-flex;
                align-items: center;
            }
            .rm-sub-btn:hover {
                background: var(--card);
                color: var(--text);
                border-color: var(--border);
            }
            .rm-sub-btn.active {
                background: var(--card);
                color: var(--primary);
                border-color: var(--primary);
                font-weight: 700;
            }
            .rm-deep-bar {
                border-top: 1px dashed var(--border);
                background: rgba(37, 99, 235, 0.04);
            }
            .rm-deep-inner {
                max-width: 1220px;
                margin: 0 auto;
                padding: 6px 20px;
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
                align-items: center;
            }
            .rm-breadcrumb {
                font-size: 12px;
                color: var(--muted);
                font-weight: 600;
            }
            body.nqu-room-active .result_page {
                background: var(--card) !important;
                background-color: var(--card) !important;
                height: auto !important;
                min-height: calc(100vh - 130px) !important;
                max-width: 1220px !important;
                margin: 20px auto 80px !important;
                padding: 24px !important;
                backdrop-filter: blur(14px) !important;
                -webkit-backdrop-filter: blur(14px) !important;
                border: 1px solid var(--border) !important;
                border-radius: 20px !important;
                box-shadow: 0 12px 32px -10px rgba(15, 23, 42, 0.14) !important;
                text-align: left !important;
                box-sizing: border-box !important;
                position: relative !important;
                z-index: 10 !important;
            }
            body.nqu-room-active .result_page table {
                color: var(--text) !important;
                border-collapse: separate !important;
                border-spacing: 0 !important;
                background: transparent !important;
                background-color: transparent !important;
            }
            /* 強制剝除 ASP.NET GridView 寫死的橘褐/亮綠背景色，重塑為現代極簡表格 */
            body.nqu-room-active .result_page tr,
            body.nqu-room-active .result_page td,
            body.nqu-room-active .result_page th,
            body.nqu-room-active .result_page p,
            body.nqu-room-active .result_page div:not(.NoDataMessageArea),
            body.nqu-room-active .result_page li,
            body.nqu-room-active .result_page b,
            body.nqu-room-active .result_page strong,
            body.nqu-room-active .result_page em {
                background: transparent !important;
                background-color: transparent !important;
                color: var(--text) !important;
                font-family: inherit !important;
                border-color: var(--border) !important;
            }
            body.nqu-room-active[data-theme="dark"] .result_page font[color],
            body.nqu-room-active[data-theme="dark"] .result_page span[style*="color"],
            body.nqu-room-active[data-theme="dark"] .result_page p[style*="color"] {
                color: #e2e8f0 !important;
            }
            /* 深色模式引導提示條 */
            .nqu-theme-guide-bar {
                background: rgba(59, 130, 246, 0.14);
                border-bottom: 1px solid rgba(59, 130, 246, 0.28);
                color: var(--text);
                font-size: 12px;
                padding: 7px 20px;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 12px;
                flex-wrap: wrap;
            }
            .nqu-theme-guide-bar button {
                height: 24px;
                padding: 0 10px;
                border-radius: 6px;
                border: 1px solid var(--border);
                background: var(--card);
                color: var(--text);
                font-size: 11px;
                font-weight: 700;
                cursor: pointer;
            }
            /* 針對資料列表表格（超過 3 列的 table）套用現代卡片列與表頭質感 */
            body.nqu-room-active .result_page table:has(tr:nth-child(4)) {
                width: 100% !important;
                border: 1px solid var(--border) !important;
                border-radius: 14px !important;
                overflow: hidden !important;
                margin-top: 8px !important;
            }
            body.nqu-room-active .result_page table:has(tr:nth-child(4)) tr:first-child td,
            body.nqu-room-active .result_page table:has(tr:nth-child(4)) tr:first-child th {
                background: var(--primary-soft) !important;
                color: var(--primary) !important;
                font-weight: 800 !important;
                font-size: 13px !important;
                padding: 12px 14px !important;
                border-bottom: 1px solid var(--border) !important;
            }
            body.nqu-room-active .result_page table:has(tr:nth-child(4)) tr:not(:first-child) td {
                padding: 11px 14px !important;
                font-size: 13px !important;
                border-bottom: 1px solid var(--border) !important;
                transition: background 0.12s !important;
            }
            body.nqu-room-active .result_page table:has(tr:nth-child(4)) tr:not(:first-child):hover td {
                background: rgba(59, 130, 246, 0.08) !important;
            }
            body.nqu-room-active .result_page table:has(tr:nth-child(4)) tr:last-child td {
                border-bottom: none !important;
                font-weight: 700 !important;
                background: rgba(148, 163, 184, 0.08) !important;
            }
            /* 隱藏空白佔位表格列與過時裝飾線 */
            body.nqu-room-active .result_page > table:first-child {
                display: none !important;
            }
            body.nqu-room-active .result_page a {
                color: var(--primary) !important;
                text-decoration: none !important;
                font-weight: 600 !important;
            }
            body.nqu-room-active .result_page a:hover {
                text-decoration: underline !important;
            }
            body.nqu-room-active .NoDataMessageArea {
                padding: 36px 16px !important;
                margin: 10px 0 20px !important;
                border: 1px dashed var(--border) !important;
                border-radius: 14px !important;
                text-align: center !important;
                background: rgba(148, 163, 184, 0.05) !important;
            }
            body.nqu-room-active .NoDataMessage {
                color: var(--muted) !important;
                font-size: 13px !important;
                font-weight: 600 !important;
            }
            body.nqu-room-active .result_page input[type="text"],
            body.nqu-room-active .result_page textarea,
            body.nqu-room-active .result_page select {
                border-radius: 9px !important;
                border: 1px solid var(--border) !important;
                background: var(--bg) !important;
                color: var(--text) !important;
                padding: 6px 10px !important;
            }
            body.nqu-room-active .result_page input[type="submit"],
            body.nqu-room-active .result_page input[type="button"],
            body.nqu-room-active .result_page button {
                border-radius: 9px !important;
                border: none !important;
                background: var(--primary) !important;
                color: #ffffff !important;
                padding: 6px 14px !important;
                font-weight: 600 !important;
                cursor: pointer !important;
            }
            #nqu-room-restore {
                position: fixed; bottom: 20px; right: 20px; z-index: 1000000;
                background: #2563eb; color: #fff; border: none; padding: 12px 18px;
                border-radius: 999px; font-weight: 700; cursor: pointer; display: none;
                box-shadow: 0 8px 20px rgba(37, 99, 235, 0.35);
            }
        `;
        document.head.appendChild(style);
        document.body.classList.add('nqu-room-active');
        document.body.setAttribute('data-theme', theme);

        const header = document.createElement('header');
        header.id = 'nqu-room-header';
        header.innerHTML = `
            <div class="rm-top-row">
                <div class="rm-course-info">
                    <a class="rm-back-btn" href="enter_course_index.aspx">← 返回修課大廳</a>
                    <span class="rm-course-title">${escapeHtml(courseName)}</span>
                    ${courseCode ? `<span class="rm-course-code">${escapeHtml(courseCode)}</span>` : ''}
                </div>
                <nav class="rm-primary-tabs">
                    ${primaryTabs.map(t => `<a class="rm-p-tab ${t.isActive ? 'active' : ''}" href="${t.href}">${escapeHtml(t.label)}</a>`).join('')}
                </nav>
                <div class="rm-right-tools">
                    <button type="button" class="rm-back-btn" id="rm-btn-theme" title="若遇到老師自訂深色字體、圖片反色或局部文字看不清，點擊此處切換淺色／深色模式">${theme === 'dark' ? '☀️ 切至淺色' : '🌙 切至深色'}</button>
                    <button type="button" class="rm-back-btn" id="rm-btn-raw">原始介面</button>
                    ${origLogout ? `<button type="button" class="rm-back-btn" id="rm-btn-logout" style="color:#ef4444;">登出</button>` : ''}
                </div>
            </div>
            <div class="rm-sub-bar">
                <div class="rm-sub-inner">
                    <div class="rm-sub-pills" id="rm-sub-pills"></div>
                    <div class="rm-breadcrumb">${rawPath ? '📍 ' + escapeHtml(rawPath) : ''} ${userName ? ' · 👤 ' + escapeHtml(userName) : ''}</div>
                </div>
            </div>
            ${activeSubChildren.length > 1 ? `
            <div class="rm-deep-bar">
                <div class="rm-deep-inner" id="rm-deep-pills">
                    <span style="font-size:11px; font-weight:700; color:var(--muted);">子功能：</span>
                </div>
            </div>` : ''}
        `;
        document.body.prepend(header);

        const subPillsBox = header.querySelector('#rm-sub-pills');
        menuTree.forEach(item => {
            const a = document.createElement('a');
            a.href = item.href || '#';
            a.className = `rm-sub-btn ${item.isActive ? 'active' : ''}`;
            a.textContent = item.label;
            subPillsBox.appendChild(a);
        });

        const deepPillsBox = header.querySelector('#rm-deep-pills');
        if (deepPillsBox && activeSubChildren.length > 1) {
            activeSubChildren.forEach(sub => {
                const a = document.createElement('a');
                a.href = sub.href;
                const isSubActive = window.location.pathname.toLowerCase().includes(sub.href.toLowerCase().split('?')[0].split('/').pop());
                a.className = `rm-sub-btn ${isSubActive ? 'active' : ''}`;
                a.textContent = sub.label;
                deepPillsBox.appendChild(a);
            });
        }

        renderBackdropLayer('nqu-ec-room-bg', bgUrl, theme === 'dark', 0, 'rgba(248,250,252,0.86)', 'rgba(11,17,32,0.82)', 'nqu-ec-room-mask');

        const restoreFab = document.createElement('button');
        restoreFab.type = 'button';
        restoreFab.id = 'nqu-room-restore';
        restoreFab.textContent = '✨ 返回現代課程教室';
        document.body.appendChild(restoreFab);

        header.querySelector('#rm-btn-logout')?.addEventListener('click', () => origLogout?.click());

        const updateRoomGuideBanner = (curTheme) => {
            let guide = document.getElementById('nqu-room-guide');
            if (curTheme === 'dark' && !localStorage.getItem('nqu_hide_dark_guide')) {
                if (!guide) {
                    guide = document.createElement('div');
                    guide.id = 'nqu-room-guide';
                    guide.className = 'nqu-theme-guide-bar';
                    guide.innerHTML = `
                        <span>💡 <strong>深色模式顯示提示：</strong>若遇部分舊版表格、圖片反色或老師自訂字體過暗看不清，可隨時點擊右上角 <strong>「☀️ 切至淺色」</strong> 恢復高對比亮色檢視。</span>
                        <button type="button" id="nqu-room-guide-ok">我知道了</button>
                    `;
                    header.appendChild(guide);
                    guide.querySelector('#nqu-room-guide-ok').addEventListener('click', () => {
                        localStorage.setItem('nqu_hide_dark_guide', '1');
                        guide.remove();
                    });
                }
            } else if (guide) {
                guide.remove();
            }
        };
        updateRoomGuideBanner(theme);

        header.querySelector('#rm-btn-theme').addEventListener('click', (e) => {
            const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            document.body.setAttribute('data-theme', next);
            chrome.storage.local.set({ theme: next });
            e.target.textContent = next === 'dark' ? '☀️ 切至淺色' : '🌙 切至深色';
            updateRoomGuideBanner(next);
            const mask = document.getElementById('nqu-ec-room-mask');
            if (mask) {
                if (mask.dataset.gradientMode === '1' && mask.parentElement) {
                    mask.parentElement.style.background = getDefaultGradientCss(next === 'dark');
                } else {
                    mask.style.background = next === 'dark' ? 'rgba(11,17,32,0.82)' : 'rgba(248,250,252,0.86)';
                }
            }
        });

        header.querySelector('#rm-btn-raw').addEventListener('click', () => {
            document.body.classList.remove('nqu-room-active');
            header.style.display = 'none';
            restoreFab.style.display = 'block';
        });

        restoreFab.addEventListener('click', () => {
            document.body.classList.add('nqu-room-active');
            header.style.display = 'block';
            restoreFab.style.display = 'none';
        });

        // 將 .result_page 內的舊式像素標題圖片（doc.gif, reference_list.gif 等）替換為現代化標題徽章
        const gifTitleMap = {
            'doc.gif': '📄 課程講義',
            'reference_list.gif': '📚 參考資料'
        };
        resultPage.querySelectorAll('img').forEach(img => {
            const src = img.getAttribute('src') || '';
            for (const [key, titleText] of Object.entries(gifTitleMap)) {
                if (src.toLowerCase().includes(key)) {
                    const badge = document.createElement('div');
                    badge.textContent = titleText;
                    badge.style.cssText = 'font-size:15px; font-weight:800; color:var(--text); margin:6px 0 10px; display:flex; align-items:center; gap:6px;';
                    img.replaceWith(badge);
                    break;
                }
            }
        });
    }

    // ==========================================
    // 模組 0-E：eCampus 3P 登入頁面 (product_login.aspx) 現代化改造
    // ==========================================
    function renderModernECampusLogin(theme, bgUrl) {
        if (document.getElementById('nqu-ec-login-css')) return;
        const form = document.getElementById('form1');
        const idInput = document.getElementById('txtLoginId');
        const pwdInput = document.getElementById('txtLoginPwd');
        const origLoginBtn = document.getElementById('btnLogin');
        if (!form || !idInput || !pwdInput || !origLoginBtn) return;

        const isDark = theme === 'dark';

        const style = document.createElement('style');
        style.id = 'nqu-ec-login-css';
        style.textContent = `
            html, body {
                margin: 0 !important;
                padding: 24px 16px !important;
                min-height: 100vh !important;
                display: flex !important;
                flex-direction: column !important;
                align-items: center !important;
                justify-content: center !important;
                background: transparent !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                box-sizing: border-box !important;
            }
            #form1 > #Layer1,
            #form1 > #Layer2,
            #form1 > table {
                display: none !important;
            }
            #nqu-ec-login-card {
                width: 100%;
                max-width: 410px;
                background: ${isDark ? 'rgba(30, 41, 59, 0.85)' : 'rgba(255, 255, 255, 0.88)'};
                backdrop-filter: blur(18px);
                -webkit-backdrop-filter: blur(18px);
                border: 1px solid ${isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(255, 255, 255, 0.92)'};
                border-radius: 24px;
                padding: 32px 28px 26px;
                box-shadow: 0 24px 48px -12px rgba(15, 23, 42, 0.28);
                box-sizing: border-box;
                position: relative;
                z-index: 10;
            }
            .ec-lg-header {
                display: flex;
                align-items: center;
                gap: 12px;
                margin-bottom: 22px;
            }
            .ec-lg-badge {
                width: 38px;
                height: 38px;
                border-radius: 11px;
                background: linear-gradient(135deg, #2563eb, #0ea5e9);
                color: #fff;
                font-weight: 900;
                font-size: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.32);
                flex-shrink: 0;
            }
            .ec-lg-title {
                margin: 0;
                font-size: 19px;
                font-weight: 800;
                letter-spacing: -0.01em;
            }
            .ec-lg-sub {
                margin: 2px 0 0;
                font-size: 12px;
                color: ${isDark ? '#94a3b8' : '#64748b'};
            }
            .ec-lg-field {
                margin-bottom: 16px;
            }
            .ec-lg-label {
                display: block;
                font-size: 13px;
                font-weight: 700;
                margin-bottom: 6px;
                color: ${isDark ? '#cbd5e1' : '#334155'};
            }
            #txtLoginId, #txtLoginPwd {
                width: 100% !important;
                height: 44px !important;
                padding: 0 14px !important;
                border-radius: 12px !important;
                border: 1px solid ${isDark ? '#475569' : '#cbd5e1'} !important;
                background: ${isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(248, 250, 252, 0.92)'} !important;
                color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                font-size: 15px !important;
                box-sizing: border-box !important;
                outline: none !important;
            }
            #txtLoginId:focus, #txtLoginPwd:focus {
                border-color: #2563eb !important;
                box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.2) !important;
            }
            .ec-lg-submit {
                width: 100%;
                height: 46px;
                margin-top: 6px;
                border-radius: 12px;
                border: none;
                background: #2563eb;
                color: #ffffff;
                font-size: 15px;
                font-weight: 700;
                cursor: pointer;
                box-shadow: 0 6px 16px rgba(37, 99, 235, 0.32);
            }
            .ec-lg-submit:hover { background: #1d4ed8; }
            .ec-lg-links {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 8px;
                margin-top: 12px;
            }
            .ec-lg-link-btn {
                height: 34px;
                border-radius: 10px;
                border: 1px solid ${isDark ? '#334155' : '#cbd5e1'};
                background: ${isDark ? 'rgba(15, 23, 42, 0.65)' : 'rgba(255, 255, 255, 0.75)'};
                color: ${isDark ? '#cbd5e1' : '#334155'};
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                text-decoration: none;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .ec-lg-link-btn:hover {
                border-color: #2563eb;
                color: #2563eb;
            }
        `;
        document.head.appendChild(style);

        const card = document.createElement('div');
        card.id = 'nqu-ec-login-card';
        card.innerHTML = `
            <div class="ec-lg-header">
                <div class="ec-lg-badge">eC</div>
                <div>
                    <h1 class="ec-lg-title">國立金門大學 · 數位學習平台</h1>
                    <p class="ec-lg-sub">NQU eCampus 3P 網路教學系統</p>
                </div>
            </div>
            <div class="ec-lg-field">
                <label class="ec-lg-label" for="txtLoginId">帳號（學號）</label>
                <div id="ec-slot-id"></div>
            </div>
            <div class="ec-lg-field">
                <label class="ec-lg-label" for="txtLoginPwd">密碼</label>
                <div id="ec-slot-pwd"></div>
            </div>
            <button type="button" class="ec-lg-submit" id="ec-modern-login-btn">登入學習平台</button>
            <div class="ec-lg-links">
                <button type="button" class="ec-lg-link-btn" data-orig="btnForgetPwd">忘記密碼</button>
                <button type="button" class="ec-lg-link-btn" data-orig="btnGuest">訪客參觀</button>
                <a class="ec-lg-link-btn" href="usedocument.htm" target="_blank">使用手冊</a>
            </div>
        `;

        // 將卡片放進 form1 內並搬移原生輸入框，確保 ASP.NET ViewState 與 Enter 送出完全正常
        form.appendChild(card);
        card.querySelector('#ec-slot-id').appendChild(idInput);
        card.querySelector('#ec-slot-pwd').appendChild(pwdInput);

        card.querySelector('#ec-modern-login-btn').addEventListener('click', () => {
            origLoginBtn.click();
        });

        [idInput, pwdInput].forEach(inp => {
            inp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    origLoginBtn.click();
                }
            });
        });

        card.querySelectorAll('button[data-orig]').forEach(btn => {
            btn.addEventListener('click', () => {
                const target = document.getElementById(btn.getAttribute('data-orig'));
                if (target) target.click();
            });
        });

        renderBackdropLayer('nqu-ec-login-bg', bgUrl, isDark, 0, 'rgba(15,23,42,0.14)', 'rgba(9,13,22,0.38)');
    }

    // ==========================================
    // 模組 0-D：eCampus 3P 大廳全分頁通用引擎（支援當學期、歷年課程動態分頁/篩選、旁聽/可參觀、個人資料）
    // ==========================================
    function renderModernECampus(theme, bgUrl) {
        if (document.getElementById('nqu-ecampus-root')) return;
        const layer5 = document.getElementById('Layer5');
        const hasTopShell = !!(document.getElementById('upmenu') || document.getElementById('content5') || layer5);

        if (!hasTopShell) {
            renderStandaloneECampusSubpage(theme, bgUrl);
            return;
        }

        const userName = document.getElementById('ctl00_lbAccount')?.innerText.trim() || '同學';

        const navIds = [
            'ctl00_lnkCourse', 'ctl00_lnkHistory', 'ctl00_lnkApply',
            'ctl00_lnkGuest', 'ctl00_lnkBasic', 'ctl00_lnkAbility'
        ];
        const navLinks = navIds.map(id => {
            const a = document.getElementById(id);
            if (!a) return null;
            const href = a.getAttribute('href') || '';
            const label = a.innerText.replace(/\s+/g, '').trim();
            if (!label) return null;
            const isActive = href && window.location.pathname.toLowerCase().includes(href.toLowerCase().split('?')[0]);
            return { label, href, isActive };
        }).filter(Boolean);

        const courseMapHref = document.getElementById('ctl00_btnCourseMap')?.getAttribute('href') || '';
        const origLogoutImg = document.getElementById('ctl00_btnEnterlogout');

        // 統一解析「當學期課程 (rptStu)」與「歷年/旁聽/可參觀課程表格 (#ctl00_ContentPlaceHolder1_dg)」
        const extractCoursesFromDOM = () => {
            const historyTable = document.getElementById('ctl00_ContentPlaceHolder1_dg');
            if (historyTable) {
                const rows = Array.from(historyTable.querySelectorAll('tr')).slice(1);
                return rows.map(tr => {
                    const tds = Array.from(tr.querySelectorAll('td'));
                    if (tds.length < 7) return null;
                    const yr = tds[0].innerText.trim();
                    const sem = tds[1].innerText.trim();
                    const pmtId = tds[2].innerText.trim();
                    const courseNo = tds[3].innerText.trim();
                    const credits = tds[4].innerText.trim();
                    const role = tds[5].innerText.trim();
                    const nameSpan = tds[6].querySelector('span[id$="_lbCourseName"]');
                    const rawName = (nameSpan ? nameSpan.innerText : tds[6].innerText).trim();
                    const isUsed = rawName.includes('<有使用>');
                    const cleanName = rawName.replace(/<(有使用|沒使用)>/g, '').trim();
                    const enterLink = tds[6].querySelector('a[id$="_lnbEnter"]');

                    return {
                        mode: 'history',
                        name: cleanName,
                        year: `${yr} 學年 · ${sem}`,
                        courseNo,
                        pmtId,
                        rightMeta: `${credits} 學分 · ${role}`,
                        statusBadge: isUsed ? '有使用教材' : '未啟用教材',
                        isUsed,
                        enterId: enterLink ? enterLink.id : '',
                        courseId: enterLink ? (enterLink.getAttribute('courseid') || '') : ''
                    };
                }).filter(Boolean);
            }

            // 當學期課程模式 (rptStu / rptAud)
            const courseSpans = Array.from(document.querySelectorAll('span[id$="_lbCourseName"]'));
            return courseSpans.map(nameSpan => {
                const prefix = nameSpan.id.replace('_lbCourseName', '');
                const name = nameSpan.innerText.trim();
                const year = document.getElementById(`${prefix}_lbYear`)?.innerText.trim() || '本學期';
                const courseNo = document.getElementById(`${prefix}_lbCourseNo`)?.innerText.trim() || '';
                const pmtId = document.getElementById(`${prefix}_lbPmtCrsId`)?.innerText.trim() || '';
                const count = document.getElementById(`${prefix}_lbiCount`)?.innerText.trim() || '0';
                const enterBtnId = `${prefix}_btnEnterCourse`;
                const enterBtn = document.getElementById(enterBtnId);
                const courseId = enterBtn?.getAttribute('courseid') || document.getElementById(`${prefix}_btnNotice`)?.getAttribute('courseid') || '';

                return {
                    mode: 'current',
                    name,
                    year,
                    courseNo,
                    pmtId,
                    rightMeta: `👥 修課人數：${count} 人`,
                    statusBadge: '',
                    isUsed: true,
                    enterId: enterBtn ? enterBtnId : '',
                    courseId
                };
            });
        };

        const isCourseListPage = !!(document.getElementById('ctl00_ContentPlaceHolder1_dg') || document.querySelector('span[id$="_lbCourseName"]') || document.getElementById('ctl00_ContentPlaceHolder1_ddlYear'));

        const style = document.createElement('style');
        style.id = 'nqu-ecampus-css';
        style.textContent = `
            body.nqu-ec-active {
                margin: 0 !important;
                padding: 0 !important;
                background: transparent !important;
                overflow-x: hidden !important;
            }
            body.nqu-ec-active #upmenu,
            body.nqu-ec-active #menu1,
            body.nqu-ec-active #menu2,
            body.nqu-ec-active #menu3,
            body.nqu-ec-active #content5 {
                display: none !important;
            }
            body.nqu-ec-active.ec-mode-list #Layer5 {
                display: none !important;
            }
            body.nqu-ec-active.ec-mode-page #Layer5 {
                position: relative !important;
                left: auto !important;
                top: auto !important;
                width: 100% !important;
                max-width: 1040px !important;
                height: auto !important;
                margin: 24px auto 80px !important;
                padding: 28px !important;
                background: var(--card) !important;
                backdrop-filter: blur(16px) !important;
                -webkit-backdrop-filter: blur(16px) !important;
                border: 1px solid var(--border) !important;
                border-radius: 20px !important;
                box-shadow: 0 12px 32px -10px rgba(15, 23, 42, 0.16) !important;
                box-sizing: border-box !important;
                z-index: 15 !important;
                color: var(--text) !important;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
            }
            body.nqu-ec-active.ec-mode-page #Layer5 table,
            body.nqu-ec-active.ec-mode-page #Layer5 tr,
            body.nqu-ec-active.ec-mode-page #Layer5 td,
            body.nqu-ec-active.ec-mode-page #Layer5 th {
                background: transparent !important;
                background-color: transparent !important;
                color: var(--text) !important;
                border-color: var(--border) !important;
                font-family: inherit !important;
            }
            body.nqu-ec-active.ec-mode-page #Layer5 td,
            body.nqu-ec-active.ec-mode-page #Layer5 th {
                padding: 10px 12px !important;
                font-size: 13px !important;
            }
            body.nqu-ec-active.ec-mode-page #Layer5 input[type="text"],
            body.nqu-ec-active.ec-mode-page #Layer5 input[type="password"],
            body.nqu-ec-active.ec-mode-page #Layer5 select,
            body.nqu-ec-active.ec-mode-page #Layer5 textarea {
                border-radius: 9px !important;
                border: 1px solid var(--border) !important;
                background: var(--bg) !important;
                color: var(--text) !important;
                padding: 6px 10px !important;
            }
            body.nqu-ec-active.ec-mode-page #Layer5 input[type="submit"],
            body.nqu-ec-active.ec-mode-page #Layer5 input[type="button"],
            body.nqu-ec-active.ec-mode-page #Layer5 button {
                border-radius: 9px !important;
                border: none !important;
                background: #2563eb !important;
                color: #ffffff !important;
                padding: 7px 16px !important;
                font-weight: 700 !important;
                cursor: pointer !important;
            }
            body.nqu-ec-active {
                --bg: #f8fafc;
                --surface: rgba(255, 255, 255, 0.92);
                --card: rgba(255, 255, 255, 0.95);
                --border: #e2e8f0;
                --text: #0f172a;
                --muted: #64748b;
                --primary: #2563eb;
                --primary-soft: #eff6ff;
            }
            body.nqu-ec-active[data-theme="dark"] {
                --bg: #0b1120;
                --surface: rgba(15, 23, 42, 0.88);
                --card: rgba(30, 41, 59, 0.88);
                --border: rgba(148, 163, 184, 0.2);
                --text: #f8fafc;
                --muted: #94a3b8;
                --primary: #3b82f6;
                --primary-soft: rgba(59, 130, 246, 0.16);
            }
            #nqu-ecampus-root {
                color: var(--text);
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
                position: relative;
                z-index: 20;
            }
            .ec-navbar {
                position: sticky; top: 0; z-index: 30;
                background: var(--surface);
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                border-bottom: 1px solid var(--border);
                padding: 12px 24px;
                display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
            }
            .ec-brand { display: flex; align-items: center; gap: 10px; }
            .ec-brand-badge {
                background: linear-gradient(135deg, #2563eb, #0ea5e9);
                color: #fff; font-weight: 800; font-size: 13px; padding: 5px 10px; border-radius: 9px;
            }
            .ec-brand-title { font-size: 16px; font-weight: 800; letter-spacing: -0.01em; }
            .ec-nav-pills { display: flex; flex-wrap: wrap; gap: 6px; }
            .ec-nav-link {
                text-decoration: none; font-size: 13px; font-weight: 600;
                padding: 6px 12px; border-radius: 999px;
                color: var(--muted); border: 1px solid transparent; transition: all 0.15s;
            }
            .ec-nav-link:hover { color: var(--text); background: var(--primary-soft); }
            .ec-nav-link.active {
                background: var(--primary); color: #fff; font-weight: 700;
            }
            .ec-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
            .ec-user-pill {
                font-size: 12px; font-weight: 700; padding: 5px 12px; border-radius: 999px;
                background: var(--primary-soft); color: var(--primary);
            }
            .ec-btn {
                height: 32px; padding: 0 12px; border-radius: 9px; font-size: 12px; font-weight: 600;
                cursor: pointer; border: 1px solid var(--border); background: var(--card); color: var(--text);
                text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
            }
            .ec-btn:hover { border-color: var(--primary); color: var(--primary); }
            .ec-btn-danger { color: #ef4444; border-color: rgba(239, 68, 68, 0.35); }
            .ec-btn-danger:hover { background: #ef4444; color: #fff; border-color: #ef4444; }
            .ec-container { max-width: 1180px; margin: 0 auto; padding: 24px 20px 80px; }
            .ec-hero {
                display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px;
                margin-bottom: 18px;
            }
            .ec-hero h1 { margin: 0; font-size: 22px; font-weight: 800; }
            .ec-hero p { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
            .ec-filter-bar {
                display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
            }
            .ec-select {
                height: 38px; padding: 0 12px; border-radius: 11px;
                border: 1px solid var(--border); background: var(--card); color: var(--text);
                font-size: 13px; font-weight: 600; outline: none; cursor: pointer;
            }
            .ec-select:focus { border-color: var(--primary); }
            .ec-search {
                width: 240px; height: 38px; padding: 0 14px; border-radius: 11px;
                border: 1px solid var(--border); background: var(--card); color: var(--text);
                font-size: 13px; outline: none;
            }
            .ec-search:focus { border-color: var(--primary); }
            .ec-grid {
                display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 16px;
            }
            .ec-card {
                background: var(--card);
                backdrop-filter: blur(12px);
                border: 1px solid var(--border);
                border-radius: 18px;
                padding: 18px;
                display: flex; flex-direction: column; justify-content: space-between; gap: 14px;
                box-shadow: 0 8px 24px -8px rgba(15, 23, 42, 0.12);
                transition: transform 0.15s, border-color 0.15s;
            }
            .ec-card:hover { transform: translateY(-2px); border-color: var(--primary); }
            .ec-card-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
            .ec-term-tag {
                font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 8px;
                background: var(--primary-soft); color: var(--primary);
            }
            .ec-count-tag { font-size: 12px; color: var(--muted); font-weight: 600; }
            .ec-course-name { font-size: 17px; font-weight: 800; margin: 8px 0 4px; line-height: 1.35; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
            .ec-used-tag {
                font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; flex-shrink: 0;
            }
            .ec-used-tag.yes { background: rgba(16, 185, 129, 0.14); color: #10b981; }
            .ec-used-tag.no { background: rgba(148, 163, 184, 0.14); color: var(--muted); }
            .ec-meta-box {
                font-size: 12px; color: var(--muted); display: flex; flex-direction: column; gap: 3px;
                background: rgba(148, 163, 184, 0.08); padding: 8px 10px; border-radius: 10px;
            }
            .ec-card-actions { display: flex; gap: 8px; }
            .ec-enter-btn {
                flex: 1; height: 38px; border-radius: 11px; border: none;
                background: var(--primary); color: #fff; font-size: 13px; font-weight: 700;
                cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;
            }
            .ec-enter-btn:hover { filter: brightness(1.08); }
            .ec-enter-btn.disabled {
                background: rgba(148, 163, 184, 0.16); color: var(--muted); cursor: not-allowed;
            }
            .ec-notice-btn {
                height: 38px; padding: 0 12px; border-radius: 11px;
                border: 1px solid var(--border); background: var(--card); color: var(--text);
                font-size: 12px; font-weight: 600; cursor: pointer;
                text-decoration: none; display: inline-flex; align-items: center; justify-content: center;
            }
            .ec-notice-btn:hover { border-color: #f59e0b; color: #f59e0b; }
            /* 現代分頁導覽列 */
            .ec-pager {
                margin-top: 24px;
                padding: 14px 18px;
                background: var(--card);
                border: 1px solid var(--border);
                border-radius: 16px;
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
            }
            .ec-pager-info {
                font-size: 13px;
                font-weight: 700;
                color: var(--text);
            }
            .ec-pager-btns {
                display: flex;
                gap: 8px;
                flex-wrap: wrap;
            }
            .ec-pg-btn {
                height: 34px;
                padding: 0 14px;
                border-radius: 9px;
                border: 1px solid var(--border);
                background: var(--bg);
                color: var(--text);
                font-size: 12px;
                font-weight: 700;
                cursor: pointer;
                transition: all 0.15s;
            }
            .ec-pg-btn:hover:not(:disabled) {
                border-color: var(--primary);
                color: var(--primary);
            }
            .ec-pg-btn:disabled {
                opacity: 0.4;
                cursor: not-allowed;
            }
            #nqu-ec-restore {
                position: fixed; bottom: 20px; right: 20px; z-index: 1000000;
                background: #2563eb; color: #fff; border: none; padding: 12px 18px;
                border-radius: 999px; font-weight: 700; cursor: pointer; display: none;
                box-shadow: 0 8px 20px rgba(37, 99, 235, 0.35);
            }
        `;
        document.head.appendChild(style);
        document.body.classList.add('nqu-ec-active', isCourseListPage ? 'ec-mode-list' : 'ec-mode-page');
        document.body.setAttribute('data-theme', theme);

        const activeNavLabel = navLinks.find(n => n.isActive)?.label || '我的修課大廳';

        const root = document.createElement('div');
        root.id = 'nqu-ecampus-root';
        root.innerHTML = `
            <header class="ec-navbar">
                <div class="ec-brand">
                    <span class="ec-brand-badge">NQU eCampus</span>
                    <span class="ec-brand-title">數位學習平台</span>
                </div>
                <nav class="ec-nav-pills">
                    ${navLinks.map(n => `<a class="ec-nav-link ${n.isActive ? 'active' : ''}" href="${n.href}">${escapeHtml(n.label)}</a>`).join('')}
                </nav>
                <div class="ec-actions">
                    <span class="ec-user-pill">👤 ${escapeHtml(userName)}</span>
                    ${courseMapHref ? `<a class="ec-btn" href="${courseMapHref}" target="crsmap">🗺️ 課程地圖</a>` : ''}
                    <button type="button" class="ec-btn" id="ec-theme-btn" title="若遇到局部文字過暗或顯示異常，點擊此處切換淺色／深色模式">${theme === 'dark' ? '☀️ 切至淺色' : '🌙 切至深色'}</button>
                    <button type="button" class="ec-btn" id="ec-raw-btn">原始介面</button>
                    ${origLogoutImg ? `<button type="button" class="ec-btn ec-btn-danger" id="ec-logout-btn">登出</button>` : ''}
                </div>
            </header>
            ${isCourseListPage ? `
            <main class="ec-container">
                <div class="ec-hero">
                    <div>
                        <h1 id="ec-page-heading">${escapeHtml(activeNavLabel)}</h1>
                        <p>請遵守智慧財產權規範，勿使用非法影印教科書及軟體</p>
                    </div>
                    <div class="ec-filter-bar" id="ec-filter-bar">
                        <input type="text" id="ec-search-input" class="ec-search" placeholder="🔍 搜尋課程名稱或課號...">
                    </div>
                </div>
                <div class="ec-grid" id="ec-course-grid"></div>
                <div id="ec-pager-container"></div>
            </main>` : ''}
        `;

        renderBackdropLayer('nqu-ec-bg', bgUrl, theme === 'dark', 0, 'rgba(248,250,252,0.84)', 'rgba(11,17,32,0.78)', 'nqu-ec-bg-mask');

        const restoreFab = document.createElement('button');
        restoreFab.type = 'button';
        restoreFab.id = 'nqu-ec-restore';
        restoreFab.textContent = '✨ 返回現代 eCampus';

        document.body.prepend(root);
        document.body.appendChild(restoreFab);

        if (isCourseListPage) {
            const filterBar = root.querySelector('#ec-filter-bar');
            const searchInput = root.querySelector('#ec-search-input');
            const gridEl = root.querySelector('#ec-course-grid');
            const pagerContainer = root.querySelector('#ec-pager-container');
            const headingEl = root.querySelector('#ec-page-heading');

            // 同步原生「學年 / 學期 / 分頁模式」下拉選單至現代篩選列
            const origSelectIds = [
                'ctl00_ContentPlaceHolder1_ddlYear',
                'ctl00_ContentPlaceHolder1_ddlSemester',
                'ctl00_ContentPlaceHolder1_ddlShowPages'
            ];
            origSelectIds.forEach(selId => {
                const origSel = document.getElementById(selId);
                if (!origSel) return;
                const modernSel = document.createElement('select');
                modernSel.className = 'ec-select';
                modernSel.innerHTML = origSel.innerHTML;
                modernSel.value = origSel.value;
                modernSel.addEventListener('change', () => {
                    origSel.value = modernSel.value;
                    origSel.dispatchEvent(new Event('change', { bubbles: true }));
                });
                filterBar.insertBefore(modernSel, searchInput);
            });

            // 渲染分頁控制器（支援 Anthem DataNavigator1 的 第一頁/上一頁/下一頁/最後一頁）
            const renderPager = () => {
                const navWrap = document.getElementById('ctl00_ContentPlaceHolder1_DataNavigator1');
                if (!navWrap || navWrap.style.display === 'none') {
                    pagerContainer.innerHTML = '';
                    return;
                }
                const pageInfoText = document.getElementById('ctl00_ContentPlaceHolder1_DataNavigator1_ctl02')?.innerText.replace(/ /g, ' ').trim() || '';
                const btnFirst = document.getElementById('ctl00_ContentPlaceHolder1_DataNavigator1_ctl00');
                const btnPrev = document.getElementById('ctl00_ContentPlaceHolder1_DataNavigator1_ctl01');
                const btnNext = document.getElementById('ctl00_ContentPlaceHolder1_DataNavigator1_ctl03');
                const btnLast = document.getElementById('ctl00_ContentPlaceHolder1_DataNavigator1_ctl04');

                const isBtnDisabled = (el) => !el || (el.getAttribute('onclick') || '').startsWith('return false');

                pagerContainer.innerHTML = `
                    <div class="ec-pager">
                        <div class="ec-pager-info">📖 ${escapeHtml(pageInfoText || '分頁瀏覽')}</div>
                        <div class="ec-pager-btns">
                            <button type="button" class="ec-pg-btn" data-nav="ctl00_ContentPlaceHolder1_DataNavigator1_ctl00" ${isBtnDisabled(btnFirst) ? 'disabled' : ''}>⏮ 第一頁</button>
                            <button type="button" class="ec-pg-btn" data-nav="ctl00_ContentPlaceHolder1_DataNavigator1_ctl01" ${isBtnDisabled(btnPrev) ? 'disabled' : ''}>◀ 上一頁</button>
                            <button type="button" class="ec-pg-btn" data-nav="ctl00_ContentPlaceHolder1_DataNavigator1_ctl03" ${isBtnDisabled(btnNext) ? 'disabled' : ''}>下一頁 ▶</button>
                            <button type="button" class="ec-pg-btn" data-nav="ctl00_ContentPlaceHolder1_DataNavigator1_ctl04" ${isBtnDisabled(btnLast) ? 'disabled' : ''}>最後一頁 ⏭</button>
                        </div>
                    </div>
                `;

                pagerContainer.querySelectorAll('.ec-pg-btn:not(:disabled)').forEach(b => {
                    b.addEventListener('click', () => {
                        const target = document.getElementById(b.getAttribute('data-nav'));
                        if (target) target.click();
                    });
                });
            };

            const renderCards = () => {
                const courses = extractCoursesFromDOM();
                const kw = (searchInput.value || '').trim().toLowerCase();
                const list = courses.filter(c =>
                    c.name.toLowerCase().includes(kw) ||
                    c.courseNo.toLowerCase().includes(kw) ||
                    c.pmtId.toLowerCase().includes(kw) ||
                    c.year.toLowerCase().includes(kw)
                );

                headingEl.textContent = `${activeNavLabel} (本頁 ${list.length} 門課程)`;

                gridEl.innerHTML = list.map(c => `
                    <div class="ec-card">
                        <div>
                            <div class="ec-card-top">
                                <span class="ec-term-tag">${escapeHtml(c.year)}</span>
                                <span class="ec-count-tag">${escapeHtml(c.rightMeta)}</span>
                            </div>
                            <div class="ec-course-name">
                                <span>${escapeHtml(c.name)}</span>
                                ${c.statusBadge ? `<span class="ec-used-tag ${c.isUsed ? 'yes' : 'no'}">${escapeHtml(c.statusBadge)}</span>` : ''}
                            </div>
                            <div class="ec-meta-box">
                                <span>當期課號：${escapeHtml(c.courseNo || '—')}</span>
                                <span>永久課號：${escapeHtml(c.pmtId || '—')}</span>
                            </div>
                        </div>
                        <div class="ec-card-actions">
                            ${c.enterId
                                ? `<button type="button" class="ec-enter-btn" data-target="${c.enterId}">🚀 進入課程教室</button>`
                                : `<button type="button" class="ec-enter-btn disabled" disabled>未啟用線上教室</button>`}
                            ${c.courseId
                                ? `<a class="ec-notice-btn" href="stu_announce_default.aspx?CurrCourseId=${encodeURIComponent(c.courseId)}&CurrRole=Student" title="前往該課程公告區">🔔 公告</a>`
                                : ''}
                        </div>
                    </div>
                `).join('') || `<div style="grid-column:1/-1; text-align:center; padding:40px; color:var(--muted);">目前沒有符合條件的課程資料</div>`;

                gridEl.querySelectorAll('button[data-target]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const origEl = document.getElementById(btn.getAttribute('data-target'));
                        if (origEl) origEl.click();
                    });
                });

                renderPager();
            };

            renderCards();
            searchInput.addEventListener('input', renderCards);

            // 監聽 Anthem.NET Ajax 局部更新（切換下一頁或篩選學年時自動重繪最新卡片與頁碼）
            if (layer5) {
                let debounceTimer = null;
                const ajaxObserver = new MutationObserver(() => {
                    clearTimeout(debounceTimer);
                    debounceTimer = setTimeout(() => {
                        renderCards();
                    }, 80);
                });
                ajaxObserver.observe(layer5, { childList: true, subtree: true });
            }
        }

        const updatePortalGuideBanner = (curTheme) => {
            const nav = root.querySelector('.ec-navbar');
            if (!nav) return;
            let guide = document.getElementById('nqu-portal-guide');
            if (curTheme === 'dark' && !localStorage.getItem('nqu_hide_dark_guide')) {
                if (!guide) {
                    guide = document.createElement('div');
                    guide.id = 'nqu-portal-guide';
                    guide.className = 'nqu-theme-guide-bar';
                    guide.style.cssText = 'background:rgba(59,130,246,0.14); border-bottom:1px solid rgba(59,130,246,0.28); color:var(--text); font-size:12px; padding:7px 20px; display:flex; align-items:center; justify-content:center; gap:12px; flex-wrap:wrap;';
                    guide.innerHTML = `
                        <span>💡 <strong>深色模式顯示提示：</strong>若遇部分舊版表格或自訂字體過暗看不清，可隨時點擊右上角 <strong>「☀️ 切至淺色」</strong> 恢復高對比亮色檢視。</span>
                        <button type="button" id="nqu-portal-guide-ok" style="height:24px; padding:0 10px; border-radius:6px; border:1px solid var(--border); background:var(--card); color:var(--text); font-size:11px; font-weight:700; cursor:pointer;">我知道了</button>
                    `;
                    nav.insertAdjacentElement('afterend', guide);
                    guide.querySelector('#nqu-portal-guide-ok').addEventListener('click', () => {
                        localStorage.setItem('nqu_hide_dark_guide', '1');
                        guide.remove();
                    });
                }
            } else if (guide) {
                guide.remove();
            }
        };
        updatePortalGuideBanner(theme);

        root.querySelector('#ec-theme-btn').addEventListener('click', (e) => {
            const next = document.body.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            document.body.setAttribute('data-theme', next);
            chrome.storage.local.set({ theme: next });
            e.target.textContent = next === 'dark' ? '☀️ 切至淺色' : '🌙 切至深色';
            updatePortalGuideBanner(next);
            const mask = document.getElementById('nqu-ec-bg-mask');
            if (mask) {
                if (mask.dataset.gradientMode === '1' && mask.parentElement) {
                    mask.parentElement.style.background = getDefaultGradientCss(next === 'dark');
                } else {
                    mask.style.background = next === 'dark' ? 'rgba(11,17,32,0.78)' : 'rgba(248,250,252,0.84)';
                }
            }
        });

        root.querySelector('#ec-raw-btn').addEventListener('click', () => {
            document.body.classList.remove('nqu-ec-active');
            root.style.display = 'none';
            restoreFab.style.display = 'block';
        });

        restoreFab.addEventListener('click', () => {
            document.body.classList.add('nqu-ec-active');
            root.style.display = 'block';
            restoreFab.style.display = 'none';
        });

        root.querySelector('#ec-logout-btn')?.addEventListener('click', () => {
            origLogoutImg?.click();
        });
    }

    // 獨立子視窗美化（如課程地圖 CourseMap/viewmap.aspx，配置頂部情境引導列 + 全區塊高對比色彩鎖定）
    function renderStandaloneECampusSubpage(theme, bgUrl) {
        if (document.getElementById('nqu-ec-sub-css')) return;

        let metaScheme = document.querySelector('meta[name="color-scheme"]');
        if (!metaScheme) {
            metaScheme = document.createElement('meta');
            metaScheme.name = 'color-scheme';
            document.head.appendChild(metaScheme);
        }

        // 掃描所有亮底色方塊（粉綠、淺藍、白底膠囊），強制將其內部文字鎖定為高對比深炭黑 (#0f172a)，防止瀏覽器 Auto Dark Mode 反白造成看不見
        const enforceCourseBlockContrast = () => {
            const candidates = document.querySelectorAll('table td div, table td a, table td span, div[class*="course"], div[class*="subj"], div[class*="box"], div[style*="background"], td[style*="background"], td[bgcolor]');
            candidates.forEach(el => {
                if (el.closest('#nqu-sub-topbar')) return;
                const bg = window.getComputedStyle(el).backgroundColor;
                const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                if (!m) return;
                const r = parseInt(m[1], 10), g = parseInt(m[2], 10), b = parseInt(m[3], 10);
                // 計算感知亮度 (0~255)，凡是亮底色塊 (> 135) 一律強制配深炭黑文字
                const brightness = (r * 299 + g * 587 + b * 114) / 1000;
                if (brightness > 135) {
                    el.style.setProperty('color', '#0f172a', 'important');
                    el.style.setProperty('font-weight', '800', 'important');
                    el.querySelectorAll('*').forEach(child => {
                        child.style.setProperty('color', '#0f172a', 'important');
                        child.style.setProperty('font-weight', '800', 'important');
                    });
                }
            });
        };

        const applySubTheme = (curTheme) => {
            const isDark = curTheme === 'dark';
            metaScheme.content = isDark ? 'dark' : 'light';
            document.documentElement.setAttribute('data-nqu-theme', curTheme);

            let style = document.getElementById('nqu-ec-sub-css');
            if (!style) {
                style = document.createElement('style');
                style.id = 'nqu-ec-sub-css';
                document.head.appendChild(style);
            }

            style.textContent = `
                html, body {
                    margin: 0 !important;
                    padding: 0 16px 48px !important;
                    min-height: 100vh !important;
                    background: ${isDark ? '#0b1120' : '#f1f5f9'} !important;
                    color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif !important;
                    box-sizing: border-box !important;
                    color-scheme: ${isDark ? 'dark' : 'light'} !important;
                }
                #nqu-sub-topbar {
                    max-width: 1180px;
                    margin: 14px auto 16px;
                    padding: 12px 18px;
                    border-radius: 14px;
                    background: ${isDark ? 'rgba(30, 41, 59, 0.95)' : '#ffffff'};
                    border: 1px solid ${isDark ? 'rgba(59, 130, 246, 0.45)' : '#cbd5e1'};
                    box-shadow: 0 6px 20px rgba(0, 0, 0, ${isDark ? '0.28' : '0.06'});
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    box-sizing: border-box;
                }
                .nqu-sub-guide-text {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    font-size: 13px;
                    line-height: 1.45;
                    color: ${isDark ? '#e2e8f0' : '#334155'};
                }
                .nqu-sub-badge {
                    background: ${isDark ? 'rgba(245, 158, 11, 0.18)' : '#eff6ff'};
                    color: ${isDark ? '#fbbf24' : '#2563eb'};
                    border: 1px solid ${isDark ? 'rgba(245, 158, 11, 0.35)' : '#bfdbfe'};
                    font-size: 11px;
                    font-weight: 800;
                    padding: 3px 9px;
                    border-radius: 999px;
                    white-space: nowrap;
                }
                #nqu-sub-theme-btn {
                    height: 34px !important;
                    padding: 0 16px !important;
                    border-radius: 10px !important;
                    border: none !important;
                    background: ${isDark ? '#f59e0b' : '#1e293b'} !important;
                    color: ${isDark ? '#0f172a' : '#ffffff'} !important;
                    font-size: 13px !important;
                    font-weight: 800 !important;
                    cursor: pointer !important;
                    display: inline-flex !important;
                    align-items: center !important;
                    gap: 6px !important;
                }
                form, body > table {
                    max-width: 1180px !important;
                    margin: 0 auto !important;
                    background: ${isDark ? '#111827' : '#ffffff'} !important;
                    border: 1px solid ${isDark ? '#1e293b' : '#e2e8f0'} !important;
                    border-radius: 20px !important;
                    padding: 24px !important;
                    box-shadow: 0 14px 34px rgba(0, 0, 0, ${isDark ? '0.35' : '0.08'}) !important;
                    box-sizing: border-box !important;
                }
                table { border-collapse: collapse !important; }
                td, th, span, div, p, b, strong, font { font-family: inherit !important; }
                /* 強制所有課程方塊（粉綠、淺藍、白底膠囊）內部文字為高對比深炭黑 */
                table td div, table td div *, table td a, table td span,
                div[style*="background"], div[style*="background"] *,
                td[bgcolor] *, td[style*="background"] * {
                    color: #0f172a !important;
                    text-shadow: none !important;
                }
                /* 頂部系統導覽連結恢復主色系 */
                a[href*="viewmap"], a[href*="enter_course"], a[href*="stu_"], a[href*="logout"], a[href*="Manual"] {
                    color: ${isDark ? '#60a5fa' : '#2563eb'} !important;
                    font-weight: 600 !important;
                }
                td, th { border-color: ${isDark ? '#334155' : '#cbd5e1'} !important; }
                select, input[type="text"] {
                    height: 34px !important;
                    border-radius: 9px !important;
                    border: 1px solid ${isDark ? '#475569' : '#cbd5e1'} !important;
                    background: ${isDark ? '#0f172a' : '#f8fafc'} !important;
                    color: ${isDark ? '#f8fafc' : '#0f172a'} !important;
                    padding: 0 10px !important;
                }
                input[type="submit"], input[type="button"], button:not(#nqu-sub-theme-btn) {
                    height: 34px !important;
                    border-radius: 9px !important;
                    border: none !important;
                    background: #2563eb !important;
                    color: #ffffff !important;
                    padding: 0 14px !important;
                    font-weight: 700 !important;
                    cursor: pointer !important;
                }
            `;

            enforceCourseBlockContrast();
        };

        applySubTheme(theme);

        const topBar = document.createElement('div');
        topBar.id = 'nqu-sub-topbar';
        const renderTopBarContent = (curTheme) => {
            const isDark = curTheme === 'dark';
            topBar.innerHTML = `
                <div class="nqu-sub-guide-text">
                    <span class="nqu-sub-badge">${isDark ? '🌙 深色檢視中' : '☀️ 高對比淺色中'}</span>
                    <span>${isDark
                        ? '本頁為多色課程架構圖，已自動強化色塊文字對比；若仍偏好原版亮色背景，可一鍵切換為<strong>高對比淺色模式</strong>。'
                        : '目前為原始高對比淺色圖表模式，所有科目色塊與文字皆以原色呈現；若在夜間瀏覽可切回深色。'}</span>
                </div>
                <div>
                    <button type="button" id="nqu-sub-theme-btn">
                        ${isDark ? '☀️ 切換為高對比淺色' : '🌙 切換為深色模式'}
                    </button>
                </div>
            `;
            topBar.querySelector('#nqu-sub-theme-btn').addEventListener('click', () => {
                const next = curTheme === 'dark' ? 'light' : 'dark';
                chrome.storage.local.set({ theme: next });
                applySubTheme(next);
                renderTopBarContent(next);
            });
        };

        renderTopBarContent(theme);
        document.body.prepend(topBar);

        // 監聽動態載入的課程方塊（例如切換不同系所/學年時），即時鎖定高對比深色文字
        const mapObserver = new MutationObserver(() => {
            enforceCourseBlockContrast();
        });
        mapObserver.observe(document.body, { childList: true, subtree: true });
    }

    // ==========================================
    // 模組 0-G-1：校務系統內層 Frame 資料自動採集器（課表、學分、成績快取）
    // ==========================================
    function harvestInnerFrameData() {
        setTimeout(() => {
            try {
                const bodyText = (document.body?.innerText || '').trim();
                if (!bodyText || bodyText.length < 30) return;

                // 偵測是否為課表頁面（包含星期一~星期五與節次）
                if (bodyText.includes('星期一') && bodyText.includes('星期五') && (bodyText.includes('第1節') || bodyText.includes('第2節') || bodyText.includes('0810') || bodyText.includes('0910'))) {
                    const cleanLines = bodyText.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 220);
                    chrome.storage.local.set({
                        nqu_cached_schedule: {
                            updatedAt: new Date().toLocaleString('zh-TW'),
                            lines: cleanLines
                        }
                    });
                }

                // 偵測是否為成績查詢頁面（包含學期成績或歷年成績）
                if ((bodyText.includes('學期成績') || bodyText.includes('歷年成績') || bodyText.includes('實得學分')) && bodyText.includes('學分')) {
                    const cleanLines = bodyText.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 260);
                    chrome.storage.local.set({
                        nqu_cached_grades: {
                            updatedAt: new Date().toLocaleString('zh-TW'),
                            lines: cleanLines
                        }
                    });
                }
            } catch (e) {}
        }, 800);
    }

    // ==========================================
    // 模組 0-G-2：實驗性頁面輔助工具（低調反白收合模式，避免干擾主介面）
    // ==========================================
    function initNquLabsHelper(initialTheme) {
        if (document.getElementById('nqu-labs-fab')) return;

        const style = document.createElement('style');
        style.id = 'nqu-labs-helper-css';
        style.textContent = `
            #nqu-labs-fab {
                position: fixed;
                bottom: 16px;
                right: 16px;
                z-index: 2147483640;
                height: 30px;
                padding: 0 11px;
                border-radius: 999px;
                border: 1px solid rgba(148, 163, 184, 0.35);
                background: rgba(255, 255, 255, 0.72);
                backdrop-filter: blur(10px);
                -webkit-backdrop-filter: blur(10px);
                color: #64748b;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                opacity: 0.52;
                filter: grayscale(100%);
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
                transition: opacity 0.18s, filter 0.18s, border-color 0.18s, color 0.18s;
            }
            body[data-theme="dark"] #nqu-labs-fab,
            html[data-nqu-theme="dark"] #nqu-labs-fab {
                background: rgba(30, 41, 59, 0.68);
                border-color: rgba(148, 163, 184, 0.24);
                color: #94a3b8;
            }
            #nqu-labs-fab:hover {
                opacity: 0.92;
                filter: grayscale(30%);
                border-color: rgba(148, 163, 184, 0.65);
            }
            #nqu-labs-fab .labs-beta-tag {
                font-size: 9px;
                padding: 1px 5px;
                border-radius: 4px;
                background: rgba(148, 163, 184, 0.2);
                color: inherit;
                letter-spacing: 0.02em;
            }
            #nqu-labs-drawer {
                --labs-bg: rgba(255, 255, 255, 0.86);
                --labs-surface: rgba(248, 250, 252, 0.78);
                --labs-border: rgba(148, 163, 184, 0.32);
                --labs-text: #0f172a;
                --labs-muted: #64748b;
                --labs-primary: #475569;
                --labs-primary-soft: rgba(100, 116, 139, 0.12);
                position: fixed;
                bottom: 16px;
                right: 16px;
                width: 350px;
                height: 420px;
                max-width: calc(100vw - 32px);
                max-height: calc(100vh - 96px);
                z-index: 2147483645;
                background: var(--labs-bg);
                backdrop-filter: blur(22px) saturate(130%);
                -webkit-backdrop-filter: blur(22px) saturate(130%);
                border: 1px solid var(--labs-border);
                border-radius: 18px;
                box-shadow: 0 16px 40px rgba(0, 0, 0, 0.22);
                display: flex;
                flex-direction: column;
                overflow: hidden;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans TC", sans-serif;
                color: var(--labs-text);
                transform: translateY(14px) scale(0.96);
                opacity: 0;
                pointer-events: none;
                transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s;
            }
            #nqu-labs-drawer.open {
                transform: translateY(0) scale(1);
                opacity: 1;
                pointer-events: auto;
            }
            #nqu-labs-drawer[data-theme="dark"] {
                --labs-bg: rgba(15, 23, 42, 0.84);
                --labs-surface: rgba(30, 41, 59, 0.74);
                --labs-border: rgba(148, 163, 184, 0.24);
                --labs-text: #f8fafc;
                --labs-muted: #94a3b8;
                --labs-primary: #94a3b8;
                --labs-primary-soft: rgba(148, 163, 184, 0.16);
            }
            .labs-header {
                padding: 12px 16px;
                border-bottom: 1px solid var(--labs-border);
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
            }
            .labs-title-wrap { display: flex; align-items: center; gap: 7px; }
            .labs-badge {
                background: var(--labs-primary-soft);
                border: 1px solid var(--labs-border);
                color: var(--labs-muted); font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 6px;
            }
            .labs-title { font-size: 13px; font-weight: 700; margin: 0; color: var(--labs-text); }
            .labs-icon-btn {
                height: 28px; padding: 0 9px; border-radius: 7px;
                border: 1px solid var(--labs-border); background: var(--labs-surface);
                color: var(--labs-muted); font-size: 11px; font-weight: 600; cursor: pointer;
            }
            .labs-icon-btn:hover { border-color: var(--labs-text); color: var(--labs-text); }
            .labs-settings-panel {
                padding: 12px 16px;
                background: var(--labs-surface);
                border-bottom: 1px solid var(--labs-border);
                font-size: 12px;
                display: none;
                flex-direction: column;
                gap: 8px;
            }
            .labs-settings-panel.show { display: flex; }
            .labs-key-row { display: flex; gap: 6px; }
            .labs-key-input {
                flex: 1; height: 32px; padding: 0 10px; border-radius: 8px;
                border: 1px solid var(--labs-border); background: var(--labs-bg);
                color: var(--labs-text); font-size: 12px; outline: none;
            }
            .labs-context-bar {
                padding: 7px 16px;
                background: var(--labs-primary-soft);
                border-bottom: 1px solid var(--labs-border);
                font-size: 11px;
                font-weight: 600;
                color: var(--labs-muted);
                display: flex;
                align-items: center;
                justify-content: space-between;
            }
            .labs-prompts {
                padding: 9px 16px;
                border-bottom: 1px solid var(--labs-border);
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
            }
            .labs-chip {
                padding: 4px 10px;
                border-radius: 999px;
                border: 1px solid var(--labs-border);
                background: var(--labs-surface);
                color: var(--labs-text);
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.14s;
            }
            .labs-chip:hover {
                border-color: var(--labs-text);
                background: var(--labs-primary-soft);
            }
            .labs-messages {
                flex: 1;
                overflow-y: auto;
                padding: 14px 16px;
                display: flex;
                flex-direction: column;
                gap: 10px;
                font-size: 12.5px;
                line-height: 1.55;
            }
            .labs-msg {
                padding: 10px 12px;
                border-radius: 12px;
                max-width: 94%;
                word-break: break-word;
                white-space: pre-wrap;
            }
            .labs-msg.user {
                align-self: flex-end;
                background: #334155;
                color: #ffffff;
                border-bottom-right-radius: 4px;
            }
            .labs-msg.bot {
                align-self: flex-start;
                background: var(--labs-surface);
                border: 1px solid var(--labs-border);
                color: var(--labs-text);
                border-bottom-left-radius: 4px;
            }
            .labs-msg-actions {
                margin-top: 8px;
                padding-top: 8px;
                border-top: 1px dashed var(--labs-border);
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
            }
            .labs-action-pill {
                height: 26px;
                padding: 0 10px;
                border-radius: 7px;
                border: 1px solid var(--labs-border);
                background: var(--labs-primary-soft);
                color: var(--labs-text);
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
            }
            .labs-action-pill:hover {
                background: #334155;
                color: #ffffff;
            }
            .labs-footer {
                padding: 10px 12px;
                border-top: 1px solid var(--labs-border);
                display: flex;
                gap: 6px;
                background: var(--labs-bg);
            }
            .labs-input {
                flex: 1;
                height: 34px;
                padding: 0 10px;
                border-radius: 9px;
                border: 1px solid var(--labs-border);
                background: var(--labs-surface);
                color: var(--labs-text);
                font-size: 12px;
                outline: none;
            }
            .labs-input:focus { border-color: var(--labs-text); }
            .labs-send {
                height: 34px;
                padding: 0 13px;
                border-radius: 9px;
                border: 1px solid var(--labs-border);
                background: #334155;
                color: #ffffff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
            }
            .labs-send:disabled { opacity: 0.5; cursor: not-allowed; }
        `;
        document.head.appendChild(style);

        const fab = document.createElement('button');
        fab.type = 'button';
        fab.id = 'nqu-labs-fab';
        fab.title = '實驗性頁面輔助工具（點擊展開）';
        fab.innerHTML = `<span>頁面助手</span><span class="labs-beta-tag">Beta</span>`;

        const drawer = document.createElement('aside');
        drawer.id = 'nqu-labs-drawer';
        drawer.setAttribute('data-theme', initialTheme || 'dark');

        const detectPageContext = () => {
            const host = window.location.hostname;
            const path = window.location.pathname.toLowerCase();
            if (host.includes('ecampus.nqu.edu.tw')) {
                if (path.includes('enter_course_index')) {
                    return {
                        type: 'ec_lobby',
                        label: 'eCampus 修課大廳',
                        chips: [
                            { id: 'scan_all_workloads', text: '掃描各科公告與作業' },
                            { id: 'compare_with_schedule', text: '比對已快取課表' }
                        ]
                    };
                }
                if (path.includes('coursemap') || path.includes('viewmap')) {
                    return {
                        type: 'ec_map',
                        label: '課程地圖架構圖',
                        chips: [
                            { id: 'audit_graduation', text: '整理必選修門檻' },
                            { id: 'summarize_page', text: '提取本頁文字重點' }
                        ]
                    };
                }
                if (document.getElementById('ctl00_lbCurrentCourseName')) {
                    const cName = document.getElementById('ctl00_lbCurrentCourseName').innerText.trim();
                    return {
                        type: 'ec_room',
                        label: `課程教室：${cName}`,
                        chips: [
                            { id: 'extract_deadlines', text: '萃取日期與時間資訊' },
                            { id: 'homework_helper', text: '整理本頁事項清單' }
                        ]
                    };
                }
                return {
                    type: 'ec_general',
                    label: 'eCampus 數位學習平台',
                    chips: [
                        { id: 'summarize_page', text: '整理本頁文字重點' }
                    ]
                };
            }
            return {
                type: 'kmkuas',
                label: '校務行政系統',
                chips: [
                    { id: 'analyze_free_slots', text: '檢視本週空堂概覽' },
                    { id: 'analyze_grades', text: '統計已載入成績' },
                    { id: 'quick_nav_help', text: '常用功能捷徑' }
                ]
            };
        };

        const ctx = detectPageContext();

        drawer.innerHTML = `
            <div class="labs-header">
                <div class="labs-title-wrap">
                    <span class="labs-badge">Labs · Beta</span>
                    <h2 class="labs-title">實驗性頁面輔助工具</h2>
                </div>
                <div style="display:flex; gap:5px;">
                    <button type="button" class="labs-icon-btn" id="labs-btn-settings" title="設定進階 API 金鑰">進階設定</button>
                    <button type="button" class="labs-icon-btn" id="labs-btn-close" title="收合">－</button>
                </div>
            </div>
            <div class="labs-settings-panel" id="labs-settings-panel">
                <div style="font-weight:700;">🔑 進階語言模型設定（選填）</div>
                <div style="color:var(--labs-muted); line-height:1.4;">
                    預設以本機規則解析頁面文字（支援課表、成績摘要與匯出 .ics）；若需使用自然語言摘要，可於下方填入個人 Google Gemini API Key。
                </div>
                <div class="labs-key-row">
                    <input type="password" class="labs-key-input" id="labs-gemini-key" placeholder="貼上 Gemini API Key (AIza...)">
                    <button type="button" class="labs-icon-btn" id="labs-save-key" style="background:#334155; color:#fff; border:none;">儲存</button>
                </div>
                <div id="labs-key-status" style="font-size:11px; color:#10b981;"></div>
            </div>
            <div class="labs-context-bar">
                <span>目前頁面：${escapeHtml(ctx.label)}</span>
                <span id="labs-engine-badge">本機規則模式</span>
            </div>
            <div class="labs-prompts" id="labs-prompts-box">
                ${ctx.chips.map(c => `<button type="button" class="labs-chip" data-action="${c.id}">${escapeHtml(c.text)}</button>`).join('')}
            </div>
            <div class="labs-messages" id="labs-messages">
                <div class="labs-msg bot">此模組為實驗性輔助功能（Beta），可用來快速掃描本頁日期、統計已載入的成績明細或執行常用功能跳轉。</div>
            </div>
            <form class="labs-footer" id="labs-chat-form">
                <input type="text" class="labs-input" id="labs-user-input" placeholder="輸入關鍵字或功能名稱...">
                <button type="submit" class="labs-send" id="labs-send-btn">執行</button>
            </form>
        `;

        document.body.appendChild(fab);
        document.body.appendChild(drawer);

        const msgBox = drawer.querySelector('#labs-messages');
        const inputEl = drawer.querySelector('#labs-user-input');
        const sendBtn = drawer.querySelector('#labs-send-btn');
        const settingsPanel = drawer.querySelector('#labs-settings-panel');
        const keyInput = drawer.querySelector('#labs-gemini-key');
        const keyStatus = drawer.querySelector('#labs-key-status');
        const engineBadge = drawer.querySelector('#labs-engine-badge');

        let savedGeminiKey = '';
        chrome.storage.local.get(['geminiApiKey', 'theme'], (res) => {
            if (res.geminiApiKey) {
                savedGeminiKey = res.geminiApiKey;
                keyInput.value = res.geminiApiKey;
                engineBadge.textContent = '進階 API 模式';
                keyStatus.textContent = '已載入本機儲存的 API Key';
            }
            if (res.theme) {
                drawer.setAttribute('data-theme', res.theme);
            }
        });

        const themeSyncObserver = new MutationObserver(() => {
            const pageTheme = document.body.getAttribute('data-theme') || document.documentElement.getAttribute('data-nqu-theme');
            if (pageTheme) drawer.setAttribute('data-theme', pageTheme);
        });
        themeSyncObserver.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
        themeSyncObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-nqu-theme'] });

        const toggleDrawer = (forceOpen) => {
            const willOpen = typeof forceOpen === 'boolean' ? forceOpen : !drawer.classList.contains('open');
            drawer.classList.toggle('open', willOpen);
            fab.style.display = willOpen ? 'none' : 'inline-flex';
            if (willOpen) setTimeout(() => inputEl.focus(), 120);
        };

        fab.addEventListener('click', () => toggleDrawer());
        drawer.querySelector('#labs-btn-close').addEventListener('click', () => toggleDrawer(false));
        drawer.querySelector('#labs-btn-settings').addEventListener('click', () => {
            settingsPanel.classList.toggle('show');
        });

        drawer.querySelector('#labs-save-key').addEventListener('click', () => {
            const val = keyInput.value.trim();
            savedGeminiKey = val;
            chrome.storage.local.set({ geminiApiKey: val });
            if (val) {
                engineBadge.textContent = '進階 API 模式';
                keyStatus.textContent = 'API Key 已安全儲存於本機';
            } else {
                engineBadge.textContent = '本機規則模式';
                keyStatus.textContent = '已清除金鑰，切回本機規則模式';
            }
        });

        document.addEventListener('keydown', (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                toggleDrawer();
            } else if (e.key === 'Escape' && drawer.classList.contains('open')) {
                toggleDrawer(false);
            }
        });

        // 輔助工具：匯出標準 .ics 行事曆檔案
        const downloadIcsEvents = (events) => {
            if (!events || events.length === 0) return;
            const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
            const lines = [
                'BEGIN:VCALENDAR',
                'VERSION:2.0',
                'PRODID:-//NQU E-Campus NEXT//Academic Deadlines//ZH'
            ];
            events.forEach((ev, i) => {
                lines.push(
                    'BEGIN:VEVENT',
                    `UID:nqu-ecampus-next-${Date.now()}-${i}@nqu.edu.tw`,
                    `DTSTAMP:${nowStamp}`,
                    `DTSTART;VALUE=DATE:${ev.dateStr}`,
                    `DTEND;VALUE=DATE:${ev.dateStr}`,
                    `SUMMARY:${ev.title}`,
                    `DESCRIPTION:${ev.desc.replace(/\n/g, '\\n')}`,
                    'END:VEVENT'
                );
            });
            lines.push('END:VCALENDAR');
            const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `NQU_課程考試與作業提醒_${new Date().toISOString().slice(0, 10)}.ics`;
            a.click();
            URL.revokeObjectURL(url);
        };

        // 輔助工具：在校務系統自動點擊左側選單代碼並開啟對應功能
        const triggerKmuasFunction = (codeId) => {
            const targetBtn = document.querySelector(`[data-code="${codeId}"], a[href*="${codeId}"], td[onclick*="${codeId}"]`);
            if (targetBtn) {
                targetBtn.click();
                return true;
            }
            // 若在 frameset 外層，嘗試從左側選單 iframe 觸發
            const frames = Array.from(document.querySelectorAll('frame, iframe'));
            for (const f of frames) {
                try {
                    const doc = f.contentDocument;
                    if (!doc) continue;
                    const el = doc.querySelector(`[id*="${codeId}"], [onclick*="${codeId}"], a[href*="${codeId}"]`);
                    if (el) {
                        el.click();
                        return true;
                    }
                } catch (e) {}
            }
            return false;
        };

        const appendMsg = (role, text, extraActions = []) => {
            const div = document.createElement('div');
            div.className = `labs-msg ${role}`;
            const textNode = document.createElement('div');
            textNode.textContent = text;
            div.appendChild(textNode);

            if (extraActions.length > 0) {
                const actBar = document.createElement('div');
                actBar.className = 'labs-msg-actions';
                extraActions.forEach(act => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'labs-action-pill';
                    b.textContent = act.label;
                    b.addEventListener('click', act.onClick);
                    actBar.appendChild(b);
                });
                div.appendChild(actBar);
            }

            msgBox.appendChild(div);
            msgBox.scrollTop = msgBox.scrollHeight;
            return { div, textNode };
        };

        // 抓取當前頁面（含同源內層 frame）的完整乾淨文字
        const extractDeepCleanText = () => {
            let combined = '';
            const clone = document.body.cloneNode(true);
            clone.querySelectorAll('#nqu-labs-drawer, #nqu-labs-fab, #nqu-sub-topbar, script, style, select, input[type="hidden"]').forEach(el => el.remove());
            combined += (clone.innerText || '');

            // 穿透讀取校務系統同源 frame 內的實際內容（如課表、成績表）
            document.querySelectorAll('frame, iframe').forEach(f => {
                try {
                    const fDoc = f.contentDocument;
                    if (fDoc && fDoc.body) {
                        const fClone = fDoc.body.cloneNode(true);
                        fClone.querySelectorAll('script, style').forEach(el => el.remove());
                        const fText = (fClone.innerText || '').trim();
                        if (fText.length > 20) combined += '\n' + fText;
                    }
                } catch (e) {}
            });

            return combined
                .split('\n')
                .map(line => line.trim())
                .filter(line => line.length > 0)
                .join('\n')
                .slice(0, 14000);
        };

        const askGeminiApi = async (promptText, contextText) => {
            const fullPrompt = `你是國立金門大學（NQU）的教務與學習輔助工具。請根據以下真實校務/課程資料，用繁體中文條理分明、直接給出可執行結論。\n\n【當前頁面：${ctx.label}】\n${contextText}\n\n【學生需求】\n${promptText}`;
            const candidateModels = ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-2.0-flash'];
            let lastStatus = '';
            for (const mName of candidateModels) {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=${encodeURIComponent(savedGeminiKey)}`;
                const resp = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: fullPrompt }] }]
                    })
                });
                if (resp.ok) {
                    const data = await resp.json();
                    return data?.candidates?.[0]?.content?.parts?.[0]?.text || '無法取得模型回應，請稍後再試。';
                }
                lastStatus = resp.status;
                if (resp.status !== 404) break;
            }
            throw new Error(`API 回應錯誤 (${lastStatus})，請確認 API Key 是否正確。`);
        };

        // 實戰功能 1：平行掃描所有修課的「最新公告」＋「作業列表」，萃取出日期並支援匯出 .ics
        const scanAllWorkloads = async () => {
            const courseSpans = Array.from(document.querySelectorAll('span[id$="_lbCourseName"]'));
            if (courseSpans.length === 0) {
                return { text: '請在 eCampus「當學期課程」大廳執行全課程掃描。', actions: [] };
            }
            const tasks = courseSpans.map(sp => {
                const prefix = sp.id.replace('_lbCourseName', '');
                const name = sp.innerText.trim();
                const btn = document.getElementById(`${prefix}_btnEnterCourse`);
                const cid = btn?.getAttribute('courseid') || '';
                return { name, cid };
            }).filter(c => c.cid);

            const extractedEvents = [];
            const dateMatchRegex = /(20\d{2})[\/\-年](\d{1,2})[\/\-月](\d{1,2})/;

            const results = await Promise.all(tasks.map(async (c) => {
                const items = [];
                try {
                    // 1. 抓取最新公告
                    const resAnn = await fetch(`stu_announcement_online.aspx?CurrCourseId=${encodeURIComponent(c.cid)}&CurrRole=Student`, { credentials: 'include' });
                    const docAnn = new DOMParser().parseFromString(await resAnn.text(), 'text/html');
                    const annArea = docAnn.querySelector('.result_page') || docAnn.body;
                    annArea.querySelectorAll('script, style').forEach(el => el.remove());
                    const annLines = (annArea.innerText || '').split('\n').map(l => l.trim())
                        .filter(l => l && !l.includes('尚無資料') && !l.includes('沒有資料') && !l.includes('您目前的位置'));
                    if (annLines.length > 0) {
                        items.push(`📢 公告：${annLines.slice(0, 5).join(' ｜ ')}`);
                        annLines.forEach(line => {
                            const dm = line.match(dateMatchRegex);
                            if (dm) {
                                const y = dm[1], m = dm[2].padStart(2, '0'), d = dm[3].padStart(2, '0');
                                extractedEvents.push({
                                    dateStr: `${y}${m}${d}`,
                                    title: `[NQU] ${c.name} - 課程提醒`,
                                    desc: annLines.slice(0, 5).join('\n')
                                });
                            }
                        });
                    }

                    // 2. 抓取作業列表
                    const resHw = await fetch(`stu_materials_homework_list.aspx?CurrCourseId=${encodeURIComponent(c.cid)}&CurrRole=Student`, { credentials: 'include' });
                    const docHw = new DOMParser().parseFromString(await resHw.text(), 'text/html');
                    const hwArea = docHw.querySelector('.result_page') || docHw.body;
                    hwArea.querySelectorAll('script, style').forEach(el => el.remove());
                    const hwLines = (hwArea.innerText || '').split('\n').map(l => l.trim())
                        .filter(l => l && !l.includes('尚無資料') && !l.includes('沒有資料') && !l.includes('您目前的位置'));
                    if (hwLines.length > 0) {
                        items.push(`📝 作業：${hwLines.slice(0, 6).join(' ｜ ')}`);
                        hwLines.forEach(line => {
                            const dm = line.match(dateMatchRegex);
                            if (dm) {
                                const y = dm[1], m = dm[2].padStart(2, '0'), d = dm[3].padStart(2, '0');
                                extractedEvents.push({
                                    dateStr: `${y}${m}${d}`,
                                    title: `[NQU作業] ${c.name}`,
                                    desc: hwLines.slice(0, 6).join('\n')
                                });
                            }
                        });
                    }
                } catch (e) {}
                return { name: c.name, items };
            }));

            const active = results.filter(r => r.items.length > 0);
            if (active.length === 0) {
                return { text: `已掃描 ${tasks.length} 門課程的公告區與作業區，目前皆無待辦項目。`, actions: [] };
            }

            const rawReport = active.map(a => `📘 ${a.name}\n${a.items.join('\n')}`).join('\n\n');
            let finalSummary = `已掃描 ${tasks.length} 門課的公告與作業區（共 ${active.length} 門有動態）：\n\n${rawReport}`;

            if (savedGeminiKey) {
                finalSummary = await askGeminiApi('請把以上各科的公告與作業整理成「按日期急迫度排序的行動清單」，標出考試時間、地點、攜帶物品與作業截止日。', rawReport);
            }

            const actions = [
                {
                    label: '📋 複製整份清單',
                    onClick: () => {
                        navigator.clipboard.writeText(finalSummary);
                        alert('已複製到剪貼簿');
                    }
                }
            ];
            if (extractedEvents.length > 0) {
                actions.unshift({
                    label: `📅 匯出行事曆 (${extractedEvents.length} 筆日期)`,
                    onClick: () => downloadIcsEvents(extractedEvents)
                });
            }

            return { text: finalSummary, actions };
        };

        // 執行指令分派
        const handleQuery = async (actionId, customPrompt) => {
            sendBtn.disabled = true;
            const userLabel = customPrompt || ctx.chips.find(c => c.id === actionId)?.text || '執行分析';
            appendMsg('user', userLabel);
            const thinking = appendMsg('bot', '正在讀取頁面資料...');

            try {
                // A. eCampus 跨課程掃描公告與作業
                if (actionId === 'scan_all_workloads') {
                    const res = await scanAllWorkloads();
                    thinking.div.remove();
                    appendMsg('bot', res.text, res.actions);
                    return;
                }

                // B. 交叉比對本機快取的課表與當前修課
                if (actionId === 'compare_with_schedule') {
                    const store = await chrome.storage.local.get(['nqu_cached_schedule']);
                    const sched = store.nqu_cached_schedule;
                    if (!sched) {
                        thinking.textNode.textContent = '尚未快取到校務系統課表。\n\n請先開啟校務系統的「我的課表（AG222）」畫面一次，系統會自動快取每週上課時段。';
                        return;
                    }
                    const res = await scanAllWorkloads();
                    thinking.div.remove();
                    appendMsg('bot', `已載入課表快取（更新於 ${sched.updatedAt}），並完成本學期課程動態掃描：\n\n${res.text}`, res.actions);
                    return;
                }

                // C. 校務系統空堂分析
                if (actionId === 'analyze_free_slots') {
                    const pageText = extractDeepCleanText();
                    const store = await chrome.storage.local.get(['nqu_cached_schedule']);
                    const sourceText = pageText.includes('星期一') ? pageText : (store.nqu_cached_schedule?.lines.join('\n') || pageText);
                    if (savedGeminiKey) {
                        const ans = await askGeminiApi('請根據這份課表，幫我列出「週一到週日每天的空堂時段」、哪幾天最輕鬆、以及每週總上課時數分析。', sourceText);
                        thinking.textNode.textContent = ans;
                    } else {
                        const days = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'];
                        const summary = days.map(d => {
                            const hasCourse = sourceText.includes(d) && !sourceText.includes(`${d}\n無課`);
                            return `• ${d}：${hasCourse ? '有排課（可點擊上方時間軸查看空檔）' : '全天無課'}`;
                        }).join('\n');
                        thinking.textNode.textContent = `本週空堂概覽：\n\n${summary}`;
                    }
                    return;
                }

                // D. 校務系統成績與學分統計
                if (actionId === 'analyze_grades') {
                    const pageText = extractDeepCleanText();
                    const store = await chrome.storage.local.get(['nqu_cached_grades']);
                    const gradeText = (pageText.includes('學分') && pageText.includes('成績')) ? pageText : (store.nqu_cached_grades?.lines.join('\n') || '');
                    if (!gradeText) {
                        thinking.div.remove();
                        appendMsg('bot', '目前畫面尚未載入成績表，可點擊下方按鈕前往查詢：', [
                            { label: '前往歷年成績 (AG102)', onClick: () => triggerKmuasFunction('AG102') },
                            { label: '前往學期成績 (AG008)', onClick: () => triggerKmuasFunction('AG008') }
                        ]);
                        return;
                    }
                    if (savedGeminiKey) {
                        const ans = await askGeminiApi('請幫我統計這份成績單的「總修習學分、實得學分、平均分數、最高分與最低分科目」，並給出修課建議。', gradeText);
                        thinking.textNode.textContent = ans;
                    } else {
                        const lines = gradeText.split('\n').filter(l => l.length > 1);
                        thinking.textNode.textContent = `成績資料摘要（已擷取 ${lines.length} 筆明細）：\n\n• ${lines.slice(0, 18).join('\n• ')}`;
                    }
                    return;
                }

                // E. 校務功能直達車
                if (actionId === 'quick_nav_help') {
                    thinking.div.remove();
                    appendMsg('bot', '點擊下方按鈕開啟校務系統對應功能：', [
                        { label: '我的課表 (AG222)', onClick: () => triggerKmuasFunction('AG222') },
                        { label: '歷年成績 (AG102)', onClick: () => triggerKmuasFunction('AG102') },
                        { label: '期中預警 (AG009)', onClick: () => triggerKmuasFunction('AG009') },
                        { label: '學生請假 (CK001)', onClick: () => triggerKmuasFunction('CK001') },
                        { label: '線上加退選 (0A001)', onClick: () => triggerKmuasFunction('0A001') }
                    ]);
                    return;
                }

                // F. 自然語言指令意圖判斷
                if (customPrompt) {
                    const navIntents = [
                        { kw: ['請假'], code: 'CK001', name: '學生請假作業 (CK001)' },
                        { kw: ['歷年成績', '總學分', '學分'], code: 'AG102', name: '歷年成績查詢 (AG102)' },
                        { kw: ['學期成績', '這學期成績'], code: 'AG008', name: '學期成績查詢 (AG008)' },
                        { kw: ['期中預警', '預警'], code: 'AG009', name: '學生期中預警查詢 (AG009)' },
                        { kw: ['課表', '空堂'], code: 'AG222', name: '我的課表 (AG222)' },
                        { kw: ['加選', '退選', '選課'], code: '0A001', name: '線上加退選作業 (0A001)' }
                    ];
                    const matchedNav = navIntents.find(it => it.kw.some(k => customPrompt.includes(k)) && (customPrompt.includes('開') || customPrompt.includes('去') || customPrompt.includes('跳') || customPrompt.includes('查')));
                    if (matchedNav && window.location.hostname.includes('select.nqu.edu.tw')) {
                        const ok = triggerKmuasFunction(matchedNav.code);
                        if (ok) {
                            thinking.textNode.textContent = `已開啟「${matchedNav.name}」`;
                            return;
                        }
                    }
                }

                // G. 通用頁面深度分析（支援進階語言模型與本機規則引擎）
                const pageText = extractDeepCleanText();
                if (savedGeminiKey) {
                    let prompt = customPrompt;
                    if (actionId === 'summarize_page') prompt = '請把目前頁面的核心資訊整理成清晰的條列式重點懶人包。';
                    if (actionId === 'extract_deadlines') prompt = '請從目前頁面中萃取出所有「日期、時間、地點、繳交截止日與考試規定」。';
                    if (actionId === 'homework_helper') prompt = '請根據目前頁面的作業題目、公告或課程大綱，幫我拆解成「具體執行步驟與繳交前檢查清單」。';
                    if (actionId === 'audit_graduation') prompt = '請整理這份課程地圖的最低應修學分、校院必修、通識與專業必選修科目清單。';
                    const reply = await askGeminiApi(prompt, pageText);
                    thinking.div.remove();
                    appendMsg('bot', reply, [
                        { label: '📋 複製內容', onClick: () => navigator.clipboard.writeText(reply) }
                    ]);
                    return;
                }

                const lines = pageText.split('\n').filter(l => l.length > 1);
                if (actionId === 'extract_deadlines' || actionId === 'homework_helper') {
                    const dateRegex = new RegExp('(\\d{2,4}[\\/\\-年]\\d{1,2}[\\/\\-月]\\d{1,2}日?|\\d{1,2}:\\d{2}|期中|期末|考試|作業|繳交|截止|地點|教室|講堂|學分)');
                    const matched = lines.filter(l => dateRegex.test(l));
                    thinking.textNode.textContent = matched.length > 0
                        ? `本頁偵測到的時間、地點與關鍵事項：\n\n• ${matched.slice(0, 18).join('\n• ')}`
                        : '目前頁面未偵測到明確的日期或作業說明文字。';
                } else if (customPrompt) {
                    const kwList = customPrompt.replace(/[？?！!。，,]/g, ' ').split(/\s+/).filter(k => k.length >= 2);
                    const hits = lines.filter(l => kwList.some(k => l.toLowerCase().includes(k.toLowerCase())));
                    thinking.textNode.textContent = hits.length > 0
                        ? `在本頁找到以下相關資訊：\n\n• ${hits.slice(0, 15).join('\n• ')}`
                        : `本頁前 10 行摘要：\n\n• ${lines.slice(0, 10).join('\n• ')}`;
                } else {
                    thinking.textNode.textContent = `【${ctx.label}】重點摘要：\n\n• ${lines.slice(0, 16).join('\n• ')}`;
                }
            } catch (err) {
                thinking.textNode.textContent = `執行時發生錯誤：${err.message}`;
            } finally {
                sendBtn.disabled = false;
                msgBox.scrollTop = msgBox.scrollHeight;
            }
        };

        drawer.querySelectorAll('.labs-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                handleQuery(chip.getAttribute('data-action'), '');
            });
        });

        drawer.querySelector('#labs-chat-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const q = inputEl.value.trim();
            if (!q) return;
            inputEl.value = '';
            handleQuery('custom', q);
        });
    }

// ==========================================

// 模組 0-H：永久 DOM 監聽課表轉換器與查詢頁深色高對比修復
(function setupPermanentPageEnhancer() {
    if (!window.location.hostname.includes('select.nqu.edu.tw')) return;

    const checkAndTransform = () => {
        if (!document.body || document.body.tagName === 'FRAMESET') return;
        if (document.getElementById('nqu-cn-root')) return;

        // 統一判斷深色模式（預設或外層為 dark 時強制套用深色高對比）
        const isDark = document.body.getAttribute('data-theme') !== 'light' &&
                       document.documentElement.getAttribute('data-nqu-theme') !== 'light';

        const clone = document.body.cloneNode(true);
        clone.querySelectorAll('#nqu-labs-drawer, #nqu-labs-fab').forEach(e => e.remove());
        const txt = clone.innerText || '';
        const tables = document.querySelectorAll('table');

        // A. 偵測到「選課清單＋學期課表」雙表格：立即轉換為單日時間軸卡片
        if (tables.length >= 2 && txt.includes('選課代碼') && (txt.includes('選課清單') || txt.includes('學期課表'))) {
            document.getElementById('nqu-filter-style')?.remove();
            if (typeof renderSchedulePage === 'function') {
                try {
                    renderSchedulePage(isDark ? 'dark' : 'light');
                } catch (e) {
                    console.error('[NQU Schedule Render Error]', e);
                }
            }
            return;
        }

        // B. 修正「學期成績查詢 / 歷年成績查詢」等單一選擇表單頁的白底淺字問題
        if (!document.getElementById('nqu-query-contrast-fix') && document.querySelector('select') && tables.length <= 2) {
            const st = document.createElement('style');
            st.id = 'nqu-query-contrast-fix';
            st.textContent = `
                html, body {
                    background: #0f172a !important;
                    color: #f8fafc !important;
                }
                body, table, td, th, span, div, label, font, b, strong, p {
                    color: #f8fafc !important;
                }
                select {
                    background: #1e293b !important;
                    color: #f8fafc !important;
                    border: 1px solid #475569 !important;
                    border-radius: 10px !important;
                    padding: 8px 12px !important;
                    font-size: 14px !important;
                }
                input[type="submit"], input[type="button"], button {
                    background: #2563eb !important;
                    color: #ffffff !important;
                    border: none !important;
                    border-radius: 10px !important;
                    padding: 8px 18px !important;
                    font-weight: 700 !important;
                    cursor: pointer !important;
                }
            `;
            document.head.appendChild(st);
        }
    };

    checkAndTransform();
    const obs = new MutationObserver(() => checkAndTransform());
    if (document.body) {
        obs.observe(document.body, { childList: true, subtree: true });
    } else {
        window.addEventListener('DOMContentLoaded', () => {
            checkAndTransform();
            if (document.body) obs.observe(document.body, { childList: true, subtree: true });
        });
    }
})();



// 模組 0-I：登入成功進入 perchk.jsp 後，隱藏當前與外層同源框架中殘留的登入表單區塊
(function hideStaleLoginCrossFrame() {
    if (!window.location.href.includes('perchk.jsp')) return;

    const hideInDoc = (doc) => {
        if (!doc) return;
        const spansys = doc.getElementById('spansys');
        if (spansys) spansys.style.setProperty('display', 'none', 'important');

        doc.querySelectorAll('form, table, div, iframe, frame').forEach(el => {
            if (el.id === 'nqu-cn-root' || (el.closest && el.closest('#nqu-cn-root'))) return;
            const src = (el.getAttribute('src') || '').toLowerCase();
            if (
                ((el.tagName === 'IFRAME' || el.tagName === 'FRAME') && (src.includes('index_main') || src.includes('login'))) ||
                (el.querySelector && el.querySelector('input[name="uid"], input[name="etxt_code"], img[src*="validateCode"]'))
            ) {
                el.style.setProperty('display', 'none', 'important');
            }
        });
    };

    const runCleanup = () => {
        hideInDoc(document);
        try { if (window.parent && window.parent !== window) hideInDoc(window.parent.document); } catch (e) {}
        try { if (window.top && window.top !== window) hideInDoc(window.top.document); } catch (e) {}
    };

    runCleanup();
    setTimeout(runCleanup, 150);
    setTimeout(runCleanup, 500);
    setTimeout(runCleanup, 1200);
})();

})();