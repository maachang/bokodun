"""洞窟・迷宮のマップを作る共通部品（ice_cave.py・spirit_cave.py などは、それぞれ自前。2026-12-15 以降に作る洞窟は、ここを使う）。
Grid: 1 = 壁・0 = 床の格子。disk/path で、うねる自然な洞窟を彫る（円をつなぐ）。carve で、四角い部屋を彫る。maze で、迷路を彫る。"""
import json, math, os, random

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')


class Grid:
    def __init__(self, W, H):
        self.W, self.H = W, H
        self.g = [['1'] * W for _ in range(H)]

    def disk(self, cx, cy, r, ch='0'):
        for y in range(1, self.H - 1):
            for x in range(1, self.W - 1):
                if math.hypot(x - cx, y - cy) <= r: self.g[y][x] = ch

    def path(self, pts):
        """道筋の点（x, y, 半径）の、隣どうしを、円でつなぐ"""
        for (x0, y0, r0), (x1, y1, r1) in zip(pts, pts[1:]):
            n = max(1, int(math.hypot(x1 - x0, y1 - y0)))
            for i in range(n + 1):
                t = i / n
                self.disk(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t)

    def carve(self, x0, y0, x1, y1, ch='0'):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1): self.g[y][x] = ch

    def maze(self, seed, start=None):
        """マス全体を、迷路にする（セルは奇数座標。通路 1 マス幅）。start = 出発のセル (cx, cy)。各セルの出発点からの深さ {(x, y): 深さ} を返す"""
        W, H = self.W, self.H
        cw, ch_ = (W - 1) // 2, (H - 1) // 2
        rnd = random.Random(seed)
        start = start or (cw // 2, ch_ - 1)
        seen = {start}; stack = [start]; depth = {start: 0}
        self.g[1 + 2 * start[1]][1 + 2 * start[0]] = '0'
        while stack:
            cx, cy = stack[-1]
            nxt = [(cx + dx, cy + dy) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= cx + dx < cw and 0 <= cy + dy < ch_ and (cx + dx, cy + dy) not in seen]
            if not nxt: stack.pop(); continue
            n = rnd.choice(nxt); seen.add(n); depth[n] = depth[(cx, cy)] + 1
            self.g[1 + 2 * n[1]][1 + 2 * n[0]] = '0'
            self.g[1 + cy + n[1]][1 + cx + n[0]] = '0'   # 2 つのセルの間の壁を抜く
            stack.append(n)
        return {(1 + 2 * cx, 1 + 2 * cy): d for (cx, cy), d in depth.items()}

    def floor_near(self, x, y):
        best = None
        for yy in range(self.H):
            for xx in range(self.W):
                if self.g[yy][xx] == '0':
                    d = math.hypot(xx - x, yy - y)
                    if best is None or d < best[0]: best = (d, xx, yy)
        return best[1], best[2]

    def put(self, x, y, ch):
        """(x, y) に近い床のマスに、物・敵を置く"""
        xx, yy = self.floor_near(x, y); self.g[yy][xx] = ch

    def exit_south(self, x, y0):
        """列 x を y0 から南へ見て、最初の壁のマスを出口（E）にする。出発点（出口の 2 マス北）を返す"""
        ey = next(y for y in range(y0, self.H) if self.g[y][x] == '1')
        self.g[ey][x] = 'E'
        return x, ey - 2


def write_map(out_name, map_id, name, grid, spawn, env, legend, enemies, wall_height, npcs=None):
    m = {'id': map_id, 'name': name, 'type': 'indoor', 'tileSize': 4, 'wallHeight': wall_height,
         'spawn': {'x': spawn[0], 'z': spawn[1], 'angle': 0},
         'environment': {'hasCeiling': True, 'footstep': 'cave', 'visibility': 0.7, 'fogNear': 14, 'fogFar': 60, **env},
         'legend': legend, 'enemies': enemies, 'layout': [''.join(r) for r in grid.g]}
    if npcs: m['npcs'] = npcs   # 住民（[{id, x, z}]。x・z はマス）。話せる敵（沼城のノーライフキング）など
    out = os.path.join(ROOT, 'public/data/maps', out_name)
    json.dump(m, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('書き出し:', out, f'{grid.W}x{grid.H}', '出発点', spawn)
