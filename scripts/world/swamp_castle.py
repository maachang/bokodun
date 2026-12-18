"""沼城（`public/data/maps/swamp_castle.json`）。台帳 5 章の変人枠: 湿地帯の沼城。住人は、話せるアンデッドのノーライフキング（NPC）。取引か戦闘を選べる〔js/game/parley.js〕。
ユーザー指示 2026-12-18「おまかせ」→ 質問への回答「沼城を、話せる NPC として作る」。形・敵・数値・入口の位置・セリフ・取引の品はすべて草案（仮）。
入口は 7-15（w_06_14）の北東の陸地。苔むした石の、暗い古城。部屋つなぎ型: 入口の広間 → 大広間（柱）→ 西・東の部屋（石棺・机）→ 北の玉座の間（ノーライフキングの NPC。宝箱）。
ノーライフキングは敵（ボス）ではなく NPC。『戦う』を選んだときだけ、敵（no_life_king）に変わる。城の中の配下は、通常の敵（スケルトン・ゾンビ・ゴースト・グール・バンシー・ファントム）。罠なし。
天井は、ノーライフキング（3.0）より 2 以上高い 6。
使い方: python3 scripts/world/swamp_castle.py"""
from cave_common import Grid, write_map

g = Grid(48, 40)
g.carve(18, 33, 30, 37)    # 入口の広間
g.carve(23, 29, 25, 32)    # 広間から北への通路
g.carve(8, 18, 40, 28)     # 大広間
for x in (12, 17, 22, 26, 31, 36):
    for y in (20, 26): g.g[y][x] = '1'   # 柱
g.carve(5, 23, 7, 24); g.carve(1, 19, 4, 28)       # 西の部屋
g.carve(41, 23, 43, 24); g.carve(44, 19, 46, 28)   # 東の部屋
g.carve(23, 13, 25, 17)    # 北の通路
g.carve(12, 2, 36, 12)     # 玉座の間
spawn = g.exit_south(24, 38)
# 石棺 S・机 T。敵: s = スケルトン剣士〔3〕・z = ゾンビ〔2〕・g = ゴースト〔4〕・u = グール〔4〕・b = バンシー〔5〕・p = ファントム〔5〕
for x, y in ((2, 20), (2, 23), (2, 27), (45, 20), (45, 23), (45, 27)): g.g[y][x] = 'S'
for x, y in ((3, 21), (3, 26), (44, 21), (44, 26)): g.g[y][x] = 'T'
for x, y in ((21, 35), (27, 35)): g.put(x, y, 'z')
for x, y in ((10, 21), (38, 21), (10, 26), (38, 26)): g.put(x, y, 's')
for x, y in ((15, 23), (33, 23), (24, 22)): g.put(x, y, 'g')
for x, y in ((3, 23), (45, 25)): g.put(x, y, 'u')
for x, y in ((19, 26), (29, 20)): g.put(x, y, 'z')
for x, y in ((3, 27), (45, 21)): g.put(x, y, 'b')
for x, y in ((24, 15), (18, 10), (30, 10)): g.put(x, y, 'p')
for x, y in ((20, 34), (28, 34), (9, 19), (39, 19), (9, 27), (39, 27), (24, 18), (16, 4), (32, 4), (24, 11)): g.put(x, y, 'f')
g.put(2, 25, 'C'); g.put(45, 22, 'C'); g.put(14, 3, 'C'); g.put(34, 3, 'C')
write_map('swamp_castle.json', 'swamp_castle', '沼城 (Swamp Castle)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mossyStone', 'ambientLight': 0x4a5e4a, 'directionalLight': 0x90b090, 'fogColor': 0x080e0a, 'skyColor': 0x040806, 'fogNear': 5, 'fogFar': 26},
          {'1': 'mossy_stone_wall', 'E': 'swamp_castle_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone', 'T': 'table'},
          {'s': 'skeleton', 'z': 'zombie', 'g': 'ghost', 'u': 'ghoul', 'b': 'banshee', 'p': 'phantom'}, 6,
          npcs=[{'id': 'no_life_king_npc', 'x': 24, 'z': 5}])
