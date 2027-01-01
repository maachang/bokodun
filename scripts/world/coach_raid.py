"""森の道（`public/data/maps/coach_raid.json`）。街道の馬車が、山賊に襲われたときの戦いの場所（public/js/game/coachRaid.js）。形・数値は草案（仮）。
切り通しの道（南北）が、真ん中で広がった空き地。馬車は、道の真ん中で、北を向いて止まっている。道は、北と南を倒木（丸太）でふさがれている。まわりは、登れない崖（heights）で、木は 1 本ずつ離して置く。
使い方: python3 scripts/world/coach_raid.py"""
import json, os

W, H = 23, 47
ROAD = (10, 12)                 # 道の列
Y0, Y1 = 13, 33                 # 空き地の北の端と南の端の行
RIM = 4                         # 崖の段の数（登れない高さ）
half = lambda y: 7 - max(0, 3 - (y - Y0)) * 2 - max(0, 3 - (Y1 - y)) * 2 + (y * 7 % 3 == 0)   # 空き地の幅の半分。端は狭く、縁は少しでこぼこ
low = lambda x, y: ROAD[0] <= x <= ROAD[1] or (Y0 <= y <= Y1 and abs(x - 11) <= half(y))
g = [['0'] * W for _ in range(H)]
heights = [''.join('0' if low(x, y) else str(RIM) for x in range(W)) for y in range(H)]
for y in range(H):
    for x in range(W):
        if ROAD[0] <= x <= ROAD[1]: g[y][x] = '='
        elif not low(x, y):     # 崖の上: 木を、1 マスおきに
            if (x + y * 2) % 4 == 0: g[y][x] = 'T'
            elif (x * 5 + y * 3) % 7 == 0: g[y][x] = 'f'
for x, y in ((6, 18), (16, 19), (5, 24), (17, 25), (7, 29), (15, 30)): g[y][x] = 'T'                       # 空き地の木（間は、通れる）
for x, y in ((7, 17), (15, 17), (5, 21), (18, 22), (7, 26), (16, 28), (8, 31), (14, 16)): g[y][x] = 'f'   # しだ
for x, y in ((9, 15), (13, 20), (9, 24), (13, 27), (9, 30), (13, 32)): g[y][x] = 'w'                       # 道の脇の草
m = {'id': 'coach_raid', 'name': '森の道', 'type': 'open', 'tileSize': 4, 'wallHeight': 4,
     'spawn': {'x': 13, 'z': 24, 'angle': 0},
     'environment': {'floorType': 'forest', 'hasCeiling': False, 'ambientLight': 0x8b9a80, 'directionalLight': 0xfff0cc, 'fogColor': 0x8fa387, 'fogNear': 24, 'fogFar': 60, 'visibility': 0.9, 'skyColor': 0xa9bda4},
     'heightStep': 1.0,
     'legend': {'=': 'dirt_road', 'T': 'forest_tree_a', 'f': 'fern', 'w': 'road_weed'},
     'coach': {'at': [11, 23], 'logs': [[11, 11], [11, 35]]},     # 馬車の真ん中のマス・道をふさぐ倒木のマス（列, 行）。見た目と当たり判定は public/js/game/coachVisual.js
     'npcs': [{'id': 'coachman', 'x': 13, 'z': 22, 'shopId': 'coach_road'}],
     'heights': heights, 'layout': [''.join(r) for r in g]}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public/data/maps/coach_raid.json')
json.dump(m, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n'.join(m['layout'])); print('\n'.join(heights[Y0 - 1:Y1 + 2]))
