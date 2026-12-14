"""火山地帯（ユーザー指示 2026-12-11「3-11 あたりを火山の山にして、火山地帯とする」→ 範囲は 3-11（w_02_10）と 3-12（w_02_11）の 2 メッシュ）。
3-11 に火口（くぼ地・溶岩・黒い火山岩の縁）、3-12 は溶岩の流れと灰・黒い岩の裾野。数値・形は、すべて草案（仮）。動かして調整する。
build_tiles（world_tiles.py）が、植物・道・雪の地域の置き換えのあとに呼ぶ（街・道の上は触らない）。マップの名前・環境は gen_world.py が volcano_mesh() で決める。"""
import numpy as np
import terrain as T
from terrain import W, H, MESH
from world_objects import O

MESHES = {(2, 10), (2, 11)}   # (行, 列)。画面の名前では 3-11・3-12
CX, CY = 10 * MESH + 38, 2 * MESH + 34   # 火口の中心（世界のマス。3-11 の中央よりやや西・南。斜面が西の端で切れないように、端から 38 マス〔仮〕）
R_CRATER = 15       # 火口のくぼ地の半径（マス）〔仮〕
R_SLOPE = 34        # 灰・黒い岩の斜面の半径〔仮〕
R_CONE = 30         # 円すい（山の盛り上がり）の半径。南の端（火口から 30 マス）で、元の高さに戻る〔仮〕
RISE = 10           # 円すいの高さ（段。火口の縁で、元の高さ +RISE×(1−縁の半径/R_CONE)）〔仮。1 マス 1 段以内のゆるい傾き。高さの上限 35 で切る〕
R_SKIRT_X, R_SKIRT_Y = 100, 40   # 裾野（東西に長く、3-12 まで）の半径〔仮〕
DEPTH = 5           # 火口の底の深さ（段）〔仮。くぼ地は 1 マスで 1 段以内のゆるい傾き＝崖にならない。縁に黒い岩壁を、切れ目つきで置く〕


def volcano_mesh(row, col):
    return (row, col) in MESHES


def env(maps_dir):
    """火山地帯のマップの環境（空・霧・光。field_volcano の environment）"""
    import json, os
    return json.load(open(os.path.join(maps_dir, 'field_volcano.json'), encoding='utf-8'))['environment']


# 出現位置に選ばない物体（溶岩は、通れるが、ダメージを受ける。黒い火山岩の壁は、通れない）
AVOID = (O.lava, O.cliff_volcanic_wall, O.add('volcano_cave_door'))

# 火山の洞窟の入口（ユーザー決定 2026-12-14: 入口＋小さな洞窟 1 階。位置・形は草案・仮）。3-11（w_02_10）の火口の南の斜面に、黒い火山岩の壁の中の扉
CAVE_MESH = (2, 10)
CAVE_DOOR = (38, 59)   # 扉のマス（3-11 の中の、列・行）。火口の真南 25 マス（斜面の途中）。南（行 60）から入る


