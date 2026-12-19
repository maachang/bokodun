"""外のマップの洞窟の入口（岩壁の中の扉）。火山の洞窟は world_volcano.py（火口の斜面）。ここは、それ以外の洞窟。
一覧 CAVES の 1 件が、1 つの洞窟: mesh＝(行, 列)・door＝扉のマス（そのメッシュの中の列・行。南から入る）・id＝洞窟のマップ ID（扉の物体は {id}_door）・name＝入口の案内の文。
位置・形は草案（仮）。洞窟の中は、洞窟ごとの scripts/world/{id}.py が作る。
build_tiles（world_tiles.py）が、火山のあとに place を呼ぶ。マップの links は outer_links が返す。
- ice_cave: 氷結の洞（台帳 5-17＝w_04_16。ユーザー指示 2026-12-15「おまかせ」）。北の雪山の高原
- spirit_cave: 精霊の泉洞（台帳 8-4＝w_07_03。ユーザー指示 2026-12-15「おまかせ」）。大森林（西）の南の森
- island_ruin: 島の遺跡（K。台帳 14-3＝w_13_02。ユーザー指示 2026-12-15「おまかせ」）。K の島の南の草原
- sea_cave: 海食洞（台帳 13-13＝w_12_12。ユーザー指示 2026-12-15「おまかせ」）。南国の高台（この外のマップには海岸がなく、水辺に近い平らな所は 14 マス先まで。位置は草案・仮）
- mine_cave・bandit_fort・graveyard: 辺境の鉱山洞（11-4＝w_10_03・E）・辺境の盗賊砦（10-6＝w_09_05・E）・荒れ墓地（10-7＝w_09_06・E）。H・J の辺境（ユーザー指示 2026-12-15「おまかせ」）
- magic_ruin: 魔導の古代遺跡（9-8＝w_08_07・E）。外のマップ全体が高地（高さ 9）。壁は魔導国の紫がかった石（mage_wall）
- academy_cellar: 魔導学院の地下（7-8＝w_06_07・D）。大森林の南東の平らな所（位置は草案・仮）
- pirate_den: 海賊のねぐら（13-11＝w_12_10・D）。南国の平らな所（位置は草案・仮）。壁は木の壁
- forest_ruin: 樹海の遺跡（7-5＝w_06_04・D）。樹海（西）の平らな所（位置は草案・仮）。壁は苔むした石
- spider_nest: 大蜘蛛の森（9-5＝w_08_04・D）。大森林の高台（高さ 13〜14）。位置は草案・仮
- desert_crypt: 砂漠の地下墓所（7-11＝w_06_10・C）。砂漠の平らな所（位置は草案・仮）。壁は砂岩の岩壁
- sand_temple: 砂に埋もれた神殿（8-11＝w_07_10・C）。砂漠の平らな所（位置は草案・仮）
- desert_bandit: 砂漠の盗賊団（9-11＝w_08_10・C）。砂漠の高所（高さ 11〜12）。壁は黄土色の土壁（位置は草案・仮）
- scorpion_nest: 砂漠の蠍の巣（9-12＝w_08_11・B）。砂漠の平らな所（位置は草案・仮）
- holy_crypt: 聖国の地下納骨堂（10-14＝w_09_13・C）。B 国の砂地の平らな所（位置は草案・仮）。壁はレンガ
- cathedral_crypt: 大聖堂の地下（9-15＝w_08_14・B）。聖国の草地の平らな所（位置は草案・仮）。壁はレンガ（天井 7）
- lake_ruin: 湖底の遺跡（7-17＝w_06_16・A）。湖の西の平らな所（位置は草案・仮）。壁は苔むした石（天井 10）
- beast_den: 山の獣の巣（9-17＝w_08_16・A）。山の高台の平らな所（位置は草案・仮）。壁は灰色の岩壁（天井 6）
- wyvern_nest: ワイバーンの巣（10-17＝w_09_16・A）。山の高台の平らな所（位置は草案・仮）。壁は灰色の岩壁（天井 9）
- ghost_castle: 湖畔の幽霊城（6-16＝w_05_15・A）。湖の東の平らな所（位置は草案・仮）。壁は青みのある石（lake_wall。天井 6）
- snow_tower: 雪山の塔（3-13＝w_02_12・SS）。雪山の東の高台の平らな所（位置は草案・仮）。壁は魔導国の紫がかった石（mage_wall。天井 7）
- dragon_valley: 竜の谷（4-17＝w_03_16・SS）。山の高原の平らな所（位置は草案・仮）。壁は灰色の岩壁（天井 11）
- swamp_castle: 沼城（7-15＝w_06_14・変人枠）。湿地帯の北東の、水と毒沼から離れた平らな陸地（位置は草案・仮）。壁は苔むした石（天井 6）。住人はノーライフキングの NPC
- hermit_tower: 隠者の塔（11-14＝w_10_13・変人枠）。山奥の平らな所（位置は草案・仮）。壁は魔導国の紫がかった石（mage_wall。天井 6）。住人は賢者の NPC（敵なし）
- old_dragon_cave: 竜の老爺の洞（3-15＝w_02_14・変人枠）。山の平らな所（街道の近く。位置は草案・仮）。壁は灰色の岩壁（天井 8）。住人は老ドラゴンの NPC（敵なし）
- phantom_market: 砂漠の幻の市（8-10＝w_07_09・変人枠）。外のマップの西の平らな所（街道から 7 マス。位置は草案・仮）。壁は砂岩の岩壁（天井 6）。夜（19 時〜5 時）だけ扉が開く。住人は旅商人の NPC（敵なし）
- witch_house: 魔女の館（8-5＝w_07_04・変人枠）。大森林の奥の、木の少ない平らな所（周りは木だらけ。位置は草案・仮）。壁は木の壁（天井 5）。住人は森の魔女の NPC（話す・薬・戦う。正体は女性のノーライフキング）
- bandit_hut: 街道脇の山賊小屋（10-10＝w_09_09・F）。壁は木の壁（wall キー）
- first_cave・waterside_cave・old_well: 始まりの洞窟（11-10＝w_10_09・G）・水辺の洞窟（12-8＝w_11_07・F）・古井戸の迷宮（11-8＝w_10_07・F）。スタートの街（11-9）の近く。台帳の D（ユーザー指示 2026-12-15「おまかせ」）"""
from terrain import MESH
from world_objects import O

