# NQU E-Campus NEXT 金大校務NEXT (`nqu-campus-next`)

國立金門大學（NQU）傳統校務系統與 eCampus 數位學習平台的現代化介面改造與課表／成績效率工具。

![NQU E-Campus NEXT 金大校務NEXT Logo](./assets/logo.svg)

## 品牌視覺規範（Brand Identity）

- **品牌全名**：`NQU E-Campus NEXT 金大校務NEXT`（首尾字母彩蛋：**N**qu **E**-Campus ne**XT**）
- **金門建築幾何識別**：「金」字融入金門閩南古厝燕尾屋脊、紅磚棋盤格與高粱琥珀金幾何結構，結合雙箭頭 `>>` 推進符號 `X`。
- **金門特色配色**：
  - 閩南紅磚橘紅：`#DC3C1E`（強調 `N`、`E`、`NE`、`T`、「金」字磚牆與「大」）
  - 高粱琥珀金：`#D49B4B`（強調「金」字燕尾屋脊、橫樑與圓點）
  - 金門海岸藍：`#0077C8`（強調 `X` 雙箭頭 `>>` 推進幾何符號）
  - 深石板炭灰：`#233245`（英文主體與中文「校務」）
  - 潔淨象牙白底：`#F8FAFC`
- **向量資產**：`assets/logo.svg`（標準白底版，尺寸 `760×220`）、`assets/logo-transparent.svg`（透明背景版，適用於成績分享卡浮水印與 LIFF 頁首）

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
