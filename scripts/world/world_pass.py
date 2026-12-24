"""最終ダンジョンへの山道（A の国 3-14 → 3-10）と、最終ダンジョンの入口（ユーザー決定: 1 本道・左右は崖・短め〔約 2 メッシュ分〕・休める広場 2 か所・待ち伏せの敵 8 つと少数の徘徊）。
build_tiles（world_tiles.py）が、最後（火山・洞窟の入口のあと）に place を呼ぶ。A の街の門から山道の口までは、踏み固めた土の道（地形はそのまま）。口から先は、崖で囲んだ 1 本道。
崖の作り: 道の両脇の尾根は、道より RIDGE 段、外側より 3 段以上高い（よじ登れるのは、ちょうど 2 段の崖だけ）。だから、途中から入ることも、よけて進むこともできない。
道筋・高さ・敵・広場の位置は、すべて草案（仮）。動かして調整する。"""
import heapq
import numpy as np
from terrain import W, H, MESH
from world_objects import O

ROUTE = [(732, 150), (722, 150), (714, 138), (662, 138), (654, 146), (630, 146), (622, 153), (614, 163), (608, 163)]   # 山道の口 → 入口の前の広場（世界の列・行）。火口の北の斜面を回る。マップの継ぎ目（列 640・704）は、まっすぐ越える（両側の高さをそろえるため）
DOOR = (608, 157)              # 最終ダンジョンの扉（南から入る。3-10）
PLAZAS = (0.36, 0.62)          # 休める広場の位置（道のりの割合）
R_PLAZA, R_END = 4, 5          # 広場の半径（マス）・入口の前の広場の半径
RIDGE, LOW = 7, 3              # 尾根の高さ（道から）・尾根のすぐ外の高さの上限（道から）
TOP = 28                       # 道の高さの上限（尾根が、高さの上限 35 を超えないように）
AMBUSH = ((0.07, 'cerberus', 8), (0.16, 'manticore', 8), (0.22, 'arch_demon', 8), (0.44, 'guard_elite', 9), (0.50, 'cerberus', 9), (0.56, 'hydra', 9), (0.77, 'arch_demon', 10), (0.89, 'manticore', 10))   # 待ち伏せ（道のりの割合・敵・ランク 8=S・9=SS・10=SSS）
ROAM = ((0.12, 'berserker', 8), (0.47, 'ogre_general', 9), (0.83, 'berserker', 10))   # 徘徊
SIGN_GATE = '西の雪山へ続く、踏み固められた道。その先は、生きて戻った者のいない山道'
SIGN_MOUTH = 'この先、最終ダンジョン。崖にはさまれた一本道。強い魔物が待ち伏せている'

FOES, SIGNS = [], {}           # place が入れる: 敵 [(世界の列, 行, 敵, ランク, 待ち伏せか)]・立て札 {(行, 列): 文章}


def _route():
    """ROUTE を、4 近傍のマスの並びにする（斜めは、交互に進む）"""
    out = [ROUTE[0]]
    for (x0, y0), (x1, y1) in zip(ROUTE, ROUTE[1:]):
        n = abs(x1 - x0) + abs(y1 - y0)
        for k in range(1, n + 1):
            x, y = out[-1]
            tx, ty = x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n
            if abs(tx - x) >= abs(ty - y): x += int(np.sign(tx - x))
            else: y += int(np.sign(ty - y))
            if (x, y) != out[-1]: out.append((x, y))
        while out[-1] != (x1, y1):
            x, y = out[-1]; out.append((x + int(np.sign(x1 - x)), y) if x != x1 else (x, y + int(np.sign(y1 - y))))
    return out


def _spread(shape, seeds, far):
    """種のマス {(行, 列): 高さ} から、1 マス（縦・横・斜め）離れるごとに 1 段ずつ高くなる高さ（いちばん低いもの。far マスまで）"""
    big = 10 ** 6
    best = np.full(shape, big, np.int32); q = []
    for (y, x), v in seeds.items(): best[y, x] = v; heapq.heappush(q, (v, 0, y, x))
    while q:
        v, d, y, x = heapq.heappop(q)
        if v > best[y, x] or d >= far: continue
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < shape[0] and 0 <= nx < shape[1] and v + 1 < best[ny, nx]: best[ny, nx] = v + 1; heapq.heappush(q, (v + 1, d + 1, ny, nx))
    return best


