"""砂漠の地下墓所（`public/data/maps/desert_crypt.json`）。台帳: C・B・K の C ランクの死霊のたまり（暗 50・部 30・罠 20）。ボス: リッチ（敵データ rank 8）。入口は 7-11（w_06_10）。
ユーザー指示 2026-12-15「おまかせ」。砂岩の暗い地下墓所（霧が近い）。石棺の並ぶ部屋。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 石棺の大広間 → 西・東の納骨室（石棺・宝箱）／北の通路（トゲ）→ 奥の玄室（リッチ・宝箱）。
使い方: python3 scripts/world/desert_crypt.py"""
from cave_common import Grid, write_map

g = Grid(40, 32)
g.carve(15, 25, 25, 30)    # 入口の広間
g.carve(19, 20, 21, 24)    # 通路（トゲ）
g.carve(9, 11, 31, 19)     # 石棺の大広間
g.carve(6, 14, 8, 15); g.carve(2, 11, 5, 18)       # 西の納骨室
g.carve(32, 14, 34, 15); g.carve(35, 11, 38, 18)   # 東の納骨室
g.carve(19, 7, 21, 10); g.carve(12, 1, 28, 6)      # 北の通路（トゲ）→ 奥の玄室
spawn = g.exit_south(20, 27)
# 石棺 S。罠 ^ = トゲ。敵: s = スケルトン〔3〕・z = ゾンビ〔2〕・g = グール〔4〕・h = ゴースト〔4〕・v = レッサーヴァンパイア〔3〕・L = リッチ〔8・ボス〕
for x, y in ((12, 13), (16, 13), (24, 13), (28, 13), (12, 17), (16, 17), (24, 17), (28, 17), (3, 12), (3, 17), (37, 12), (37, 17)): g.g[y][x] = 'S'
for x, y in ((20, 21), (19, 23), (21, 22), (7, 14), (7, 15), (33, 14), (33, 15), (20, 8), (19, 9), (21, 9)): g.g[y][x] = '^'
for x, y in ((14, 15), (26, 15), (20, 12), (20, 18)): g.put(x, y, 's')
for x, y in ((4, 14), (36, 14), (10, 12), (30, 18)): g.put(x, y, 'z')
for x, y in ((18, 15), (22, 15), (5, 17)): g.put(x, y, 'g')
for x, y in ((14, 4), (26, 4), (37, 15)): g.put(x, y, 'h')
for x, y in ((10, 18), (30, 12)): g.put(x, y, 'v')
g.put(20, 3, 'L')
for x, y in ((16, 26), (24, 26), (9, 11), (31, 11), (13, 1), (27, 1)): g.put(x, y, 'f')
g.put(2, 18, 'C'); g.put(38, 18, 'C'); g.put(14, 2, 'C'); g.put(26, 2, 'C')
write_map('desert_crypt.json', 'desert_crypt', '砂漠の地下墓所 (Desert Crypt)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffSand', 'ambientLight': 0x6a5e50, 'directionalLight': 0xc0a880, 'fogColor': 0x100c08, 'skyColor': 0x080604, 'fogNear': 5, 'fogFar': 26},
          {'1': 'cliff_sandstone_wall', '^': 'spike_trap', 'E': 'desert_crypt_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone'},
          {'s': 'skeleton', 'z': 'zombie', 'g': 'ghoul', 'h': 'ghost', 'v': 'lesser_vampire', 'L': 'lich'}, 5)
