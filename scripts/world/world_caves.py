"""外のマップの洞窟の入口（岩壁の中の扉）。火山の洞窟は world_volcano.py（火口の斜面）。ここは、それ以外の洞窟。
一覧 CAVES の 1 件が、1 つの洞窟: mesh＝(行, 列)・door＝扉のマス（そのメッシュの中の列・行。南から入る）・id＝洞窟のマップ ID（扉の物体は {id}_door）・name＝入口の案内の文。
位置・形は草案（仮）。洞窟の中は、洞窟ごとの scripts/world/{id}.py が作る。
build_tiles（world_tiles.py）が、火山のあとに place を呼ぶ。マップの links は outer_links が返す。
- ice_cave: 氷結の洞（台帳 5-17＝w_04_16。ユーザー指示 2026-12-15「おまかせ」）。北の雪山の高原
- spirit_cave: 精霊の泉洞（台帳 8-4＝w_07_03。ユーザー指示 2026-12-15「おまかせ」）。大森林（西）の南の森
- island_ruin: 島の遺跡（K。台帳 14-3＝w_13_02。ユーザー指示 2026-12-15「おまかせ」）。K の島の南の草原
- sea_cave: 海食洞（台帳 13-13＝w_12_12。ユーザー指示 2026-12-15「おまかせ」）。南国の高台（この外のマップには海岸がなく、水辺に近い平らな所は 14 マス先まで。位置は草案・仮）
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
    dict(mesh=(9, 9), door=(25, 35), id='bandit_hut', name='山賊小屋', wall='wooden_wall'),   # 入口の壁の種類 wall（既定は灰色の岩壁）。街道の 2 マス脇
]

AVOID = tuple(O.add(c['id'] + '_door') for c in CAVES)   # 出現位置に選ばない物体（岩壁 cliff_rock_wall は、街・世界の既定の SOLID に入っている）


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