def _near(cells, r):
    """マスの集まりから、縦・横・斜めに r マス以内のマス → いちばん近い元のマス"""
    out = {}
    for d in range(r + 1):
        for (y, x) in cells:
            for dy in range(-d, d + 1):
                for dx in (range(-d, d + 1) if abs(dy) == d else (-d, d)): out.setdefault((y + dy, x + dx), (y, x))
    return out


def _levels(line, elev):
    """道の各マスの高さ: 元の地形をならした高さより 2 段低く、2 マスに 1 段までの坂（道は、山に切り込む）"""
    raw = np.array([elev[y - 2:y + 3, x - 2:x + 3].mean() for x, y in line])
    v = np.minimum(np.convolve(np.pad(raw, 4, mode='edge'), np.ones(9) / 9, 'valid') - 2, TOP)
    for seq in (range(1, len(v)), range(len(v) - 2, -1, -1)):
        for i in seq: v[i] = min(v[i], v[i - 1 if seq.step > 0 else i + 1] + 0.5)
    return np.maximum(np.floor(v), 9).astype(int)   # 崖があるのは、高さ 8 以上の山だけ（世界の決まり）


def _trail(g, elev, goal, solid):
    """A の街の門の前から、山道の口まで、いちばん楽に歩ける道（段差 1 まで・障害物をよける）"""
    town = next(s for s in g.t['towns'] if s['id'] == 'a')
    start = (town['y'] + 8, town['x'] - 1)   # 門（南）の 2 マス前
    dist, prev, q = {start: 0}, {}, [(0, start)]
    while q:
        d, p = heapq.heappop(q)
        if p == goal: break
        if d > dist[p]: continue
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (p[0] + dy, p[1] + dx)
            if solid[n[0] - 1:n[0] + 3, n[1] - 1:n[1] + 3].any() or abs(int(elev[n]) - int(elev[p])) > 1: continue
            c = d + 1 + 3 * abs(int(elev[n]) - int(elev[p]))
            if c < dist.get(n, 10 ** 9): dist[n] = c; prev[n] = p; heapq.heappush(q, (c, n))
    assert goal in prev, 'A の街から山道の口へ、歩いて行けない'
    path = [goal]
    while path[-1] != start: path.append(prev[path[-1]])
    return path[::-1]


def _clear(obj, cells):
    """道のわきの木・草・岩を除く。マップの継ぎ目では、両側をそろえて除く（歩ける・歩けないが、食い違わないように）"""
    for y, x in list(cells):
        for a, b in ((y, x ^ 1 if x % MESH in (0, MESH - 1) else x), (y ^ 1 if y % MESH in (0, MESH - 1) else y, x)): cells.add((a, b))
    for y, x in cells: obj[y, x] = O.empty


