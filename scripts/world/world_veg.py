"""植物（草・花・低木・木）の自然な配置: 水・木・岩のそばの帯と、かたまり（docs/vegetation-research.md の調査）。
地域ごとの関数を、build_tiles（world_tiles.py）が、地形ごとの段階のあとに呼ぶ。数値は、すべて草案（仮）。動かして調整する。
注意: ガマ（cattail_*）は湿地帯だけ（2026-11-30 の指示）。ここでは、置かない。"""
import numpy as np
import terrain as T
from world_objects import O
from terrain import GRASS

FREE_OBJ = [O.empty, O.meadow_grass, O.fern, O.weed_flower, O.roadside_flowers, O.path_flower, O.bush_flower, O.highland_grass, O.highland_weed, O.lavender_flower]


def min_spacing(cand, key):
    """候補のうち、3×3 の窓で key が最小のものだけ残す（隣り合わず、ほぼ等間隔。ポアソンディスクの簡易版）"""
    k = np.where(cand, key, 2.0).astype(np.float32)
    p = np.pad(k, 1, mode='constant', constant_values=2.0)
    m = np.minimum.reduce([p[dy:dy + k.shape[0], dx:dx + k.shape[1]] for dy in range(3) for dx in range(3)])
    return cand & (k <= m)


def riverside(g):
    """草原の、湖・川のほとり: 水際から外へ、水辺の草（かたまり）→ 湿った草地 → 低木 → 水辺の木（かたまり）の帯。水際に近いほど濃い"""
    biome, d_water, free, lat, obj, put, u, u2, u3 = g.biome, g.d_water, g.free, g.lat, g.obj, g.put, g.u, g.u2, g.u3
    bank = free & (biome == GRASS) & (d_water > 0) & (d_water <= 12)
    ok = np.isin(obj, FREE_OBJ)
    nz = T.fbm(105, (12, 5, 2))                                                 # 岸のかたまり（水辺の草・低木・木の、場所を決める）
    edge = bank & ok & (d_water <= 3) & (nz > 0.46)                             # 水際（3 マス以内）: 水辺の草（湿地の草）。かたまりの中は、びっしり
    put(edge & (u2 < 0.80), O.marsh_grass)
    put(bank & ok & (d_water <= 3) & (nz <= 0.46) & (u2 < 0.10), O.marsh_weed)  # かたまりの外は、まばらに
    put(min_spacing(bank & ok & (d_water > 3) & (d_water <= 8) & (nz > 0.50) & (u3 < 0.28), u3), O.bush_flower)   # 低木（茂み）: ほぼ等間隔
    tree = bank & ok & lat & (d_water >= 4) & (d_water <= 10) & (nz > 0.60) & (u < 0.45)   # 水辺の木: 2 マスおきの格子の点だけ（木の間は、必ず通れる）
    put(tree, O.riverside_tree)


def desert(g):
    """砂漠: サボテン・多肉植物は、水（オアシス・川）と、枯れ木・ヤシ（親木）のそばに集まり、ほぼ等間隔（水・日陰の取り合い）。乾いた草は、サボテンのそばに少し"""
    from terrain import DESERT
    biome, d_water, free, land, obj, put, t, u, u2, u3 = g.biome, g.d_water, g.free, g.land, g.obj, g.put, g.t, g.u, g.u2, g.u3
    oa = t['oasis']
    de = free & (biome == DESERT) & ~oa['clear'] & ~oa['grass'] & ~oa['sand'] & (T._distance(land & (biome != DESERT)) > 10)
    keep = [O.empty, O.arid_grass, O.cactus, O.succulent]
    de &= np.isin(obj, keep)
    for ch in (O.cactus, O.succulent): obj[de & (obj == ch)] = O.empty       # 独立な散らばりを、いったん消して、置き直す
    wnear = np.clip(1 - d_water / 16.0, 0, 1)                                   # 水（川・オアシス）のそば（16 マスまで）
    parent = np.isin(obj, [O.dead_tree, O.palm, O.tropical_tree]).astype(np.float32)
    tnear = T.box_mean(parent, 3) > 0.01                                        # 親木（枯れ木・ヤシ）のそば（3 マス）
    dens = T.fbm(108, (22, 8, 3)) + 0.22 * wnear + 0.18 * tnear
    prob = 0.004 + 0.30 * np.clip((dens - 0.50) / 0.12, 0, 1) ** 2             # 少ない所はごくまれ、多い所は 30%（そのあと、間隔を空ける）
    cand = de & (u2 < prob)
    sp = min_spacing(cand, u2)
    put(sp & (u3 < 0.78), O.cactus); put(sp & (u3 >= 0.78), O.succulent)
    near_c = T.box_mean(np.isin(obj, [O.cactus, O.succulent]).astype(np.float32), 2) > 0.03
    put(min_spacing(de & (obj == O.empty) & near_c & (u < 0.40), u), O.arid_grass)   # サボテンのそばに、乾いた草（ほぼ等間隔）


