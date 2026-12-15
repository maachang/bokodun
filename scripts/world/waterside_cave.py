"""水辺の洞窟（`public/data/maps/waterside_cave.json`）。台帳: D の F ランクの洞窟（洞 100）・ボスなし。入口は 12-8（w_11_07）。
ユーザー指示 2026-12-15「おまかせ」。水辺: 深い水の池（通れない）と浅い水たまり（歩ける）。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/waterside_cave.py"""
from cave_common import Grid, write_map

g = Grid(36, 28)
g.path([(18, 23, 4.0), (20, 18, 2.5), (25, 13, 3.5), (18, 8, 3.5), (10, 8, 3.0), (7, 14, 2.5), (11, 19, 3.0)])
g.disk(25, 13, 2.9, 'w'); g.disk(25, 13, 1.5, 'W')   # 池（深い水のまわりは、浅い水）
g.disk(18, 8, 1.8, 'w'); g.disk(10, 8, 1.5, 'w')     # 浅い水たまり
spawn = g.exit_south(18, 23)
# t = ポイズントード〔2〕・b = 大コウモリ〔2〕・m = マリア・モスキート〔2〕・a = アシッドスライム〔2〕
for x, y in ((21, 17), (14, 8), (8, 12)): g.put(x, y, 't')
for x, y in ((24, 9), (12, 18), (17, 12)): g.put(x, y, 'b')
for x, y in ((28, 14), (10, 5)): g.put(x, y, 'm')
for x, y in ((7, 16), (19, 6)): g.put(x, y, 'a')
for x, y in ((14, 22), (22, 22), (21, 10), (8, 10)): g.put(x, y, 'f')
g.put(7, 17, 'C'); g.put(29, 15, 'C')
write_map('waterside_cave.json', 'waterside_cave', '水辺の洞窟 (Waterside Cave)', g, spawn,
          {'floorType': 'rock', 'ceilingTexture': 'mossyStone', 'ambientLight': 0x6fa8a8, 'directionalLight': 0xc0f0f0, 'fogColor': 0x0c2428, 'skyColor': 0x081a1c},
          {'1': 'mossy_stone_wall', 'W': 'water', 'w': 'water_shallow', 'E': 'waterside_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'t': 'poison_toad', 'b': 'giant_bat', 'm': 'maria_mosquito', 'a': 'acid_slime'}, 5)
