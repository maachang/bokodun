"""海食洞（`public/data/maps/sea_cave.json`）を作る。台帳: Eランクの洞窟（洞 100）・ボスなし。
ユーザー指示 2026-12-15「おまかせ」→ 島の遺跡の次に、同じ型で作る。形・敵・数値はすべて草案（仮）。動かして調整する。
入口は 13-13（w_12_12）の高台の岩壁の扉（world_caves.py）。
形（洞 100＝うねる自然な空洞）: 四角い部屋ではなく、道筋の点（x, y, 半径）を結んだ円で彫る。入口の広間（敵なし）→ うねる通路 → 深い水の池のある大空洞 → 奥の洞（宝箱）。浅い水たまり（歩ける）と、深い水（通れない）がある。
使い方: python3 scripts/world/sea_cave.py"""
import json, math, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public/data/maps/sea_cave.json')
W, H = 36, 30

g = [['1'] * W for _ in range(H)]   # 1 = 砂岩の壁


def disk(cx, cy, r, ch='0'):
    for y in range(H):
        for x in range(W):
            if 1 <= x < W - 1 and 1 <= y < H - 1 and math.hypot(x - cx, y - cy) <= r: g[y][x] = ch


# 道筋（x, y, 半径）。隣の点どうしを、円でつなぐ。最後は、入口の近くへ戻る輪になる
PATH = [(18, 24, 4.0), (18, 19, 2.5), (14, 15, 3.0), (10, 10, 4.0), (16, 5, 3.0), (24, 6, 2.5), (29, 10, 3.5), (27, 16, 2.5), (22, 20, 3.0)]
for (x0, y0, r0), (x1, y1, r1) in zip(PATH, PATH[1:]):
    n = max(1, int(math.hypot(x1 - x0, y1 - y0)))
    for i in range(n + 1):
        t = i / n
        disk(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t)
disk(10, 10, 1.6, 'W')   # 大空洞の深い水の池（通れない。まわりは歩ける）
disk(29, 10, 1.5, 'w')   # 奥の洞の浅い水たまり（歩ける。足が遅くなる）


def floor_near(x, y):
    """(x, y) に近い、何も置いていない床のマス（なければ、そのまま）"""
    best = None
    for yy in range(H):
        for xx in range(W):
            if g[yy][xx] == '0':
                d = math.hypot(xx - x, yy - y)
                if best is None or d < best[0]: best = (d, xx, yy)
    return best[1], best[2]


def put(x, y, ch):
    xx, yy = floor_near(x, y); g[yy][xx] = ch


# 出口（南の壁の扉。広間の南端）・出発点（広間の中）
ex = 18
ey = next(y for y in range(24, H) if g[y][ex] == '1')
g[ey][ex] = 'E'
spawn_y = ey - 2
# 松明・宝箱・敵（t = 巨大カミツキガメ〔4〕・l = リザードマン〔4〕・c = アサシン・ムカデ〔4〕）。台帳は E ランクの洞窟・ボスなし（草案・仮）
for x, y in ((14, 22), (22, 22), (8, 12), (13, 7), (27, 8), (31, 13)): put(x, y, 'f')
for x, y in ((18, 18), (13, 16), (8, 9), (22, 20)): put(x, y, 'l')
for x, y in ((14, 6), (26, 14)): put(x, y, 't')
for x, y in ((11, 12), (30, 8)): put(x, y, 'c')
put(17, 3, 'C'); put(32, 12, 'C')

layout = [''.join(r) for r in g]
m = {
    'id': 'sea_cave', 'name': '海食洞 (Sea Cave)', 'type': 'indoor', 'tileSize': 4, 'wallHeight': 6,   # リザードマンの背が 2.7。余裕をもたせる
    'spawn': {'x': ex, 'z': spawn_y, 'angle': 0},
    'environment': {'floorType': 'rock', 'hasCeiling': True, 'ceilingTexture': 'cliffSand', 'footstep': 'cave',
                    'ambientLight': 0x6fb0b8, 'directionalLight': 0xc8f4ff, 'fogColor': 0x0c2a30, 'fogNear': 14, 'fogFar': 60,
                    'visibility': 0.7, 'skyColor': 0x081c20},
    'legend': {'1': 'cliff_sandstone_wall', 'W': 'water', 'w': 'water_shallow', 'E': 'sea_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
    'enemies': {'t': 'snapping_turtle', 'l': 'lizardman', 'c': 'assassin_centipede'},
    'layout': layout,
}
json.dump(m, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('書き出し:', OUT, f'{W}x{H}', '出発点', (ex, spawn_y))
