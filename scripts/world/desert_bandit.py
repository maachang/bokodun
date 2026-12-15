"""砂漠の盗賊団（`public/data/maps/desert_bandit.json`）。台帳: C・B・K の C ランクの盗賊のたまり（部 60・罠 40）。ボス: 山賊のボス（敵データ rank 8）。入口は 9-11（w_08_10）。
ユーザー指示 2026-12-15「おまかせ」。土壁の砦（部屋つなぎ型）。通路・部屋にトゲの罠が多い。形・敵・数値はすべて草案（仮）。
構成: 入口の土間 → トゲの通路 → 中庭の広間 → 西の兵舎・東の兵舎（トゲの通路）／北の通路（トゲ）→ 首領の間（山賊のボス・宝箱）。
使い方: python3 scripts/world/desert_bandit.py"""
from cave_common import Grid, write_map

g = Grid(44, 32)
g.carve(16, 25, 28, 30)    # 入口の土間
g.carve(21, 20, 23, 24)    # 通路（トゲ）
g.carve(9, 11, 35, 19)     # 中庭の広間
g.carve(6, 14, 8, 15); g.carve(2, 11, 5, 18)       # 西の兵舎（トゲの通路）
g.carve(36, 14, 38, 15); g.carve(39, 11, 42, 18)   # 東の兵舎（トゲの通路）
g.carve(21, 7, 23, 10); g.carve(11, 1, 33, 6)      # 北の通路（トゲ）→ 首領の間
spawn = g.exit_south(22, 27)
# 机 T・木箱 X・寝床 B。罠 ^ = トゲ。敵: a = 山賊の下っ端〔2〕・t = モヒカンのならず者〔2〕・s = シーフ〔3〕・w = ソードマン〔3〕・c = サソリ〔4〕・K = 山賊のボス〔8・ボス〕
for x, y in ((13, 13), (14, 13), (30, 13), (31, 13)): g.g[y][x] = 'T'
for x, y in ((10, 12), (34, 12), (3, 12), (40, 12), (17, 26), (27, 26)): g.g[y][x] = 'X'
for x, y in ((3, 17), (5, 17), (40, 17), (42, 17)): g.g[y][x] = 'B'
for x, y in ((22, 21), (21, 22), (23, 23), (22, 24), (7, 14), (7, 15), (37, 14), (37, 15), (22, 8), (21, 9), (23, 9), (12, 15), (32, 15)): g.g[y][x] = '^'
for x, y in ((14, 17), (30, 17), (19, 13), (25, 17), (22, 15)): g.put(x, y, 'a')
for x, y in ((11, 18), (33, 12), (17, 17)): g.put(x, y, 't')
for x, y in ((3, 14), (40, 14), (4, 17)): g.put(x, y, 's')
for x, y in ((18, 4), (26, 4), (22, 17)): g.put(x, y, 'w')
for x, y in ((20, 12), (28, 18)): g.put(x, y, 'c')
g.put(22, 3, 'K')
for x, y in ((17, 27), (27, 27), (9, 11), (35, 11), (12, 1), (32, 1), (2, 11), (42, 11)): g.put(x, y, 'f')
g.put(2, 18, 'C'); g.put(42, 18, 'C'); g.put(14, 2, 'C'); g.put(30, 2, 'C')
write_map('desert_bandit.json', 'desert_bandit', '砂漠の盗賊団 (Desert Bandit Fort)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffSand', 'ambientLight': 0xa89068, 'directionalLight': 0xffd8a0, 'fogColor': 0x1a1208, 'skyColor': 0x100a04},
          {'1': 'ochre_wall', '^': 'spike_trap', 'E': 'desert_bandit_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table', 'X': 'crate', 'B': 'bed'},
          {'a': 'bandit_grunt', 't': 'mohawk_thug', 's': 'thief', 'w': 'swordsman', 'c': 'scorpion', 'K': 'bandit_boss'}, 5)
