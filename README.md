# 金大校務＋NQU E-Campus NEXT (`nqu-campus-next`)

國立金門大學（NQU）傳統校務系統與 eCampus 數位學習平台的現代化介面改造與 AI 學業助手。

## 專案架構（雙軌產品形態）

1. **瀏覽器擴充功能（Browser Extension）**
   - 支援 Google Chrome、Microsoft Edge 與 Yandex Browser（含行動端擴充套件支援）。
   - 針對原生校務系統與 eCampus 注入現代化卡片式 UI、深色模式與 Campus AI 功能。
2. **LINE LIFF 輕量化行動入口（規劃中）**
   - 打造免安裝、一鍵開啟的行動網頁入口，結合 Cloudflare Workers 反向代理與原生登入驗證機制。

## 核心功能模組

- **現代化課表與行事曆引擎**：支援單日時間軸（Daily Timeline）與每週矩陣課表（Weekly Matrix）、`tryRender` 穩定渲染機制，以及 `.ics` 行事曆匯出。
- **Campus AI 戰情室與學業助手**：歷年成績統計、畢業學分視覺化、eCampus 作業與公告介面修復，以及自帶 Gemini API Key（BYOK）搭配多模型自動降級備援（`gemini-2.5-flash` -> `gemini-2.0-flash`）。
- **全站深色模式與驗證碼保護**：重構高對比深色樣式表，並排除登入頁面（Login Page）干擾以保護後端 Captcha Session。

## 分支管理規範

- `main`：穩定發佈版本（對應正式打包 ZIP 與線上版本）。
- `dev`：日常功能開發與跨瀏覽器測試主分支。
- `feat/*` / `fix/*`：單一功能或問題修復分支，測試通過後合併回 `dev` 與 `main`。

## 相關文件

- Notion 專案規格書：金大校務＋NQU E-Campus NEXT（`4369e672-3609-8061-9391-c07725b05066`）
