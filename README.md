# openshort

**[繁體中文](README.md) | [English](README.en.md)**

OpenShort：對知識上癮。線上版本：https://openshort.dawnstudio.app/ · feed：https://openshort.dawnstudio.app/feed/

## 檔案
- `index.html`：創立頁面（END GOAL / ROADMAP / STATUS，EN / 繁中）。
- `feed/index.html`：feed，全螢幕直向 short，以 swipe／方向鍵／j k 操作。URL = state（`?hall=openpaper|openinsurance|opent1`、`?s=<card no>`、`?lang=zh`）。
- `shorts.js`：OpenShort 核心，讀取 canon DB，將每張卡剪成一個 short，並為每個選取評分（recent + profound）。無 build，無 dependency。
- `test-fixtures/alarm-rules-stub.js`：OpenT1 規則的離線替身；`--live` 執行真正規則。
- `test.js`：`node test.js`（離線 seam）· `node test.js --live`（讀取真正 canon DB，打開每道 door 及每個來源）。CI 於每次 push 及每日執行 `--live`。
- `tools/mutation-check.py`：新測試的 runbook。加入一行會破壞該行為的 `(file, old, new)`，然後執行 `python3 tools/mutation-check.py`；每一行均須顯示 CAUGHT。只在臨時副本上運作，絕不觸及工作樹。

## short 的來源
OpenShort 不持有 canon 副本。每次載入均讀取唯一的 OpenSchool canon DB：
`https://raw.githubusercontent.com/hectorchanht/openteacher/main/public/canon/canon.json`
（owner：`hectorchanht/openteacher`，只由 `canon/ingest.mjs` 建立）。若讀取失敗，feed 會顯示 error 及重試按鈕，絕不顯示過時或虛構的 short。

short 即卡片原文：一句 hook、第一項 caveat（「the catch」）、來源 URL 及 truth label。不改寫任何內容。

## feed 內的 hall
- **OpenPaper**（canon）：door 為 `openpaper.dawnstudio.app/papers/<slug>`。
- **OpenInsurance**（canon）：hook = 卡片本身的問題，答案 = 卡片本身的 gist，「applies to」= 其司法管轄區一行；door 為 `openinsurance.dawnstudio.app/#d-<id>`。canon 移除其 chip 期間（`label_status`），label 為 `unlabelled`；canon 一旦恢復 chip，live test 便會 fail，屆時才接上該規則。每個 short 均註明「education, not advice」。
- **OpenT1**（非 canon）：即時讀取 `opent1.dawnstudio.app/alarm.json`；哪些項目可以顯示，由 OpenT1 自家 `alarm.js` 的 `itemProblems` 決定（從 opent1.dawnstudio.app 載入），label 按 OpenT1 所設原樣傳遞。door 為 `opent1.dawnstudio.app/#alarm`（OpenT1 沒有逐項頁面）。
- 尚未接入：OpenLaw（canon 有 8 張卡，其頁面有 6 張帶 anchor 的卡，無法一對一對應）、OpenHealth（已有 `#card-<id>` anchor；下一步為 map + caveat 規則）、OpenBible（hall 網站不顯示卡片）。

## 測試所強制的規則
- 每個 short 均有 truth label，從卡片推導：`preprint`（caveat 寫明 preprint / 未經同行評審）、`reviewed`（日期行寫明 刊登），否則為 `unlabelled`，絕不猜測。preprint caveat 優先於 刊登 聲稱。
- 每個 short 均為一道 door：`HALLS.<hall>.doors` 將 canon card id 對應至其在 hall 內的完整卡片。沒有 door、hook 或來源的卡片會被略過，並在 feed 最後一個畫面列明。
- Live：每張 OpenPaper 卡均已剪成 short，每道 door 的 `<title>` 均為該論文，每個來源均有回應。

## 排序：recent 及 profound（Dawn conv-579）
每個 short 均帶有 `pick = { recency, profundity, score, basis }`，feed 先顯示分數最高者（同分則保持卡片次序）。`pickScore` 是 Dawn 共用 scorer（agent-board `tools/content-pick/score.js`）的 mirror：recency = 按卡片首個書面日期作 half-life decay（論文 180 d，OpenT1 7 d；無日期 = evergreen 0.5，並於 basis 註明）；profundity = 卡片本身的 truth label（evidence）及 canon link degree（links），絕不猜測。board 的 assurance probe `content-pick-evals` 每 15 分鐘讀取 live feed：short 沒有分數、不按分數排序，或 mirror 與共用 scorer 出現偏差，均會轉 red。

## 新增 hall
將其加入 `shorts.js` 的 `HALLS`，並提供 `door(card)`，回傳卡片在其 hall 內的完整頁面；若 hall 的卡片格式不同，須擴充 parsing；並在 `test.js` 加入 fixture + live check。
