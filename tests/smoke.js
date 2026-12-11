// node tests/smoke.js <site_dir> <raw_xml_dir>   需要 npm i jsdom
const fs = require('fs'), path = require('path'), { JSDOM } = require('jsdom');
const site = process.argv[2], raw = process.argv[3];
const assert = require('assert');
const live = require('../src/live.js');
// 1. 解析器對真實 XML
const la = live.parseLotsXml(fs.readFileSync(path.join(raw, 'TCMSV_allavailable.xml'), 'utf8'));
const ro = live.parseRoadsXml(fs.readFileSync(path.join(raw, 'TCMSV_roadquery.xml'), 'utf8'));
console.log('parse lots', Object.keys(la.map).length, la.updated, ' roads', Object.keys(ro.map).length, ro.updated);
assert(Object.keys(la.map).length > 1000 && Object.keys(ro.map).length === 2335);
assert.strictEqual(ro.map['40530A0'], null); // 牯嶺街A：官方 -99
assert.strictEqual(ro.map['4053YB0'], 15);
// 2. 完整頁面（jsdom，fetch 指到本機檔）
const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const errors = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://hd720314.github.io/taipei-parking-map/',
  beforeParse(w) {
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({}) });
    w.fetch = async (u) => {
      u = String(u);
      let f;
      if (u.includes('data/lots.json')) f = path.join(site, 'data/lots.json');
      else if (u.includes('data/roads.json')) f = path.join(site, 'data/roads.json');
      else if (u.includes('TCMSV_')) f = path.join(raw, u.match(/TCMSV_\w+\.xml/)[0]);
      else throw new Error('unexpected fetch ' + u);
      const b = fs.readFileSync(f, 'utf8');
      return { ok: true, status: 200, json: async () => JSON.parse(b), text: async () => b };
    };
    w.addEventListener('error', e => errors.push(e.message));
  } });
setTimeout(() => {
  const w = dom.window, info = w.document.getElementById('info').textContent;
  console.log(info.slice(0, 600));
  assert(!errors.length, errors.join('|'));
  assert(/路邊 2335 段中 2321 段有座標、\d+ 段有即時剩餘格數/.test(info), 'info text');
  // 手動重新整理（資料較舊 → 直連官方備援路徑也要能跑）
  w.document.getElementById('reload').click();
  setTimeout(() => {
    const i2 = w.document.getElementById('info').textContent;
    console.log('after reload:', i2.match(/上次檢查[^。]*。/)[0]);
    assert(!errors.length, errors.join('|'));
    // 彈出視窗內容
    w.document.getElementById('q').value = '牯嶺街A'; w.document.getElementById('q').dispatchEvent(new w.Event('input'));
    const pa = w.eval('roadPop(S.roads.get("40530A0").o)'), pb = w.eval('roadPop(S.roads.get("4053YB0").o)');
    assert(pa.includes('官方未提供即時剩餘格數') && !pa.includes('有即時資料'), pa);
    assert(pb.includes('有即時資料') && pb.includes('<b>15</b>'), pb);
    console.log(pa.replace(/<[^>]+>/g,' ').slice(0,160));
    setTimeout(() => { console.log('search ok'); assert(!errors.length, errors.join('|')); console.log('PASS'); process.exit(0); }, 600);
  }, 1500);
}, 2500);