def place(g):
    """山道を彫り、広場・松明・立て札・入口の扉を置く。敵の位置は FOES（gen_world.py が、マップの foes に書く）"""
    O.add('cliff_rock_wall'); O.add('final_dungeon_door'); O.add('pass_signpost')
    obj, elev, floor = g.obj, g.elev, g.floor
    natural = elev.copy()
    line = _route(); lv = _levels(line, natural); n = len(line)
    path = {}                                               # 道のマス (行, 列) → 高さ（幅 2 マス）
    for i in (int(n * PLAZAS[0]), int(n * PLAZAS[1]), n - 1):   # 広場は平ら: 半径の中の道は、同じ高さ
        r = R_END if i == n - 1 else R_PLAZA; x, y = line[i]
        lv = np.minimum(np.where(np.abs(np.arange(n) - i) <= r + 2, lv[i], lv), lv[i] + np.maximum(np.abs(np.arange(n) - i) - r - 2, 0))
        lv = np.maximum(lv, lv[i] - np.maximum(np.abs(np.arange(n) - i) - r - 2, 0))
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                if dx * dx + dy * dy <= r * r + 1: path[y + dy, x + dx] = int(lv[i])
    for (x, y), h in zip(line, lv):
        for dy in (0, 1):
            for dx in (0, 1): path.setdefault((y + dy, x + dx), int(h))
    # 山道の口（東の端）の先は、尾根を置かない（A の国の側から入る口）
    mx, my = ROUTE[0]
    mouth = lambda y, x: x > mx + 1
    ridge = {c: min(35, path[q] + RIDGE) for c, q in _near(path, 2).items() if c not in path and not mouth(*c)}
    low = _spread(elev.shape, {c: h + LOW - 3 for c, h in path.items()}, 30)             # 外側の高さの上限（尾根の外＝3 マス先で、道 +LOW）
    high = -_spread(elev.shape, {(my + d, mx + 1): -int(lv[0]) for d in (0, 1)}, 30)   # 口の前の高さの下限（低い所を、坂でつなぐ）
    m = low < 10 ** 5; elev[m] = np.minimum(elev[m], np.maximum(low[m], 1))
    m = high > -10 ** 5; elev[m] = np.maximum(elev[m], np.minimum(high[m], 35))
    for src in (ridge, path):
        for (y, x), h in src.items(): elev[y, x] = h
    _clear(obj, set(_near(path, 3)))
    for y, x in path: floor[y, x] = ord('m')
    for y, x in ridge: floor[y, x] = ord('r')
    # 入口の扉: 岩壁（2 行×5 列）の真ん中。両脇に松明
    dx0, dy0 = DOOR; h = int(lv[-1])
    for y in range(dy0 - 1, dy0 + 2):
        for x in range(dx0 - 2, dx0 + 3): elev[y, x] = h; obj[y, x] = O.cliff_rock_wall if y <= dy0 else O.empty
    obj[dy0, dx0] = O.final_dungeon_door
    for x in (dx0 - 2, dx0 + 2): obj[dy0 + 1, x] = O.cave_torch
    for f in PLAZAS:                                        # 休める広場: 四隅に松明
        x, y = line[int(n * f)]
        for a, b in ((-3, -2), (3, -2), (-3, 3), (3, 3)): obj[y + b, x + a] = O.cave_torch
    # A の街の門から、山道の口まで: 踏み固めた土の道（幅 2 マス）
    solid = (obj == O.city_wall) | (obj == O.brick_house) | (obj == O.district_gate) | (obj == O.cliff_rock_wall) | (obj == O.cliff_volcanic_wall) | (obj == O.lava) | (obj == O.water) | (obj == O.ids.get('snow_tower_door', -1)) | (obj == O.ids.get('town_sign_a', -1))
    trail = _trail(g, elev, (my, mx + 1), solid)
    walk = {(y + a, x + b) for y, x in trail[3:] for a in (0, 1) for b in (0, 1)}
    paved = {c for c in _near(walk, 1) if obj[c] in (O.paved_road, O.stone_bridge, O.plaza_stone)}
    _clear(obj, {c for c in _near(walk, 1) if c not in paved and not solid[c]})
    for c in walk - paved - set(path): floor[c] = ord('m')
    SIGNS.clear(); FOES.clear()
    for (y, x), msg in (((trail[14][0] + 2, trail[14][1]), SIGN_GATE), ((my + 2, mx + 4), SIGN_MOUTH)):
        while (y, x) in walk or obj[y, x] != O.empty: y += 1
        obj[y, x] = O.pass_signpost; SIGNS[y, x] = msg
    for spec, hide in ((AMBUSH, True), (ROAM, False)):
        for f, kind, rank in spec: x, y = line[int(n * f)]; FOES.append((x, y, kind, rank, hide))
    print('最終ダンジョンへの山道', n, 'マス・高さ', int(lv.min()), '〜', int(lv.max()), '・A の街から口まで', len(trail), 'マス')


def outer_extras(row, col):
    """外のマップ (row, col) の、敵の置き場 foes・入口の links・立て札の signs"""
    at = lambda x, y: (y // MESH, x // MESH) == (row, col)
    foes = [{'type': k, 'x': x % MESH, 'z': y % MESH, 'rank': r, **({'ambush': True} if hide else {})} for x, y, k, r, hide in FOES if at(x, y)]
    signs = {f'{x % MESH},{y % MESH}': s for (y, x), s in SIGNS.items() if at(x, y)}
    dx, dy = DOOR; c, r = dx % MESH, dy % MESH
    links = {f'{c},{r}': {'nextMap': 'final_00', 'message': '最終ダンジョンに入る', 'seal': True, 'back': {'x': c, 'z': r + 2, 'angle': 3.14159}}} if at(dx, dy) else {}
    return foes, links, signs
