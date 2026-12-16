"""湖底の遺跡（`public/data/maps/lake_ruin.json`）。台帳: I・F の A ランクのダンジョン（罠 40・広 30・迷 30）。ボス: キングヒドラ（敵データ rank 10。体が高いので天井 10）。入口は 7-17（w_06_16）。
ユーザー指示 2026-12-16「おまかせ」。湖の底に沈んだ苔むした石の遺跡（青緑の霧）。トゲの通路・広い大広間・東西の迷路・南の部屋。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 大広間（柱・トゲ）／西と東の迷路（奥に宝箱）／南西・南東の部屋 → 北のトゲの通路 → 奥の大水神の間（キングヒドラ・ヒドラ・宝箱）。
使い方: python3 scripts/world/lake_ruin.py"""
from cave_common import Grid, write_map

g = Grid(48, 40)
g.carve(18, 33, 30, 37)    # 入口の広間
g.carve(23, 27, 25, 32)    # トゲの通路
g.carve(8, 15, 40, 26)     # 大広間
for x in (12, 17, 22, 26, 31, 36):
    for y in (18, 23): g.g[y][x] = '1'   # 柱
g.carve(16, 34, 17, 34); g.carve(2, 28, 15, 37)    # 南西の部屋
g.carve(31, 34, 32, 34); g.carve(33, 28, 45, 37)   # 南東の部屋
g.carve(23, 12, 25, 14)    # 北のトゲの通路
g.carve(19, 1, 29, 11)     # 大水神の間
deep = []
for ox, seed in ((1, 5), (30, 11)):   # 西と東の迷路（別の格子で彫って貼る）
    mz = Grid(17, 13); d = mz.maze(seed)
    for y in range(13):
        for x in range(17):
            if mz.g[y][x] == '0': g.g[1 + y][ox + x] = '0'
    sx, sy = max(d, key=d.get)
    deep.append((ox + sx, 1 + sy))
    g.carve(ox + 9, 13, ox + 9, 15)   # 迷路の入口（大広間の北へ）
spawn = g.exit_south(24, 34)
# 罠 ^ = トゲ。柱の位置・壁には置かない。敵: l = リザードマン〔4〕・n = ナーガ男〔5〕・N = ナーガ女〔5〕・t = スナッピングタートル〔4〕・v = ヴェノムスネーク〔5〕・H = ヒドラ〔8〕・K = キングヒドラ〔10・ボス〕
for x, y in ((24, 28), (23, 29), (25, 30), (24, 31), (24, 13), (23, 12), (25, 14), (14, 17), (20, 20), (29, 20), (34, 17), (14, 25), (38, 25), (27, 24), (19, 24), (9, 16)):
    if g.g[y][x] == '0': g.g[y][x] = '^'
for x, y in ((20, 35), (28, 35)): g.put(x, y, 'v')
for x, y in ((10, 20), (16, 20), (24, 20), (32, 20), (38, 20), (20, 25), (28, 25)): g.put(x, y, 'l')
for x, y in ((14, 22), (30, 22), (24, 17)): g.put(x, y, 'n')
for x, y in ((6, 31), (10, 35), (38, 31), (42, 35)): g.put(x, y, 't')
for x, y in ((8, 33), (36, 35)): g.put(x, y, 'N')
for x, y in ((6, 6), (14, 4), (38, 6), (44, 10)): g.put(x, y, 'v')
g.put(24, 8, 'H'); g.put(22, 5, 'H'); g.put(24, 3, 'K')
for x, y in ((19, 35), (29, 35), (10, 16), (38, 16), (4, 29), (14, 29), (35, 29), (44, 29), (20, 2), (28, 2), (20, 10), (28, 10)): g.put(x, y, 'f')
for x, y in deep: g.put(x, y, 'C')
g.put(3, 36, 'C'); g.put(44, 36, 'C'); g.put(21, 2, 'C'); g.put(27, 2, 'C')
write_map('lake_ruin.json', 'lake_ruin', '湖底の遺跡 (Lakebed Ruins)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mossyStone', 'ambientLight': 0x4a7a80, 'directionalLight': 0x90d0d8, 'fogColor': 0x06161c, 'skyColor': 0x041014, 'fogNear': 6, 'fogFar': 30},
          {'1': 'mossy_stone_wall', '^': 'spike_trap', 'E': 'lake_ruin_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'l': 'lizardman', 'n': 'naga_male', 'N': 'naga_female', 't': 'snapping_turtle', 'v': 'venom_snake', 'H': 'hydra', 'K': 'king_hydra'}, 10)
