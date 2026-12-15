"""島の遺跡（`public/data/maps/island_ruin.json`）を作る。台帳: C・B・K の Cランクの洞窟。ボス: オーガキング（Sランク扱い。敵データ rank 8）。
ユーザー指示 2026-12-15「おまかせ」→ 精霊の泉洞の次に、同じ型で作る。形・敵・数値はすべて草案（仮）。動かして調整する。
入口は K の島の南の草原 14-3（w_13_02）の岩壁の扉（world_caves.py）。
構成（部屋つなぎ型の遺跡）: 入口の広間（敵なし）→ 北への通路 → 柱の並ぶ中央の間（オーガ）→ 西・東の小部屋（オークジェネラル・宝箱）／北のボス部屋（オーガキング・宝箱 2）。
使い方: python3 scripts/world/island_ruin.py"""
import json, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public/data/maps/island_ruin.json')
W, H = 36, 28

g = [['1'] * W for _ in range(H)]   # 1 = 苔むした石の壁


def carve(x0, y0, x1, y1, ch='0'):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = ch


carve(12, 21, 24, 26)    # 入口の広間
carve(17, 17, 19, 20)    # 広間から北への通路
carve(10, 10, 26, 16)    # 中央の間
for x, y in ((13, 12), (13, 14), (23, 12), (23, 14)): g[y][x] = '1'   # 柱
carve(17, 8, 19, 9)      # 中央の間から北のボス部屋への通路
carve(10, 1, 26, 7)      # ボス部屋（オーガキング）
carve(8, 13, 9, 13)      # 西の小部屋への通路
carve(2, 11, 7, 15)      # 西の小部屋
carve(27, 13, 28, 13)    # 東の小部屋への通路
carve(29, 11, 33, 15)    # 東の小部屋

# 出口（南の壁の扉）・松明・宝箱・敵（o = オーガ〔6〕・j = オークジェネラル〔6〕・K = オーガキング〔8・ボス〕）。台帳は C ランクの洞窟（草案・仮）
g[27][18] = 'E'
for x, y in ((12, 21), (24, 21), (12, 26), (24, 26), (10, 10), (26, 10), (10, 1), (26, 1)): g[y][x] = 'f'
for x, y in ((12, 11), (24, 15), (14, 16), (22, 11)): g[y][x] = 'o'   # 入口の広間・北の通路には置かない
for x, y in ((4, 14), (31, 14)): g[y][x] = 'j'
g[4][18] = 'K'
g[12][3] = 'C'; g[12][32] = 'C'; g[2][11] = 'C'; g[2][25] = 'C'

layout = [''.join(r) for r in g]
m = {
    'id': 'island_ruin', 'name': '島の遺跡 (Island Ruins)', 'type': 'indoor', 'tileSize': 4, 'wallHeight': 8,   # オーガキングの背が 4.2。余裕をもたせる
    'spawn': {'x': 18, 'z': 25, 'angle': 0},
    'environment': {'floorType': 'stone', 'hasCeiling': True, 'ceilingTexture': 'mossyStone', 'footstep': 'cave',
                    'ambientLight': 0x9a8a6a, 'directionalLight': 0xffe2b0, 'fogColor': 0x1c160e, 'fogNear': 14, 'fogFar': 60,
                    'visibility': 0.7, 'skyColor': 0x120e08},
    'legend': {'1': 'mossy_stone_wall', 'E': 'island_ruin_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
    'enemies': {'o': 'ogre', 'j': 'orc_general', 'K': 'ogre_king'},
    'layout': layout,
}
json.dump(m, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('書き出し:', OUT, f'{W}x{H}')
