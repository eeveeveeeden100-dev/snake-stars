# 小蛇吃星星 · Snake & Stars

用方向鍵操控小蛇、吃星星變長的網頁小遊戲。純前端，無框架、無依賴。

## 功能

- **操控**：方向鍵 / WASD 移動，Space 暫停，R 重來
- **三種難度**：簡單 / 普通 / 困難，各自獨立記錄最高分
- **音效**：Web Audio API 即時合成，無需音檔，可開關
- **手機支援**：自動顯示方向鍵、支援滑動操作
- **記錄保存**：最高分存在 localStorage

## 本機執行

直接雙擊 `index.html` 即可遊玩。若想完整體驗（localStorage 紀錄），建議起一個本地伺服器：

```bash
python3 -m http.server 8090
# 然後開啟 http://localhost:8090
```

## 部署到 GitHub Pages

本專案已設定 GitHub Actions，推送到 `main` 分支會自動部署。

### 首次設定

1. 在 GitHub 建立一個新的 repository（例如 `snake-stars`）
2. 推送到該 repository：

```bash
git remote add origin https://github.com/<你的帳號>/snake-stars.git
git branch -M main
git push -u origin main
```

3. 進入 repository 的 **Settings → Pages**
4. 在 **Source** 選擇 **GitHub Actions**
5. 等待 Actions 執行完成（約 1 分鐘）

網站網址會是：

```
https://<你的帳號>.github.io/snake-stars/
```

## 檔案結構

```
.
├── index.html      頁面結構
├── styles.css      樣式與響應式斷點
├── game.js         遊戲引擎（Canvas）
├── favicon.svg     網站圖示
└── .github/
    └── workflows/
        └── deploy.yml   GitHub Pages 自動部署
```

## 自訂

遊戲參數都在 `game.js` 開頭：

```js
const COLS = 21, ROWS = 21;              // 棋盤大小

const DIFFICULTIES = {
  easy:   { start: 200, min: 110, step: 3 },  // 初始速度 / 最低速度 / 每顆加速
  normal: { start: 165, min: 78,  step: 4 },
  hard:   { start: 130, min: 58,  step: 6 }
};
```
