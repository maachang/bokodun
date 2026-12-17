"""湖畔の幽霊城（`public/data/maps/ghost_castle.json`）。台帳: I・F の A ランクの死霊のたまり（暗 40・部 30・罠 30）。ボス: デュラハン（敵データ rank 8・boss。背 3.2 なので天井 6）。入口は 6-16（w_05_15）。
ユーザー指示 2026-12-17「おまかせ」。湖畔に建つ、青みのある石の古い城（死霊の巣）。とても暗い。部屋つなぎ型の城: 入口の広間 → トゲの通路 → 大広間（柱）／南西・南東の部屋（石棺）／西・東の部屋（机）→ 北のトゲの通路 → 玉座の間（デュラハン）と、その左右の部屋。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/ghost_castle.py"""
from cave_common import Grid, write_map

g = Grid(52, 42)
g.carve(20, 34, 32, 39)    # 入口の広間
g.carve(25, 29, 27, 33)    # トゲの通路
g.carve(10, 19, 42, 28)    # 大広間
for x in (14, 19, 24, 28, 33, 38):
    for y in (21, 26): g.g[y][x] = '1'   # 柱
g.carve(17, 35, 19, 35); g.carve(2, 31, 16, 38)    # 南西の部屋
g.carve(33, 35, 35, 35); g.carve(36, 31, 49, 38)   # 南東の部屋
g.carve(9, 23, 9, 24); g.carve(2, 19, 8, 28)       # 西の部屋
g.carve(43, 23, 43, 24); g.carve(44, 19, 50, 28)   # 東の部屋
g.carve(25, 13, 27, 18)    # 北のトゲの通路
g.carve(14, 1, 38, 12)     # 玉座の間
g.carve(11, 6, 13, 6); g.carve(2, 3, 10, 10)       # 北西の部屋
g.carve(39, 6, 41, 6); g.carve(42, 3, 50, 10)      # 北東の部屋
spawn = g.exit_south(26, 36)
# 石棺 S・机 T。罠 ^ = トゲ。敵: s = スケルトン剣士〔3〕・z = ゾンビ〔2〕・g = ゴースト〔4〕・u = グール〔4〕・b = バンシー〔5〕・p = ファントム〔5〕・D = デュラハン〔8・ボス〕
for x, y in ((26, 30), (25, 31), (27, 32), (26, 14), (25, 16), (27, 17), (16, 23), (36, 24), (22, 20), (30, 27), (9, 23), (43, 24), (26, 22)): g.g[y][x] = '^'
for x, y in ((5, 33), (9, 33), (13, 33), (5, 36), (9, 36), (13, 36)): g.g[y][x] = 'S'
for x, y in ((40, 33), (44, 33), (47, 33), (40, 36), (44, 36), (47, 36)): g.g[y][x] = 'S'
for x, y in ((4, 21), (4, 26), (6, 23), (46, 21), (46, 26), (48, 23)): g.g[y][x] = 'T'
for x, y in ((24, 36), (29, 37)): g.put(x, y, 'z')
for x, y in ((7, 32), (11, 37), (42, 37), (46, 32)): g.put(x, y, 's')
for x, y in ((12, 34), (38, 34)): g.put(x, y, 'u')
for x, y in ((12, 21), (21, 24), (31, 21), (40, 26)): g.put(x, y, 'g')
for x, y in ((6, 20), (48, 20)): g.put(x, y, 'z')
for x, y in ((6, 27), (48, 27)): g.put(x, y, 's')
for x, y in ((18, 8), (34, 8), (26, 11)): g.put(x, y, 'g')
for x, y in ((6, 7), (46, 7)): g.put(x, y, 'b')
for x, y in ((22, 5), (30, 5)): g.put(x, y, 'p')
g.put(26, 3, 'D')
for x, y in ((24, 35), (28, 35), (11, 23), (41, 23), (12, 32), (40, 32), (26, 20), (20, 11), (32, 11), (5, 5), (47, 5)): g.put(x, y, 'f')
g.put(3, 4, 'C'); g.put(49, 4, 'C'); g.put(3, 37, 'C'); g.put(49, 37, 'C'); g.put(16, 2, 'C'); g.put(36, 2, 'C')
write_map('ghost_castle.json', 'ghost_castle', '湖畔の幽霊城 (Lakeside Ghost Castle)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'lakeStone', 'ambientLight': 0x4a5470, 'directionalLight': 0x90a0c0, 'fogColor': 0x080a12, 'skyColor': 0x04060c, 'fogNear': 5, 'fogFar': 26},
          {'1': 'lake_wall', '^': 'spike_trap', 'E': 'ghost_castle_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone', 'T': 'table'},
          {'s': 'skeleton', 'z': 'zombie', 'g': 'ghost', 'u': 'ghoul', 'b': 'banshee', 'p': 'phantom', 'D': 'dullahan'}, 6)
