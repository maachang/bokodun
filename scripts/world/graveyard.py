"""荒れ墓地（`public/data/maps/graveyard.json`）。台帳: H・J の E ランクの死霊のたまり（部 50・暗 50）・ボスなし。入口は 10-7（w_09_06）。
ユーザー指示 2026-12-15「おまかせ」。暗い地下墓所（部屋つなぎ型）。霧が濃く、遠くが見えない（暗闇。明かりの救済は未決）。形・敵・数値はすべて草案（仮）。
構成: 入口の広間（敵なし・松明あり）→ 北の通路 → 墓所の広間（石棺・ゾンビ・スケルトン）→ 西・東の納骨室（宝箱）／北の奥の間（ゴースト・グール）。
使い方: python3 scripts/world/graveyard.py"""
from cave_common import Grid, write_map

g = Grid(36, 28)
g.carve(12, 21, 24, 26)    # 入口の広間
g.carve(17, 16, 19, 20)    # 北への通路
g.carve(8, 9, 28, 15)      # 墓所の広間
g.carve(17, 7, 19, 8)      # 奥の間への通路
g.carve(11, 1, 25, 6)      # 奥の間
g.carve(5, 11, 7, 13); g.carve(2, 10, 4, 14)     # 西の納骨室
g.carve(29, 11, 31, 13); g.carve(32, 10, 34, 14)  # 東の納骨室
spawn = g.exit_south(18, 22)
# S = 石棺（通れない）。敵: z = ゾンビ〔2〕・k = スケルトン剣士〔3〕・w = ウィルオーウィスプ〔2〕・h = ゴースト〔4〕・g = グール〔4〕。入口の広間・通路には置かない
for x, y in ((11, 11), (13, 11), (11, 13), (13, 13), (23, 11), (25, 11), (23, 13), (25, 13), (3, 12), (33, 12), (14, 3), (22, 3)): g.g[y][x] = 'S'
for x, y in ((9, 10), (16, 13), (27, 14), (20, 10)): g.put(x, y, 'z')
for x, y in ((18, 12), (10, 15), (26, 9)): g.put(x, y, 'k')
for x, y in ((14, 9), (22, 15)): g.put(x, y, 'w')
for x, y in ((14, 5), (22, 5)): g.put(x, y, 'h')
g.put(18, 3, 'g')
for x, y in ((12, 21), (24, 21)): g.g[y][x] = 'f'   # 暗い。松明は、入口の広間の 2 本だけ
g.put(3, 14, 'C'); g.put(33, 14, 'C')
write_map('graveyard.json', 'graveyard', '荒れ墓地 (Ruined Graveyard)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mossyStone', 'ambientLight': 0x3a4050, 'directionalLight': 0x808aa8, 'fogColor': 0x080a10, 'skyColor': 0x04060a, 'fogNear': 5, 'fogFar': 26},
          {'1': 'mossy_stone_wall', 'S': 'sarcophagus_stone', 'E': 'graveyard_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'z': 'zombie', 'k': 'skeleton', 'w': 'will_o_wisp', 'h': 'ghost', 'g': 'ghoul'}, 5)
