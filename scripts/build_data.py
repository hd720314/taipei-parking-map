#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""下載臺北市停管處最新 XML，產生網站用的 JSON（只用標準函式庫）。

用法：python scripts/build_data.py [輸出資料夾，預設 site/data] [--local RAW_DIR]
  --local 讀取本機已下載的 TCMSV_*.xml（測試用），不連網。

輸入：
  TCMSV_alldesc.xml      停車場靜態資料（含 TWD97 座標）
  TCMSV_allavailable.xml 停車場即時剩餘車位
  TCMSV_roadquery.xml    路邊停車路段（roadSegAvail=-99 代表官方無資料）
  data/road_geo.json     路段代表點座標（一次性由 SHP 比對產生，固定不變）
輸出：lots.json、roads.json（皆含 updated＝官方資料時間，fetched＝本程式抓取時間）
不會捏造數字：官方給 -9/-99 或缺漏，一律輸出 null。
"""
import json, math, os, re, sys, time, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta

BASE = "https://tcgbusfs.blob.core.windows.net/blobtcmsv/"
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TPE = timezone(timedelta(hours=8))


def download(name, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(BASE + name, headers={"User-Agent": "Mozilla/5.0 taipei-parking-map", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read()
            if len(b) < 10000:
                raise RuntimeError(f"{name} 檔案過小 ({len(b)} bytes)")
            return b
        except Exception as e:  # noqa
            last = e
            time.sleep(3 * (i + 1))
    raise SystemExit(f"下載失敗 {name}: {last}")


def twd97_to_wgs84(x, y):
    """TWD97 / TM2 zone 121（EPSG:3826）→ (lat, lon)，GRS80。與 pyproj 比對誤差 < 1e-8 度。"""
    a = 6378137.0
    f = 1 / 298.257222101
    k0, lon0, fe = 0.9999, math.radians(121), 250000.0
    n = f / (2 - f)
    A = a / (1 + n) * (1 + n**2 / 4 + n**4 / 64)
    b = [n / 2 - 2 * n**2 / 3 + 37 * n**3 / 96 - n**4 / 360,
         n**2 / 48 + n**3 / 15 - 437 * n**4 / 1440,
         17 * n**3 / 480 - 37 * n**4 / 840,
         4397 * n**4 / 161280]
    xi = y / (k0 * A)
    eta = (x - fe) / (k0 * A)
    xi_p, eta_p = xi, eta
    for j, bj in enumerate(b, 1):
        xi_p -= bj * math.sin(2 * j * xi) * math.cosh(2 * j * eta)
        eta_p -= bj * math.cos(2 * j * xi) * math.sinh(2 * j * eta)
    chi = math.asin(math.sin(xi_p) / math.cosh(eta_p))
    d = [2 * n - 2 * n**2 / 3 - 2 * n**3,
         7 * n**2 / 3 - 8 * n**3 / 5,
         56 * n**3 / 15]
    lat = chi + sum(dj * math.sin(2 * j * chi) for j, dj in enumerate(d, 1))
    lon = lon0 + math.atan2(math.sinh(eta_p), math.cos(xi_p))
    return math.degrees(lat), math.degrees(lon)


def t(el, tag):
    return (el.findtext(tag) or "").strip()


def to_int(s, default=None):
    try:
        return int(float(s))
    except (TypeError, ValueError):
        return default


MON = {m: i for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}


def parse_lot_time(s):
    # "Fri Dec 11 09:15:00 CST 2026"（臺北時間）
    m = re.search(r"([A-Z][a-z]{2}) (\d{1,2}) (\d\d):(\d\d):(\d\d) \w+ (\d{4})", s or "")
    if not m:
        return None
    return datetime(int(m[6]), MON[m[1]], int(m[2]), int(m[3]), int(m[4]), int(m[5]), tzinfo=TPE).isoformat()


def parse_road_time(s):
    # "20261211T091504"
    try:
        return datetime.strptime(s, "%Y%m%dT%H%M%S").replace(tzinfo=TPE).isoformat()
    except Exception:
        return None


def service_time(s):
    return "24小時" if s == "00:00:00-23:59:59" else s


def build_lots(desc_b, avail_b):
    desc, avail = ET.fromstring(desc_b), ET.fromstring(avail_b)
    av = {t(p, "ID"): p for p in avail.findall("PARK")}
    lots, skipped = [], 0
    for p in desc.findall("PARK"):
        pid = t(p, "ID")
        try:
            lat, lon = twd97_to_wgs84(float(t(p, "TW97X")), float(t(p, "TW97Y")))
        except Exception:
            skipped += 1
            continue
        if not (24.9 < lat < 25.25 and 121.4 < lon < 121.7):
            skipped += 1
            continue
        a = av.get(pid)

        def live(tag):
            if a is None:
                return None
            v = to_int(t(a, tag))
            return v if v is not None and v >= 0 else None
        area, addr = t(p, "AREA"), t(p, "ADDRESS")
        lots.append(dict(
            id=pid, n=t(p, "NAME"), y=round(lat, 5), x=round(lon, 5), d=area,
            a=addr if addr.startswith(("臺北市", "台北市")) else f"臺北市{area}{addr}",
            c=to_int(t(p, "TOTALCAR"), 0), m=to_int(t(p, "TOTALMOTOR"), 0),
            f=t(p, "PAYEX"), h=service_time(t(p, "SERVICETIME")), t=t(p, "TEL"),
            ac=live("AVAILABLECAR"), am=live("AVAILABLEMOTOR")))
    return lots, parse_lot_time(t(avail, "UPDATETIME")), skipped


def build_roads(road_b, geo):
    root = ET.fromstring(road_b)
    segs, times, total, nolive_nocoord = [], [], 0, 0
    for e in root.findall("ROAD"):
        total += 1
        sid = t(e, "roadSegID")
        av = to_int(t(e, "roadSegAvail"), -99)
        times.append(t(e, "roadSegUpdatetime"))
        g = geo.get(sid)
        if not g:
            continue
        segs.append(dict(
            id=sid, n=t(e, "roadSegName"), y=g[0], x=g[1], d=g[2],
            c=to_int(t(e, "roadSegTotalValue"), 0), a=av if av >= 0 else None,
            f=t(e, "roadSegFee"), h=f"{t(e, 'roadSegtimeStart')}–{t(e, 'roadSegtimeEnd')}",
            k=t(e, "roadSegCarType") or "1"))
    upd = parse_road_time(max(times)) if times else None
    return segs, total, upd


def main():
    args = sys.argv[1:]
    local = None
    if "--local" in args:
        i = args.index("--local")
        local = args[i + 1]
        del args[i:i + 2]
    out = args[0] if args else os.path.join(ROOT, "site", "data")
    os.makedirs(out, exist_ok=True)
    get = (lambda n: open(os.path.join(local, n), "rb").read()) if local else download
    desc_b, avail_b, road_b = get("TCMSV_alldesc.xml"), get("TCMSV_allavailable.xml"), get("TCMSV_roadquery.xml")
    geo = json.load(open(os.path.join(ROOT, "data", "road_geo.json"), encoding="utf-8"))
    fetched = datetime.now(TPE).isoformat(timespec="seconds")

    lots, lot_upd, skipped = build_lots(desc_b, avail_b)
    segs, rtotal, road_upd = build_roads(road_b, geo)
    # 防呆：資料明顯壞掉就不要部署（保留上一版網站）
    if len(lots) < 1000 or len(segs) < 2000 or not lot_upd or not road_upd:
        raise SystemExit(f"資料異常：lots={len(lots)} segs={len(segs)} lot_upd={lot_upd} road_upd={road_upd}")
    live_lots = sum(1 for l in lots if l["ac"] is not None or l["am"] is not None)
    live_segs = sum(1 for s in segs if s["a"] is not None)
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    open(os.path.join(out, "lots.json"), "w", encoding="utf-8").write(dump(dict(updated=lot_upd, fetched=fetched, lots=lots)))
    open(os.path.join(out, "roads.json"), "w", encoding="utf-8").write(dump(dict(
        updated=road_upd, fetched=fetched, total=rtotal, segs=segs,
        spaces=sum(s["c"] for s in segs), liveSpaces=sum(s["c"] for s in segs if s["a"] is not None))))
    print(f"lots {len(lots)} (live {live_lots}, skipped {skipped}) updated {lot_upd}")
    print(f"roads {len(segs)}/{rtotal} with coords (live {live_segs}) updated {road_upd}")


if __name__ == "__main__":
    main()
