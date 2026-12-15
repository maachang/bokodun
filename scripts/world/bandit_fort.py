"""辺境の盗賊砦（`public/data/maps/bandit_fort.json`）。台帳: H・J の E ランクの盗賊のたまり（部 70・罠 30）。ボス: 山賊のリーダー（敵データ rank 5）。入口は 10-6（w_09_05）。
ユーザー指示 2026-12-15「おまかせ」。木の壁の砦（部屋つなぎ型）。通路にトゲの罠。形・敵・数値はすべて草案（仮）。
構成: 入口の土間 → トゲのある通路 → 中庭の広間（山賊・ならず者）→ 西・東の兵舎（寝床・宝箱）／北の頭目の部屋（山賊のリーダー・宝箱 2）。
使い方: python3 scripts/world/bandit_fort.py"""
from cave_common import Grid, write_map

g = Grid(40, 30)
g.carve(14, 22, 26, 28)    # 入口の土間
g.carve(19, 16, 21, 21)    # 通路（トゲ）
g.carve(8, 9, 32, 15)      # 中庭の広間
g.carve(19, 6, 21, 8)      # 頭目の部屋への通路
g.carve(13, 1, 27, 5)      # 頭目の部屋
g.carve(5, 10, 7, 14); g.carve(1, 9, 4, 15)     # 西の兵舎
g.carve(33, 10, 35, 14); g.carve(36, 9, 38, 15)  # 東の兵舎
spawn = g.exit_south(20, 24)
# 家具: T = 机・X = 木箱・B = 寝床。罠: ^ = トゲ。敵: a = 山賊の下っ端〔2〕・t = モヒカンのならず者〔2〕・s = シーフ〔3〕・w = ソードマン〔3〕・L = 山賊のリーダー〔5・ボス〕
for x, y in ((11, 11), (12, 11), (28, 13), (29, 13)): g.g[y][x] = 'T'
for x, y in ((9, 10), (31, 10), (2, 10), (37, 10), (15, 23), (25, 23)): g.g[y][x] = 'X'
for x, y in ((2, 14), (37, 14), (15, 2), (25, 2)): g.g[y][x] = 'B'
for x, y in ((19, 18), (21, 19), (20, 20)): g.g[y][x] = '^'
for x, y in ((12, 13), (28, 11), (16, 14), (24, 10), (20, 12)): g.put(x, y, 'a')
for x, y in ((10, 14), (30, 14)): g.put(x, y, 't')
for x, y in ((3, 12), (37, 12)): g.put(x, y, 's')
for x, y in ((18, 10), (22, 14)): g.put(x, y, 'w')
g.put(20, 3, 'L')
for x, y in ((14, 26), (26, 26), (8, 9), (32, 9), (14, 1), (26, 1)): g.put(x, y, 'f')
g.put(1, 15, 'C'); g.put(38, 15, 'C'); g.put(17, 3, 'C'); g.put(23, 3, 'C')
write_map('bandit_fort.json', 'bandit_fort', '辺境の盗賊砦 (Frontier Bandit Fort)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'woodWall', 'ambientLight': 0x9a8668, 'directionalLight': 0xffd8a0, 'fogColor': 0x1a1208, 'skyColor': 0x100a04},
          {'1': 'wooden_wall', '^': 'spike_trap', 'E': 'bandit_fort_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table', 'X': 'crate', 'B': 'bed'},
          {'a': 'bandit_grunt', 't': 'mohawk_thug', 's': 'thief', 'w': 'swordsman', 'L': 'bandit_leader'}, 5)
