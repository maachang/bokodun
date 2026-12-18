"""雪山の塔（`public/data/maps/snow_tower.json`）。台帳: A・奥地の SS ランクのダンジョン（部 30・罠 30・迷 20・広 20）。ボス: アークメイジ・ゴブリンエンペラー（どちらも敵データの boss）。入口は 3-13（w_02_12）。
ユーザー指示 2026-12-18「おまかせ」。雪山の頂に建つ、紫がかった灰色の石の魔法使いの塔の 1 階（階層は未決。今は 1 マップ）。冷たい青白い明かり。形・敵・数値はすべて草案（仮）。
構成: 入口の広間 → トゲの通路 → 大広間（柱・トゲ）／西の迷路（奥に宝箱）／南西・南東の部屋／東の間（ゴブリンエンペラー・宝箱）→ 北のトゲの通路 → 奥の魔導の間（アークメイジ・宝箱）。
天井は、いちばん背の高いアイアンゴーレム（4.8）より 2 以上高い 7。
使い方: python3 scripts/world/snow_tower.py"""
from cave_common import Grid, write_map

g = Grid(54, 46)
g.carve(21, 38, 33, 43)    # 入口の広間
g.carve(26, 33, 28, 37)    # トゲの通路
g.carve(8, 22, 46, 32)     # 大広間
for x in (13, 18, 23, 31, 36, 41):
    for y in (25, 29): g.g[y][x] = '1'   # 柱
g.carve(17, 40, 20, 40); g.carve(2, 35, 16, 43)    # 南西の部屋
g.carve(34, 40, 37, 40); g.carve(38, 35, 51, 43)   # 南東の部屋
g.carve(44, 21, 45, 21); g.carve(38, 10, 52, 20)   # 東の間（ゴブリンエンペラー）
g.carve(26, 15, 28, 21)    # 北のトゲの通路
g.carve(15, 1, 35, 14)     # 奥の魔導の間（アークメイジ）
mz = Grid(13, 15); d = mz.maze(9)   # 西の迷路（別の格子で彫って貼る）
for y in range(15):
    for x in range(13):
        if mz.g[y][x] == '0': g.g[6 + y][1 + x] = '0'
sx, sy = max(d, key=d.get)
deep = (1 + sx, 6 + sy)
g.carve(8, 20, 8, 21)      # 迷路の入口（大広間の北西へ）
spawn = g.exit_south(27, 40)
# 机 T。罠 ^ = トゲ。敵: s = ゴブリンソルジャー〔2〕・a = ゴブリンアーチャー〔2〕・h = ホブゴブリン〔3〕・m = メイジ〔4〕・w = ウィザード〔7〕・G = ガーゴイル〔5〕・o = ストーンゴーレム〔5〕・i = アイアンゴーレム〔7〕・l = ユキヒョウ〔5〕・N = ゴブリンエンペラー〔8・ボス〕・A = アークメイジ〔9・ボス〕
for x, y in ((27, 34), (26, 35), (28, 36), (27, 16), (26, 18), (28, 19), (16, 27), (22, 24), (32, 30), (40, 26), (45, 21), (20, 40), (35, 40)): g.g[y][x] = '^'
for x, y in ((5, 38), (5, 41), (9, 38), (9, 41), (42, 38), (42, 41), (47, 38), (47, 41)): g.g[y][x] = 'T'
for x, y in ((24, 40), (30, 40)): g.put(x, y, 'l')
for x, y in ((6, 36), (12, 42), (40, 42), (49, 37)): g.put(x, y, 'G')
for x, y in ((14, 36), (46, 42)): g.put(x, y, 'o')
for x, y in ((12, 24), (20, 27), (34, 24), (42, 30), (27, 30)): g.put(x, y, 'i' if (x + y) % 3 == 0 else 'h')
for x, y in ((15, 30), (38, 27)): g.put(x, y, 'w')
for x, y in ((24, 31), (30, 23)): g.put(x, y, 'm')
for x, y in ((3, 10), (6, 17), (10, 8)): g.put(x, y, 's')
for x, y in ((40, 12), (50, 18), (44, 14)): g.put(x, y, 'a')
g.put(48, 13, 'N')
for x, y in ((20, 8), (30, 8)): g.put(x, y, 'i')
for x, y in ((18, 4), (32, 4)): g.put(x, y, 'w')
g.put(25, 3, 'A')
for x, y in ((24, 41), (30, 41), (27, 30), (10, 36), (42, 36), (12, 23), (44, 23), (20, 12), (32, 12), (40, 12), (50, 12)): g.put(x, y, 'f')
g.put(deep[0], deep[1], 'C'); g.put(3, 36, 'C'); g.put(50, 42, 'C'); g.put(51, 11, 'C'); g.put(17, 2, 'C'); g.put(33, 2, 'C')
write_map('snow_tower.json', 'snow_tower', '雪山の塔 (Snow Mountain Tower)', g, spawn,
          {'floorType': 'stone', 'ceilingTexture': 'mageStone', 'ambientLight': 0x6a7a98, 'directionalLight': 0xb8d0f0, 'fogColor': 0x0a1018, 'skyColor': 0x060a12, 'fogNear': 8, 'fogFar': 36},
          {'1': 'mage_wall', '^': 'spike_trap', 'E': 'snow_tower_exit', 'f': 'cave_torch', 'C': 'treasure_chest', 'T': 'table'},
          {'s': 'goblin_soldier', 'a': 'goblin_archer', 'h': 'hobgoblin_male', 'm': 'mage', 'w': 'wizard', 'G': 'gargoyle', 'o': 'stone_golem', 'i': 'iron_golem', 'l': 'snow_leopard', 'N': 'goblin_emperor', 'A': 'archmage'}, 7)
