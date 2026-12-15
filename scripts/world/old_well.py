"""古井戸の迷宮（`public/data/maps/old_well.json`）。台帳: D の F ランクのダンジョン（迷 70・部 30）・ボスなし。入口は 11-8（w_10_07）。
ユーザー指示 2026-12-15「おまかせ」。迷路（通路 1 マス幅・固定の乱数）に、部屋 3 つ。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/old_well.py"""
import random
from cave_common import Grid, write_map

g = Grid(37, 29)
depth = g.maze(20261215)
for x0, y0, x1, y1 in ((3, 3, 7, 7), (29, 3, 33, 7), (15, 11, 21, 15)):   # 部屋（迷路を広げて、つなげる）
    g.carve(x0, y0, x1, y1)
g.g[28][19] = 'E'; spawn = (19, 27)   # 迷路の出発のセルは、最下段の中央（x 19・y 27）。その南の壁が出口
# z = ゾンビ〔2〕・w = ウィルオーウィスプ〔2〕・r = 大ねずみ〔1〕・o = ゴブリンソルジャー〔2〕。出発点から遠い通路・部屋に、決まった乱数で置く
rnd = random.Random(7)
far = sorted((c for c, d in depth.items() if d >= 8 and g.g[c[1]][c[0]] == '0'), key=lambda c: (rnd.random()))
for i, (x, y) in enumerate(far[:12]): g.g[y][x] = 'zwrozwrozwro'[i]
g.put(5, 5, 'C'); g.put(31, 5, 'C')   # 宝箱は、東西の部屋の中
for x, y in ((3, 3), (7, 3), (29, 3), (33, 3), (15, 11), (21, 11)): g.g[y][x] = 'f'
farthest = max(depth, key=depth.get); g.g[farthest[1]][farthest[0]] = 'C'   # 一番遠い行き止まりにも宝箱
write_map('old_well.json', 'old_well', '古井戸の迷宮 (Old Well Maze)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'brick', 'ambientLight': 0x8a8a96, 'directionalLight': 0xe0e0f0, 'fogColor': 0x101018, 'skyColor': 0x08080c},
          {'1': 'brick_wall', 'E': 'old_well_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'z': 'zombie', 'w': 'will_o_wisp', 'r': 'giant_rat', 'o': 'goblin_soldier'}, 5)
