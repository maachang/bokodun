"""辺境の鉱山洞（`public/data/maps/mine_cave.json`）。台帳: H・J の E ランクの洞窟（洞 60・罠 40）。ボス: ゴブリンキング（敵データ rank 5）。入口は 11-4（w_10_03）。
ユーザー指示 2026-12-15「おまかせ」。ゴブリンが住み着いた古い鉱山。うねる洞に、トゲの罠。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/mine_cave.py"""
from cave_common import Grid, write_map

g = Grid(40, 30)
g.path([(20, 24, 4.0), (20, 19, 2.3), (14, 15, 3.0), (10, 10, 3.0), (17, 6, 4.5)])   # 本道と、奥のゴブリンキングの間
g.path([(20, 19, 2.3), (26, 15, 2.5), (32, 11, 3.0)])                              # 東の枝（宝箱）
spawn = g.exit_south(20, 24)
# 罠（トゲ）: 狭い所（通路の半径 2 前後）に置く。避けて通れる幅は残す。g = ゴブリンソルジャー〔2〕・a = ゴブリンアーチャー〔2〕・m = ゴブリンシャーマン〔2〕・h = ホブゴブリン〔3〕・K = ゴブリンキング〔5・ボス〕
for x, y in ((20, 19), (19, 18), (14, 16), (26, 15)): g.put(x, y, '^')
for x, y in ((15, 14), (10, 11), (28, 14), (21, 17)): g.put(x, y, 'g')
for x, y in ((9, 9), (32, 10)): g.put(x, y, 'a')
g.put(12, 7, 'm'); g.put(22, 5, 'm')
for x, y in ((14, 6), (20, 8)): g.put(x, y, 'h')
g.put(17, 4, 'K')
for x, y in ((16, 24), (24, 24), (11, 9), (31, 9), (12, 5), (22, 3)): g.put(x, y, 'f')
g.put(33, 11, 'C'); g.put(9, 11, 'C'); g.put(13, 3, 'C'); g.put(21, 3, 'C')
write_map('mine_cave.json', 'mine_cave', '辺境の鉱山洞 (Frontier Mine)', g, spawn,
          {'floorType': 'rock', 'ceilingTexture': 'rock', 'ambientLight': 0x8a7458, 'directionalLight': 0xffd8a0, 'fogColor': 0x1a1208, 'skyColor': 0x100a04},
          {'1': 'rock_wall', '^': 'spike_trap', 'E': 'mine_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'g': 'goblin_soldier', 'a': 'goblin_archer', 'm': 'goblin', 'h': 'hobgoblin_male', 'K': 'goblin_king'}, 5)
