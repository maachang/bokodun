"""砂漠の蠍の巣（`public/data/maps/scorpion_nest.json`）。台帳: C・B・K の B ランクの魔物の巣（昆虫）（広 70・洞 30）。ボス: アント女王（敵データ rank 7）。入口は 9-12（w_08_11）。
ユーザー指示 2026-12-15「おまかせ」。砂岩の広い自然の洞窟（円をつなぐ）。罠はなし（台帳に罠の割合がない）。形・敵・数値はすべて草案（仮）。
構成: 入口の道 → 中央の大広間（サソリ・アリ）→ 西の枝（サソリの群れ・宝箱）／東の枝（アリの将軍・宝箱）／北の奥の女王の間（アント女王・宝箱）。
使い方: python3 scripts/world/scorpion_nest.py"""
from cave_common import Grid, write_map

g = Grid(46, 36)
g.path([(23, 33, 4), (23, 28, 4), (23, 21, 10)])          # 入口の道 → 中央の大広間
g.path([(17, 17, 5), (11, 12, 5), (8, 6, 4)])             # 西の枝
g.path([(29, 17, 5), (35, 12, 5), (38, 6, 4)])            # 東の枝
g.path([(23, 15, 3), (23, 9, 3), (23, 5, 6)])             # 北の奥の女王の間
spawn = g.exit_south(23, 30)
# 敵: c = サソリ〔4〕・r = 砂ネズミ〔1〕・p = アリ（兵隊アリ）〔1〕・k = アリの騎士〔3〕・G = アリの将軍〔5〕・h = ジャイアントホーネット〔4〕・Q = アント女王〔7・ボス〕
for x, y in ((20, 22), (26, 20), (18, 24), (28, 25), (23, 18)): g.put(x, y, 'c')
for x, y in ((23, 28), (16, 22), (30, 22)): g.put(x, y, 'r')
for x, y in ((21, 21), (25, 23), (13, 13), (33, 13)): g.put(x, y, 'p')
for x, y in ((11, 12), (9, 7), (35, 12), (37, 7)): g.put(x, y, 'k')
g.put(38, 6, 'G'); g.put(8, 5, 'c')
for x, y in ((17, 16), (29, 16), (23, 10)): g.put(x, y, 'h')
g.put(23, 5, 'Q')
for x, y in ((23, 31), (19, 26), (27, 26), (15, 13), (31, 13), (23, 9)): g.put(x, y, 'f')
g.put(8, 4, 'C'); g.put(39, 5, 'C'); g.put(19, 4, 'C'); g.put(27, 4, 'C')
write_map('scorpion_nest.json', 'scorpion_nest', '砂漠の蠍の巣 (Scorpion Nest)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffSand', 'ambientLight': 0x9a8460, 'directionalLight': 0xf0d090, 'fogColor': 0x16100a, 'skyColor': 0x0c0804},
          {'1': 'cliff_sandstone_wall', 'E': 'scorpion_nest_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'c': 'scorpion', 'r': 'sand_rat', 'p': 'ant_pawn', 'k': 'ant_knight', 'G': 'ant_general', 'h': 'giant_hornet', 'Q': 'ant_queen'}, 5)