CAVES = [
    dict(mesh=(4, 16), door=(40, 22), id='ice_cave', name='氷結の洞'),
    dict(mesh=(7, 3), door=(26, 30), id='spirit_cave', name='精霊の泉洞'),
    dict(mesh=(13, 2), door=(28, 26), id='island_ruin', name='島の遺跡'),
    dict(mesh=(12, 12), door=(50, 36), id='sea_cave', name='海食洞'),
    dict(mesh=(10, 9), door=(23, 31), id='first_cave', name='始まりの洞窟'),
    dict(mesh=(11, 7), door=(23, 47), id='waterside_cave', name='水辺の洞窟'),
    dict(mesh=(10, 7), door=(22, 19), id='old_well', name='古井戸の迷宮'),
    dict(mesh=(10, 3), door=(28, 28), id='mine_cave', name='辺境の鉱山洞'),
    dict(mesh=(9, 5), door=(44, 33), id='bandit_fort', name='辺境の盗賊砦', wall='wooden_wall'),
    dict(mesh=(9, 6), door=(30, 35), id='graveyard', name='荒れ墓地', wall='mossy_stone_wall'),
    dict(mesh=(8, 7), door=(45, 20), id='magic_ruin', name='魔導の古代遺跡', wall='mage_wall'),
    dict(mesh=(6, 7), door=(45, 14), id='academy_cellar', name='魔導学院の地下', wall='mage_wall'),
    dict(mesh=(12, 10), door=(44, 30), id='pirate_den', name='海賊のねぐら', wall='wooden_wall'),
    dict(mesh=(6, 4), door=(33, 44), id='forest_ruin', name='樹海の遺跡', wall='mossy_stone_wall'),
    dict(mesh=(8, 4), door=(38, 30), id='spider_nest', name='大蜘蛛の森', wall='mossy_stone_wall'),
    dict(mesh=(6, 10), door=(28, 22), id='desert_crypt', name='砂漠の地下墓所', wall='cliff_sandstone_wall'),
    dict(mesh=(7, 10), door=(14, 35), id='sand_temple', name='砂に埋もれた神殿', wall='cliff_sandstone_wall'),
    dict(mesh=(8, 10), door=(47, 35), id='desert_bandit', name='砂漠の盗賊団', wall='ochre_wall'),
    dict(mesh=(8, 11), door=(39, 11), id='scorpion_nest', name='砂漠の蠍の巣', wall='cliff_sandstone_wall'),
    dict(mesh=(9, 13), door=(32, 22), id='holy_crypt', name='聖国の地下納骨堂', wall='temple_brick_wall'),
    dict(mesh=(8, 14), door=(26, 38), id='cathedral_crypt', name='大聖堂の地下', wall='temple_brick_wall'),
    dict(mesh=(6, 16), door=(24, 35), id='lake_ruin', name='湖底の遺跡', wall='mossy_stone_wall'),
    dict(mesh=(8, 16), door=(20, 40), id='beast_den', name='山の獣の巣'),
    dict(mesh=(9, 16), door=(46, 40), id='wyvern_nest', name='ワイバーンの巣'),
    dict(mesh=(5, 15), door=(24, 33), id='ghost_castle', name='湖畔の幽霊城', wall='lake_wall'),
    dict(mesh=(2, 12), door=(52, 33), id='snow_tower', name='雪山の塔', wall='mage_wall'),
    dict(mesh=(10, 13), door=(54, 17), id='hermit_tower', name='隠者の塔', wall='mage_wall'),
    dict(mesh=(6, 14), door=(56, 17), id='swamp_castle', name='沼城', wall='mossy_stone_wall'),
    dict(mesh=(3, 16), door=(34, 43), id='dragon_valley', name='竜の谷'),
    dict(mesh=(2, 14), door=(13, 19), id='old_dragon_cave', name='竜の老爺の洞'),
    dict(mesh=(7, 4), door=(40, 20), id='witch_house', name='魔女の館', wall='wooden_wall'),
    dict(mesh=(7, 9), door=(10, 21), id='phantom_market', name='砂漠の幻の市', wall='cliff_sandstone_wall'),
    dict(mesh=(9, 9), door=(25, 35), id='bandit_hut', name='山賊小屋', wall='wooden_wall'),   # 入口の壁の種類 wall（既定は灰色の岩壁）。街道の 2 マス脇
]

