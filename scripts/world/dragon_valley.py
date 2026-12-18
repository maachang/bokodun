"""竜の谷（`public/data/maps/dragon_valley.json`）。台帳: A・奥地の SS ランクの魔物の巣（竜）（広 70・洞 30）。ボス: アースドラゴン（rank 9）・ゴールデンドラゴン（rank 10）・ドラゴンエンペラー（rank 10）。いずれも敵データの boss。入口は 4-17（w_03_16）。
ユーザー指示 2026-12-18「おまかせ」。灰色の岩の、とても広い谷のような洞窟（大きな円をつなぐ）。罠はなし（台帳に罠の割合がない）。形・敵・数値はすべて草案（仮）。
構成: 入口の道 → 南の大広間（ドラゴンフライ・グリフォン・ワイバーン）→ 西の谷（ワイバーンの群れ）→ 西の奥のアースドラゴンの間／東の谷 → 東の奥のゴールデンドラゴンの間／中央の大空洞 → 北の奥のドラゴンエンペラーの間（宝箱）。
天井は、いちばん背の高いドラゴンエンペラー（8.5）より 2 以上高い 11。
使い方: python3 scripts/world/dragon_valley.py"""
from cave_common import Grid, write_map

g = Grid(64, 56)
g.path([(32, 53, 4), (32, 49, 4), (32, 43, 12)])          # 入口の道 → 南の大広間
g.path([(22, 40, 6), (14, 34, 8), (10, 26, 9)])           # 西の谷 → アースドラゴンの間
g.path([(42, 40, 6), (50, 34, 8), (54, 26, 9)])           # 東の谷 → ゴールデンドラゴンの間
g.path([(32, 37, 5), (32, 29, 9), (32, 22, 8)])           # 中央の大空洞
g.path([(32, 19, 4), (32, 15, 4), (32, 9, 7)])            # 北の奥のドラゴンエンペラーの間
spawn = g.exit_south(32, 50)
# 敵: y = ワイバーン〔7〕・d = ドラゴンフライ〔5〕・r = グリフォン〔7〕・A = アースドラゴン〔9・ボス〕・K = ゴールデンドラゴン〔10・ボス〕・M = ドラゴンエンペラー〔10・ボス〕
for x, y in ((28, 44), (36, 44), (32, 40)): g.put(x, y, 'd')
for x, y in ((26, 47), (38, 47), (32, 36)): g.put(x, y, 'r')
for x, y in ((14, 34), (11, 30), (8, 33), (17, 30)): g.put(x, y, 'y')
for x, y in ((50, 34), (53, 30), (56, 33), (47, 30)): g.put(x, y, 'y')
for x, y in ((28, 28), (36, 26), (32, 24), (30, 31)): g.put(x, y, 'y')
for x, y in ((24, 41), (40, 41), (32, 31)): g.put(x, y, 'd')
for x, y in ((10, 22), (54, 22)): g.put(x, y, 'r')
g.put(10, 26, 'A'); g.put(54, 26, 'K'); g.put(32, 9, 'M')
for x, y in ((32, 51), (24, 43), (40, 43), (18, 36), (46, 36), (32, 33), (26, 25), (38, 25), (32, 17), (27, 8), (37, 8)): g.put(x, y, 'f')
g.put(5, 24, 'C'); g.put(59, 24, 'C'); g.put(12, 21, 'C'); g.put(52, 21, 'C'); g.put(28, 5, 'C'); g.put(36, 5, 'C'); g.put(32, 4, 'C')
write_map('dragon_valley.json', 'dragon_valley', '竜の谷 (Dragon Valley)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffGray', 'ambientLight': 0x72665e, 'directionalLight': 0xd8c0a0, 'fogColor': 0x120e0c, 'skyColor': 0x0a0806},
          {'1': 'cliff_rock_wall', 'E': 'dragon_valley_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
          {'y': 'wyvern', 'd': 'dragonfly', 'r': 'griffon', 'A': 'earth_dragon', 'K': 'golden_dragon', 'M': 'dragon_emperor'}, 11)
