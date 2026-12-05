"""国専用のギルドの中（共通のギルドのマップを複製して、受付・ギルド長・教官の街の人だけを替える）。
  G（デイラミ精霊国）: ギルド長は、長老の一族が担う（ユーザー指定）。長老たちは、世界樹のそばの小さな家（elder_house_g）の中にいる。
  - 冒険者ギルド（guild_adv_g・guild_adv_master_g）: ギルド長は、長老の息子（elf_elder_son）
  - 魔法ギルド（guild_mage_g・guild_mage_master_g）: ギルド長は、長老の娘（elf_elder_daughter）
  C（ミレニアム自由都市）: 商人ギルド長は砂漠の住民（議長は、議長の館 mansion_chairman_c にいる）。E（ガリレオ連盟）の議長は、議長の館（mansion_chairman_e。castle_f.py）にいる。
  F（ライアン獣王国）: 受付・ギルド長・教官は、獣人（sdServer の画像）。店員（武器屋・道具屋・宿屋・鍛冶屋）も全て獣人。G の店員（武器屋・道具屋・宿屋・ギルドの受付）は、全て長老の娘か息子。
  - 冒険者ギルド（guild_adv_f・guild_adv_master_f）: 受付は狐の獣人、ギルド長は虎の獣人（部族長・女）
  - 商人ギルド（guild_merchant_f・guild_merchant_master_f）: 受付は狸の獣人、ギルド長は猫の獣人（部族長・男）と、猫の貴族の婦人
  - 職業訓練所（guild_training_f）: 教官は熊の獣人
"""
import json
import os

