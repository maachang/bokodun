"""氷結の洞（`public/data/maps/ice_cave.json`）を作る。台帳: Sランクの洞窟（洞 60・迷 40）。ボス: ホワイトドラゴン・オークキング（中ボス）。
ユーザー指示 2026-12-15「おまかせ」→ 火山の洞窟の次に、同じ型で作る。形・敵・数値はすべて草案（仮）。動かして調整する。
入口は 5-17（w_04_16）の高原の岩壁の扉（world_icecave.py）。
構成: 入口の広間（敵なし）→ 北への通路 → 柱の並ぶ洞（雪ヒョウ・ワイバーン）→ 東の間（オークキング・宝箱）／北のボス部屋（ホワイトドラゴン・宝箱 2）。
西の広間の横に、小さな迷路（行き止まりに宝箱・番人）。
使い方: python3 scripts/world/ice_cave.py"""
import json, os, random

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public/data/maps/ice_cave.json')
W, H = 40, 30

g = [['1'] * W for _ in range(H)]   # 1 = 灰色の岩壁


def carve(x0, y0, x1, y1, ch='0'):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = ch


carve(14, 22, 26, 28)    # 入口の広間
carve(19, 15, 21, 21)    # 広間から北への通路
carve(6, 10, 30, 14)     # 柱の並ぶ洞
for x in range(9, 29, 4):   # 柱
    g[12][x] = '1'
carve(31, 12, 32, 12)    # 東の間への通路
carve(33, 9, 37, 15)     # 東の間（オークキング）
carve(19, 7, 20, 9)      # 北のボス部屋への通路
carve(12, 1, 27, 6)      # ボス部屋（ホワイトドラゴン）

# 西の小さな迷路（9×9 マス。セルは偶数座標 x 2〜10・y 16〜24。まっすぐな行き止まりが多い型）。入口の広間の西から入る
rnd = random.Random(20261215)   # 固定の乱数（作り直しても同じ形）
cells = [(cx, cy) for cx in range(5) for cy in range(5)]
seen = {(4, 4)}; stack = [(4, 4)]; depth = {(4, 4): 0}; order = []
while stack:
    cx, cy = stack[-1]
    nxt = [(cx + dx, cy + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if (cx + dx, cy + dy) in cells and (cx + dx, cy + dy) not in seen]
    if not nxt: stack.pop(); continue
    n = rnd.choice(nxt); seen.add(n); depth[n] = depth[(cx, cy)] + 1; order.append(n)
    g[16 + 2 * cy][2 + 2 * cx] = '0'; g[16 + 2 * n[1]][2 + 2 * n[0]] = '0'
    g[16 + cy + n[1]][2 + cx + n[0]] = '0'   # 2 つのセルの間の壁を抜く
    stack.append(n)
g[24][2 + 2 * 4] = '0'
carve(11, 24, 13, 24)    # 迷路から入口の広間へ
far = max(depth, key=depth.get)   # 入口から一番遠いセル（行き止まり）＝宝箱
chest_maze = (2 + 2 * far[0], 16 + 2 * far[1])
second = sorted(depth, key=depth.get)[-4]   # 遠いセルの 1 つに、番人の雪ヒョウ
guard_maze = (2 + 2 * second[0], 16 + 2 * second[1])

# 出口（南の壁の扉）・松明・宝箱・敵
# p = 雪ヒョウ〔ランク 5〕・w = ワイバーン〔7〕・K = オークキング〔8・中ボス〕・R = ホワイトドラゴン〔9・ボス〕。台帳では S ランクの場所（鍛えてから来る前提。草案・仮）
g[29][20] = 'E'
for x, y in ((14, 22), (26, 22), (14, 28), (26, 28), (13, 10), (23, 10), (16, 6), (23, 6), (34, 9), (36, 15)): g[y][x] = 'f'
for x, y in ((8, 11), (11, 14), (15, 11), (22, 14), (27, 11)): g[y][x] = 'p'   # 入口の広間・北の通路には置かない
for x, y in ((29, 13), (7, 13)): g[y][x] = 'w'
g[guard_maze[1]][guard_maze[0]] = 'p'
g[12][35] = 'K'; g[9][37] = 'C'
g[3][19] = 'R'; g[1][12] = 'C'; g[1][27] = 'C'
g[chest_maze[1]][chest_maze[0]] = 'C'

layout = [''.join(r) for r in g]
m = {
    'id': 'ice_cave', 'name': '氷結の洞 (Frozen Cave)', 'type': 'indoor', 'tileSize': 4, 'wallHeight': 10,   # 天井を高く（ホワイトドラゴンの背が隠れない。火山の洞窟と同じ）
    'spawn': {'x': 20, 'z': 27, 'angle': 0},
    'environment': {'floorType': 'ice', 'hasCeiling': True, 'ceilingTexture': 'cliffGray', 'footstep': 'cave',
                    'ambientLight': 0x6f8fb8, 'directionalLight': 0xcfe4ff, 'fogColor': 0x16243a, 'fogNear': 14, 'fogFar': 60,
                    'visibility': 0.7, 'skyColor': 0x0e1828},
    'legend': {'1': 'cliff_rock_wall', 'E': 'ice_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
    'enemies': {'p': 'snow_leopard', 'w': 'wyvern', 'K': 'orc_king', 'R': 'white_dragon'},
    'layout': layout,
}
json.dump(m, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('書き出し:', OUT, f'{W}x{H}')
