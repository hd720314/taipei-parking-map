// 純函式：解析官方 XML（供瀏覽器直連官方備援使用；也可在 node 測試）
const OFFICIAL_BASE = 'https://tcgbusfs.blob.core.windows.net/blobtcmsv/';
const MON = {Jan:1,Feb:2,Mar:3,Apr:4,May:5,Jun:6,Jul:7,Aug:8,Sep:9,Oct:10,Nov:11,Dec:12};
const p2 = n => String(n).padStart(2, '0');
function parseLotTime(s) { // "Fri Dec 11 09:15:00 CST 2026"（臺北時間）
  const m = /([A-Z][a-z]{2}) (\d{1,2}) (\d\d):(\d\d):(\d\d) \w+ (\d{4})/.exec(s || '');
  return m ? `${m[6]}-${p2(MON[m[1]])}-${p2(m[2])}T${m[3]}:${m[4]}:${m[5]}+08:00` : null;
}
function parseRoadTime(s) { // "20261211T091504"
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)$/.exec(s || '');
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+08:00` : null;
}
// 回傳 {updated, map: {停車場ID: [汽車剩餘|null, 機車剩餘|null]}}；-9 或缺漏 → null（不捏造數字）
function parseLotsXml(xml) {
  const map = {};
  const num = (b, tag) => { const m = new RegExp('<' + tag + '>\\s*(-?\\d+)').exec(b); return m && +m[1] >= 0 ? +m[1] : null; };
  const re = /<PARK>([\s\S]*?)<\/PARK>/g; let m;
  while ((m = re.exec(xml))) {
    const id = (/<ID>([^<]*)<\/ID>/.exec(m[1]) || [])[1];
    if (id) map[id.trim()] = [num(m[1], 'AVAILABLECAR'), num(m[1], 'AVAILABLEMOTOR')];
  }
  const t = /<UPDATETIME>([^<]*)<\/UPDATETIME>/.exec(xml);
  return { updated: parseLotTime(t && t[1]), map };
}
// 回傳 {updated, map: {路段ID: 剩餘格數|null}}；roadSegAvail=-99 → null
function parseRoadsXml(xml) {
  const map = {}; let upd = '';
  const re = /<roadSegAvail>\s*(-?\d+)\s*<\/roadSegAvail>[\s\S]*?<roadSegID>([^<]*)<\/roadSegID>[\s\S]*?<roadSegUpdatetime>([^<]*)<\/roadSegUpdatetime>/g; let m;
  while ((m = re.exec(xml))) {
    map[m[2].trim()] = +m[1] >= 0 ? +m[1] : null;
    if (m[3] > upd) upd = m[3];
  }
  return { updated: parseRoadTime(upd.trim()), map };
}
if (typeof module !== 'undefined') module.exports = { parseLotsXml, parseRoadsXml, parseLotTime, parseRoadTime };