MAPS = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'data', 'maps')
# (複製元, 新しい ID, 名前, 戻り先, 替える街の人（元 → 新）, 出口の links の替え（元 → 新）)
GUILDS = [
    ('guild_merchant_master', 'elder_house_g', '長老の家（デイラミ精霊国。世界樹のそば）', 'town_g', {'merchant_master_man': 'elf_elder_man', 'merchant_master_woman': 'elf_elder_woman'}, {}),
    ('guild_adv', 'guild_adv_g', '冒険者ギルド（デイラミ精霊国）', 'town_g', {'adv_clerk_man': 'elder_son_clerk', 'adv_clerk_woman': 'elder_daughter_clerk'}, {'guild_adv_master': 'guild_adv_master_g'}),
    ('guild_adv_master', 'guild_adv_master_g', '冒険者ギルド長の部屋（デイラミ精霊国）', 'guild_adv_g', {'adv_guild_master': 'elf_elder_son'}, {}),
    ('guild_mage', 'guild_mage_g', '魔法ギルド（デイラミ精霊国）', 'town_g', {'mage_clerk_woman': 'elder_daughter_clerk', 'mage_clerk_man': 'elder_son_clerk'}, {'guild_mage_master': 'guild_mage_master_g'}),
    ('guild_mage_master', 'guild_mage_master_g', '魔法ギルド長の部屋（デイラミ精霊国）', 'guild_mage_g', {'mage_guild_master': 'elf_elder_daughter'}, {}),
    ('guild_adv', 'guild_adv_f', '冒険者ギルド（ライアン獣王国）', 'town_f', {'adv_clerk_man': 'fox_clerk_man', 'adv_clerk_woman': 'fox_clerk_woman'}, {'guild_adv_master': 'guild_adv_master_f'}),
    ('guild_adv_master', 'guild_adv_master_f', '冒険者ギルド長の部屋（ライアン獣王国）', 'guild_adv_f', {'adv_guild_master': 'tiger_adv_master'}, {}),
    ('guild_merchant', 'guild_merchant_f', '商人ギルド（ライアン獣王国）', 'town_f', {'merchant_clerk_man': 'tanuki_clerk_man', 'merchant_clerk_woman': 'tanuki_clerk_woman'}, {'guild_merchant_master': 'guild_merchant_master_f'}),
    ('guild_merchant_master', 'guild_merchant_master_f', '商人ギルド長の部屋（ライアン獣王国）', 'guild_merchant_f', {'merchant_master_man': 'cat_merchant_master', 'merchant_master_woman': 'cat_noble_woman'}, {}),
    ('guild_merchant', 'guild_merchant_c', '商人ギルド（ミレニアム自由都市）', 'town_c', {'merchant_clerk_man': 'desert_clerk_man', 'merchant_clerk_woman': 'desert_clerk_woman'}, {'guild_merchant_master': 'guild_merchant_master_c'}),
    ('guild_merchant_master', 'guild_merchant_master_c', '商人ギルド長の部屋（ミレニアム自由都市）', 'guild_merchant_c', {'merchant_master_man': 'desert_middle_man', 'merchant_master_woman': 'desert_old_woman'}, {}),
    ('city_inn', 'city_inn_f', '宿屋・酒場（ライアン獣王国）', 'town_f', {'innkeeper': 'innkeeper_f', 'inn_cook': 'inn_cook_f', 'inn_waitress': 'inn_waitress_f'}, {'city_inn_2f': 'city_inn_2f_f'}),
    ('city_inn_2f', 'city_inn_2f_f', '宿屋の客室（ライアン獣王国）', 'city_inn_f', {'inn_waitress': 'inn_waitress_f'}, {'city_inn': 'city_inn_f'}),
    ('guild_smith', 'guild_smith_f', '鍛冶屋（ライアン獣王国）', 'town_f', {'dwarf_smith': 'smith_keeper_f'}, {}),
    ('city_inn', 'city_inn_g', '宿屋・酒場（デイラミ精霊国）', 'town_g', {'innkeeper': 'innkeeper_g', 'inn_cook': 'inn_cook_g', 'inn_waitress': 'inn_waitress_g'}, {'city_inn_2f': 'city_inn_2f_g'}),
    ('city_inn_2f', 'city_inn_2f_g', '宿屋の客室（デイラミ精霊国）', 'city_inn_g', {'inn_waitress': 'inn_waitress_g'}, {'city_inn': 'city_inn_g'}),
    ('city_inn', 'city_inn_c', '宿屋・酒場（ミレニアム自由都市）', 'town_c', {}, {'city_inn_2f': 'city_inn_2f_c'}),   # 砂漠の国: 暖炉なし
    ('city_inn_2f', 'city_inn_2f_c', '宿屋の客室（ミレニアム自由都市）', 'city_inn_c', {}, {'city_inn': 'city_inn_c'}),
    ('guild_training', 'guild_training_f', '職業訓練所（ライアン獣王国）', 'town_f', {'trainer': 'bear_trainer'}, {}),
    # D（グリーン王国）: 最初の街。冒険者ギルドは専用（出口は town_d。共通の guild_adv の出口は、サンプルの街 city のため。復活先の初期値。ユーザー決定 2026-12-05）。街の人は、共通のまま
    ('guild_adv', 'guild_adv_d', '冒険者ギルド（グリーン王国）', 'town_d', {}, {'guild_adv_master': 'guild_adv_master_d'}),
    ('guild_adv_master', 'guild_adv_master_d', '冒険者ギルド長の部屋（グリーン王国）', 'guild_adv_d', {}, {}),
    # A（キュラビッド帝国）: 雪国なので、建物の中に暖炉を 1 部屋に 1 つ（HEARTH_A）。街の人は、共通のまま
    ('shop', 'shop_a', '店（キュラビッド帝国）', 'town_a', {}, {}),
    ('guild_adv', 'guild_adv_a', '冒険者ギルド（キュラビッド帝国）', 'town_a', {}, {'guild_adv_master': 'guild_adv_master_a'}),
    ('guild_adv_master', 'guild_adv_master_a', '冒険者ギルド長の部屋（キュラビッド帝国）', 'guild_adv_a', {}, {}),
    ('guild_training', 'guild_training_a', '職業訓練所（キュラビッド帝国）', 'town_a', {}, {}),
    ('city_inn', 'city_inn_a', '宿屋・酒場（キュラビッド帝国）', 'town_a', {}, {'city_inn_2f': 'city_inn_2f_a'}),
    ('city_inn_2f', 'city_inn_2f_a', '宿屋の客室（キュラビッド帝国）', 'city_inn_a', {}, {'city_inn': 'city_inn_a'}),
]
# 国ごとの専用の冒険者ギルド（B C E H I J。D は上に。街の人は共通のまま。共通の guild_adv の出口は、サンプルの街 city のため。ユーザー決定 2026-12-05）
for _k, _n in (('b', 'フランケル聖国'), ('c', 'ミレニアム自由都市'), ('e', 'ガリレオ連盟'), ('h', 'ダマスカス自治領'), ('i', 'カナロア公国'), ('j', 'カラー魔導国')):
    GUILDS.append(('guild_adv', f'guild_adv_{_k}', f'冒険者ギルド（{_n}）', f'town_{_k}', {}, {'guild_adv_master': f'guild_adv_master_{_k}'}))
    GUILDS.append(('guild_adv_master', f'guild_adv_master_{_k}', f'冒険者ギルド長の部屋（{_n}）', f'guild_adv_{_k}', {}, {}))
