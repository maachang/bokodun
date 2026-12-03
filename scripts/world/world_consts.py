"""世界の生成の定数: パス・凡例・地面の文字・環境・街の名前と大きさ・街道の街（gen_world.py と world_tiles.py が使う）"""
import os, sys, json, glob
import terrain as T
import roads
from world_objects import O
from terrain import W, H, SEA, SNOW, CONIFER, FOREST, GRASS, DESERT, ROCK, TROPICAL


ROOT = T.ROOT


MAPS = os.path.join(ROOT, 'public', 'data', 'maps')


HEIGHT_STEP = 0.5


CH36 = '0123456789abcdefghijklmnopqrstuvwxyz'


# 物体（objects.json の ID）: 番号は、物体名 → 番号の登録表（object_ids.json・world_objects.py の O）。LEGEND は、番号 → objects.json の ID。
# 物体名は、そのまま objects.json の ID。例外: empty（何もない）・town_sign（街の名前の立て札。外のマップごとに town_sign_<街ID> に割り当てる）・rs_<国>_<要素>（道沿いの村・町の部品。roadside.py が名前を割り当てる）
# （旧い文字の凡例にあった説明）森: forest_tree_a・b = 217・218 の木（2 倍）・大森林 great_tree_a・b = 3 倍。林の壁（broadleaf_wall・conifer_wall・tundra_wall）は、使わない／
#   寒冷地の木（ID 262・263）: conifer_forest_a・b = 2 倍・great_conifer_a・b = 3 倍・conifer_tree_a・b = 1 倍／南国: ジャングルの木（tropical_forest_a・b）・ヤシの林（tropical_palm_forest・2 倍）・マングローブ（swamp_tree_a）・毒々しい花（marsh_flower）・青緑に光る浅瀬（water_shallow_glow）／炭鉱の入口: mine_entrance=南向き・_e=東向き・_w=西向き・_n=北向き
LEGEND = {i: n for n, i in O.ids.items() if n not in ('empty', 'town_sign') and not n.startswith('rs_')}


SOLID_CH = {O.broadleaf_wall, O.conifer_wall, O.tundra_wall, O.snow_pine, O.dark_tree, O.grass_tree, O.cactus, O.dead_tree, O.succulent, O.palm, O.mountain_rock_a, O.mountain_rock_b, O.mountain_rock_c, O.mountain_rock_d, O.cliff_rock_wall, O.tropical_tree, O.mine_entrance, O.mine_entrance_e, O.mine_entrance_w, O.mine_entrance_n, O.mine_cart, O.forest_tree_a, O.forest_tree_b, O.great_tree_a, O.great_tree_b, O.conifer_forest_a, O.conifer_forest_b, O.great_conifer_a, O.great_conifer_b, O.conifer_tree_a, O.conifer_tree_b, O.tropical_forest_a, O.tropical_forest_b, O.tropical_palm_forest, O.swamp_tree_a, O.riverside_tree, O.add("bare_tree"), O.city_wall, O.district_gate, O.brick_house, O.swamp_tree_dead}          # 通れない物体（端のマスには置かない）


# 地面の種類（floorLayer の文字 → environment.floorType と同じ名前）
FLOOR = {'g': 'grass', 's': 'snow', 'f': 'forest', 'd': 'desert', 'r': 'rock', 'w': 'whiteSand', 'u': 'tundra', 'i': 'ice', 'm': 'redEarth', 'a': 'ash'}


BIOME_FLOOR = {SNOW: 's', CONIFER: 'u', FOREST: 'f', GRASS: 'g', DESERT: 'd', ROCK: 'r', TROPICAL: 'g', SEA: 'g'}


BIOME_NAME = {SNOW: '北の雪山', CONIFER: '針葉樹の裾野', FOREST: '大森林', GRASS: '草原', DESERT: '砂地', ROCK: '岩山', TROPICAL: '南国', SEA: '海岸'}


# 環境（空・霧・光）: 既存の外マップから、地形ごとに借りる
TROPICAL_ENV = {'ambientLight': 0xffffff, 'directionalLight': 0xfff2c8, 'fogColor': 0xb8e8e0, 'fogNear': 30, 'fogFar': 105, 'visibility': 1.0, 'skyColor': 0x4fd0e8}   # 南国: 青緑がかった、明るい空と霧


DARK_FOREST_ENV = {'ambientLight': 0x56725e, 'directionalLight': 0x94a88a, 'fogColor': 0x1a2a20, 'fogNear': 9, 'fogFar': 44, 'visibility': 0.65, 'skyColor': 0x1a2a20}


ENV_FROM = {SNOW: 'field_snow', CONIFER: 'field_tundra', FOREST: 'field_swamp', GRASS: 'field_grass', DESERT: 'field_desert', ROCK: 'field_mountain', TROPICAL: 'field_tropical', SEA: 'field_coast'}


TOWN_HW, TOWN_HH = 8, 6    # 街の外観（壁）の半幅・半高さ（16×12 マス。「街」と分かる最小限の大きさ）。南の壁の真ん中に、門 2 マス