AVOID = tuple(O.add(c['id'] + '_door') for c in CAVES)   # 出現位置に選ばない物体（岩壁 cliff_rock_wall は、街・世界の既定の SOLID に入っている）


def _smooth(elev, y0, y1, x0, x1, core):
    """ならした扉の前（core）はそのまま、まわり（窓 y0〜y1・x0〜x1）の高さを、隣のマスと 1 以下の差になるまで、ゆるやかにつなぐ（崖ができて、世界を歩ける検査が落ちないように）。すでに 1 以下の所は変えない"""
    cy0, cy1, cx0, cx1 = core
    for _ in range(300):
        changed = False
        for y in range(y0, y1):
            for x in range(x0, x1):
                if cy0 <= y < cy1 and cx0 <= x < cx1: continue
                nb = [int(elev[yy, xx]) for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1))]
                lo, hi = max(nb) - 1, min(nb) + 1
                v = int(elev[y, x])
                nv = min(max(v, lo), hi) if lo <= hi else (lo + hi) // 2
                if nv != v: elev[y, x] = nv; changed = True
        if not changed: break


def place(g):
    """各洞窟の、扉の前の地面をならし、灰色の岩壁（2 行×5 列）の中央に、扉を置く"""
    O.add('cliff_rock_wall')
    for c in CAVES: O.add(c.get('wall', 'cliff_rock_wall'))
    obj, elev, floor = g.obj, g.elev, g.floor
    for c in CAVES:
        cj, ci = c['mesh']; dc, dr = c['door']
        gx0, gy0 = ci * MESH + dc, cj * MESH + dr
        sl = (slice(gy0 - 1, gy0 + 3), slice(gx0 - 4, gx0 + 5))   # 行 dr-1〜dr+2・列 dc-4〜dc+4
        h0 = elev[gy0 + 1, gx0]   # 扉の前の高さ（これに、まわりをそろえる）
        obj[sl] = O.empty; elev[sl] = h0; floor[sl] = ord('r')
        _smooth(elev, gy0 - 14, gy0 + 16, gx0 - 18, gx0 + 19, (gy0 - 1, gy0 + 3, gx0 - 4, gx0 + 5))
        for dy in (-1, 0):
            for dx in range(-2, 3): obj[gy0 + dy, gx0 + dx] = O.ids[c.get('wall', 'cliff_rock_wall')]
        obj[gy0, gx0] = O.ids[c['id'] + '_door']


def outer_links(row, col):
    """外のマップ (row, col) の、洞窟の入口の links（扉のマス → 洞窟。戻る先 back は、扉の前）"""
    out = {}
    for c in CAVES:
        if c['mesh'] != (row, col): continue
        dc, dr = c['door']
        out[f'{dc},{dr}'] = {'nextMap': c['id'], 'message': f"{c['name']}に入る", 'back': {'x': dc, 'z': dr + 1, 'angle': 3.14159}}
    return out
