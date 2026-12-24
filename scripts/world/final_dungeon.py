"""最終ダンジョンの固定の階（`public/data/maps/final_00・10・20・30.json`）を作る。
ユーザー決定 2026-12-20: 固定は 10・20・30 階だけ（中ボス・休める場所・転送場所・階段。30 階は 3 ボスの部屋）。ほかの階は、入るたびに作り直す（public/js/game/deepDungeon.js）。
入口の間（00）は、転送の魔法陣を置くための部屋。形・敵・宝箱・店の位置は、すべて草案（仮）。動かして調整する。
流れ（南 → 北）: 上り階段 → 控えの間 → ボスの部屋 → 封印の扉（ボスを全部倒すと開く）→ 休める場所（魔法陣・泉・店・宝箱）→ 下り階段
使い方: python3 scripts/world/final_dungeon.py
"""
import json, math, os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public/data/maps')
LEGEND = {'1': 'brick_wall', '<': 'stairs_stone_up', '>': 'stairs_stone_down', 'X': 'deep_dungeon_exit', 'D': 'deep_boss_gate', 'T': 'cave_torch',
          'M': 'deep_warp_circle', 'F': 'plaza_fountain', 'G': 'treasure_chest_gold', 'B': 'treasure_chest_black'}


class Floor:
    def __init__(self, w, h):
        self.w, self.h, self.g = w, h, [['1'] * w for _ in range(h)]

    def carve(self, x0, y0, x1, y1, ch='0'):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.g[y][x] = ch

    def put(self, ch, *cells):
        for x, y in cells:
            self.g[y][x] = ch


def write(f, map_id, name, spawn, **extra):
    m = {
        'id': map_id, 'name': name, 'type': 'indoor', 'tileSize': 4, 'wallHeight': extra.pop('wall', 10), 'chestLoot': 'rank', 'spawn': spawn,
        'environment': {'hasCeiling': True, 'footstep': 'stone', 'floorType': 'stone', 'ceilingTexture': 'brick', 'ambientLight': 0x9a94a8, 'directionalLight': 0xb0a8c8,
                        'fogColor': 0x0c0a12, 'skyColor': 0x0c0a12, 'visibility': 1.0,  # 見える距離は、広い部屋の端から、ボスの姿が見えるように長め
                        'fogNear': 14, 'fogFar': 90},
        'legend': {ch: o for ch, o in LEGEND.items() if any(ch in r for r in f.g)}, 'enemies': {}, **extra, 'layout': [''.join(r) for r in f.g],
    }
    path = os.path.join(OUT, f'{map_id}.json')
    json.dump(m, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('書き出し:', map_id, f'{f.w}x{f.h}')


def hall():
    """入口の間: 外への扉・転送の魔法陣・地下 1 階への階段"""
    f = Floor(17, 17)
    f.carve(3, 4, 13, 12)
    f.put('T', (3, 4), (13, 4), (3, 12), (13, 12))
    f.put('X', (8, 13)); f.put('>', (8, 3)); f.put('M', (5, 8))
    write(f, 'final_00', '最終ダンジョン　入口の間', {'x': 8, 'z': 11, 'angle': 0}, wall=7, nextMap='w_02_09',
          links={'8,3': {'nextMap': 'deep_final_01'}}, spawnFrom={'deep_final_01': {'x': 8, 'z': 5, 'angle': math.pi}},
          spots=[{'x': 5, 'z': 8, 'shopId': 'deep_warp', 'floor': 0, 'notice': '【Eキー】転送の魔法陣を使う'}])


def boss_floor(n, room, bosses, enemies, chests, shop=True, **extra):
    """区切りの階。room: ボスの部屋の（幅, 奥行）。bosses: 部屋の左上からの位置 → 文字"""
    rw, rd = room
    w, c = rw + 4, (rw + 4) // 2
    top, gate = 13, 12                       # ボスの部屋の北の端・封印の扉の行
    south = top + rd                         # 控えの間との境の壁の行
    f = Floor(w, south + 11)
    f.carve(c - 6, 3, c + 6, 10)             # 休める場所
    f.carve(c, 11, c, 11)
    f.carve(2, top, 1 + rw, south - 1)       # ボスの部屋
    f.carve(c - 1, south, c + 1, south + 2)  # 通路
    f.carve(c - 3, south + 3, c + 3, south + 8)   # 控えの間
    f.put('D', (c, gate)); f.put('<', (c, south + 9))
    for y in range(top + 3, south - 3, 4):   # 柱（攻撃をさえぎる）
        f.put('1', (4, y), (rw - 1, y))
    f.put('T', (2, top), (1 + rw, top), (2, south - 1), (1 + rw, south - 1), (c - 3, south + 3), (c + 3, south + 3), (c - 6, 3), (c + 6, 3), (c - 6, 10), (c + 6, 10))
    mid = top + rd // 2
    f.put('T', (c - 1, top), (c + 1, top), (2, mid), (1 + rw, mid), (c - 3, 3 if n == 30 else 5), (c + 3, 3 if n == 30 else 5))   # 封印の扉の両脇・ボスの部屋の横・階段のそば
    for (x, y), ch in bosses.items():
        f.put(ch, (2 + x, top + y))
    f.put('M', (c, 6)); f.put('F', (c - 4, 6))
    for x, ch in chests.items():
        f.put(ch, (c + x, 3))
    links, frm = {f'{c},{south + 9}': {'nextMap': f'deep_final_{n - 1:02d}'}}, {}
    if n < 30:
        f.put('>', (c, 2))
        links[f'{c},2'] = {'nextMap': f'deep_final_{n + 1:02d}'}
        frm[f'deep_final_{n + 1:02d}'] = {'x': c, 'z': 4, 'angle': math.pi}
    spots = [{'x': c, 'z': 6, 'shopId': 'deep_warp', 'floor': n, 'notice': '【Eキー】転送の魔法陣を使う'},
             {'x': c - 4, 'z': 6, 'shopId': 'deep_rest', 'notice': '【Eキー】癒やしの泉で休む'}]
    write(f, f'final_{n}', f'最終ダンジョン　地下 {n} 階', {'x': c, 'z': south + 7, 'angle': 0}, enemies=enemies, links=links, spawnFrom=frm, spots=spots,
          npcs=[{'id': 'merchant_man', 'x': c + 4, 'z': 6, 'speed': 0, 'shopId': 'deep_shop'}] if shop else [], **extra)


hall()
boss_floor(10, (17, 13), {(8, 3): 'a'}, {'a': 'earth_dragon'}, {5: 'G'})                                          # 竜系
boss_floor(20, (19, 13), {(9, 3): 'a', (5, 5): 'b', (13, 5): 'b'}, {'a': 'arch_devil', 'b': 'arch_demon'}, {5: 'G'}, enemyRank=9)   # デーモン系の幹部と、手下 2 体
boss_floor(30, (25, 17), {(12, 3): 'a', (5, 6): 'b', (19, 6): 'c'}, {'a': 'demon_lord', 'b': 'diamond_golem', 'c': 'mithril_golem'}, {-5: 'B', 5: 'B'}, shop=False)   # 3 ボス