# 国ごとの専用の中（段階 2。docs/interior-plan.md）。街の扉の行き先を、国ごとの専用に替える（神殿は、中が 10 部屋あるため、あとで）。すでに専用があるもの（A F G K の一部・C の宿屋ほか）は、そのまま
COUNTRY_NAME = {'a': 'キュラビッド帝国', 'b': 'フランケル聖国', 'c': 'ミレニアム自由都市', 'd': 'グリーン王国', 'e': 'ガリレオ連盟', 'f': 'ライアン獣王国', 'g': 'デイラミ精霊国', 'h': 'ダマスカス自治領', 'i': 'カナロア公国', 'j': 'カラー魔導国', 'k': 'マカヒキ国'}
ROOMS_BY_COUNTRY = {   # 国 → 専用に替える中のマップ（元の ID）
    'a': ('guild_smith',), 'b': ('shop', 'city_inn'), 'c': ('shop',), 'd': ('shop', 'city_inn', 'guild_mage', 'guild_training'),
    'e': ('shop', 'city_inn', 'guild_merchant'), 'f': ('shop',), 'g': ('shop',), 'h': ('shop', 'city_inn', 'guild_training'),
    'i': ('shop', 'city_inn', 'guild_merchant'), 'j': ('shop', 'city_inn', 'guild_mage', 'guild_training'),
}
_ROOM_NAME = {'shop': '店', 'city_inn': '宿屋・酒場', 'city_inn_2f': '宿屋の客室', 'guild_mage': '魔法ギルド', 'guild_mage_master': '魔法ギルド長の部屋',
              'guild_merchant': '商人ギルド', 'guild_merchant_master': '商人ギルド長の部屋', 'guild_training': '職業訓練所', 'guild_smith': '鍛冶屋'}
_ROOM_SUB = {'city_inn': ('city_inn_2f',), 'guild_mage': ('guild_mage_master',), 'guild_merchant': ('guild_merchant_master',)}   # 中の部屋（出口の links をたどる）
_have = {g[1] for g in GUILDS}
for _k, _bases in ROOMS_BY_COUNTRY.items():
    for _b in _bases:
        _subs = _ROOM_SUB.get(_b, ())
        for _src in (_b,) + _subs:
            _new = f'{_src}_{_k}'
            if _new in _have: continue
            _have.add(_new)
            _links = {}
            if _src == _b: _links = {x: f'{x}_{_k}' for x in _subs}
            elif _src.startswith('city_inn'): _links = {_b: f'{_b}_{_k}'}
            GUILDS.append((_src, _new, f'{_ROOM_NAME[_src]}（{COUNTRY_NAME[_k]}）', f'town_{_k}' if _src == _b else f'{_b}_{_k}', {}, _links))
