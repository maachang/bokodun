"""山の獣の巣（`public/data/maps/beast_den.json`）。台帳: I・F の A ランクの魔物の巣（獣）（広 60・洞 40）。ボス: フェンリル〔rank 9〕・キマイラ〔rank 8〕（どちらも boss）。入口は 9-17（w_08_16）。
ユーザー指示 2026-12-17「おまかせ」。灰色の岩の広い自然の洞窟（円をつなぐ）。罠はなし（台帳に罠の割合がない）。形・敵・数値はすべて草案（仮）。
構成: 入口の道 → 中央の大広間（大狼・大イノシシ・ヒグマ）→ 西の枝（ケルベロス・宝箱）→ 西の奥のキマイラの間／東の枝（マンティコア・グリフォン・宝箱）／北の奥のフェンリルの間。
天井は、いちばん背の高いフェンリル（4.0）より 2 以上高い 6。
使い方: python3 scripts/world/beast_den.py"""
from cave_common import Grid, write_map

g = Grid(52, 40)
g.path([(26, 37, 4), (26, 32, 4), (26, 26, 10)])          # 入口の道 → 中央の大広間
g.path([(19, 22, 5), (13, 17, 5), (9, 10, 6)])            # 西の枝 → キマイラの間
g.path([(33, 22, 5), (39, 17, 5), (43, 11, 5)])           # 東の枝
g.path([(26, 18, 3), (26, 13, 3), (26, 7, 7)])            # 北の奥のフェンリルの間
spawn = g.exit_south(26, 34)
# 敵: w = 大狼〔4〕・b = 大イノシシ〔4〕・B = ヒグマ〔4〕・c = ケルベロス〔8〕・m = マンティコア〔8〕・r = グリフォン〔7〕・X = キマイラ〔8・ボス〕・F = フェンリル〔9・ボス〕
for x, y in ((22, 25), (30, 24), (20, 28), (32, 29), (26, 20)): g.put(x, y, 'w')
for x, y in ((26, 30), (18, 25), (34, 25)): g.put(x, y, 'b')
for x, y in ((23, 23), (29, 27), (14, 17), (40, 17)): g.put(x, y, 'B')
g.put(12, 16, 'c'); g.put(8, 12, 'c'); g.put(13, 18, 'w')
g.put(40, 16, 'm'); g.put(42, 12, 'r'); g.put(38, 18, 'w')
g.put(26, 14, 'w'); g.put(24, 11, 'w')
g.put(9, 9, 'X'); g.put(26, 6, 'F')
for x, y in ((26, 34), (21, 27), (31, 27), (15, 18), (37, 18), (26, 15), (9, 12), (43, 13), (22, 8), (30, 8)): g.put(x, y, 'f')
g.put(6, 8, 'C'); g.put(11, 6, 'C'); g.put(46, 10, 'C'); g.put(42, 7, 'C'); g.put(22, 4, 'C'); g.put(30, 4, 'C')
write_map('beast_den.json', 'beast_den', '山の獣の巣 (Beast Den)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffGray', 'ambientLight': 0x7a7468, 'directionalLight': 0xd8c8a8, 'fogColor': 0x12100e, 'skyColor': 0x0a0806},
          {'1': 'cliff_rock_wall', 'E': 'beast_den_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'w': 'great_wolf', 'b': 'giant_boar', 'B': 'brown_bear', 'c': 'cerberus', 'm': 'manticore', 'r': 'griffon', 'X': 'chimera', 'F': 'fenrir'}, 6)
