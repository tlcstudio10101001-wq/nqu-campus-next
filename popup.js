document.addEventListener('DOMContentLoaded', () => {
  const enabledEl = document.getElementById('toggle-enabled');
  const themeEl = document.getElementById('select-theme');
  const uploadEl = document.getElementById('bg-upload');
  const clearEl = document.getElementById('bg-clear');
  const statusEl = document.getElementById('status');

  chrome.storage.local.get({ enabled: true, theme: 'light', customBg: '' }, (prefs) => {
    enabledEl.checked = prefs.enabled;
    themeEl.value = prefs.theme;
    if (prefs.customBg) statusEl.textContent = '✅ 已套用自訂背景照片';
  });

  const reloadTab = () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.url?.includes('nqu.edu.tw')) chrome.tabs.reload(tabs[0].id);
    });
  };

  enabledEl.addEventListener('change', () => {
    chrome.storage.local.set({ enabled: enabledEl.checked }, reloadTab);
  });

  themeEl.addEventListener('change', () => {
    chrome.storage.local.set({ theme: themeEl.value }, reloadTab);
  });

  uploadEl.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        // 自動壓縮至最大寬度 1600px，避免超過 storage 容量限制
        const canvas = document.createElement('canvas');
        const maxW = 1600;
        const scale = img.width > maxW ? maxW / img.width : 1;
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        chrome.storage.local.set({ customBg: dataUrl }, () => {
          statusEl.textContent = '✅ 背景已更新，正在重新整理...';
          reloadTab();
        });
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  clearEl.addEventListener('click', () => {
    chrome.storage.local.remove('customBg', () => {
      statusEl.textContent = '已恢復預設海岸暮光風景';
      reloadTab();
    });
  });
});