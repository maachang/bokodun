"""火山の洞窟 地下 2 階（`public/data/maps/volcano_cave_b2.json`）を作る。ダークドラゴン（ランク 10）の階。
ユーザー了承 2026-12-31（案に「OK」）: 1 階のボス部屋（レッドドラゴン）の奥の扉から入る。鍵は付けない。形・敵・数値はすべて草案（仮）。
使い方: python3 scripts/world/volcano_cave_b2.py（1 階は volcano_cave.py）
"""
import json, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public/data/maps/volcano_cave_b2.json')
W, H = 40, 34

g = [['1'] * W for _ in range(H)]   # 1 = 黒い火山岩の壁


def carve(x0, y0, x1, y1, ch='0'):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = ch


carve(14, 26, 26, 32)    # 降り口の広間（敵なし）
carve(19, 25, 21, 25)    # 広間から溶岩の橋へ
carve(8, 16, 32, 24)     # 溶岩の間
carve(9, 18, 18, 22, 'L'); carve(22, 18, 31, 22, 'L')   # 溶岩の池 2 つ。間の 3 マス幅が「橋」
carve(2, 14, 6, 20); carve(7, 16, 7, 17)       # 左の小部屋（守り付きの宝箱）と通路
carve(34, 14, 38, 20); carve(33, 16, 33, 17)   # 右の小部屋（宝箱だけ）と通路
carve(19, 14, 21, 15)    # 竜の間への通路
carve(12, 2, 27, 13)     # 竜の間（16×12。平らで、柱も溶岩もない）

g[33][20] = 'D'          # 1 階へ戻る扉
for x, y in ((14, 26), (26, 26), (14, 32), (26, 32), (12, 13), (27, 13), (12, 2), (27, 2)): g[y][x] = 'f'
g[16][11] = 'h'; g[16][29] = 'h'   # ヘルハウンド（ランク 9）。橋の奥で待つ
g[17][4] = 'g'                     # 古代の守護像（ランク 9）。左の宝の守り
g[15][3] = 'C'; g[15][37] = 'C'; g[2][13] = 'C'; g[2][26] = 'C'
for x in (19, 20, 21): g[14][x] = 'F'   # 竜の間の手前だけ、火炎放射（1 階と同じ罠。炎が引いた隙に駆け抜ける）
g[6][20] = 'K'                     # ボス: ダークドラゴン

m = {
    'id': 'volcano_cave_b2', 'name': '火山の洞窟 地下 2 階 (Volcano Cave B2)', 'type': 'indoor', 'tileSize': 4, 'wallHeight': 12,   # 飛んだダークドラゴンの頭（3.2 + 7）が隠れない高さ
    'spawn': {'x': 20, 'z': 31, 'angle': 0},
    'environment': {'floorType': 'ash', 'hasCeiling': True, 'ceilingTexture': 'cliffDark', 'footstep': 'cave',
                    'ambientLight': 0xa8643c, 'directionalLight': 0xffa060, 'fogColor': 0x3a1a0c, 'fogNear': 14, 'fogFar': 60,
                    'visibility': 0.7, 'skyColor': 0x2a1008},   # 1 階と同じ
    'legend': {'1': 'cliff_volcanic_wall', 'L': 'lava', 'D': 'volcano_cave_inner_door', 'f': 'cave_torch', 'C': 'treasure_chest', 'F': 'fire_jet_trap'},
    'enemies': {'h': 'hellhound', 'g': 'ancient_guardian', 'K': 'dark_dragon'},
    'links': {'20,33': {'nextMap': 'volcano_cave', 'message': '1 階へ戻る', 'spawn': {'x': 19, 'z': 1, 'angle': 3.14159}}},
    'layout': [''.join(r) for r in g],
}
json.dump(m, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('書き出し:', OUT, f'{W}x{H}')
