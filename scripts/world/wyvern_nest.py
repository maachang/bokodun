"""ワイバーンの巣（`public/data/maps/wyvern_nest.json`）。台帳: I・F の A ランクの魔物の巣（ワイバーン）（広 80・洞 20）。ボス: グリーンドラゴン（敵データ rank 9・boss）。入口は 10-17（w_09_16）。
ユーザー指示 2026-12-17「おまかせ」。灰色の岩の、とても広い吹き抜けの洞窟（大きな円をつなぐ）。罠はなし（台帳に罠の割合がない）。形・敵・数値はすべて草案（仮）。
構成: 入口の道 → 南の大広間（ドラゴンフライ・グリフォン）→ 西の巣・東の巣（ワイバーンの群れ・宝箱）→ 中央の大空洞（ワイバーン）→ 北の奥のグリーンドラゴンの間（宝箱）。
天井は、いちばん背の高いグリーンドラゴン（6.5）より 2 以上高い 9。
使い方: python3 scripts/world/wyvern_nest.py"""
from cave_common import Grid, write_map

g = Grid(60, 46)
g.path([(30, 43, 4), (30, 39, 4), (30, 34, 11)])          # 入口の道 → 南の大広間
g.path([(22, 30, 6), (14, 25, 8), (11, 18, 7)])           # 西の巣
g.path([(38, 30, 6), (46, 25, 8), (49, 18, 7)])           # 東の巣
g.path([(30, 27, 5), (30, 20, 9), (30, 14, 8)])           # 中央の大空洞
g.path([(30, 12, 4), (30, 8, 4), (30, 5, 6)])             # 北の奥のグリーンドラゴンの間
spawn = g.exit_south(30, 40)
# 敵: y = ワイバーン〔7〕・d = ドラゴンフライ〔5〕・r = グリフォン〔7〕・l = リザードマン〔4〕・G = グリーンドラゴン〔9・ボス〕
for x, y in ((26, 33), (34, 33), (30, 30)): g.put(x, y, 'd')
for x, y in ((24, 36), (36, 36)): g.put(x, y, 'r')
for x, y in ((14, 25), (11, 18), (9, 21), (16, 20)): g.put(x, y, 'y')
for x, y in ((46, 25), (49, 18), (51, 21), (44, 20)): g.put(x, y, 'y')
for x, y in ((28, 20), (33, 18), (30, 15)): g.put(x, y, 'y')
for x, y in ((12, 27), (48, 27), (22, 28)): g.put(x, y, 'd')
for x, y in ((38, 28), (30, 24)): g.put(x, y, 'l')
g.put(30, 5, 'G')
for x, y in ((30, 41), (21, 33), (39, 33), (16, 26), (44, 26), (30, 22), (24, 17), (36, 17), (30, 9), (27, 4), (33, 4)): g.put(x, y, 'f')
g.put(8, 16, 'C'); g.put(52, 16, 'C'); g.put(11, 22, 'C'); g.put(49, 22, 'C'); g.put(26, 3, 'C'); g.put(34, 3, 'C')
write_map('wyvern_nest.json', 'wyvern_nest', 'ワイバーンの巣 (Wyvern Nest)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffGray', 'ambientLight': 0x6a7a62, 'directionalLight': 0xc8d8a8, 'fogColor': 0x0e120e, 'skyColor': 0x080a08},
          {'1': 'cliff_rock_wall', 'E': 'wyvern_nest_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'y': 'wyvern', 'd': 'dragonfly', 'r': 'griffon', 'l': 'lizardman', 'G': 'green_dragon'}, 9)