def _tree_rows(root, k, back, label=None):
    """神殿のように、中に部屋がつながる建物を、国ごとにまるごと複製する（部屋の ID の後ろに _国 を付ける。出口は、複製の中だけでつながる）"""
    order, stack = [], [root]
    while stack:   # root から links をたどって、部屋の一覧を作る
        x = stack.pop()
        if x in order: continue
        order.append(x)
        m = json.load(open(os.path.join(MAPS, x + '.json'), encoding='utf-8'))
        stack += [l['nextMap'] for l in m.get('links', {}).values() if l.get('nextMap') and os.path.exists(os.path.join(MAPS, l['nextMap'] + '.json'))]   # $back などの特別な行き先は除く
    names = {x: json.load(open(os.path.join(MAPS, x + '.json'), encoding='utf-8')) for x in order}
    rows = []
    for x in order:
        mm = names[x]
        parent = back if x == root else f"{mm['nextMap']}_{k}"
        rows.append((x, f'{x}_{k}', f"{mm['name']}（{label or COUNTRY_NAME[k]}）", parent, {}, {y: f'{y}_{k}' for y in order if y != x}))
    return rows


TREES_BY_COUNTRY = {**{k: 'temple' for k in 'acdehi'}, 'b': 'temple_town'}   # 国 → 神殿（中に 15 部屋）を専用に複製（B は、temple_b が専用。F G J K は、神殿なし・専用）
for _k, _root in TREES_BY_COUNTRY.items():
    for _row in _tree_rows(_root, _k, f'town_{_k}'):
        if _row[1] not in _have: _have.add(_row[1]); GUILDS.append(_row)
# 冒険者ギルドの中の見た目（壁・窓・壁の灯り・天井）。街の外の壁の素材に合わせる（草案・仮。ユーザー指示 2026-12-05「見た目は国ごとに変える」）
#   国 → (壁, 窓, 壁の灯り, 天井の絵, 床)。窓・灯りは、その素材の専用がないものは石造り用。天井は、床の物体（floor_tile）の ceilingTexture が優先されるため、床も替える
SKIN_FOR = {}   # 中のマップの ID → 見た目の国（道沿いの町・村の複製に、その国の表を当てる。gen_world.py の rs_inner_copies が書く）
SKIN_ADV = {
    'd': ('city_wall', 'wall_window_stone', 'wall_sconce', 'cityWall', 'wood_floor'),
    'b': ('white_wall', 'wall_window_curtain_marble', 'wall_sconce_marble', 'whiteWall', 'marble_floor'),
    'c': ('adobe_wall', 'wall_window_stone', 'wall_sconce', 'adobeWall', 'brick_floor'),
    'e': ('ochre_wall', 'wall_window_stone', 'wall_sconce', 'adobeWallOchre', 'brick_floor'),
    'h': ('brick_wall', 'wall_window_stone', 'wall_sconce', 'brick', 'brick_floor'),
    'i': ('lake_wall', 'wall_window_stone', 'wall_sconce', 'lakeStone', 'brick_floor'),
    'j': ('mage_wall', 'wall_window_stone', 'wall_sconce', 'mageStone', 'marble_floor'),
    'a': ('city_wall', 'wall_window_stone', 'wall_sconce', 'cityWall', 'wood_floor'),   # 雪国: 外の壁と同じ石。暖炉は別（HEARTH_A）
    'f': ('brick_wall', 'wall_window_stone', 'wall_sconce', 'brick', 'wood_floor'),   # 山岳・鉱山の国: レンガの壁・木の床（H との違いは床。岩の壁 rock_wall は室内が暗く、苔むした石 mossy_stone_wall は赤紫に見えたため見送り。草案・仮）
    'k': ('edo_wall', 'wall_window_wood', 'wall_sconce_wood', 'edoWood', 'wood_floor'),   # 江戸風: 外の壁と同じ板
    # G（森の国）は、元から木の壁なので、そのまま
}
HEARTH_A = {   # 新しい ID → [(x, y, 種類)]。北の壁ぎわの床。宿屋の 1 階（city_inn）には、元から暖炉がある
    'shop_a': [(3, 1, 'hearth')], 'guild_adv_a': [(5, 1, 'hearth')], 'guild_adv_master_a': [(4, 1, 'hearth')],
    'guild_training_a': [(5, 1, 'hearth_stone')], 'city_inn_2f_a': [(5, 7, 'hearth'), (14, 7, 'hearth')],
}


