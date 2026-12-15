"""大聖堂の地下（`public/data/maps/cathedral_crypt.json`）。台帳: C・B・K の B ランクのダンジョン（迷 30・部 30・罠 30・暗 10）。ボス: アーチデビル（敵データ rank 9。体が高いので天井 7）。入口は 9-15（w_08_14）。
ユーザー指示 2026-12-15「おまかせ」。レンガの大聖堂の地下（聖国の悪魔の巣）。トゲの通路・北西の迷路・礼拝堂と書庫の部屋・奥の大祭壇の間。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 身廊（柱の大広間）／南西の礼拝堂・南東の書庫／西の迷路（奥に宝物庫）／東の部屋 → トゲの通路 → 北の大祭壇の間（アーチデビル・宝箱）。
使い方: python3 scripts/world/cathedral_crypt.py"""
from cave_common import Grid, write_map

g = Grid(45, 38)
g.carve(17, 30, 27, 34)    # 入口の広間
g.carve(21, 25, 23, 29)    # トゲの通路
g.carve(12, 17, 32, 24)    # 身廊
for x in (15, 19, 25, 29):
    for y in (19, 22): g.g[y][x] = '1'   # 柱
g.carve(12, 30, 16, 31); g.carve(2, 26, 11, 34)    # 南西の礼拝堂
g.carve(28, 30, 32, 31); g.carve(33, 26, 43, 34)   # 南東の書庫
g.carve(33, 17, 43, 24)    # 東の部屋
g.carve(39, 10, 40, 16)    # 北のトゲの通路
g.carve(24, 1, 43, 9)      # 大祭壇の間
# 西の迷路（別の格子で彫って、北西に貼る）
mz = Grid(19, 15); mz.maze(7)
for y in range(15):
    for x in range(19):
        if mz.g[y][x] == '0': g.g[1 + y][1 + x] = '0'
g.carve(10, 15, 10, 18); g.carve(10, 18, 12, 18)   # 迷路の入口（身廊の西へ）
g.carve(19, 4, 20, 4); g.carve(21, 3, 22, 5)       # 迷路の東の端から入る、北の小部屋（宝物庫。大祭壇の間とは壁で隔てる）
spawn = g.exit_south(22, 31)
# 石棺 S・机 T。罠 ^ = トゲ。敵: p = 堕ちた司祭〔4〕・q = 堕ちた司祭（女）〔4〕・d = レッサーデーモン〔5〕・b = バロール〔6〕・G = ガーゴイル〔5〕・m = アークデーモン〔8〕・D = アーチデビル〔9・ボス〕
for x, y in ((22, 26), (21, 27), (23, 28), (22, 29), (39, 12), (40, 14), (39, 15), (11, 18), (18, 20), (26, 20)): g.g[y][x] = '^'
for x, y in ((4, 28), (4, 32), (8, 28), (8, 32)): g.g[y][x] = 'S'
for x, y in ((35, 28), (37, 28), (39, 28), (41, 28), (35, 32), (37, 32), (39, 32), (41, 32)): g.g[y][x] = 'T'
for x, y in ((18, 32), (26, 32)): g.put(x, y, 'p')
for x, y in ((14, 21), (30, 21), (22, 18)): g.put(x, y, 'p')
for x, y in ((6, 30), (9, 32)): g.put(x, y, 'q')
for x, y in ((22, 23), (34, 20), (41, 22)): g.put(x, y, 'd')
for x, y in ((38, 30), (40, 32)): g.put(x, y, 'd')
for x, y in ((12, 4), (6, 8), (14, 12)): g.put(x, y, 'd')
for x, y in ((17, 22), (27, 22)): g.put(x, y, 'G')
g.put(36, 20, 'b'); g.put(8, 14, 'b')
g.put(30, 3, 'm'); g.put(38, 6, 'm'); g.put(34, 4, 'D')
for x, y in ((18, 31), (26, 31), (13, 18), (31, 18), (5, 27), (9, 27), (36, 27), (40, 27), (25, 2), (42, 2), (25, 8), (42, 8), (22, 6)): g.put(x, y, 'f')
g.put(22, 4, 'C'); g.put(3, 34, 'C'); g.put(42, 34, 'C'); g.put(42, 18, 'C'); g.put(26, 2, 'C'); g.put(42, 3, 'C')
write_map('cathedral_crypt.json', 'cathedral_crypt', '大聖堂の地下 (Cathedral Crypt)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'brick', 'ambientLight': 0x6a6478, 'directionalLight': 0xb0a8c8, 'fogColor': 0x0e0a14, 'skyColor': 0x07050c, 'fogNear': 8, 'fogFar': 34},
          {'1': 'brick_wall', '^': 'spike_trap', 'E': 'cathedral_crypt_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone', 'T': 'table'},
          {'p': 'fallen_priest', 'q': 'fallen_priestess', 'd': 'lesser_demon', 'b': 'balor', 'G': 'gargoyle', 'm': 'arch_demon', 'D': 'arch_devil'}, 7)
