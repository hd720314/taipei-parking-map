#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""【一次性腳本】路邊停車路段 → 一個 WGS84 點，輸出 road_geo.json（已提交為 data/road_geo.json）。
需要 pyshp、pyproj，以及 raw/shp/*.shp（臺北市路邊停車格位 SHP，約 500MB，不放進 repo）與 raw/TCMSV_roadquery.xml。
路段座標是固定的，所以只需要跑一次；GitHub Actions 不會跑這支。
資料：TCMSV_roadquery.xml（即時路段）＋ 臺北市路邊停車格位 SHP（TWD97/EPSG:3826）
連結鍵：roadSegID == SHP 欄位 rdcode（直接相等）；對不上者才用路名完全相同且格位集中(<300m)者補，其餘不給座標。
位置：該路段所有格位中心點的平均，再取「離平均最近的實際格位」，避免落在路外。
輸出 raw/roads.json
"""
import json, math, os, collections, sys
import xml.etree.ElementTree as ET
import shapefile
from pyproj import Transformer
B=os.path.dirname(os.path.abspath(__file__)); R=os.environ.get('RAW_DIR',os.path.join(B,'raw'))
shp=[f for f in os.listdir(os.path.join(R,'shp')) if f.endswith('.shp')][0][:-4]
sf=shapefile.Reader(os.path.join(R,'shp',shp),encoding='utf-8')
by=collections.defaultdict(list); byname=collections.defaultdict(list); area=collections.defaultdict(collections.Counter)
for sr in sf.iterShapeRecords(fields=['rdcode','roadname','pkroad','area_name']):
    pts=sr.shape.points
    if not pts: continue
    x=sum(p[0] for p in pts)/len(pts); y=sum(p[1] for p in pts)/len(pts)
    rc=sr.record['rdcode']
    if rc: by[rc].append((x,y)); area[rc][sr.record['area_name']]+=1
    for n in {sr.record['roadname'],sr.record['pkroad']}:
        if n: byname[n].append((x,y))
root=ET.parse(os.path.join(R,'TCMSV_roadquery.xml')).getroot()
tf=Transformer.from_crs(3826,4326,always_xy=True)
def rep(pts):
    mx=sum(p[0] for p in pts)/len(pts); my=sum(p[1] for p in pts)/len(pts)
    p=min(pts,key=lambda q:(q[0]-mx)**2+(q[1]-my)**2)
    lng,lat=tf.transform(*p); return round(lat,5),round(lng,5)
out=[]; stat=collections.Counter(); upd=[]
for e in root.findall('ROAD'):
    g=lambda t:(e.findtext(t) or '').strip()
    sid=g('roadSegID'); name=g('roadSegName')
    pts=by.get(sid); how='id'
    if not pts:
        c=byname.get(name)
        if c:
            mx=sum(p[0] for p in c)/len(c); my=sum(p[1] for p in c)/len(c)
            if max(math.hypot(p[0]-mx,p[1]-my) for p in c)<300: pts=c; how='name'
    lat=lng=None
    dist=area[sid].most_common(1)[0][0] if area.get(sid) else ''
    if pts: lat,lng=rep(pts)
    stat[how if pts else 'none']+=1
    av=int(g('roadSegAvail') or -99); tot=int(g('roadSegTotalValue') or 0)
    upd.append(g('roadSegUpdatetime'))
    out.append(dict(id=sid,name=name,dist=dist,lat=lat,lng=lng,total=tot,avail=av if av>=0 else None,
        fee=g('roadSegFee'),t0=g('roadSegtimeStart'),t1=g('roadSegtimeEnd'),type=g('roadSegCarType') or '1',upd=g('roadSegUpdatetime')))
geo={o['id']:[o['lat'],o['lng'],o['dist']] for o in out if o['lat'] is not None}
json.dump(geo,open(os.environ.get('OUT','road_geo.json'),'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print(dict(stat),len(out),'with coords',len(geo))