def town_gate_tiles(site):
    """街の門の 2 マス（世界のマス: (x, y)）。南の壁の真ん中"""
    return [(site['x'] - 1, site['y'] + TOWN_HH - 1), (site['x'], site['y'] + TOWN_HH - 1)]


# 街の中の大きさ（マス）: 候補地ごと。B は大国の都、H は辺境の小さな街（枠だけの街は town_layout・D と H は専用の build）
TOWN_SIZE = {'a': (40, 30), 'b': (48, 36), 'c': (40, 30), 'd': (40, 30), 'e': (40, 30), 'f': (40, 30), 'g': (40, 30), 'h': (36, 26), 'i': (40, 30), 'j': (40, 30), 'k': (40, 30), 'k1': (36, 26)}


ROAD_LOOPS = []   # 循環する道（足した迂回）: [{'between': [街, 街], 'tiles': 新しいマス数}]
ROAD_INFO = {}   # 街ごとの、門前・道の終わり（街道の基準データ。world_roads.json に書く）
ROAD_SIGNS = {}   # 道しるべ: {(世界の行, 世界の列): 文章}（外のマップの signs に書く）


ROAD_TOWNS = ('d', 'h', 'e', 'c', 'b', 'i', 'f', 'a', 'g', 'j')   # 石畳の街道でつなぐ街（C を B より先に作り、B の道が C の道から分かれる＝ミレニアム自由都市とフランケル聖国が直結。ユーザー指示）（グリーン王国・ダマスカス自治領・ガリレオ連盟。ユーザー指定）。1 本の道路網: 最初の 2 つを結び、以降は、すでにある街道のどこからでも分かれる


ROAD_PARTIAL = {'a': '山道', 'b': '砂漠', 'f': '山道', 'c': '砂漠', 'g': '大森林'}   # 石畳が作れない国（行き先まで道が通らない街）→ 道の終わりの立て札に書く、この先の地形。砂漠は砂に埋もれる・A は山に入る前まで・G は大森林に入る前まで（ユーザー指定）
BRIDGE_NEAR = 12   # 石の橋から、このマス以内の、もとからある木の橋は、無効（二重の橋にしない）
ROAD_ROUGH = ('a', 'b', 'c', 'f', 'i', 'j')   # 山・岩山・坂を通ってでも、道を作る街（ユーザー指定「山道でも道を作って」「遠回りでも」「地形を少し修正」）。通常の道で行けなければ、地形を道に沿って少し直して通す。C（砂漠）・G（大森林）は、作れる所まで＋立て札
LOOPS = 4   # 循環する道（環状・迂回）を、最大で何本足すか
COAST_ROADS = [('e', 'f')]   # 海岸線に沿う道（街の組）。ユーザー提案: ガリレオ連盟からライアン獣王国まで、海岸線に道を作る
DIRECT_ROADS = [('d', 'e')]   # 最短で直結する道（街の組）。ユーザー指示: ガリレオ連盟とグリーン王国の間の道（おまかせ＝最短）
GRASS_ROADS = [('d', 'b')]   # 草原を通る道（街の組）。ユーザー指示: グリーン王国から平地（草原）を経由して、フランケル聖国まで
LOOP_NEAR = 24   # 循環する道が、街道のすぐわきとみなすマス数（これ以内を 10 マス超続くと、街道に統合して分岐する）
PARTIAL_MARGIN = 140   # 作れる所までの道（partial）の探索範囲（行き先を囲む長方形の外へ広げるマス数）


START_TOWN = 'd'   # ゲーム開始の街（グリーン王国・平野の最初の街）。開始位置はその門の前（ユーザー指定）


TOWN_NAME = {'a': 'キュラビッド帝国', 'b': 'フランケル聖国', 'c': 'ミレニアム自由都市', 'd': 'グリーン王国', 'e': 'ガリレオ連盟', 'f': 'ライアン獣王国', 'g': 'デイラミ精霊国', 'h': 'ダマスカス自治領', 'i': 'カナロア公国', 'j': 'カラー魔導国', 'k': 'マカヒキ国', 'k1': 'コマチ港町'}   # 国の名前（ユーザー指定）


TOWN_RANK = {'h': '町', 'k1': '町'}   # 街の区分（書いていない街 ID は、街）。町は、小さな街。外の立て札の名前の頭に、【街】【町】と付けて、見た目で区別する（public/data/objects.json の town_sign_* の message と、そろえる）
TOWN_SIGN_CH = O.town_sign   # 街の名前の立て札の文字（外のマップごとに、凡例で town_sign_<街ID> に割り当てる）


TOWN_LEGEND_KEYS = ('W', 'p', '=', 'H', 'T', 'f', 'v', 'F', 'G')


# 街道を引くとき、消さない物体（街の壁・門・家の屋根・門前の石畳・街の立て札・道しるべ）
ROAD_KEEP = {O.city_wall, O.district_gate, O.brick_house, O.plaza_stone, TOWN_SIGN_CH, roads.SIGN_CH}
