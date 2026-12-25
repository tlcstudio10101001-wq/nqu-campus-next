# NQU E-Campus NEXT — Cloudflare Workers 反向代理原型

純無狀態（Stateless）轉發代理，負責解決瀏覽器跨網域（CORS）限制，讓 `liff.html` 能安全存取國立金門大學校務系統（`select.nqu.edu.tw`）的圖形驗證碼、官方登入驗證與學期成績明細。

> **資安承諾**：不接資料庫、不接 KV、不留存任何學號、密碼與成績 Log。

## 為什麼選擇 Cloudflare Workers？

實測 `https://select.nqu.edu.tw/kmkuas/` 後確認：
- **原生 UTF-8 編碼**：不需 Big5 轉碼相依套件。
- **TLS 憑證鏈完整**：可直接由 Workers `fetch()` 正常連線。
- **標準 JSP Form + Cookie 驗證**：`validateCode.jsp` 發放 `JSESSIONID` 與 NetScaler `NSC_*` Cookie，登入透傳至 `perchk.jsp`（欄位：`uid`、`pwd`、`etxt_code`），成績位於 `ag_pro/ag008.jsp`。

## 提供之 API 端點

| 端點 | 方法 | 說明 |
|---|---|---|
| `/api/health` | `GET` | 測試 Cloudflare 邊緣節點（`edgeColo`）連線至 `select.nqu.edu.tw` 之狀態與延遲 |
| `/api/captcha` | `GET` | 取得真實驗證碼圖片（Base64 Data URL）與臨時 `sessionToken` |
| `/api/login` | `POST` | 透傳 `{ uid, pwd, captcha, sessionToken }` 至官方 `perchk.jsp` 驗證 |
| `/api/grades` | `GET` | 帶 Header `X-NQU-Session` 取得並解析 `ag_pro/ag008.jsp` 學期成績 JSON |

## 3 分鐘部署與連通性實測

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

部署完成後，第一時間開啟回傳的 Worker 網址加上 `/api/health`（例如 `https://nqu-campus-next-proxy.<你的子網域>.workers.dev/api/health`）：
- 若回傳 `{"ok": true, "upstreamStatus": 200, "edgeColo": "TPE", ...}`，代表金大防火牆**沒有擋** Cloudflare，可正式使用！
- 接著只要把該 Worker 網址填入專案根目錄 `liff.html` 的 `WORKER_API_BASE` 常數即可串接。

*(若實測發現特定機房被學校防火牆阻擋，可直接將相同解析邏輯改部署至 Vercel Functions。)*
