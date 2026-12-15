# NQU E-Campus NEXT 金大校務NEXT (`nqu-campus-next`)

國立金門大學（NQU）傳統校務系統與 eCampus 數位學習平台的現代化介面改造與課表／成績效率工具。

<p align="left">
  <img src="./assets/logo.svg" alt="NQU E-Campus NEXT 金大校務NEXT Logo (Light)" height="125" />
  &nbsp;&nbsp;
  <img src="./assets/logo-dark.svg" alt="NQU E-Campus NEXT 金大校務NEXT Logo (Dark)" height="125" />
  &nbsp;&nbsp;
  <img src="./assets/icon.svg" alt="NQU E-Campus NEXT App Icon" height="125" />
</p>

## 品牌視覺規範（Brand Identity）

- **品牌全名**：`NQU E-Campus NEXT 金大校務NEXT`（首尾字母彩蛋：**N**qu **E**-Campus ne**XT**）
- **金門特色幾何字標與色票**：
  - **閩南古厝燕尾「金」字**：首字「金」融入金門閩南古厝燕尾屋脊（高粱砂岩金 `#C89654`）與紅磚交錯棋盤格（閩南磚紅 `#DC3C1E`）。
  - **雙箭頭推進幾何 `X`**：`NEXT` 結合雙箭頭 `>>` 推進幾何符號（金門海岸藍 `#0077C8`）。
  - **主體與底色**：深石板炭灰（`#233245`，深色版橫幅底色、App Icon 圓角底塊與淺色版主體文字）、潔淨象牙白（`#F8FAFC`，淺色版橫幅底色與深色版反白文字）。
- **向量資產**：
  - `assets/logo.svg`：橫幅標準白底版（`760×220`）
  - `assets/logo-dark.svg`：橫幅深石板灰底版（`760×220`，反白高對比）
  - `assets/logo-transparent.svg`：橫幅透明背景版（`760×220`，適用於成績分享卡浮水印與 LIFF 頁首）
  - `assets/icon.svg`：方形深石板灰 App Icon（`512×512`，整合古厝幾何「金」與 `NEXT` 雙箭頭字標）

## 專案架構（雙軌產品形態）

1. **瀏覽器擴充功能（Browser Extension）**
   - 支援 Google Chrome、Microsoft Edge 與 Yandex Browser（含行動端擴充套件支援）。
   - 針對原生校務系統與 eCampus 注入現代化卡片式 UI、深色模式與課表／成績效率工具。
2. **LINE LIFF 輕量化行動入口（主力行動端）**
   - 免安裝、一鍵開啟的行動網頁入口，結合 Cloudflare Workers 反向代理與原生登入驗證機制，並支援一鍵分享成績卡片。

## 核心功能模組

- **現代化課表與行事曆引擎**：支援單日時間軸（Daily Timeline）與每週矩陣課表（Weekly Matrix）、`tryRender` 穩定渲染機制，以及 `.ics` 行事曆匯出。
- **實驗性頁面輔助工具（Labs · Beta）**：預設低調反白收合，提供本頁日期萃取、已載入成績明細統計、常用教務功能跳轉，並支援使用者選填自訂 Gemini API Key（BYOK）搭配多模型自動降級備援（`gemini-2.5-flash` -> `gemini-2.0-flash`）。
- **全站深色模式與驗證碼保護**：重構高對比深色樣式表，並排除登入頁面（Login Page）干擾以保護後端 Captcha Session。

## 分支管理規範

- `main`：穩定發佈版本（已驗證可用之 Release 原始碼）
- `dev`：日常功能開發與跨瀏覽器測試分支

## 相關文件

- Notion 專案規格書：NQU E-Campus NEXT 金大校務NEXT（`4369e672-3609-8061-9391-c07725b05066`）
