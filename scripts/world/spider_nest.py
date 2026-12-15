"""大蜘蛛の森（`public/data/maps/spider_nest.json`）。台帳: E・G の D ランクの魔物の巣（昆虫）（広 60・暗 40）。ボス: ビートルキング（敵データ rank 6）。入口は 9-5（w_08_04）。
ユーザー指示 2026-12-15「おまかせ」。広い自然の空洞（円をつなぐ）。暗い（霧が近い）。罠はなし（台帳に罠の割合がない）。形・敵・数値はすべて草案（仮）。
構成: 入口の道 → 中央の大洞窟（蜘蛛・蛾・蜂）→ 西の枝（ムカデ・ダンゴムシ）／東の枝（アリ）／北の奥の巣（ビートルキング・宝箱）。
使い方: python3 scripts/world/spider_nest.py"""
from cave_common import Grid, write_map

g = Grid(44, 36)
g.path([(22, 33, 4), (22, 28, 4), (21, 21, 9)])          # 入口の道 → 中央の大洞窟
g.path([(18, 17, 5), (12, 11, 5), (9, 5, 4)])            # 西の枝
g.path([(27, 17, 5), (34, 12, 5), (37, 6, 4)])           # 東の枝
g.path([(21, 15, 3), (22, 9, 3), (22, 5, 6)])            # 北の奥の巣
spawn = g.exit_south(22, 30)
# 敵: p = アリ（兵隊アリ）〔1〕・k = アリの騎士〔3〕・b = ジャイアントバット〔2〕・t = 沼のタランチュラ〔3〕・m = どくガ〔2〕・w = 寄生バチ〔3〕・c = 暗殺ムカデ〔4〕・u = ダンゴムシ〔3〕・K = ビートルキング〔6・ボス〕
for x, y in ((20, 22), (24, 20), (18, 19), (27, 24), (16, 24)): g.put(x, y, 't')
for x, y in ((22, 27), (19, 17), (25, 17), (14, 21)): g.put(x, y, 'm')
for x, y in ((21, 21), (23, 24), (30, 20)): g.put(x, y, 'w')
for x, y in ((12, 11), (9, 6), (14, 14)): g.put(x, y, 'c')
for x, y in ((10, 9), (16, 15)): g.put(x, y, 'u')
for x, y in ((34, 12), (37, 7), (31, 15), (35, 10)): g.put(x, y, 'p')
for x, y in ((36, 8), (33, 13)): g.put(x, y, 'k')
for x, y in ((17, 12), (28, 14), (22, 10)): g.put(x, y, 'b')
g.put(22, 5, 'K')
for x, y in ((22, 31), (18, 26), (26, 26), (14, 13), (32, 14), (22, 9)): g.put(x, y, 'f')
g.put(8, 4, 'C'); g.put(38, 5, 'C'); g.put(18, 4, 'C'); g.put(26, 4, 'C')
write_map('spider_nest.json', 'spider_nest', '大蜘蛛の森 (Giant Spider Forest)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'rock', 'ambientLight': 0x58604a, 'directionalLight': 0xa0b090, 'fogColor': 0x0a100a, 'skyColor': 0x050805, 'fogNear': 5, 'fogFar': 28},
          {'1': 'rock_wall', 'E': 'spider_nest_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'p': 'ant_pawn', 'k': 'ant_knight', 'b': 'giant_bat', 't': 'tarantula_swamp', 'm': 'poison_moth', 'w': 'parasite_wasp', 'c': 'assassin_centipede', 'u': 'armored_pillbug', 'K': 'beetle_king'}, 5)
