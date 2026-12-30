"""船の上（`public/data/maps/ship_raid.json`）。船のイベント（海賊の襲撃。public/js/game/shipRaid.js）の戦いの場所。
ユーザーの構想 2026-12-05「海の上に、乗っている船のマップを作る。海賊は、もう 1 つの船のマップから攻め込んでくる」。形・数値は草案（仮）。
西が自分の船、東が海賊船。どちらも幅 7・長さ 15 マス。渡し板 2 本でつながる。甲板は、海から 2 段（heights）高い。
使い方: python3 scripts/world/ship_raid.py"""
import json, os

W, H, TOP = 24, 23, 4
OWN, FOE = (4, 10), (13, 19)     # 船の、西の端と東の端の列
PLANKS = (8, 14)                 # 渡し板の行
g = [['s'] * W for _ in range(H)]
for a, b in (OWN, FOE):
    for i in range(15):
        cut = max(0, 2 - i)      # へさき（北）は、細くする
        for x in range(a + cut, b - cut + 1): g[TOP + i][x] = '0'
for r in PLANKS:
    for x in range(OWN[1] + 1, FOE[0]): g[r][x] = '='
heights = [''.join('0' if ch == 's' else '2' for ch in row) for row in g]
for x, y in ((4, 11), (4, 12), (10, 17), (9, 18), (10, 11), (19, 11), (19, 12), (13, 11), (18, 18)): g[y][x] = 'B'
for x, y in ((4, 17), (13, 18), (19, 16)): g[y][x] = 'X'
m = {'id': 'ship_raid', 'name': '船の上', 'type': 'open', 'tileSize': 4, 'wallHeight': 4,
     'spawn': {'x': 7, 'z': 15, 'angle': -1.5708},
     'environment': {'floorType': 'deck', 'hasCeiling': False, 'ambientLight': 0x8f8f94, 'directionalLight': 0xfff4e0, 'fogColor': 0xb2bac7, 'fogNear': 40, 'fogFar': 130, 'visibility': 1.0, 'skyColor': 0x899bbd},
     'heightStep': 1.0, 'cliffTexture': 'woodWall',
     'legend': {'s': 'sea', '=': 'boarding_plank', 'B': 'barrel_out', 'X': 'crate_out'},
     'ship': [{'cols': OWN, 'mast': [[7, 6], [7, 12]], 'sail': '#ece4d0', 'wood': '#b08a5a', 'bow': [7, TOP]},
              {'cols': FOE, 'mast': [[16, 6], [16, 12]], 'sail': '#2b2a30', 'wood': '#6a5240', 'bow': [16, TOP]}],
     'planks': PLANKS, 'npcs': [{'id': 'ferryman_ship', 'x': 6, 'z': 18}],
     'heights': heights, 'layout': [''.join(r) for r in g]}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public/data/maps/ship_raid.json')
json.dump(m, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n'.join(m['layout']))
