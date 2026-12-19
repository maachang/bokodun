"""歓楽街の賭場（見た目だけ。賭場の中身は保留）の中の部屋。casino_small（小路町・港の夜町）と casino_big（不夜城・大きな賭場）を作る。
手本は、町のパブ（town_pub）の部屋の作り（壁・窓・壁灯・出入口 E・絨毯）。卓（table）にディーラーと客を置くだけ。草案・仮（2026-12-19）。
実行: python3 scripts/world/casino_rooms.py（public/data/maps/casino_small.json・casino_big.json を書く）。道沿いの町の中の建物の複製（gen_world.py の rs_inner_copies）が、場所ごとの複製にする"""
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
MAPS = os.path.join(ROOT, 'public', 'data', 'maps')
LEGEND = {'W': 'wooden_wall', 'F': 'brick_floor', 'u': 'rug', 'E': 'building_exit', 't': 'table', 'h': 'chair', 'k': 'beer_keg', 'L': 'wall_sconce', 'c': 'wall_window_stone', 'b': 'barrel'}


def hall(w, h, table_x, table_z, rug, dealers, guests, name, mid):
    """w×h の広間。table_x×table_z の位置に卓（t）と左右の椅子（h）・rug=(x0, x1, z) に絨毯。出入口 E は下の壁の x=4"""
    L = [['F'] * w for _ in range(h)]
    for z in range(h):
        for x in range(w):
            if z in (0, h - 1) or x in (0, w - 1): L[z][x] = 'W'
    for x in range(2, w - 2, 4): L[0][x] = 'L'; L[h - 1][x + 2 if x + 2 < w - 1 else x] = 'L'
    L[0][1] = L[0][w - 2] = L[h - 1][1] = L[h - 1][w - 2] = 'c'
    for z in range(2, h - 2, 2): L[z][0] = L[z][w - 1] = 'L'
    for z in table_z:
        for x in table_x:
            L[z][x] = 't'; L[z][x - 1] = L[z][x + 1] = 'h'
    x0, x1, z = rug
    for x in range(x0, x1 + 1): L[z][x] = 'u'
    L[1][1] = L[1][w - 2] = 'k'   # 奥の隅に樽（酒）
    L[h - 1][4] = 'E'
    npcs = [{'id': 'casino_dealer', 'x': x, 'z': z, 'wanderRadius': 0.3} for x, z in dealers]
    npcs += [{'id': i, 'x': x, 'z': z, 'wanderRadius': 0.6} for i, x, z in guests]
    return {'id': mid, 'name': name, 'type': 'indoor', 'tileSize': 4, 'wallHeight': 5, 'nextMap': 'town', 'spawn': {'x': 4, 'z': h - 2, 'angle': 0},
            'environment': {'floorType': 'stone', 'hasCeiling': True, 'ceilingTexture': 'woodWall', 'ambientLight': 15259832, 'directionalLight': 13615264, 'fogColor': 4864552, 'fogNear': 22, 'fogFar': 70, 'visibility': 0.9, 'skyColor': 4864552},
            'legend': dict(LEGEND), 'layout': [''.join(r) for r in L], 'npcs': npcs, 'enemies': {}}


MAPS_OUT = {
    'casino_small': hall(13, 9, (3, 7), (2, 5), (4, 8, 4), [(3, 3), (7, 3), (3, 6)], [('drunk_old', 10, 4), ('traveler_merchant', 9, 6)], '賭場', 'casino_small'),
    'casino_big': hall(21, 13, (3, 7, 11, 15), (2, 5, 8), (6, 14, 10), [(3, 3), (11, 3), (7, 6), (15, 6), (3, 9), (11, 9)],
                       [('drunk_old', 18, 4), ('traveler_merchant', 9, 10), ('adv_scout', 17, 11), ('inn_waitress', 13, 10)], '大きな賭場', 'casino_big'),
}

if __name__ == '__main__':
    for mid, m in MAPS_OUT.items():
        json.dump(m, open(os.path.join(MAPS, mid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print(mid, len(m['layout'][0]), len(m['layout']), len(m['npcs']))
        for r in m['layout']: print(r)
