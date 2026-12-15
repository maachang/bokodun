"""聖国の地下納骨堂（`public/data/maps/holy_crypt.json`）。台帳: C・B・K の C ランクの死霊のたまり（暗 60・部 40）。ボス: ヴァンパイアロード（敵データ rank 8）。入口は 10-14（w_09_13）。
ユーザー指示 2026-12-15「おまかせ」。レンガの暗い納骨堂（霧が近い）。石棺の並ぶ部屋。罠はなし（台帳に罠の割合がない）。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → 石棺の大廊下 → 東西の納骨室 4 つ（小部屋）／北の通路 → 奥の玄室（ヴァンパイアロード・宝箱 2）。
使い方: python3 scripts/world/holy_crypt.py"""
from cave_common import Grid, write_map

g = Grid(44, 32)
g.carve(16, 25, 28, 30)    # 入口の広間
g.carve(20, 20, 24, 24)    # 通路
g.carve(9, 12, 35, 19)     # 石棺の大廊下
g.carve(5, 13, 8, 14); g.carve(1, 10, 4, 17)       # 西の納骨室（手前）
g.carve(36, 13, 39, 14); g.carve(40, 10, 42, 17)   # 東の納骨室（手前）
g.carve(10, 3, 14, 10); g.carve(30, 3, 34, 10)     # 北西・北東の納骨室
g.carve(20, 8, 24, 11); g.carve(16, 1, 28, 7)      # 北の通路 → 奥の玄室
spawn = g.exit_south(22, 27)
# 石棺 S。敵: z = ゾンビ〔2〕・s = スケルトン〔3〕・g = グール〔4〕・h = ゴースト〔4〕・v = レッサーヴァンパイア〔3〕・V = ヴァンパイア〔6〕・L = ヴァンパイアロード〔8・ボス〕
for x in (12, 16, 20, 24, 28, 32):
    for y in (14, 17): g.g[y][x] = 'S'
for x, y in ((2, 11), (2, 16), (41, 11), (41, 16), (12, 4), (12, 9), (32, 4), (32, 9)): g.g[y][x] = 'S'
for x, y in ((14, 13), (30, 18), (22, 15)): g.put(x, y, 'z')
for x, y in ((18, 18), (26, 13), (3, 13), (41, 14)): g.put(x, y, 's')
for x, y in ((22, 17), (11, 6), (33, 6)): g.put(x, y, 'g')
for x, y in ((4, 15), (40, 12), (13, 5), (31, 8)): g.put(x, y, 'h')
for x, y in ((10, 18), (34, 13)): g.put(x, y, 'v')
g.put(22, 6, 'V'); g.put(22, 3, 'L')
for x, y in ((17, 26), (27, 26), (9, 12), (35, 12), (17, 1), (27, 1)): g.put(x, y, 'f')
g.put(2, 17, 'C'); g.put(41, 17, 'C'); g.put(18, 2, 'C'); g.put(26, 2, 'C')
write_map('holy_crypt.json', 'holy_crypt', '聖国の地下納骨堂 (Holy Crypt)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'brick', 'ambientLight': 0x40445a, 'directionalLight': 0x9098b8, 'fogColor': 0x0a0a12, 'skyColor': 0x05050a, 'fogNear': 5, 'fogFar': 24},
          {'1': 'brick_wall', 'E': 'holy_crypt_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'S': 'sarcophagus_stone'},
          {'z': 'zombie', 's': 'skeleton', 'g': 'ghoul', 'h': 'ghost', 'v': 'lesser_vampire', 'V': 'vampire', 'L': 'vampire_lord'}, 5)
