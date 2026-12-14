"""氷結の洞の入口（台帳: 5-17＝w_04_16・Sランクの洞窟。ユーザー指示 2026-12-15「おまかせ」で、火山の洞窟の次に作る）。
北の雪山（5-17）の高原に、灰色の岩壁と、洞窟へ入る扉を置く。位置・形は草案（仮）。洞窟の中は volcano_cave.py と同じ型の ice_cave.py が作る。
build_tiles（world_tiles.py）が、火山のあとに呼ぶ。マップの links は outer_links が返す。"""
from terrain import MESH
from world_objects import O

CAVE_MESH = (4, 16)   # (行, 列)。画面の名前では 5-17
CAVE_DOOR = (40, 22)  # 扉のマス（5-17 の中の、列・行）。南（行 23）から入る

AVOID = (O.add('ice_cave_door'),)   # 出現位置に選ばない物体（岩壁 cliff_rock_wall は、街・世界の既定の SOLID に入っている）


def place(g):
    """扉の前の地面をならし、灰色の岩壁（2 行×5 列）の中央に、扉を置く"""
    O.add('cliff_rock_wall')
    obj, elev, floor = g.obj, g.elev, g.floor
    cj, ci = CAVE_MESH; dc, dr = CAVE_DOOR
    gx0, gy0 = ci * MESH + dc, cj * MESH + dr
    sl = (slice(gy0 - 1, gy0 + 3), slice(gx0 - 4, gx0 + 5))   # 行 dr-1〜dr+2・列 dc-4〜dc+4
    h0 = elev[gy0 + 1, gx0]   # 扉の前の高さ（これに、まわりをそろえる）
    obj[sl] = O.empty; elev[sl] = h0; floor[sl] = ord('r')
    for dy in (-1, 0):
        for dx in range(-2, 3): obj[gy0 + dy, gx0 + dx] = O.cliff_rock_wall
    obj[gy0, gx0] = O.ice_cave_door


def outer_links(row, col):
    """外のマップ (row, col) の、氷結の洞の入口の links（扉のマス → ice_cave。戻る先 back は、扉の前）"""
    if (row, col) != CAVE_MESH: return {}
    dc, dr = CAVE_DOOR
    return {f'{dc},{dr}': {'nextMap': 'ice_cave', 'message': '氷結の洞に入る', 'back': {'x': dc, 'z': dr + 1, 'angle': 3.14159}}}