# --- 段階 5（部屋の部品を組み合わせて、場所ごとに構成を変える。ユーザー選択 2026-12-05。まず D の宿屋で試す。草案・仮） ---
INN_DINING_ROWS = ((6, 8), (5, 9), (6, 10), (5, 8), (7, 10))   # 食卓の列（行）の組み合わせ。行の間は 2 以上あける（通路）
INN_VARIANT = {'city_inn_d': dict(rows=(5, 9), side='both', crates=((1, 10), (10, 10)))}   # 場所 → 食卓の部品の組み合わせ（試し）


def inn_variant_for(new):
    """宿屋 1 階（K 以外）の食卓の組み合わせを、場所の ID から決める（同じ ID なら毎回同じ。場所ごとに並びが変わる）。D は INN_VARIANT の指定"""
    if new in INN_VARIANT: return INN_VARIANT[new]
    if not new.startswith('city_inn_') or new.startswith('city_inn_2f') or new.split('_')[2] == 'k': return None
    # 国の文字（a〜j）ごとに、食卓の行 5 × 置く側 3 × 木箱 4 = 60 通りから、重ならない組み合わせを選ぶ
    i = ord(new.split('_')[2][0]) - ord('a')
    rs = new.split('_rs_')[1] if '_rs_' in new else ''   # 道沿いの町・村（_rs_NN）は、番号でも変える
    k = (i * 7 + 2 + (int(rs) * 11 if rs.isdigit() else 0)) % 60
    sides = ('both', 'left', 'right')
    crates = (((1, 10), (10, 10)), ((10, 10),), ((1, 10),), ((1, 5), (10, 10)))
    return dict(rows=INN_DINING_ROWS[k % 5], side=sides[(k // 5) % 3], crates=crates[(k // 15) % 4])


SHOP_SHELF_ROWS = ('kkFkk', 'kFkFk', 'kkkkk', 'kFkkk', 'kkkFk')   # 店（7×6）の奥の棚の行（部品）
SHOP_CUP_ROWS = ('gFFFg', 'FgFgF', 'gFFFF', 'FFFFg', 'gFFgF')      # 食器棚の行（店主のマス 3 は空ける）


def shop_variant(m, new):
    """店（7×6 の標準の形）の棚・食器棚の並びを、場所の ID から決める（D は元のまま）。形が違う店は変えない"""
    import zlib
    if not new.startswith('shop_') or new.split('_')[1] == 'd' or len(m['layout']) != 6 or m['layout'][1] != 'WkkFkkW': return
    h = zlib.crc32(new.encode())
    cup = SHOP_CUP_ROWS[(h >> 4) % len(SHOP_CUP_ROWS)]
    if cup[2] != 'F': return
    L = list(m['layout']); L[1] = 'W' + SHOP_SHELF_ROWS[h % len(SHOP_SHELF_ROWS)] + 'W'; L[2] = 'W' + cup + 'W'
    m['layout'] = L


GUILD_TABLE_ROWS = ('FhtFuFthF', 'hthFuFhth', 'FFFFuFthF', 'FhtFuFFFF', 'FhtFuhtFF')   # ギルド（11×9）の広間の行 6 の部品（col 1〜9。col 5 は絨毯）
GUILD_EXTRAS = (((9, 7, 'k'),), ((1, 7, 'X'), (9, 7, 'X')), ((1, 5, 'k'), (9, 7, 'k')), ((1, 6, 'X'), (9, 7, 'X')))   # 棚・木箱（壁ぎわ）


def guild_variant(m, new):
    """冒険者ギルド（11×9 の標準の形）の広間を、国の文字ごとに変える（食卓の行と壁ぎわの棚・木箱の組み合わせ）。受付・街の人・出入口のマスは変えない"""
    parts = new.split('_')
    if len(parts) != 3 or parts[:2] != ['guild', 'adv'] or len(m['layout']) != 9 or m['layout'][6][1:10] != 'FhtFuFthF': return
    i = ord(parts[2]) - ord('a')
    L = [list(r) for r in m['layout']]
    L[6][1:10] = list(GUILD_TABLE_ROWS[i % 5])
    npc_at = {(n['x'], n['z']) for n in m.get('npcs', [])}
    for c, r, ch in GUILD_EXTRAS[(i // 2) % 4]:
        if L[r][c] == 'F' and (c, r) not in npc_at: L[r][c] = ch
    m['layout'] = [''.join(r) for r in L]


ROOM_VARIANT_BASES = ('guild_mage', 'guild_merchant', 'guild_smith', 'guild_training', 'village_pub', 'town_pub', 'mansion_baron', 'village_chief_house', 'village_buttery', 'village_pantry', 'city_inn_2f')   # 壁ぎわの家具を場所ごとに変える建物（段階 5。K は専用）
_WALKABLE = ('floor', 'rug', 'door', 'exit', 'tatami', 'carpet', 'plaza')


def _reach(L, legend, start):
    ok = lambda c: any(w in legend.get(c, '') for w in _WALKABLE)
    seen, st = {start}, [start]
    while st:
        x, z = st.pop()
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (x + dx, z + dz)
            if q not in seen and 0 <= q[1] < len(L) and 0 <= q[0] < len(L[q[1]]) and ok(L[q[1]][q[0]]): seen.add(q); st.append(q)
    return seen


def room_variant(m, new):
    """段階 5（共通）: 壁ぎわの空きマスに、棚・木箱を 2〜4 個、場所の ID から決めて足す。窓・扉・出入口・街の人・出現位置のそばと、通れなくなるマスには置かない。形が複雑な建物も、同じ仕組みで場所ごとに変わる"""
    import zlib
    base = next((b for b in ROOM_VARIANT_BASES if new == b or new.startswith(b + '_')), None)
    if not base or (base == 'city_inn' ) or new.endswith('_k') or '_k_' in new or new.endswith('town_k1'): return
    lg = m['legend']; L = [list(r) for r in m['layout']]
    sp = m.get('spawn') or {}
    start = (int(sp.get('x', 0)), int(sp.get('z', 0)))
    if not (0 <= start[1] < len(L) and 0 <= start[0] < len(L[start[1]])): return
    before = _reach(L, lg, start)
    if start not in before: return
    avoid = {(n['x'], n['z']) for n in m.get('npcs', [])} | {start}
    avoid |= {tuple(int(v) for v in k.split(',')) for k in m.get('links', {})}
    isw = lambda c: 'wall' in lg.get(c, '') and not any(w in lg.get(c, '') for w in ('window', 'sconce', 'stained'))
    near = lambda c, r, f: any(f(L[r + dz][c + dx]) for dx in (-1, 0, 1) for dz in (-1, 0, 1) if 0 <= r + dz < len(L) and 0 <= c + dx < len(L[r + dz]))
    bad = lambda ch: any(w in lg.get(ch, '') for w in ('window', 'door', 'exit', 'stained', 'rug', 'counter', 'stairs', 'hearth', 'bed'))
    cand = []
    for r in range(1, len(L) - 1):
        for c in range(1, len(L[r]) - 1):
            if 'floor' not in lg.get(L[r][c], '') or 'rug' in lg.get(L[r][c], '') or (c, r) in avoid: continue
            if not any(isw(L[r + dz][c + dx]) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))): continue
            if near(c, r, bad) or any(abs(c - x) + abs(r - z) < 2 for x, z in avoid): continue
            cand.append((c, r))
    h = zlib.crc32(new.encode())
    shelf = next((k for k, v in lg.items() if v == 'bookshelf'), None)
    crate = next((k for k, v in lg.items() if v in ('crate', 'crate_stone')), None)
    if not crate:
        crate = 'X' if 'X' not in lg else None
        if crate: lg['X'] = 'crate'
    if not crate or not cand: return
    n, placed = 2 + h % 3, []
    for i in range(len(cand)):
        c, r = cand[(h // 7 + i * 5) % len(cand)]
        if (c, r) in placed or any(abs(c - x) + abs(r - z) < 2 for x, z in placed): continue
        old = L[r][c]; L[r][c] = shelf if (shelf and (h >> i) % 2 and not near(c, r, lambda ch: 'window' in lg.get(ch, ''))) else crate
        after = _reach(L, lg, start)
        if len(after) != len(before) - len(placed) - 1: L[r][c] = old; continue
        placed.append((c, r))
        if len(placed) >= n: break
    if placed: m['layout'] = [''.join(r) for r in L]


def _inn_dining(m, v):
    """宿屋 1 階の食堂（行 5〜10・列 1〜10）を、部品（食卓 hth の並び・木箱）の組み合わせで描き直す。絨毯（列 5〜6）・壁・街の人の立つマスは変えない"""
    L = [list(r) for r in m['layout']]
    npc_at = {(n['x'], n['z']) for n in m.get('npcs', [])}
    for r in range(5, 11):
        for c in range(1, 11):
            if L[r][c] in 'thX': L[r][c] = 'F'
    for r in v['rows']:
        for c0 in ((2, 7) if v['side'] == 'both' else (2,) if v['side'] == 'left' else (7,)):
            for dc, ch in enumerate('hth'):
                if (c0 + dc, r) not in npc_at and L[r][c0 + dc] == 'F': L[r][c0 + dc] = ch
    for c, r in v.get('crates', ()):
        if (c, r) not in npc_at and L[r][c] == 'F': L[r][c] = 'X'
    m['layout'] = [''.join(r) for r in L]


def build(rows=None):
    out = []
    for src, new, name, back, npc_map, link_map in (GUILDS if rows is None else rows):
        m = json.load(open(os.path.join(MAPS, src + '.json'), encoding='utf-8'))
        m['id'] = new; m['name'] = name; m['nextMap'] = back
        for n in m.get('npcs', []): n['id'] = npc_map.get(n['id'], n['id'])
        for l in m.get('links', {}).values(): l['nextMap'] = link_map.get(l['nextMap'], l['nextMap'])
        if new.endswith('_c'):   # 砂漠の国（C）は、暖炉を置かない
            from castle_f import strip_hearth
            strip_hearth(m)
        from castle_f import add_hearth
        for x, y, kind in HEARTH_A.get(new, []): add_hearth(m, x, y, kind)
        if new == 'guild_training_f':   # F（ライアン獣王国）の職業訓練所は、専用の店（shops.json の training_f）。元の地図は共通の training のため、ここで差し替える
            for n in m.get('npcs', []):
                if n.get('shopId') == 'training': n['shopId'] = 'training_f'
        if inn_variant_for(new): _inn_dining(m, inn_variant_for(new))   # 段階 5 の試し
        guild_variant(m, new); shop_variant(m, new); room_variant(m, new)   # 段階 5（店の棚の並び）
        sk = SKIN_ADV.get(SKIN_FOR.get(new) or new.rsplit('_', 1)[-1]) if new.startswith(('guild_adv', 'shop_', 'city_inn_', 'guild_mage_', 'guild_training_', 'guild_merchant_', 'guild_smith_', 'village_pub_', 'town_pub_')) else None
        if sk:   # 国ごとの見た目（壁・窓・灯り・天井）
            swap = {'wooden_wall': sk[0], 'wall_window_wood': sk[1], 'wall_sconce_wood': sk[2], 'wood_floor': sk[4]}
            m['legend'] = {k: swap.get(v, v) for k, v in m['legend'].items()}
            m['environment']['ceilingTexture'] = sk[3]
        out.append(m)
    return out
