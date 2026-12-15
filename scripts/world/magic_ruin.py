"""魔導の古代遺跡（`public/data/maps/magic_ruin.json`）。台帳: H・J の E ランクのダンジョン（部 40・罠 40・迷 20）。ボス: スライムエンペラー（敵データ rank 6）。入口は 9-8（w_08_07）。
ユーザー指示 2026-12-15「おまかせ」。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 中央の講堂（机・魔導師・スライム）／西の 1 マス幅の曲がりくねった通路（迷。奥に宝物庫）／東の守りの間（ガーゴイル）／北の通路（トゲ）→ 奥の大広間（スライムエンペラー・宝箱 2）。
使い方: python3 scripts/world/magic_ruin.py"""
from cave_common import Grid, write_map

g = Grid(44, 34)
g.carve(16, 27, 28, 31)    # 入口の広間
g.carve(21, 22, 23, 26)    # トゲの通路
g.carve(10, 15, 34, 21)    # 中央の講堂
g.carve(2, 18, 9, 18); g.carve(2, 12, 2, 18); g.carve(2, 12, 7, 12); g.carve(7, 6, 7, 12); g.carve(2, 6, 7, 6)   # 西の曲がりくねった通路（迷）
g.carve(2, 2, 5, 5)        # 西の宝物庫
g.carve(35, 18, 36, 18); g.carve(37, 14, 41, 22)   # 東の守りの間
g.carve(21, 9, 23, 14)     # 北の通路（トゲ）
g.carve(12, 2, 32, 8)      # 奥の大広間
spawn = g.exit_south(22, 27)
# 机 T。罠 ^ = トゲ。敵: s = スライム〔1〕・a = アシッドスライム〔2〕・q = クイックシルバースライム〔4〕・m = メイジ〔4〕・g = ガーゴイル〔5〕・K = スライムエンペラー〔6・ボス〕
for x, y in ((13, 17), (14, 17), (13, 19), (14, 19), (30, 17), (31, 17), (30, 19), (31, 19)): g.g[y][x] = 'T'
for x, y in ((22, 23), (21, 24), (23, 25), (22, 11), (21, 13), (4, 12), (7, 9)): g.g[y][x] = '^'
for x, y in ((17, 29), (27, 29)): g.put(x, y, 's')
for x, y in ((18, 17), (26, 19), (22, 16)): g.put(x, y, 'a')
for x, y in ((20, 18), (24, 18)): g.put(x, y, 'm')
for x, y in ((5, 18), (3, 8)): g.put(x, y, 's')
g.put(4, 4, 'q')
for x, y in ((39, 16), (39, 20)): g.put(x, y, 'g')
for x, y in ((16, 4), (28, 4)): g.put(x, y, 'q')
g.put(22, 4, 'K')
for x, y in ((17, 28), (27, 28), (11, 15), (33, 15), (13, 2), (31, 2), (22, 15)): g.put(x, y, 'f')
g.put(3, 2, 'C'); g.put(5, 2, 'C'); g.put(40, 22, 'C'); g.put(14, 2, 'C'); g.put(30, 2, 'C')
write_map('magic_ruin.json', 'magic_ruin', '魔導の古代遺跡 (Ancient Magic Ruins)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mageStone', 'ambientLight': 0x8a80a8, 'directionalLight': 0xd0c8f0, 'fogColor': 0x120e1c, 'skyColor': 0x0a0810},
          {'1': 'mage_wall', '^': 'spike_trap', 'E': 'magic_ruin_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table'},
          {'s': 'slime', 'a': 'acid_slime', 'q': 'quicksilver_slime', 'm': 'mage', 'g': 'gargoyle', 'K': 'slime_emperor'}, 5)
