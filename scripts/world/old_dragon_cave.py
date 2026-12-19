"""竜の老爺の洞（`public/data/maps/old_dragon_cave.json`）。台帳 5 章の変人枠: 竜の老爺の洞（A 付近）。住人は、戦わない老ドラゴン（NPC）。素材や宝の依頼・会いに行く依頼の目的地〔js/game/parley.js〕。
ユーザー指示 2026-12-19「おまかせ」。山の高原の、静かで広い自然の洞窟。敵はいない（戦闘を選べるのは、魔女とノーライフキングだけ）。形・数値・セリフ・取引の品はすべて草案（仮）。
構成: 入口の道 → 南の広間 → 曲がった通路 → 北の大空洞（老ドラゴンの NPC・宝箱）。
入口は 3-15（w_02_14）。天井は、老ドラゴン（高さ 4.0）より 2 以上高い 8。
使い方: python3 scripts/world/old_dragon_cave.py"""
from cave_common import Grid, write_map

g = Grid(44, 40)
g.path([(22, 37, 3), (22, 33, 3), (22, 30, 8)])           # 入口の道 → 南の広間
g.path([(22, 24, 3), (16, 21, 3), (13, 17, 3)])           # 曲がった通路（西へ）
g.path([(13, 15, 3), (18, 12, 4), (22, 9, 10)])           # 北の大空洞へ
spawn = g.exit_south(22, 38)
for x, y in ((22, 35), (16, 29), (28, 29), (14, 19), (16, 12), (28, 9), (16, 8)): g.put(x, y, 'f')
g.put(17, 31, 'C'); g.put(28, 32, 'C'); g.put(30, 7, 'C'); g.put(14, 6, 'C')
write_map('old_dragon_cave.json', 'old_dragon_cave', '竜の老爺の洞 (Old Dragon Cave)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffGray', 'ambientLight': 0x6a6a6a, 'directionalLight': 0xd8d0c0, 'fogColor': 0x0e0e10, 'skyColor': 0x08080a},
          {'1': 'cliff_rock_wall', 'E': 'old_dragon_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {}, 8,
          npcs=[{'id': 'old_dragon', 'x': 22, 'z': 8}])
