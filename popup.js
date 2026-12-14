const toggleEnabled = document.getElementById('toggle-enabled');
const selectTheme = document.getElementById('select-theme');
const bgUpload = document.getElementById('bg-upload');
const bgClear = document.getElementById('bg-clear');
const statusEl = document.getElementById('status');

function showStatus(msg) {
  statusEl.textContent = msg;
  setTimeout(() => { statusEl.textContent = ''; }, 2200);
}

chrome.storage.local.get({ enabled: true, theme: 'light' }, (prefs) => {
  toggleEnabled.checked = prefs.enabled;
  selectTheme.value = prefs.theme;
});

toggleEnabled.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: toggleEnabled.checked }, () => {
    showStatus('已儲存，請重新整理網頁套用');
  });
});

selectTheme.addEventListener('change', () => {
  chrome.storage.local.set({ theme: selectTheme.value }, () => {
    showStatus('已切換主題色，重新整理後生效');
  });
});

bgUpload.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 3.5 * 1024 * 1024) {
    statusEl.style.color = '#ef4444';
    statusEl.textContent = '圖片過大，請選擇小於 3.5MB 的照片';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    chrome.storage.local.set({ customBg: reader.result }, () => {
      statusEl.style.color = '#10b981';
      showStatus('自訂背景已更新！請重新整理頁面');
    });
  };
  reader.readAsDataURL(file);
});

bgClear.addEventListener('click', () => {
  chrome.storage.local.remove('customBg', () => {
    statusEl.style.color = '#10b981';
    showStatus('已恢復預設純 CSS 漸層背景');
  });
});