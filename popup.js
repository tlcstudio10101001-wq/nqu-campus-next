const btnOpenSidePanel = document.getElementById("btn-open-sidepanel");
const btnOpenTab = document.getElementById("btn-open-tab");
const toggleEnabled = document.getElementById("toggle-enabled");
const toggleAutoRedirect = document.getElementById("toggle-autoredirect");
const selectTheme = document.getElementById("select-theme");
const bgUpload = document.getElementById("bg-upload");
const bgClear = document.getElementById("bg-clear");
const statusEl = document.getElementById("status");

function showStatus(msg, isError) {
  statusEl.style.color = isError ? "#fca5a5" : "#4ade80";
  statusEl.textContent = msg;
  setTimeout(() => {
    statusEl.textContent = "";
  }, 2400);
}

function openExtensionTab() {
  const url = chrome.runtime.getURL("ext-app.html");
  chrome.tabs.create({ url });
  window.close();
}

if (btnOpenSidePanel) {
  btnOpenSidePanel.addEventListener("click", async () => {
    try {
      if (chrome.sidePanel && typeof chrome.sidePanel.open === "function") {
        const win = await chrome.windows.getCurrent();
        await chrome.sidePanel.open({ windowId: win.id });
        window.close();
        return;
      }
    } catch {
      /* 若當前瀏覽器不支援 Side Panel API（如部分行動瀏覽器），自動退回新分頁開啟 */
    }
    openExtensionTab();
  });
}

if (btnOpenTab) {
  btnOpenTab.addEventListener("click", openExtensionTab);
}

chrome.storage.local.get({ enabled: true, autoRedirectNext: true, theme: "dark" }, (prefs) => {
  toggleEnabled.checked = prefs.enabled;
  if (toggleAutoRedirect) toggleAutoRedirect.checked = Boolean(prefs.autoRedirectNext);
  selectTheme.value = prefs.theme;
});

toggleEnabled.addEventListener("change", () => {
  chrome.storage.local.set({ enabled: toggleEnabled.checked }, () => {
    showStatus("已儲存，重新整理學校網頁即可套用");
  });
});

if (toggleAutoRedirect) {
  toggleAutoRedirect.addEventListener("change", () => {
    chrome.storage.local.set({ autoRedirectNext: toggleAutoRedirect.checked }, () => {
      showStatus(
        toggleAutoRedirect.checked
          ? "已開啟：造訪 select.nqu.edu.tw 將自動進入 NEXT 工作台"
          : "已關閉：造訪原站將直接套用 Liquid Glass 美化"
      );
    });
  });
}

selectTheme.addEventListener("change", () => {
  chrome.storage.local.set({ theme: selectTheme.value }, () => {
    showStatus("已切換主題色，重新整理後生效");
  });
});

bgUpload.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 3.5 * 1024 * 1024) {
    showStatus("圖片過大，請選擇小於 3.5MB 的照片", true);
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    chrome.storage.local.set({ customBg: reader.result }, () => {
      showStatus("自訂背景已更新！請重新整理學校頁面");
    });
  };
  reader.readAsDataURL(file);
});

bgClear.addEventListener("click", () => {
  chrome.storage.local.remove("customBg", () => {
    showStatus("已恢復預設漸層背景");
  });
});
