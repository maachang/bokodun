"""精霊の泉洞（`public/data/maps/spirit_cave.json`）を作る。台帳: Cランクの洞窟・ボスなし。
ユーザー指示 2026-12-15「おまかせ」→ 氷結の洞の次に、同じ型で作る。形・敵・数値はすべて草案（仮）。動かして調整する。
入口は 8-4（w_07_03）の森の岩壁の扉（world_caves.py）。「精霊の泉」の効果（回復など）は、未決なので、見た目だけ（浅い水の泉）。
構成: 入口の広間（敵なし）→ 北への通路 → 横長の洞（昆虫・コカトリス）→ 北の泉の間（浅い水の泉・ダークエルフ・宝箱）／西の小部屋（宝箱・ウッドゴーレム）。
使い方: python3 scripts/world/spirit_cave.py"""
import json, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public/data/maps/spirit_cave.json')
W, H = 36, 28

g = [['1'] * W for _ in range(H)]   # 1 = 苔むした石の壁


def carve(x0, y0, x1, y1, ch='0'):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = ch


carve(12, 21, 24, 26)    # 入口の広間
carve(17, 16, 19, 20)    # 広間から北への通路
carve(8, 11, 28, 15)     # 横長の洞
carve(17, 10, 19, 10)    # 洞から北の泉の間への通路
carve(10, 2, 26, 9)      # 泉の間
carve(14, 4, 22, 7, 'w') # 泉（浅い水。歩ける）
carve(4, 13, 7, 13)      # 洞から西の小部屋への通路
carve(2, 14, 5, 20)      # 西の小部屋

# 出口（南の壁の扉）・松明・宝箱・敵（m = キラーマンティス〔6〕・c = コカトリス〔6〕・d = ダークエルフ〔6〕・g = ウッドゴーレム〔3。宝の守り〕）。台帳は C ランク・ボスなし（草案・仮）
g[27][18] = 'E'
for x, y in ((12, 21), (24, 21), (12, 26), (24, 26), (8, 11), (28, 11), (10, 2), (26, 2)): g[y][x] = 'f'
for x, y in ((10, 13), (26, 13), (14, 12), (22, 14)): g[y][x] = 'm'   # 入口の広間・北の通路には置かない
for x, y in ((12, 14), (24, 12)): g[y][x] = 'c'
for x, y in ((11, 8), (25, 8)): g[y][x] = 'd'
g[19][3] = 'g'; g[8][18] = 'g'
g[3][24] = 'C'; g[20][2] = 'C'

layout = [''.join(r) for r in g]
m = {
    'id': 'spirit_cave', 'name': '精霊の泉洞 (Spirit Spring Cave)', 'type': 'indoor', 'tileSize': 4, 'wallHeight': 8,   # ウッドゴーレムの背が 4。余裕をもたせる
    'spawn': {'x': 18, 'z': 25, 'angle': 0},
    'environment': {'floorType': 'forest', 'hasCeiling': True, 'ceilingTexture': 'mossyStone', 'footstep': 'cave',
                    'ambientLight': 0x7fb596, 'directionalLight': 0xc8ffd8, 'fogColor': 0x0f2418, 'fogNear': 14, 'fogFar': 60,
                    'visibility': 0.7, 'skyColor': 0x0a1a10},
    'legend': {'1': 'mossy_stone_wall', 'w': 'water_shallow', 'E': 'spirit_cave_exit', 'f': 'cave_torch', 'C': 'treasure_chest'},
    'enemies': {'m': 'killer_mantis', 'c': 'cockatrice', 'd': 'dark_elf', 'g': 'wood_golem'},
    'layout': layout,
}
json.dump(m, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('書き出し:', OUT, f'{W}x{H}')
