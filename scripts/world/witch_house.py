"""魔女の館（`public/data/maps/witch_house.json`）。台帳 5 章の変人枠: 魔女の館（G の大森林）。住人は森の魔女（NPC。正体は高齢の女性のノーライフキング）。薬・呪いの依頼・怒らせると戦闘。
ユーザー指示 2026-12-19「おまかせ」→「魔女の館（私の案で仮に作る）」。入口は 8-5（w_07_04）。
流れ（草案・仮。あとで直す）: ふだんは、薬を売る森の魔女（話す・薬を買う）。『戦う』を選ぶと、魔女が正体（ノーライフキング〔女性〕）を現して襲いかかる〔js/game/parley.js〕。
木の館の、薬草と薬瓶の部屋（敵なし）。形・数値・セリフ・取引の品はすべて草案（仮）。
構成: 入口の広間 → 通路 → 居間（魔女の NPC・机・寝台・宝箱）。天井は、女性のノーライフキング（3.0）より 2 以上高い 5。
使い方: python3 scripts/world/witch_house.py"""
from cave_common import Grid, write_map

g = Grid(34, 30)
g.carve(10, 22, 22, 27)    # 入口の広間
g.carve(15, 19, 17, 21)    # 通路
g.carve(6, 8, 26, 18)      # 居間
spawn = g.exit_south(16, 29)
for x, y in ((12, 12), (20, 12)): g.g[y][x] = 'T'   # 机（調合台）
g.g[16][8] = 'B'; g.g[16][9] = 'B'                  # 寝台
for x, y in ((25, 17), (7, 10), (24, 24), (12, 24)): g.g[y][x] = 'X'   # 木箱
for x, y in ((7, 9), (25, 9), (13, 9), (19, 9), (8, 18), (24, 18), (11, 23), (21, 23), (16, 20)): g.put(x, y, 'f')
g.put(8, 12, 'C'); g.put(24, 14, 'C')
write_map('witch_house.json', 'witch_house', '魔女の館 (Witch House)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'woodWall', 'ambientLight': 0x8a7a68, 'directionalLight': 0xffd0a0, 'fogColor': 0x0e1410, 'skyColor': 0x080c08},
          {'1': 'wooden_wall', 'E': 'witch_house_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table', 'X': 'crate', 'B': 'bed'},
          {}, 5,
          npcs=[{'id': 'forest_witch', 'x': 16, 'z': 12}])
