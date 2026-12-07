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
