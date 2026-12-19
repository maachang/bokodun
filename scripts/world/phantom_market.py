"""砂漠の幻の市（`public/data/maps/phantom_market.json`）。台帳 5 章の変人枠: 砂漠の幻の市（C の砂漠）。住人は旅商人たち（NPC）。現れる時間・場所が決まっているふしぎな店。
ユーザー指示 2026-12-19「おまかせ」。入口は 8-10（w_07_09）。夜（19 時〜5 時）だけ扉が開く〔営業時間 ambience.json の weather.life.hours。時間の仕組みは草案・仮〕。
砂岩の、灯りの多い大きな広間（天幕の市のつもり）。敵なし。形・数値・セリフ・取引の品はすべて草案（仮）。
構成: 入口の通路 → 広間（屋台の机・灯り・旅商人 2 人・老人 1 人・宝箱）。天井は 6。
使い方: python3 scripts/world/phantom_market.py"""
from cave_common import Grid, write_map

g = Grid(40, 30)
g.carve(18, 24, 22, 27)    # 入口の通路
g.carve(5, 4, 34, 23)      # 広間
spawn = g.exit_south(20, 29)
for x, y in ((9, 9), (14, 9), (25, 9), (30, 9), (9, 18), (14, 18), (25, 18), (30, 18)): g.g[y][x] = 'T'   # 屋台の机
for x, y in ((6, 5), (12, 5), (20, 5), (28, 5), (33, 5), (6, 22), (13, 22), (27, 22), (33, 22), (17, 25), (23, 25), (8, 13), (31, 13), (20, 13)): g.put(x, y, 'f')
g.put(6, 12, 'C'); g.put(33, 12, 'C')
write_map('phantom_market.json', 'phantom_market', '砂漠の幻の市 (Phantom Market)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'cliffSand', 'ambientLight': 0xb09a70, 'directionalLight': 0xffe0a0, 'fogColor': 0x181208, 'skyColor': 0x0c0a04, 'fogNear': 10, 'fogFar': 44},
          {'1': 'cliff_sandstone_wall', 'E': 'phantom_market_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table'},
          {}, 6,
          npcs=[{'id': 'phantom_trader_a', 'x': 12, 'z': 11}, {'id': 'phantom_trader_b', 'x': 27, 'z': 11}, {'id': 'phantom_old_man', 'x': 20, 'z': 16}])
