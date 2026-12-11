#!/usr/bin/env python3
"""把 src/page.html + src/live.js + src/app.js + vendor/leaflet.* 組成單檔 index.html（資料另外由 data/*.json 載入）。"""
import os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rd = lambda p: open(os.path.join(R, p), encoding='utf-8').read()
h = rd('src/page.html')
for k, p in [('/*__LEAFLET_CSS__*/', 'vendor/leaflet.css'), ('/*__LEAFLET_JS__*/', 'vendor/leaflet.js'), ('/*__LIVE_JS__*/', 'src/live.js'), ('/*__APP_JS__*/', 'src/app.js')]:
    assert k in h
    h = h.replace(k, rd(p).replace('</script', '<\\/script'))
open(os.path.join(R, 'index.html'), 'w', encoding='utf-8').write(h)
print('index.html', len(h.encode()) // 1024, 'KB')
