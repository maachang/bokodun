"""砂に埋もれた神殿（`public/data/maps/sand_temple.json`）。台帳: C・B・K の C ランクのダンジョン（部 40・罠 40・迷 20）。ボス: サイクロプス（敵データ rank 8。体が高いので天井 8）。入口は 8-11（w_07_10）。
ユーザー指示 2026-12-15「おまかせ」。砂岩の神殿。柱の広間・トゲの通路・曲がりくねった通路（迷）。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 柱の大広間（サソリ・砂ネズミ・ガーゴイル）／西の曲がりくねった通路（迷。奥に宝物庫）／東の部屋（スケルトン）／北のトゲの通路 → 奥の大神殿（サイクロプス・宝箱）。
使い方: python3 scripts/world/sand_temple.py"""
from cave_common import Grid, write_map

g = Grid(44, 34)
g.carve(16, 27, 28, 31)    # 入口の広間
g.carve(21, 22, 23, 26)    # トゲの通路
g.carve(10, 15, 34, 21)    # 柱の大広間
for x in (13, 17, 27, 31):
    for y in (17, 19): g.g[y][x] = '1'   # 柱
g.carve(2, 18, 9, 18); g.carve(2, 12, 2, 18); g.carve(2, 12, 7, 12); g.carve(7, 6, 7, 12); g.carve(2, 6, 7, 6)   # 西の曲がりくねった通路（迷）
g.carve(2, 2, 5, 5)        # 西の宝物庫
g.carve(35, 18, 36, 18); g.carve(37, 13, 41, 22)   # 東の部屋
g.carve(21, 10, 23, 14)    # 北のトゲの通路
g.carve(10, 1, 34, 9)      # 奥の大神殿
spawn = g.exit_south(22, 27)
# 石棺 S。罠 ^ = トゲ。敵: c = サソリ〔4〕・r = 砂ネズミ〔1〕・g = ガーゴイル〔5〕・s = スケルトン〔3〕・K = サイクロプス〔8・ボス〕
for x, y in ((39, 14), (39, 21)): g.g[y][x] = 'S'
for x, y in ((22, 23), (21, 24), (23, 25), (22, 11), (21, 13), (4, 12), (7, 9), (38, 18)): g.g[y][x] = '^'
for x, y in ((17, 29), (27, 29)): g.put(x, y, 'r')
for x, y in ((15, 17), (29, 17), (22, 16), (22, 20)): g.put(x, y, 'c')
for x, y in ((20, 18), (24, 18)): g.put(x, y, 'g')
for x, y in ((5, 18), (3, 8)): g.put(x, y, 'r')
g.put(4, 4, 's')
for x, y in ((39, 16), (39, 20), (40, 18)): g.put(x, y, 's')
g.put(22, 4, 'K')
for x, y in ((17, 28), (27, 28), (11, 15), (33, 15), (11, 1), (33, 1), (22, 15)): g.put(x, y, 'f')
g.put(3, 2, 'C'); g.put(5, 2, 'C'); g.put(41, 22, 'C'); g.put(12, 2, 'C'); g.put(32, 2, 'C')
write_map('sand_temple.json', 'sand_temple', '砂に埋もれた神殿 (Sand-Buried Temple)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffSand', 'ambientLight': 0x9a8a68, 'directionalLight': 0xffe0a0, 'fogColor': 0x181208, 'skyColor': 0x0c0a04},
          {'1': 'cliff_sandstone_wall', '^': 'spike_trap', 'E': 'sand_temple_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone'},
          {'c': 'scorpion', 'r': 'sand_rat', 'g': 'gargoyle', 's': 'skeleton', 'K': 'cyclops'}, 8)
