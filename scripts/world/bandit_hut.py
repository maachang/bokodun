"""街道脇の山賊小屋（`public/data/maps/bandit_hut.json`）。台帳: D の F ランクの盗賊のたまり・ボスなし。入口は 10-10（w_09_09）の街道脇の木の壁の扉。
ユーザー指示 2026-12-15「おまかせ」。木の壁の小屋（部屋つなぎ型）。机・木箱・寝床を置く。形・敵・数値はすべて草案（仮）。
構成: 入口の土間（敵なし）→ 北への通路 → 広間（山賊の下っ端・ならず者）→ 西・東の部屋（木箱・宝箱）／北の頭目の部屋（寝床・宝箱 2。頭目はいない〔台帳: ボスなし〕）。
使い方: python3 scripts/world/bandit_hut.py"""
from cave_common import Grid, write_map

g = Grid(36, 28)
g.carve(12, 20, 24, 26)    # 入口の土間
g.carve(17, 15, 19, 19)    # 北への通路
g.carve(8, 9, 28, 14)      # 広間
g.carve(17, 7, 19, 8)      # 北の部屋への通路
g.carve(13, 2, 23, 6)      # 北の部屋（頭目の寝床）
g.carve(5, 10, 7, 13)      # 西の部屋へ（広間の西）
g.carve(2, 10, 4, 13)
g.carve(29, 10, 31, 13)    # 東の部屋へ（広間の東）
g.carve(32, 10, 34, 13)
spawn = g.exit_south(18, 22)
# 家具: T = 机・X = 木箱・B = 寝床。敵: a = 山賊の下っ端〔2〕・t = モヒカンのならず者〔2〕
for x, y in ((14, 11), (15, 11), (21, 12), (22, 12)): g.g[y][x] = 'T'
for x, y in ((9, 10), (27, 10), (3, 11), (33, 11), (13, 21), (23, 21)): g.g[y][x] = 'X'
for x, y in ((14, 3), (22, 3)): g.g[y][x] = 'B'
for x, y in ((11, 12), (25, 10), (18, 12), (14, 14), (24, 14)): g.put(x, y, 'a')
for x, y in ((9, 13), (28, 13), (18, 4)): g.put(x, y, 't')
for x, y in ((12, 26), (24, 26), (9, 9), (27, 9), (13, 2), (23, 2)): g.put(x, y, 'f')
g.put(3, 13, 'C'); g.put(33, 13, 'C'); g.put(16, 3, 'C'); g.put(20, 3, 'C')
write_map('bandit_hut.json', 'bandit_hut', '街道脇の山賊小屋 (Bandit Hut)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'woodWall', 'ambientLight': 0x9a8668, 'directionalLight': 0xffd8a0, 'fogColor': 0x1a1208, 'skyColor': 0x100a04},
          {'1': 'wooden_wall', 'E': 'bandit_hut_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table', 'X': 'crate', 'B': 'bed'},
          {'a': 'bandit_grunt', 't': 'mohawk_thug'}, 5)
