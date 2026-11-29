# Amiko Personal — 個人 AI 語言角色扮演 PWA

專為手機日常練習打造的輕量語言學習 Web App（PWA），支援 **英文** 與 **韓文** 沉浸式角色扮演、即時文法糾錯、建議回覆、點擊單字查義與生字本收藏，並可純靜態免費部署於 **GitHub Pages**。

## 功能特色

- **英文 & 韓文雙主力**：內建 6 位不同情境的角色（咖啡廳、職場、旅遊等），支援自訂角色卡、難度調整與韓文敬語／平語切換。
- **BYOK（Bring Your Own Key）**：於設定頁輸入自己的 `GEMINI_API_KEY`（僅存於瀏覽器本機 `localStorage`），未輸入時亦可直接以「離線試玩模式」體驗完整介面。
- **語音互動**：支援 Web Speech API 朗讀（TTS）與麥克風語音輸入（STT），不支援的瀏覽器自動降級為文字模式。
- **點擊查字與生字本**：點擊角色台詞任一單字即可查詢語境詞義與例句，並一鍵收藏到生字本。
- **本機儲存與安全備份**：對話與生字存於 `IndexedDB`，支援時間戳記 JSON 匯出（自動剔除 API Key）與非破壞性匯入合併。

## 本機開發

```bash
npm install
npm run dev
```

## 部署到 GitHub Pages

1. 將此專案推送到你的 GitHub Repository（預設分支 `main`）。
2. 到 Repository 的 **Settings → Pages → Build and deployment**，將 Source 改為 **GitHub Actions**。
3. 每次 push 到 `main` 時，`.github/workflows/deploy.yml` 會自動執行測試、建置並發佈。
4. 在手機瀏覽器開啟 GitHub Pages 網址，點擊「**加入主畫面**」即可像原生 App 一樣全螢幕使用。

## Headless CLI（雙軌工具）

```bash
# 列出內建角色（JSON 輸出）
npx tsx cli/amiko-cli.ts list-characters --headless --json

# 離線模擬一輪對話（不需 API Key，不修改原始檔案）
npx tsx cli/amiko-cli.ts simulate-turn --character ko-minji-cafe --message "아이스 라떼 주세요" --dry-run --headless --json --out-dir ./output

# 驗證備份 JSON 檔
npx tsx cli/amiko-cli.ts validate-backup --input ./amiko-backup.json --dry-run --headless --json
```
