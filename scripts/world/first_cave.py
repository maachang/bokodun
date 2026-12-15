"""始まりの洞窟（`public/data/maps/first_cave.json`）。台帳: D の G ランクの洞窟（洞 100）・ボスなし。入口は 11-10（w_10_09）。
ユーザー指示 2026-12-15「おまかせ」。最初に遊ぶ場所なので、やさしく（弱い敵だけ・罠なし・宝箱 2）。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/first_cave.py"""
from cave_common import Grid, write_map

g = Grid(36, 28)
g.path([(18, 23, 4.0), (16, 18, 2.2), (11, 14, 2.5), (9, 9, 3.0), (15, 5, 2.5), (23, 7, 3.0), (28, 12, 2.5), (26, 18, 3.0)])
spawn = g.exit_south(18, 23)
# s = スライム〔1〕・r = 大ねずみ〔1〕・o = ゴブリン（小）〔1〕。広間・入口の近くには置かない
for x, y in ((14, 14), (9, 10), (23, 8), (28, 13), (24, 18)): g.put(x, y, 's')
for x, y in ((12, 13), (16, 6), (27, 17)): g.put(x, y, 'r')
for x, y in ((10, 8), (26, 12)): g.put(x, y, 'o')
for x, y in ((14, 22), (22, 22), (9, 12), (24, 9)): g.put(x, y, 'f')
g.put(15, 4, 'C'); g.put(28, 14, 'C')
write_map('first_cave.json', 'first_cave', '始まりの洞窟 (First Cave)', g, spawn,
          {'floorType': 'rock', 'ceilingTexture': 'cliffGray', 'ambientLight': 0x8a8070, 'directionalLight': 0xffe8c0, 'fogColor': 0x1a1610, 'skyColor': 0x100c08},
          {'1': 'cliff_rock_wall', 'E': 'first_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'s': 'slime', 'r': 'giant_rat', 'o': 'goblin_scout'}, 5)
