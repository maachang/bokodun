"""カナロア大湖の北西の、大きな湿地帯（ユーザー指示 2026-11-30。範囲: 7-14 の街道より右側・7-15 の大湖の上あたり・6-14 と 6-15 の町（ソレミア町・ロックソング町）に隣接しない、6 行目の下のほう）。
世界のマス（x, y）。大湖は y 409〜472・x 876〜968。ソレミア町の外壁は y 354〜367・x 842〜851、ロックソング町は y 350〜363・x 920〜929。街道は x 853 付近（南北）と y 367 付近（東西）。
  ・範囲: 湖の上（y 378〜408・x 864〜962）と、湖の西の肩（x 864〜886・y 408〜440）。縁は、ゆがめて、ぎざぎざに。
  ・中身: 地面は暗い土（forest）・浅い沼（water_shallow）・湿地の草・雑草・ガマ・湿地の木・枯れた根の木。中心に、毒沼（poison_swamp。歩けるが、足が遅くなり、毒の継続ダメージ）。
  ・高さ: 低く平らに（標高 0）。まわりは、1 マスに 1 段までの傾きで、もとの高さへ戻す。
数値（範囲・毒沼の割合・木の密度）は、私の案（仮）。build_tiles（world_tiles.py）が、_tiles_wetland のあとに呼ぶ。街道・街の外観は、このあとに置かれる（街道は、湿地の上にも通る）。"""
import numpy as np
import terrain as T
from world_objects import O
from terrain import W, H

POISON_CH, DEAD_CH = O.poison_swamp, O.swamp_tree_dead   # 毒沼・枯れた根の木
RECTS = [(864, 962, 378, 408), (864, 886, 408, 440)]   # (x 小, x 大, y 小, y 大)
WARP = 5.0                                               # 縁のゆがみ（マス）


def _cheb_dist(mask, limit=40):
    """mask からの、チェビシェフ距離（8 近傍で、何歩か。mask の中は 0。limit を超える所は limit）。隣り合うマス（斜めも）で、差が 1 以下"""
    d = np.full(mask.shape, limit, np.int16); d[mask] = 0
    cur = mask.copy()
    for k in range(1, limit):
        nxt = cur.copy()
        nxt[1:, :] |= cur[:-1, :]; nxt[:-1, :] |= cur[1:, :]; nxt[:, 1:] |= cur[:, :-1]; nxt[:, :-1] |= cur[:, 1:]
        nxt[1:, 1:] |= cur[:-1, :-1]; nxt[:-1, :-1] |= cur[1:, 1:]; nxt[1:, :-1] |= cur[:-1, 1:]; nxt[:-1, 1:] |= cur[1:, :-1]
        new = nxt & ~cur
        if not new.any(): break
        d[new] = k; cur = nxt
    return d


def region():
    """湿地帯の範囲（ゆがんだ長方形の和集合）。W×H の bool"""
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    wx = xs + (T.fbm(201, (24, 9, 4)) - 0.5) * 2 * WARP
    wy = ys + (T.fbm(202, (24, 9, 4)) - 0.5) * 2 * WARP
    m = np.zeros((H, W), bool)
    for x0, x1, y0, y1 in RECTS: m |= (wx >= x0) & (wx <= x1) & (wy >= y0) & (wy <= y1)
    return m


def place(g):
    """湿地帯を、地形（g.obj・g.floor・g.elev）に重ねる。戻り値: 湿地帯のマス（bool）。g.t['swamp'] にも入れる"""
    obj, elev, free, land, t = g.obj, g.elev, g.free, g.land, g.t
    swamp = region() & land & free & ~t['deep'] & ~t['shallow']
    g.t['swamp'] = swamp
    if not swamp.any(): return swamp
    # 高さ: 湿地は、標高 0。まわりは、1 段ずつの傾きで戻す（隣り合うマスの差が 1 以下）
    dist = _cheb_dist(swamp)
    elev[:] = np.minimum(elev, dist).astype(elev.dtype)   # 湿地の中は 0（水・毒沼は、高さ 0 のマスだけ）
    # 地面: 暗い土
    g.fl(swamp, 'f')
    inner = _cheb_dist(~swamp, 40)                      # 湿地の縁からの距離（中心ほど大きい）
    n_pool, n_wet, n_tree = T.fbm(211, (30, 11, 4)), T.fbm(212, (22, 8, 3)), g.u
    poison = swamp & (inner >= 6) & (n_pool > 0.56)       # 中心に、毒沼（まだらの池）
    pond = swamp & ~poison & (inner >= 2) & (n_wet > 0.64) # 浅い沼（足は遅くならない・毒なし）
    obj[pond] = O.water_shallow; obj[poison] = POISON_CH
    free_obj = np.isin(obj, [O.empty, O.meadow_grass, O.fern, O.weed_flower, O.roadside_flowers, O.path_flower, O.bush_flower, O.highland_grass, O.highland_weed, O.lavender_flower, O.cattail_cluster, O.cattail_single, O.marsh_grass, O.marsh_weed, O.marsh_flower, O.swamp_tree_a, DEAD_CH])
    land_free = swamp & ~poison & ~pond
    near_water = _cheb_dist(pond, 6) <= 3                  # ガマは、浅い沼（水）のそばだけ（毒沼は、水に数えない）
    put = g.put
    cat_n, gr_n, tr_n = T.fbm(216, (10, 4, 2)), T.fbm(217, (12, 5, 2)), T.fbm(219, (9, 4, 2))   # ガマ・草・木の、かたまり（花は置かない: 毒々しい花の湿地の花は、北の湿地に置かない既存の規則）（草案・仮）
    put(land_free & free_obj & near_water & (cat_n > 0.46) & (g.u2 < 0.75), O.cattail_cluster)       # ガマ（群生）: 水のそばの、大きなかたまり
    put(land_free & free_obj & near_water & (cat_n <= 0.46) & (g.u2 < 0.08), O.cattail_single)   # ガマ（単体）: かたまりの外に、まばらに（ユーザー指示 2026-11-30）
    put(land_free & free_obj & ~near_water & (gr_n > 0.46) & (g.u3 < 0.80), O.marsh_grass)      # 湿地の草: かたまりの中は、びっしり
    put(land_free & free_obj & ~near_water & (gr_n <= 0.46) & (g.u3 < 0.12), O.marsh_grass)     # かたまりの外は、まばら
    put(land_free & free_obj & (n_tree < 0.12), O.marsh_weed)                  # 湿地の雑草
    put(land_free & free_obj & (tr_n > 0.60) & (g.u3 > 0.80) & g.lat & (inner >= 3), O.swamp_tree_a)    # 湿地の木: かたまり（小さな高まり）に、通れる間隔で
    put(land_free & free_obj & (g.u > 0.985) & (inner >= 3), DEAD_CH)  # 枯れた根の木
    put(land_free & ~near_water & (tr_n > 0.50) & np.isin(obj, [O.empty, O.marsh_grass]) & (g.u2 < 0.22), O.fern)   # シダ: 湿地林（木のかたまり）の下の、湿った日陰に（調査 2026-12-07: シダは湿った森・沼地林に多い。草案・仮）
    return swamp