def forest(g):
    """大森林: 林の床は薄く（暗い）、木が倒れてできた光の穴（空き地）の周りに、シダ・草が密集する。木の根元には、シダが付く。K の島の森（濃く決めてある）は、触らない"""
    from terrain import FOREST
    biome, free, land, obj, put, t, u, u2, u3 = g.biome, g.free, g.land, g.obj, g.put, g.t, g.u, g.u2, g.u3
    isf = t.get('island_forest')
    fo = free & (biome == FOREST) & (T._distance(land & (biome != FOREST)) > 14)
    if isf is not None: fo &= ~isf
    trees = [O.great_tree_a, O.great_tree_b]
    gap = fo & (T.fbm(109, (20, 8, 3)) > 0.665)                                 # 光の穴（空き地。草案・仮）
    for ch in trees: obj[gap & (obj == ch)] = O.empty                           # 穴の木は、倒れた
    ring = fo & (T.box_mean(gap.astype(np.float32), 4) > 0.05)                  # 穴とそのまわり（4 マス）
    obj[fo & (obj == O.fern) & ~ring] = O.empty                                 # 床の下草は、いったん消す（暗い所は薄い）
    base = fo & ~ring & (obj == O.empty)
    put(base & (u3 < 0.04), O.fern)                                             # 床は、まばら（4%）
    root = fo & (T.box_mean(np.isin(obj, trees).astype(np.float32), 1) > 0.05) & ~np.isin(obj, trees) & (obj == O.empty)
    put(root & (u2 < 0.22), O.fern)                                             # 木の根元は、シダ
    inring = ring & ~np.isin(obj, trees) & np.isin(obj, [O.empty, O.fern])
    put(inring & (u3 < 0.60), O.fern); put(inring & (u3 >= 0.60) & (u3 < 0.85), O.meadow_grass)   # 穴の周りは、シダ・草が密集
    put(gap & np.isin(obj, [O.empty, O.fern, O.meadow_grass]) & (u2 < 0.06), O.bush_flower)         # 穴の中に、まれに花の茂み（目印にならない程度）


def snow(g):
    """雪山・雪の裾野: 風の強い尾根は薄く、風下のくぼみに草が集まる。針葉樹林のあたりは、地面の草（コケ・地衣類の代わり）が連続した面になる。岩のそばに、低い木（森林限界の木が、岩の風下に育つ）"""
    from terrain import SNOW, CONIFER
    biome, elev, free, obj, put, u, u2, u3 = g.biome, g.elev, g.free, g.obj, g.put, g.u, g.u2, g.u3
    foot = free & np.isin(biome, [SNOW, CONIFER])
    e = elev.astype(np.float32)
    rel = e - T.gauss(e, 8)                                                     # 周りより高い（尾根）か、低い（くぼみ）か
    ridge = foot & (rel > 0.6); hollow = foot & (rel < -0.4)
    plants = [O.highland_grass, O.highland_weed]
    obj[ridge & np.isin(obj, plants) & (u2 < 0.7)] = O.empty                    # 風の強い尾根: 草は薄い（7 割消す）
    cn = T.fbm(111, (12, 5, 2))
    put(hollow & (obj == O.empty) & (e <= 14) & (cn > 0.50) & (u3 < 0.65), O.highland_grass)    # 風下のくぼみ: 草のかたまり
    mat = foot & (obj == O.empty) & (e >= 4) & (e <= 12) & ~ridge & (T.fbm(112, (14, 5, 2)) > 0.46)
    put(mat & (u < 0.60), O.highland_weed)                                      # 針葉樹林のあたり: 地面を覆う草（かたまりの中は、連続した面）
    rock = np.isin(obj, [O.mountain_rock_a, O.mountain_rock_b, O.mountain_rock_c, O.mountain_rock_d]).astype(np.float32)
    nr = T.box_mean(rock, 2) > 0.02
    kr = foot & nr & (obj == O.empty) & (e >= 8) & (e <= 20)
    put(min_spacing(kr & (u < 0.25), u), O.conifer_tree_b)                      # 岩のそばの、低い木（ほぼ等間隔）


def tropical(g):
    """南国: 浜に近い帯は、低い草のかたまりとヤシ（かたまり・ほぼ等間隔）。シダは、ジャングルの木・水のそばにかたまる（床全体に独立にはまかない）"""
    from terrain import TROPICAL
    biome, d_sea, d_water, free, land, obj, put, u, u2, u3 = g.biome, g.d_sea, g.d_water, g.free, g.land, g.obj, g.put, g.u, g.u2, g.u3
    tr = free & (biome == TROPICAL) & (T._distance(land & (biome != TROPICAL)) > 14)
    ferns = [O.fern]
    obj[tr & (obj == O.fern)] = O.empty                                         # 独立なシダを、いったん消して、置き直す
    forest = np.isin(obj, [O.tropical_forest_a, O.tropical_forest_b, O.tropical_palm_forest, O.tropical_tree, O.palm, O.swamp_tree_a]).astype(np.float32)
    nf = T.fbm(114, (10, 4, 2))
    wn = np.clip(1 - d_water / 6.0, 0, 1)
    fn = nf + 0.25 * (T.box_mean(forest, 3) > 0.05) + 0.15 * wn                 # 木のそば・水のそばは、シダが増える
    ok = tr & (obj == O.empty)
    put(ok & (fn > 0.58) & (u3 < 0.70), O.fern); put(ok & (fn <= 0.58) & (u3 < 0.03), O.fern)
    coast = tr & (d_sea > 0) & (d_sea <= 14)
    cn = T.fbm(115, (14, 5, 2))
    put(min_spacing(coast & (obj == O.empty) & (cn > 0.52) & (u2 < 0.45), u2), O.palm)                  # 海沿いのヤシ: かたまり・ほぼ等間隔
    put(coast & (obj == O.empty) & (d_sea <= 8) & (T.fbm(116, (11, 4, 2)) > 0.50) & (u < 0.35), O.meadow_grass)   # 浜に近い低い草: かたまり


