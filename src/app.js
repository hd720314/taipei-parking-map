const COL = { ok: '#2e9e5b', few: '#e6a700', full: '#d64545', none: '#8b95a5' };
const LAB = { ok: '有空位', few: '剩餘少於 5%', full: '已滿', none: '官方未提供即時資料' };
function st(total, a) { if (a == null) return 'none'; if (a <= 0) return 'full'; if (total > 0 && a / total < 0.05) return 'few'; return 'ok'; }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nav = (y, x) => `https://www.google.com/maps/dir/?api=1&destination=${y},${x}`;
const osm = (y, x) => `https://www.openstreetmap.org/?mlat=${y}&mlon=${x}#map=18/${y}/${x}`;
const fmt = iso => { if (!iso) return '未知'; const d = new Date(iso); if (isNaN(d)) return '未知';
  const t = new Date(d.getTime() + 8 * 3600e3); const p = n => String(n).padStart(2, '0');
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`; };
const ageMin = iso => { const d = new Date(iso); return isNaN(d) ? Infinity : (Date.now() - d.getTime()) / 60000; };

const map = L.map('map', { preferCanvas: true }).setView([25.045, 121.53], 12);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者' }).addTo(map);
const lotLayer = L.layerGroup().addTo(map), roadLayer = L.layerGroup().addTo(map);
const $ = id => document.getElementById(id);
const mode_ = $('mode'), dist_ = $('dist'), live_ = $('livef'), q_ = $('q'), info = $('info'), btn = $('reload');

const S = { lots: new Map(), roads: new Map(), lotsMeta: null, roadsMeta: null, checked: null, src: '', err: '' };

function lotPop(l) {
  const motorOnly = !l.c && l.m;
  const row = (name, total, v) => total || v != null ? `${name}：${v == null ? '<span class=nd>官方未提供即時剩餘</span>' : `<b>${v}</b> 格剩餘`}（共 ${total} 格）<br>` : '';
  const any = l.ac != null || l.am != null;
  return `<div class=pop><b>${esc(l.n)}</b>（停車場）<br>${esc(l.a)}<br>` +
    (any ? `<span class=live>● 有即時資料</span>（${fmt(S.lotsMeta.updated)}）<br>` : `<span class=nd>○ 此停車場官方未提供即時剩餘車位</span><br>`) +
    row('汽車', l.c, l.ac) + (l.m ? row('機車', l.m, l.am) : '') +
    `收費：${esc(l.f)}<br>營業：${esc(l.h)}<br>電話：${esc(l.t)}<br>` +
    `<a href="${nav(l.y, l.x)}">Google 地圖導航</a> · <a href="${osm(l.y, l.x)}">OSM</a></div>`;
}
function inFeeHours(h) { // h = "09:00–17:00"，以臺北時間現在時刻判斷
  const m = /(\d\d):(\d\d)\D+(\d\d):(\d\d)/.exec(h || ''); if (!m) return null;
  const t = new Date(Date.now() + 8 * 3600e3), n = t.getUTCHours() * 60 + t.getUTCMinutes(), a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4];
  return a === b ? true : a < b ? (n >= a && n < b) : (n >= a || n < b);
}
function roadPop(r) {
  const s = st(r.c, r.a);
  return `<div class=pop><b>${esc(r.n)}</b>（路邊停車路段，${r.k === '2' ? '機車' : '汽車'}）<br>${esc(r.d)}<br>總格位 ${r.c}<br>` +
    (r.a == null ? `<span class=nd>○ 此路段官方未提供即時剩餘格數${inFeeHours(r.h) === false ? '（目前不在收費時段）' : ''}</span><br>`
      : `<span class=live>● 有即時資料</span>（${fmt(S.roadsMeta.updated)}）<br>剩餘：<b>${r.a}</b> 格（${LAB[s]}）<br>`) +
    `收費：${esc(r.f)}<br>收費時段：${esc(r.h)}<br>` +
    `<span style="color:#666">位置為該路段格位的代表點，非精確車格</span><br><a href="${nav(r.y, r.x)}">Google 地圖導航</a> · <a href="${osm(r.y, r.x)}">OSM</a></div>`;
}
const lotStat = l => l.c ? st(l.c, l.ac) : st(l.m, l.am);
function styleOf(item) { const c = COL[item.kind === 'lot' ? lotStat(item.o) : st(item.o.c, item.o.a)]; return { fillColor: c }; }
function upsert(store, kind, o, pop) {
  let it = store.get(o.id);
  if (it) { Object.assign(it.o, o); it.m.setStyle(styleOf(it)); if (it.m.isPopupOpen()) it.m.setPopupContent(pop(it.o)); it.seen = true; return; }
  it = { kind, o, seen: true };
  it.m = L.circleMarker([o.y, o.x], { radius: kind === 'lot' ? 6 : 5, color: kind === 'lot' ? '#fff' : '#222', weight: 1.5, fillOpacity: .9, ...styleOf(it) });
  it.m.bindPopup(() => pop(it.o)); store.set(o.id, it);
}
function applyData(lotsJ, roadsJ) {
  if (lotsJ) { S.lotsMeta = { updated: lotsJ.updated, fetched: lotsJ.fetched }; S.lots.forEach(i => i.seen = false); lotsJ.lots.forEach(l => upsert(S.lots, 'lot', l, lotPop)); S.lots.forEach((i, k) => { if (!i.seen) S.lots.delete(k); }); }
  if (roadsJ) { S.roadsMeta = { updated: roadsJ.updated, fetched: roadsJ.fetched, total: roadsJ.total, spaces: roadsJ.spaces, liveSpaces: roadsJ.liveSpaces }; S.roads.forEach(i => i.seen = false); roadsJ.segs.forEach(r => upsert(S.roads, 'road', r, roadPop)); S.roads.forEach((i, k) => { if (!i.seen) S.roads.delete(k); }); }
  const ds = [...new Set([...S.lots.values()].map(i => i.o.d))].sort();
  const cur = dist_.value; dist_.innerHTML = '<option value="">全部行政區</option>' + ds.map(d => `<option>${esc(d)}</option>`).join(''); dist_.value = ds.includes(cur) ? cur : '';
}
function hasLive(it) { return it.kind === 'lot' ? (it.o.ac != null || it.o.am != null) : it.o.a != null; }
function render(fit) {
  const mode = mode_.value, d = dist_.value, q = q_.value.trim().toLowerCase(), onlyLive = live_.value === '1';
  lotLayer.clearLayers(); roadLayer.clearLayers(); let nl = 0, nr = 0, ll = 0, lr = 0; const b = [];
  const ok = (it, s) => (!d || it.o.d === d) && (!q || s.toLowerCase().includes(q)) && (!onlyLive || hasLive(it));
  if (mode !== 'road') S.lots.forEach(it => { if (ok(it, it.o.n + it.o.a)) { lotLayer.addLayer(it.m); nl++; if (hasLive(it)) ll++; b.push([it.o.y, it.o.x]); } });
  if (mode !== 'lot') S.roads.forEach(it => { if (ok(it, it.o.n)) { roadLayer.addLayer(it.m); nr++; if (hasLive(it)) lr++; b.push([it.o.y, it.o.x]); } });
  const lm = S.lotsMeta, rm = S.roadsMeta, rs = [...S.roads.values()];
  const stale = (lm && ageMin(lm.updated) > 30) || (rm && ageMin(rm.updated) > 30);
  info.innerHTML = `顯示 ${nl} 個停車場（白邊）、${nr} 個路邊路段（黑邊）；其中有即時剩餘資料：停車場 ${ll}、路邊 ${lr}。<br>` +
    `<span class=leg>${Object.keys(COL).map(k => `<i style="background:${COL[k]}"></i>${LAB[k]}`).join(' ')}</span><br>` +
    `<span class=note>灰色＝官方資料本身就沒有即時剩餘（臺北市只有部分停車場／路段裝有偵測器，並非本網站故障）；彈出視窗會標示「有即時資料」或「官方未提供」。</span><br>` +
    `停車場資料時間：<b>${fmt(lm && lm.updated)}</b>；路邊資料時間：<b>${fmt(rm && rm.updated)}</b>（官方資料，臺北時間）` +
    (rm ? `；路邊 ${rm.total} 段中 ${rs.length} 段有座標、${rs.filter(i => i.o.a != null).length} 段有即時剩餘格數` : '') + `。<br>` +
    `上次檢查：${S.checked ? fmt(S.checked.toISOString()) + ':' + String(S.checked.getSeconds()).padStart(2, '0') : '—'}${S.src ? '（' + S.src + '）' : ''}；每 5 分鐘自動更新。` +
    (stale ? ' <b style="color:#c00">⚠ 資料超過 30 分鐘沒更新，可能是官方或自動更新排程延遲。</b>' : '') + (S.err ? ` <span style="color:#c00">${esc(S.err)}</span>` : '') + `<br>` +
    `資料來源：臺北市政府交通局停車管理工程處（臺北市資料大平臺），政府資料開放授權條款－第1版；地圖 © OpenStreetMap 貢獻者。`;
  if (fit && b.length && (d || q)) map.fitBounds(b, { maxZoom: 17, padding: [20, 20] });
}
async function getJson(path) {
  const r = await fetch(path + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error(path + ' HTTP ' + r.status);
  return r.json();
}
// 備援：瀏覽器直連官方（官方檔案有開 CORS）。只覆蓋「剩餘數」，且只在官方時間較新時才採用。
async function official() {
  const [la, ro] = await Promise.all(['TCMSV_allavailable.xml', 'TCMSV_roadquery.xml'].map(f => fetch(OFFICIAL_BASE + f, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(f + ' HTTP ' + r.status); return r.text(); })));
  const L_ = parseLotsXml(la), R_ = parseRoadsXml(ro); let n = 0;
  if (L_.updated && (!S.lotsMeta || new Date(L_.updated) > new Date(S.lotsMeta.updated))) { S.lots.forEach((it, id) => { const v = L_.map[id]; if (v) { it.o.ac = v[0]; it.o.am = v[1]; it.m.setStyle(styleOf(it)); } }); S.lotsMeta.updated = L_.updated; n++; }
  if (R_.updated && (!S.roadsMeta || new Date(R_.updated) > new Date(S.roadsMeta.updated))) { S.roads.forEach((it, id) => { if (id in R_.map) { it.o.a = R_.map[id]; it.m.setStyle(styleOf(it)); } }); S.roadsMeta.updated = R_.updated; n++; }
  return n;
}
let busy = false;
async function reload(manual) {
  if (busy) return; busy = true; btn.disabled = true; btn.textContent = '更新中…'; S.err = '';
  try {
    const [a, b] = await Promise.all([getJson('data/lots.json'), getJson('data/roads.json')]);
    applyData(a, b); S.src = '網站資料'; S.checked = new Date();
  } catch (e) { S.err = '讀取網站資料失敗：' + e.message; }
  try {
    const age = Math.max(S.lotsMeta ? ageMin(S.lotsMeta.updated) : Infinity, S.roadsMeta ? ageMin(S.roadsMeta.updated) : Infinity);
    if ((manual && age > 8) || age > 30) { if (await official()) { S.src = '已直連官方取得較新資料'; S.checked = new Date(); S.err = ''; } }
  } catch (e) { if (!S.lotsMeta) S.err = '無法取得資料：' + e.message; }
  render(false); busy = false; btn.disabled = false; btn.textContent = '重新整理';
}
[mode_, dist_, live_].forEach(e => e.onchange = () => render(true));
q_.oninput = () => { clearTimeout(window._t); window._t = setTimeout(() => render(true), 300); };
btn.onclick = () => reload(true);
$('loc').onclick = () => map.locate({ setView: true, maxZoom: 16 });
map.on('locationfound', e => L.circle(e.latlng, { radius: e.accuracy / 2 }).addTo(map));
reload(false).then(() => render(false));
setInterval(() => { if (!document.hidden) reload(false); }, 5 * 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.checked && Date.now() - S.checked > 5 * 60e3) reload(false); });
