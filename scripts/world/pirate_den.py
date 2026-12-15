"""海賊のねぐら（`public/data/maps/pirate_den.json`）。台帳: E・G の D ランクの盗賊のたまり（部 60・罠 40）・ボスなし。入口は 13-11（w_12_10）。
ユーザー指示 2026-12-15「おまかせ」。木の壁の洞（部屋つなぎ型）。通路にトゲの罠。形・敵・数値はすべて草案（仮）。
構成: 入口の土間 → トゲの通路 → 中央の酒盛りの広間 → 西の倉庫・東の寝所（トゲの通路でつなぐ）／北の戦利品の間（宝箱）。
使い方: python3 scripts/world/pirate_den.py"""
from cave_common import Grid, write_map

g = Grid(40, 30)
g.carve(15, 23, 25, 28)    # 入口の土間
g.carve(19, 18, 21, 22)    # 通路（トゲ）
g.carve(10, 10, 30, 17)    # 酒盛りの広間
g.carve(7, 13, 9, 14); g.carve(2, 10, 6, 17)      # 西の倉庫（トゲの通路）
g.carve(31, 13, 33, 14); g.carve(34, 10, 38, 17)  # 東の寝所（トゲの通路）
g.carve(19, 6, 21, 9); g.carve(12, 1, 28, 5)      # 北の戦利品の間（トゲの通路）
spawn = g.exit_south(20, 25)
# 机 T・木箱 X・寝床 B。罠 ^ = トゲ。敵: p = 海賊の下っ端 A〔2〕・r = 海賊の下っ端 B〔2〕・t = シーフ〔3〕・w = ソードマン〔3〕
for x, y in ((14, 12), (15, 12), (25, 12), (26, 12)): g.g[y][x] = 'T'
for x, y in ((3, 11), (4, 11), (3, 16), (5, 16), (16, 24), (24, 24)): g.g[y][x] = 'X'
for x, y in ((35, 11), (37, 11), (35, 16), (37, 16)): g.g[y][x] = 'B'
for x, y in ((20, 19), (19, 21), (21, 20), (8, 13), (8, 14), (32, 13), (32, 14), (20, 7), (19, 8), (21, 8)): g.g[y][x] = '^'
for x, y in ((13, 15), (27, 15), (18, 13), (22, 16), (20, 12)): g.put(x, y, 'p')
for x, y in ((12, 11), (28, 11), (16, 16), (24, 16)): g.put(x, y, 'r')
for x, y in ((4, 14), (36, 14)): g.put(x, y, 't')
for x, y in ((17, 3), (23, 3), (36, 16)): g.put(x, y, 'w')
for x, y in ((16, 24), (24, 24), (10, 10), (30, 10), (13, 1), (27, 1), (2, 10), (38, 10)): g.put(x, y, 'f')
g.put(3, 17, 'C'); g.put(37, 17, 'C'); g.put(14, 2, 'C'); g.put(20, 2, 'C'); g.put(26, 2, 'C')
write_map('pirate_den.json', 'pirate_den', '海賊のねぐら (Pirate Den)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'woodWall', 'ambientLight': 0x8a7a68, 'directionalLight': 0xffd0a0, 'fogColor': 0x101418, 'skyColor': 0x080c10},
          {'1': 'wooden_wall', '^': 'spike_trap', 'E': 'pirate_den_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table', 'X': 'crate', 'B': 'bed'},
          {'p': 'pirate_grunt_a', 'r': 'pirate_grunt_b', 't': 'thief', 'w': 'swordsman'}, 5)
