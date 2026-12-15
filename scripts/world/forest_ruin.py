"""樹海の遺跡（`public/data/maps/forest_ruin.json`）。台帳: E・G の D ランクのダンジョン（部 40・罠 30・暗 30）・ボスなし。入口は 7-5（w_06_04）。
ユーザー指示 2026-12-15「おまかせ」。苔むした石の遺跡。暗め（霧が近い）。通路にトゲの罠。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 柱の並ぶ大広間 → 西の小部屋 2 つ・東の小部屋 2 つ（それぞれ通路でつなぐ）／北の祭壇の間（宝箱）。
使い方: python3 scripts/world/forest_ruin.py"""
from cave_common import Grid, write_map

g = Grid(40, 30)
g.carve(15, 23, 25, 28)    # 入口の広間
g.carve(19, 18, 21, 22)    # 通路（トゲ）
g.carve(9, 9, 31, 17)      # 柱の大広間
for x in (12, 16, 24, 28):
    for y in (11, 15): g.g[y][x] = '1'   # 柱
g.carve(5, 13, 8, 13); g.carve(2, 10, 4, 16)       # 西の小部屋（通路 → 部屋）
g.carve(2, 4, 7, 8); g.carve(4, 9, 4, 9)           # 西の北の小部屋（西の小部屋の上）
g.carve(32, 13, 35, 13); g.carve(36, 10, 38, 16)   # 東の小部屋
g.carve(32, 4, 37, 8); g.carve(36, 9, 36, 9)       # 東の北の小部屋
g.carve(19, 6, 21, 8); g.carve(12, 1, 28, 5)       # 北の祭壇の間（トゲの通路）
spawn = g.exit_south(20, 25)
# 石棺 S（祭壇）。罠 ^ = トゲ。敵: s = スケルトン〔3〕・b = ジャイアントバット〔2〕・w = ウィルオーウィスプ〔2〕・z = ゾンビ〔2〕
for x, y in ((18, 2), (22, 2)): g.g[y][x] = 'S'
for x, y in ((20, 19), (19, 21), (21, 20), (6, 13), (7, 13), (33, 13), (34, 13), (20, 7), (19, 8), (21, 8)): g.g[y][x] = '^'
for x, y in ((14, 12), (26, 12), (14, 16), (26, 16), (20, 13)): g.put(x, y, 's')
for x, y in ((3, 12), (37, 12), (4, 6), (35, 6)): g.put(x, y, 'z')
for x, y in ((11, 10), (29, 10), (20, 3), (6, 8)): g.put(x, y, 'w')
for x, y in ((10, 16), (30, 16), (3, 15), (37, 15), (16, 3), (24, 3)): g.put(x, y, 'b')
for x, y in ((16, 24), (24, 24), (9, 9), (31, 9), (12, 1), (28, 1)): g.put(x, y, 'f')
g.put(3, 5, 'C'); g.put(36, 5, 'C'); g.put(2, 16, 'C'); g.put(38, 16, 'C'); g.put(20, 1, 'C')
write_map('forest_ruin.json', 'forest_ruin', '樹海の遺跡 (Forest Ruins)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mossyStone', 'ambientLight': 0x4a5a48, 'directionalLight': 0x90a890, 'fogColor': 0x0c1410, 'skyColor': 0x060a08, 'fogNear': 6, 'fogFar': 30},
          {'1': 'mossy_stone_wall', '^': 'spike_trap', 'E': 'forest_ruin_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone'},
          {'s': 'skeleton', 'b': 'giant_bat', 'w': 'will_o_wisp', 'z': 'zombie'}, 5)
