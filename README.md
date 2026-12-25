# 金門大學校務系統 NQU E-Campus NEXT（`nqu-campus-next`）

專為**國立金門大學（NQU）**同學打造的輕量化校務行動入口與介面增強專案——不只是校務行政系統（`select.nqu.edu.tw`），連數位教學平臺（`ecampus.nqu.edu.tw`）也一併最佳化完成。

> **品牌口號**：**「選課查分都靠 LINE，滑開成績馬上來」**
>
> **核心理念**：**「有好的使用體驗，不必犧牲自己的個資。」**

- **官方介紹與快速入口**：https://tlcstudio10101001-wq.github.io/nqu-campus-next/
- **行動端入口預覽（Beta）**：https://tlcstudio10101001-wq.github.io/nqu-campus-next/liff.html

<p align="left">
  <img src="./assets/logo-dark.svg" alt="NQU E-Campus NEXT 金大校務NEXT Logo" height="150" />
  &nbsp;&nbsp;
  <img src="./assets/icon.svg" alt="NQU E-Campus NEXT App Icon" height="150" />
</p>

## 創設初衷與資安原則

這是一個**純公益發起、永久免費・零隱藏收費**的開源專案，單純希望能拋磚引玉，讓金門大學的校務與教學系統有更友善、現代化的手機使用體驗。

- **有好的使用體驗，不必犧牲自己的個資**：絕不儲存任何學號、密碼與成績資料。
- **走官方驗證流程**：登入驗證皆直接走學校官方流程（行動端預留 Cloudflare Workers 反向代理轉發，不留存憑證）。
- **100% 開源透明**：完整原始碼公開於本倉庫，歡迎所有同學與開發者檢視。
- **不誤導使用者**：明確區分本專案介面與學校原版網站，首頁與行動頁皆貼心保留官方原版直達傳送門。

## 雙平臺產品架構

### 1. 手機首選：LINE LIFF 行動入口（主力發展・Beta 搶先試用）
讓絕大多數同學零門檻、免安裝額外 App，打開平常就在滑的 LINE 就能查成績、看課表與前往 eCampus。

- **實用優先的三段式流程（`liff.html`）**：
  1. **行動登入頁**：開啟即呈現乾淨務實的登入介面（學號／密碼／驗證碼），底部精簡整合「原版校務系統（含課表）」與「原版 eCampus」兩張原版直達卡；程式碼預留 `LIFF_ID` 與 `WORKER_API_BASE` 設定常數，一般瀏覽器亦自動相容。
  2. **登入後主畫面**：直接聚焦「成績查詢」、「本週課表」與「eCampus」三大實用分頁，成績明細採唯讀呈現、不干擾閱讀。
  3. **低調按需的成績分享卡**：僅在查完分數後於底部提供「做張成績卡 ✨」輕量引導，點擊才彈出本地 HTML5 Canvas 繪圖抽屜，產出簡約深石板灰高畫質 PNG（`1080×1350`）——**分數、學期與版面皆不可手動竄改**，僅開放選擇是否顯示名稱，全程純前端本地運算、不上傳任何成績。

### 2. 電腦補充：瀏覽器擴充功能（穩定維運模式）
為習慣用筆電或桌機的同學提供原站增強工具，支援 **Google Chrome、Microsoft Edge 與 Yandex Browser**：

- **雙系統深色護眼與介面美化**：直接為原生 `select.nqu.edu.tw` 與 `ecampus.nqu.edu.tw` 注入深石板灰高對比主題與現代化卡片排版。
- **驗證碼保護**：自動排除登入頁面干擾，確保後端驗證碼正常運作。
- **現代化課表與行事曆引擎**：支援單日時間軸與每週課表檢視，並提供 `.ics` 行事曆匯出。
- **實驗性頁面輔助工具（Labs · Beta）**：預設低調收合，提供本頁日期萃取、成績明細統計、常用功能跳轉，並支援使用者選填自訂 Gemini API Key（BYOK）。

## 品牌視覺規範（Brand Identity）

- **品牌全名**：`NQU E-Campus NEXT 金大校務NEXT`（首尾字母彩蛋：**N**qu **E**-Campus ne**XT**）
- **核心色票**：
  - **深石板灰底色**：`#151F2B` / `#202E40` / `#233245` 搭配象牙白文字（`#F8FAFC`）
  - **金門建築與海岸識別色**：閩南磚紅（`#DC3C1E`）、高粱砂岩金（`#D9A45C` / `#C89654`）、金門海岸藍（`#0077C8` / `#1E88E5`）與行動入口識別 **LINE 綠**（`#06C755`）
- **零系統字體依賴向量資產**：
  - `assets/logo-dark.svg`：三行置中橫幅深石板灰底版
  - `assets/logo-transparent.svg`：透明背景反白版（用於深色介面與成績分享卡浮水印）
  - `assets/icon.svg`：方形深石板灰 App Icon

## 專案檔案總覽

- **網站與行動入口（GitHub Pages）**
  - `index.html`：品牌首頁與 SEO 推廣頁（含 `WebSite`／`FAQPage` 結構化資料、首屏簡介裝飾卡、輕量資安信任條、手機／電腦雙平臺對照區、學校原版傳送門、手機查分懶人包、創設初衷、資安宣告與 FAQ）
  - `liff.html`：行動端 LINE LIFF 入口與純前端本地成績分享卡頁面
  - `robots.txt`、`sitemap.xml`、`googlef8ec7636ea079b7b.html`：搜尋引擎收錄與驗證檔案
- **瀏覽器擴充功能**
  - `manifest.json`、`content.js`、`login-theme.css`、`popup.html`、`popup.js`

## 分支管理規範

- `main`：穩定發佈版本（GitHub Pages 正式站點與已驗證 Release 原始碼）
- `dev`：日常功能開發與介面預覽測試分支
