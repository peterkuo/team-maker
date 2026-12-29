# team-maker 接手紀錄

## 專案與發布狀態摘要

- **目前版本**：`v001`（首發本機驗收完成，**待 GH 發布員**單線建倉、推送、啟用 GitHub Pages 與上架公開清單）
- **產品名稱**：隨機分組 / Team Maker（`team-maker`）
- **獨立評審團 2.1 成績**：**`94 / 100` 分**（初審 86 分 → 修繕輸入即時同步防舊結果外洩、雙向隨機無偏互斥交換與 `*姓名*` 雙側星號對齊、直橫向手機 3 組卡片完整呈現後，經獨立增量複驗全數簽結，**零 P0 / 零 P1 / 零 P2**；合規四底線 `R105` / `R110` / `R099` / `R053` 全數 **PASS**）
- **核心任務與設備適用矩陣**：見 [核心任務與設備適用矩陣](../tools/test-profile.json)（`status: "confirmed"`，`checkedVersion: "v001"`，全裝置通用型 `general`，主力覆蓋 18 項測試情境）

## 施工查核與自動化／模擬驗收證據（2026-12-30）

- **R227 / R223 查核**：已於 [知識庫](KNOWLEDGE.md) 登記 `knowledge-links` 領域與參考關係，並完成 [產品故事與設計脈絡](PRODUCT-STORY.md)（`R232`）。
- **硬防線全綠（本機自動與無頭 Chrome 模擬，R221 `check-browser-policy` PASS）**：
  - `node tools/prepare-preview.mjs` → `Preview v001`（同步產生 `offline.html`）
  - `node --test tools/verify.mjs tools/team.test.mjs` → **26 / 26 PASS**（含 18 語完整性、離線白名單、各組人數差與種子差 `≤ 1`、`bySize` 餘數均衡攤平、雙側星號與不對稱單種子互斥 100 輪 100% 零衝突收斂、CSV 公式注入防護 `R190`）
  - `node tools/state-test.mjs` → **PASS**（驗證轉移與 60 組隨機名單／種子守恆不變量）
  - `node ../webapp-kit/tools/test-profile.mjs . --require-confirmed` → **PASS**（`R219 planned v001 general`）
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict` → **PASS（0 error, 0 warning）**
  - `node ../webapp-kit/tools/stability-smoke.mjs .` → **PASS（8 / 8 gates）**
  - **隔離瀏覽器模擬實測（模擬與實機分列）**：
    - 桌機 `1280×800` 一屏 `scrollHeight=800`、手機直向 `390×844` `.topbar=46px ≤ 56px` 且開箱 3 組完整呈現、手機橫向 `844×390` 與 `740×360` 3 欄並排主按鈕完整落於首屏（`bottom=308 <= 360`）；`R243`/`R244` 熱區可達性、`R224` `file://` 離線單檔、`R234` `de`/`ar`（RTL）、`R257` 自訂名單切語言保留與覆寫復原皆全綠通過。
- **待實機與正式站驗收**：待 GH 發布員上架後補線上 `smoke.mjs --url`、GoatCounter 與 iOS/Android 實機安裝及原生分享交接驗證。

## 公開目錄 18 語名稱與一句話簡介草稿

- `tools/directory-names.json` 與 18 語 `manifest*.webmanifest` 皆已齊備。
- **公開清單一句話介紹草稿**：
  - `zh-TW`：貼上名單即以 Web Crypto 公平平均分組，支援 `*` 種子隊長自動拆散、同組互斥避開與乾淨分組表／CSV 匯出。
  - `en`：Split rosters into balanced teams locally with Web Crypto Fisher–Yates shuffling, automatic seeded captain distribution, and keep-apart rules.