def cliff_foot(g):
    """崖・岩肌（隣との高さの差が 2 段以上）のそば: 水と日陰がたまるので、植物が増える（調査 2026-12-07。木のそばの草は、草原で入れてある）。
    草原: 草、大森林・南国: シダ、砂漠: 多肉植物（岩のかげで苗が育つ）。雪の地域のコケは、world_tiles.py の _tiles_snowRegion（雪の地域の植物は、あとで置き換えるため）。
    世界には、単独の岩の物体がほとんどないので、岩は、崖（地形の段差）で数える。数値は草案・仮"""
    from terrain import GRASS, FOREST, TROPICAL, DESERT
    biome, elev, free, obj, put, u, u2, u3 = g.biome, g.elev, g.free, g.obj, g.put, g.u, g.u2, g.u3
    e = elev.astype(np.float32)
    gx = np.abs(np.diff(e, axis=1, prepend=e[:, :1])); gy = np.abs(np.diff(e, axis=0, prepend=e[:1, :]))
    cliff = (gx >= 2) | (gy >= 2)
    near = T.box_mean(cliff.astype(np.float32), 2) > 0.03                       # 崖の 2 マス以内
    emp = free & near & (obj == O.empty)
    put(min_spacing(emp & (biome == GRASS) & (u < 0.35), u), O.meadow_grass)       # 草原: 崖のふもとは、草
    put(emp & np.isin(biome, [FOREST, TROPICAL]) & (u2 < 0.30), O.fern)         # 湿った森・ジャングル: 崖のふもとは、シダ
    put(min_spacing(emp & (biome == DESERT) & (g.floor == ord('d')) & (T._distance(g.land & (biome != DESERT)) > 10) & (u3 < 0.10), u3), O.succulent)      # 砂漠: 岩のかげに、多肉植物（まばら）


def beach_drift(g):
    """白い砂浜（床 w）の、波打ち際（海から 3 マス以内）: 打ち上げられた貝殻（やや多め）と、珊瑚のかけら（海に近い所だけ、少なめ）。
    見た目は小さく、半分ほど砂に埋める（objects.json の sink。ユーザー提案 2026-12-12）。採取点は gather.js。数値は草案・仮"""
    d_sea, free, floor, obj, put, u3 = g.d_sea, g.free, g.floor, g.obj, g.put, g.u3
    beach = free & (floor == ord('w')) & (d_sea > 0) & (d_sea <= 3) & np.isin(obj, FREE_OBJ)
    put(beach & (u3 < 0.035), O.seashell_drift)                                  # 貝殻: 浜辺の 3.5%
    put(beach & (d_sea <= 2) & (u3 >= 0.035) & (u3 < 0.05), O.coral_drift)        # 珊瑚: 波打ち際（2 マス以内）の 1.5%
    put(beach & (u3 >= 0.05) & (u3 < 0.065), O.clam_drift)                        # 二枚貝: 浜辺の 1.5%（貝殻と同じ扱い。2026-12-12）


def bamboo_grove(g):
    """マカヒキ島（K）の竹やぶ: 草地（森の床は除く。島の森は、古い苔の採取点のため、そのまま）で、海から離れた所の、かたまり（乱数の濃い所）に竹を置く。株は、隣り合わない（間は必ず通れる）。数値は草案・仮"""
    from terrain_island import ISLAND_MESH
    from terrain import MESH
    d_sea, free, floor, obj, put, u = g.d_sea, g.free, g.floor, g.obj, g.put, g.u
    y0, x0, y1, x1 = ISLAND_MESH
    box = np.zeros(obj.shape, bool); box[y0 * MESH:(y1 + 1) * MESH, x0 * MESH:(x1 + 1) * MESH] = True
    ys, xs = g.ys_, g.xs_
    edge = (np.minimum(xs % MESH, MESH - 1 - xs % MESH) < 3) | (np.minimum(ys % MESH, MESH - 1 - ys % MESH) < 3)   # マップの継ぎ目の 3 マス以内: 通れない竹を置かない（継ぎ目の歩ける・歩けないを、そろえるため。火山と同じ）
    grove = box & free & ~edge & (floor == ord('g')) & (d_sea > 5) & np.isin(obj, FREE_OBJ) & (T.fbm(121, (14, 5, 2)) > 0.58)
    put(min_spacing(grove & (u < 0.5), u), O.bamboo)

