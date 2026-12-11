# 臺北市停車地圖

停車場＋路邊停車，OpenStreetMap 底圖。網址：https://hd720314.github.io/taipei-parking-map/

## 資料如何更新
- `index.html` 是靜態頁，開啟後從同網站的 `data/lots.json`、`data/roads.json` 讀資料，每 5 分鐘自動重讀，也可按「重新整理」。
- GitHub Actions（`.github/workflows/update.yml`）每 10 分鐘執行 `scripts/build_data.py`：下載臺北市停管處官方 XML → 產生 JSON → 部署到 GitHub Pages（JSON 只存在部署產物裡，不會一直 commit）。GitHub 的排程可能延遲數分鐘以上。
- 若網站資料超過 8 分鐘（手動按重新整理）或 30 分鐘（自動）沒更新，頁面會直接從官方網址抓最新剩餘數（官方檔案有開 CORS）。
- `data/road_geo.json`：路段代表點座標，由 `scripts/build_road_geo.py` 用路邊停車格位 SHP 比對一次產生，固定不變。
- 官方沒給的數字（停車場 -9、路段 -99）一律顯示「官方未提供」，不會推估。

## 開發
```
python scripts/build_data.py /tmp/out --local <放 TCMSV_*.xml 的資料夾>   # 離線測試
python scripts/build_page.py                                              # 由 src/ 組出 index.html
node tests/smoke.js <site資料夾> <xml資料夾>                               # 需 npm i jsdom
```

資料來源：臺北市政府交通局停車管理工程處（臺北市資料大平臺），政府資料開放授權條款－第1版。地圖 © OpenStreetMap 貢獻者。