def place(g):
    """地面（灰・岩・赤茶）・溶岩・黒い火山岩の壁・くぼ地。植物は、火口と斜面から消し、裾野はまばらな枯れ木だけにする"""
    O.add('lava'); O.add('cliff_volcanic_wall')
    obj, floor, elev, free, u2, u3 = g.obj, g.floor, g.elev, g.free, g.u2, g.u3
    ys, xs = g.ys_, g.xs_
    box = np.zeros(obj.shape, bool)
    for r, c in MESHES: box[r * MESH:(r + 1) * MESH, c * MESH:(c + 1) * MESH] = True
    warp = (T.fbm(311, (22, 8, 3)) - 0.5) * 14   # 縁を、ゆがめる
    d = np.hypot(xs - CX, ys - CY) + warp
    dsk = np.hypot((xs - (CX + 30)) / R_SKIRT_X, (ys - CY) / R_SKIRT_Y) + warp / 60   # 楕円（東へ偏らせる）
    crater = box & (d < R_CRATER)
    slope = box & (d < R_SLOPE) & ~crater
    # 裾野は、箱（2 メッシュ）の外へも、はみ出させる（箱で切ると、辺が直線になり、雪原から四角く浮く）。
    # 楕円の縁へ向けて、箱の内も外も同じ式で、点々と薄れる（密度 = (1−dsk)×4〔仮〕。箱の内外で式を変えると、箱の辺が直線に見える）。
    fade = np.clip((1.0 - dsk) * 4.0, 0, 1)
    skirt = (dsk < 1.0) & (u3 < fade) & ~crater & ~slope
    keep = np.isin(obj, [O.empty, O.snow_grass, O.snow_dry_grass, O.snow_moss, O.snow_flower, O.conifer_tree_a, O.conifer_tree_b, O.conifer_forest_a, O.conifer_forest_b, O.bare_tree, O.highland_weed, O.highland_grass, O.meadow_grass, O.cliff_rock_wall])
    zone = free & (crater | slope | skirt)
    edge = (np.minimum(xs % MESH, MESH - 1 - xs % MESH) < 3) | (np.minimum(ys % MESH, MESH - 1 - ys % MESH) < 3)   # マップの継ぎ目の 3 マス以内: 溶岩・岩壁を置かない（継ぎ目の歩ける・歩けないと、液体の高さを、そろえるため）
    # 植物を消す（火口・斜面は全部。裾野は、まばらな枯れ木を残す）
    clear = zone & keep & (crater | slope | (u2 < 0.8))
    obj[clear & (obj != O.cliff_rock_wall)] = O.empty
    # 地面: 火口＝灰・斜面＝灰と黒い岩・赤茶の縞・裾野＝岩と灰（雪は、外へ）
    ash = T.fbm(312, (14, 5, 2)) > 0.45
    strata = np.sin(d * 0.6 + T.fbm(313, (20, 7, 2)) * 6) > 0.82   # 赤茶の縞（細め）
    floor[free & crater] = ord('a')
    floor[free & slope] = ord('r'); floor[free & slope & ash] = ord('a'); floor[free & slope & strata] = ord('m')
    floor[free & skirt] = ord('r'); floor[free & skirt & (ash | (dsk > 0.8) & (u3 < 0.4))] = ord('a')
    # くぼ地（火口）: 底へ向けて、1 マス 1 段以内のゆるい傾き。
    # 山の形: 縁まで、なだらかに盛り上がる円すい（元の高さに足す）。火口の中は、縁から、ゆるいすり鉢（1 マス 1 段以内）
    cone = RISE * np.clip(1.0 - d / R_CONE, 0, 1)
    rim = RISE * (1.0 - R_CRATER / R_CONE)
    inside = rim - DEPTH * (1.0 - np.clip(d / R_CRATER, 0, 1) ** 2)
    add = np.where(d < R_CRATER, inside, cone)
    m = box & (d < R_CONE) & free
    elev[m] = np.clip(np.rint(elev[m].astype(np.float32) + add[m]), 1, 35).astype(elev.dtype)
    # 溶岩: 火口の底の池・斜面の流れ（ノイズの細い帯）
    pool = free & (d < R_CRATER * 0.5 + (T.fbm(314, (8, 3, 1)) - 0.5) * 6)
    obj[pool & ~edge] = O.lava
    nz = T.fbm(315, (44, 14, 4)); stream = free & (slope | (skirt & (dsk < 0.75))) & (np.abs(nz - 0.5) < 0.017) & (d > R_CRATER * 0.5)   # 流れ: 2 マス前後・裾野の外側には出さない〔仮〕
    obj[stream & box & ~edge] = O.lava   # 溶岩・岩壁は、箱（3-11・3-12）の中だけ。裾野の地面だけ、箱の外へはみ出す
    # 黒い火山岩の縁: 火口のふち（切れ目 3 か所＝出入り口）。斜面・裾野に、ところどころ岩肌
    ang = np.arctan2(ys - CY, xs - CX)
    gap = np.floor((ang + np.pi) / (np.pi / 6)).astype(int) % 4 == 0
    ring = free & (d > R_CRATER - 1.5) & (d < R_CRATER + 0.5) & ~gap
    obj[ring & ~edge & (u3 < 0.9)] = O.cliff_volcanic_wall
    rock = (slope | skirt) & free & (obj == O.empty) & (T.fbm(316, (10, 4, 2)) > 0.72) & (u2 < 0.5)
    obj[rock & box & ~edge] = O.cliff_volcanic_wall
    # 洞窟の入口: 扉の前（南）3 行の地面をならし、壁（2 行×5 列）の真ん中に扉を置く。溶岩・岩壁・植物は、先に消す
    cj, ci = CAVE_MESH; dc, dr = CAVE_DOOR
    gx0, gy0 = ci * MESH + dc, cj * MESH + dr
    sl = (slice(gy0 - 1, gy0 + 3), slice(gx0 - 4, gx0 + 5))   # 行 dr-1〜dr+2・列 dc-4〜dc+4
    h0 = elev[gy0 + 1, gx0]   # 扉の前の高さ（これに、まわりをそろえる）
    obj[sl] = O.empty; elev[sl] = h0; floor[sl] = ord('r')
    for dy in (-1, 0):
        for dx in range(-2, 3): obj[gy0 + dy, gx0 + dx] = O.cliff_volcanic_wall
    obj[gy0, gx0] = O.volcano_cave_door
    # 溶岩に囲まれて、渡れない所をなくす: 溶岩は通れる（歩けるが、継続火炎ダメージ・足が遅くなる）ので、壁で塞がない


def outer_links(row, col):
    """外のマップ (row, col) の、火山の洞窟の入口の links（扉のマス → volcano_cave。戻る先 back は、扉の前）"""
    if (row, col) != CAVE_MESH: return {}
    dc, dr = CAVE_DOOR
    return {f'{dc},{dr}': {'nextMap': 'volcano_cave', 'message': '火山の洞窟に入る', 'back': {'x': dc, 'z': dr + 1, 'angle': 3.14159}}}
