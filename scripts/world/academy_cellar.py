"""魔導学院の地下（`public/data/maps/academy_cellar.json`）。台帳: H・J の D ランクのダンジョン（迷 40・罠 30・部 30）・ボスなし。入口は 7-8（w_06_07）。
ユーザー指示 2026-12-15「おまかせ」。迷路（通路 1 マス幅・固定の乱数）に、学院らしい部屋（書庫・実験室・宝物庫）を足す。罠はトゲ。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/academy_cellar.py"""
import random
from cave_common import Grid, write_map

g = Grid(41, 31)
depth = g.maze(20261216)
rooms = ((3, 3, 9, 7), (31, 3, 37, 7), (15, 11, 25, 17), (3, 21, 9, 25), (31, 21, 37, 25))   # 部屋 5（迷路を広げて、つなげる）
for x0, y0, x1, y1 in rooms: g.carve(x0, y0, x1, y1)
g.g[30][21] = 'E'; spawn = (21, 29)   # 迷路の出発のセルは、最下段の中央。その南の壁が出口
# T = 机（書庫・実験室）。罠 ^ = トゲ（部屋の入口の近く）。敵: m = メイジ〔4〕・a = アシッドスライム〔2〕・w = ウィルオーウィスプ〔2〕・s = スライム〔1〕・q = クイックシルバースライム〔4〕
for x, y in ((5, 4), (7, 4), (33, 4), (35, 4), (18, 13), (22, 13), (18, 15), (22, 15), (5, 22), (7, 22)): g.g[y][x] = 'T'
rnd = random.Random(11)
far = sorted((c for c, d in depth.items() if d >= 6 and g.g[c[1]][c[0]] == '0'), key=lambda c: rnd.random())
for i, (x, y) in enumerate(far[:14]): g.g[y][x] = 'mawsmawsmawsm'[i] if i < 13 else 'q'
for x, y in ((12, 14), (28, 14), (20, 9), (20, 19), (9, 9), (31, 9), (9, 19), (31, 19)): g.put(x, y, '^')
for x, y in ((20, 13), (23, 15)): g.put(x, y, 'm')
g.put(6, 5, 'a'); g.put(34, 5, 'w'); g.put(34, 23, 'q')
for x, y in ((3, 3), (9, 3), (31, 3), (37, 3), (15, 11), (25, 11), (3, 21), (37, 21)): g.g[y][x] = 'f'
g.put(4, 6, 'C'); g.put(36, 6, 'C'); g.put(35, 24, 'C'); g.put(5, 24, 'C')
farthest = max(depth, key=depth.get); g.g[farthest[1]][farthest[0]] = 'C'
write_map('academy_cellar.json', 'academy_cellar', '魔導学院の地下 (Academy Cellar)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mageStone', 'ambientLight': 0x8a80a8, 'directionalLight': 0xd0c8f0, 'fogColor': 0x120e1c, 'skyColor': 0x0a0810},
          {'1': 'mage_wall', '^': 'spike_trap', 'E': 'academy_cellar_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table'},
          {'m': 'mage', 'a': 'acid_slime', 'w': 'will_o_wisp', 's': 'slime', 'q': 'quicksilver_slime'}, 5)
