"""隠者の塔（`public/data/maps/hermit_tower.json`）。台帳 5 章の変人枠: 隠者の塔。住人は、世捨て人の賢者（NPC）。魔法や知識を教えてもらえる（上級魔法の解放）〔js/game/parley.js〕。
ユーザー指示 2026-12-19「おまかせ」。山奥の、静かな石の塔の 1 階。敵はいない（戦闘を選べるのは、魔女とノーライフキングだけ）。形・数値・セリフ・教える魔法はすべて草案（仮）。
構成: 入口の広間 → 通路 → 書庫（本棚・机・宝箱）→ 通路 → 奥の書斎（賢者の NPC・宝箱）。
入口は 11-14（w_10_13）。天井は 6（塔らしい高さ）。
使い方: python3 scripts/world/hermit_tower.py"""
from cave_common import Grid, write_map

g = Grid(36, 34)
g.carve(12, 28, 22, 32)    # 入口の広間
g.carve(16, 25, 18, 27)    # 通路
g.carve(5, 14, 29, 24)     # 書庫
g.carve(16, 11, 18, 13)    # 通路
g.carve(9, 2, 25, 10)      # 奥の書斎
spawn = g.exit_south(17, 33)
for x in range(6, 29, 2):
    if x != 17: g.g[14][x] = 'B'   # 書庫の北の本棚（通路の口は空ける）
for x in (6, 28):
    for y in (16, 18, 20, 22): g.g[y][x] = 'B'   # 書庫の東西の本棚
for x, y in ((11, 18), (11, 21), (23, 18), (23, 21)): g.g[y][x] = 'T'   # 机
for x in (10, 12, 14, 20, 22, 24): g.g[2][x] = 'B'   # 書斎の北の本棚
for x, y in ((14, 30), (20, 30), (8, 15), (26, 15), (8, 23), (26, 23), (14, 8), (20, 8), (11, 4), (23, 4)): g.put(x, y, 'f')
g.put(7, 17, 'C'); g.put(27, 21, 'C'); g.put(10, 8, 'C'); g.put(24, 8, 'C')
write_map('hermit_tower.json', 'hermit_tower', '隠者の塔 (Hermit Tower)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mageStone', 'ambientLight': 0x8a7a60, 'directionalLight': 0xe0c898, 'fogColor': 0x14100a, 'skyColor': 0x0a0806, 'fogNear': 8, 'fogFar': 36},
          {'1': 'mage_wall', 'E': 'hermit_tower_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'B': 'bookshelf_stone', 'T': 'table'},
          {}, 6,
          npcs=[{'id': 'hermit_sage', 'x': 17, 'z': 5}])
