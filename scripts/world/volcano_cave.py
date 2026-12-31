"""火山の洞窟 1 階（`public/data/maps/volcano_cave.json`）を作る。地下 2 階は volcano_cave_b2.py。
ユーザー決定 2026-12-14: 火山の洞窟は、入口＋小さな洞窟 1 階。続けて「洞窟の奥のボス」を選択（2026-12-14）: 溶岩の間の北にボス部屋を足し、レッドドラゴンを置く。
形・敵・数値はすべて草案（仮）。動かして調整する。入口は 3-11（w_02_10）の火口の南の岩壁の扉（world_volcano.py）。
使い方: python3 scripts/world/volcano_cave.py
"""
import json, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public/data/maps/volcano_cave.json')
W, H = 36, 28

g = [['1'] * W for _ in range(H)]   # 1 = 黒い火山岩の壁


def carve(x0, y0, x1, y1, ch='0'):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = ch


carve(12, 20, 24, 26)    # 入口の広間
carve(17, 14, 19, 19)    # 広間から北への通路
carve(6, 7, 30, 13)      # 溶岩の間
carve(12, 9, 22, 11, 'L')   # 溶岩の池（まわりの 4 方向は、歩ける）
carve(28, 6, 29, 6)      # 北東の宝物庫への通路
carve(24, 1, 33, 5)      # 北東の宝物庫
carve(4, 7, 5, 7)        # 西の部屋への通路
carve(2, 2, 9, 6)        # 西の部屋
carve(16, 6, 17, 6)      # 溶岩の間から北のボス部屋への通路
carve(12, 1, 21, 5)      # ボス部屋（レッドドラゴン）

# 出口（南の壁の扉）・松明・宝箱・敵（s = サラマンダー〔ランク 5〕・g = アイアンゴーレム〔7。宝の守り〕・k = ケルベロス〔8。溶岩の間の番犬〕。
# 台帳では SS ランクの場所なので、鍛えてから来る前提で強めに（草案・仮。2026-12-15 ユーザー「おまかせ」）
g[27][18] = 'E'
for x, y in ((12, 20), (24, 20), (12, 26), (24, 26)): g[y][x] = 'f'
g[2][32] = 'C'; g[3][3] = 'C'
for x, y in ((10, 8), (14, 12), (21, 8), (8, 11)): g[y][x] = 's'
for x, y in ((25, 12), (28, 9)): g[y][x] = 'k'   # 入口の広間には置かない（入ってすぐ襲われない）
for x, y in ((6, 4), (28, 3)): g[y][x] = 'g'
# 罠（既存の罠。2026-12-15 ユーザー選択「罠を 1〜2 種、仮で置く」。型・数値は仮）: ボス部屋への通路は火炎放射（炎が引いた隙に駆け抜ける）、宝物庫への通路の片側はトゲ
g[6][16] = 'F'; g[6][17] = 'F'
g[6][28] = '^'
g[3][16] = 'R'   # ボス: レッドドラゴン
g[1][12] = 'C'; g[1][21] = 'C'   # ボス部屋の奥の宝箱 2 つ（仮）
for x, y in ((12, 5), (21, 5)): g[y][x] = 'f'
g[0][19] = 'D'   # ボス部屋の奥の扉 → 地下 2 階（ダークドラゴン。2026-12-31）

layout = [''.join(r) for r in g]
m = {
    'id': 'volcano_cave', 'name': '火山の洞窟 (Volcano Cave)', 'type': 'indoor', 'tileSize': 4, 'wallHeight': 10,   # 天井を高く（レッドドラゴンの背が 6.5。低いと体が天井に隠れる。先例 cave_terrace）
    'spawn': {'x': 18, 'z': 25, 'angle': 0},
    'environment': {'floorType': 'ash', 'hasCeiling': True, 'ceilingTexture': 'cliffDark', 'footstep': 'cave',
                    'ambientLight': 0xa8643c, 'directionalLight': 0xffa060, 'fogColor': 0x3a1a0c, 'fogNear': 14, 'fogFar': 60,
                    'visibility': 0.7, 'skyColor': 0x2a1008},
    'legend': {'1': 'cliff_volcanic_wall', 'L': 'lava', 'E': 'volcano_cave_exit', 'D': 'volcano_cave_inner_door', 'f': 'cave_torch', 'C': 'treasure_chest', 'F': 'fire_jet_trap', '^': 'spike_trap'},
    'enemies': {'s': 'salamander', 'g': 'iron_golem', 'k': 'cerberus', 'R': 'red_dragon'},
    'links': {'19,0': {'nextMap': 'volcano_cave_b2', 'message': '地下 2 階へ降りる', 'spawn': {'x': 20, 'z': 31, 'angle': 0}}},
    'layout': layout,
}
json.dump(m, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('書き出し:', OUT, f'{W}x{H}')
