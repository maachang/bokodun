#!/usr/bin/env python3
"""敵の素材（ドロップ）の草案を、public/data/materials.json に出力する（2026-12-06。ユーザー承認: 草案の数値を入れる・名前の草案まで。すべて仮）。
  仕様: docs/guild-economy-spec.md「数値の草案」・docs/item-spec.md 6 章。敵のドロップは素材のみ（人間系は、お金）。宝箱＝良い素材・武器などは、別（未実装）。
  素材 1 つ = (素材 ID, 名前, [敵 ID...])。複数の敵で共通にする素材もある。売値は、共有する敵のうち最も低いランクの値。
  実行: python3 scripts/gen_materials.py"""
import json, os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
E = json.load(open(os.path.join(ROOT, 'public/data/enemies.json'), encoding='utf-8'))
RANK_PRICE = [10, 20, 30, 70, 150, 320, 700, 1500, 3500, 8000]   # 敵のランク 1〜10（G〜SSS）の素材 1 個の売値〔仮。G 5 → 10・F 12 → 20（2026-12-30 ユーザー了承。序盤の稼ぎが少なすぎたため）〕
HUMAN_GOLD = [5, 12, 30, 70, 150, 320, 700, 1500, 3500, 8000]   # 人間系の敵が落とすお金の下限（上限は 3 倍）〔仮。素材の売値を上げたときに、据え置き〕
DROP_RATE = [.5, .5, .45, .45, .4, .4, .35, .35, .3, .3]   # 通常の敵のドロップ率〔仮〕
M = [
 ('slime_jelly', 'スライムゼリー', ['slime']), ('acid_fluid', '酸の体液', ['acid_slime', 'acid_worm']),
 ('quicksilver_drop', '水銀のしずく', ['quicksilver_slime']), ('slime_core', 'スライムの核', ['slime_emperor']),
 ('old_bone', '古びた骨片', ['skeleton', 'zombie', 'lesser_vampire']), ('ghost_cloth', '霊布の切れ端', ['ghost', 'phantom', 'banshee', 'wraith']),
 ('ghoul_claw', 'グールの爪', ['ghoul']), ('vampire_fang', '吸血鬼の牙', ['vampire', 'vampire_lord']),
 ('lich_crystal', 'リッチの魔晶', ['lich']), ('deadking_relic', '死王の遺物', ['no_life_king', 'no_life_king_f', 'grim_reaper']),
 ('goblin_fang', 'ゴブリンの牙', ['goblin', 'goblin_archer', 'goblin_scout', 'goblin_soldier', 'goblin_king', 'goblin_emperor']),
 ('hobgoblin_hide', 'ホブゴブリンの皮', ['hobgoblin_male', 'hobgoblin_female']), ('orc_tusk', 'オークの牙', ['orc_warrior', 'orc_general', 'orc_king']),
 ('ogre_horn', 'オーガの角', ['ogre', 'ogre_general', 'ogre_king']), ('cyclops_eye', '巨人の眼球', ['cyclops']),
 ('lizard_scale', 'トカゲの鱗', ['lizardman']), ('naga_scale', 'ナーガの鱗', ['naga_male', 'naga_female']),
 ('dark_elf_charm', '闇の護符', ['dark_elf']), ('dog_fur', '犬獣人の毛皮', ['dog_warrior_male', 'dog_warrior_female']),
 ('mimic_fitting', '古びた宝箱の金具', ['mimic']), ('wood_chip', '魔木の欠片', ['wood_golem']), ('stone_chunk', '魔石の塊', ['stone_golem', 'gargoyle']),
 ('iron_lump', '鉄塊', ['iron_golem']), ('mithril_ore', 'ミスリル鉱', ['mithril_golem', 'ancient_guardian']), ('diamond_shard', '金剛石の欠片', ['diamond_golem']),
 ('spider_silk', '強靭な蜘蛛糸', ['tarantula_swamp']), ('wasp_sting', 'ワスプの毒針', ['parasite_wasp', 'giant_hornet']),
 ('mosquito_wing', '蚊の透明な羽', ['maria_mosquito']), ('moth_scale', '毒蛾の鱗粉', ['poison_moth']),
 ('ant_shell', '蟻の外殻', ['ant_pawn', 'ant_knight', 'ant_general', 'ant_queen']), ('centipede_fang', 'ムカデの毒牙', ['assassin_centipede']),
 ('beetle_horn', '甲虫の角', ['beetle_king']), ('mantis_scythe', 'カマキリの鎌', ['killer_mantis']), ('scorpion_tail', 'サソリの毒尾', ['scorpion']),
 ('dragonfly_wing', 'トンボの羽', ['dragonfly']), ('pillbug_plate', 'ダンゴムシの甲殻', ['armored_pillbug']),
 ('toad_skin', '毒蛙の皮', ['poison_toad', 'horned_toad']), ('snake_skin', '蛇の皮', ['cobra', 'venom_snake']), ('turtle_shell', 'カメの甲羅', ['snapping_turtle']),
 ('rat_tail', 'ねずみのしっぽ', ['giant_rat', 'sand_rat']), ('bat_wing', 'コウモリの翼膜', ['giant_bat']), ('beast_fur', '獣の毛皮', ['mandrill', 'giant_boar', 'brown_bear', 'grizzly']),
 ('wolf_fang', '狼の牙', ['great_wolf', 'fenrir', 'cerberus', 'hellhound']), ('leopard_pelt', 'ユキヒョウの毛皮', ['snow_leopard']),
 ('griffon_feather', '鷲獅子の羽', ['griffon', 'giant_hawk', 'fat_sparrow']), ('cockatrice_feather', 'コカトリスの尾羽', ['cockatrice']),
 ('chimera_mane', 'キマイラのたてがみ', ['chimera', 'manticore', 'behemoth']), ('rabbit_horn', '兎の角', ['horn_rabbit', 'almiraj']),
 ('wyvern_scale', '飛竜の鱗', ['wyvern', 'water_dragon']), ('dragon_scale', '竜の鱗', ['red_dragon', 'green_dragon', 'white_dragon', 'earth_dragon', 'dark_dragon', 'golden_dragon', 'dragon_emperor']),
 ('hydra_fang', 'ヒドラの牙', ['hydra', 'king_hydra']),
 ('wisp_dust', '鬼火の灰', ['will_o_wisp', 'jack_o_lantern']), ('fairy_dust', '妖精の粉', ['sylph', 'gnome', 'pegasus']), ('water_essence', '水の精髄', ['undine']),
 ('fire_essence', '火の精髄', ['salamander']), ('unicorn_horn', 'ユニコーンの角', ['unicorn']), ('dullahan_armor', '首なし騎士の鎧片', ['dullahan']),
 ('demon_horn', '悪魔の角', ['lesser_demon', 'arch_demon', 'balor']), ('devil_wing', '魔王の翼片', ['arch_devil', 'demon_lord', 'demon_general']), ('kraken_tentacle', 'クラーケンの足', ['kraken']),
]
mats, drops, seen = {}, {}, set()
for mid, name, ens in M:
    for e in ens:
        assert e in E and e not in seen, e
        seen.add(e)
    r = min(E[e]['rank'] for e in ens)
    mats[mid] = {'name': name, 'price': RANK_PRICE[r - 1]}
    for e in ens:
        d = {'material': mid}
        if E[e].get('boss'):
            d['count'] = [2, 3]; d['rare'] = mid + '_rare'
            mats[mid + '_rare'] = {'name': name + '（極上）', 'price': RANK_PRICE[E[e]['rank'] - 1] * 3}
        drops[e] = d

# 採取ポイント・魔石・肉の素材（docs/drop-list.md 5・6 章の草案。名前・売値は仮。どこで・誰が落とすかは未実装なので、データだけ）
EXTRA = [
 ('antidote_grass', '毒消し草', 10), ('wild_strawberry', '野いちご', 8), ('forest_mushroom', '森のきのこ', 20), ('magic_branch', '魔木の枝', 30),
 ('tree_sap', '樹液', 25), ('jungle_moss', '樹海の苔', 40), ('snow_flower', '雪花草', 35), ('ice_crystal', '氷結晶', 80), ('cold_mushroom', '寒冷きのこ', 25),
 ('iron_ore', '鉄鉱石', 40), ('copper_ore', '銅鉱石', 25), ('mountain_herb', '山の薬草', 30), ('magic_crystal_raw', '魔晶の原石', 200),
 ('mithril_ore_raw', 'ミスリルの鉱石', 600), ('cactus_pulp', 'サボテンの果肉', 15), ('desert_salt', '砂漠の塩', 30), ('amber', '琥珀', 120),
 ('water_grass', '水草', 10), ('pearl_shell', '真珠貝', 90), ('clear_water', '清水', 10), ('lava_rock', '火山岩', 60), ('sulfur', '硫黄', 70),
 ('flame_stone', '火炎石', 220), ('poison_herb', '毒草', 30), ('swamp_mushroom', '沼のきのこ', 35), ('peat', '泥炭', 20),
 ('palm_fruit', 'ヤシの実', 12), ('seashell', '貝殻', 10), ('coral_piece', '珊瑚のかけら', 70), ('aroma_herb', '香草', 25), ('rock_salt', '岩塩', 20),
 ('bamboo', '竹', 12), ('wa_herb', '和の薬草', 30), ('old_moss', '古い苔', 60),
 ('magic_stone_s', '小魔石', 10), ('magic_stone_m', '中魔石', 100), ('magic_stone_l', '大魔石', 900), ('magic_stone_xl', '極大魔石', 5000),
 ('archmage_orb', '大魔導師の宝珠', 10500),   # アークメイジの持ち物（三色の杖の素材。2026-12-30 ユーザー了承。売値は、ランク 9 の極上素材と同じ〔仮〕）
 ('meat_small', '小動物の肉', 10), ('meat_beast', '獣の肉', 25), ('meat_fine', '上等な獣の肉', 120), ('meat_dragon', '竜の肉', 600),
]
# 肉を食べたときの回復（2026-12-08。ユーザー指示「HP とスタミナが回復する（竜は MP も）」。重さ・ダイスは草案・仮。道具の回復と同じ形: 重さ＋ダイス → ダメージ表）
#   小動物 ≒ 薬草・気付け草、獣 ≒ ポーション、上等 ≒ ハイポーション、竜 ≒ ハイポーション以上＋魔力の霊水
D = lambda w, k: {'weight': w, 'dice': {'n': 1, 'm': 4, 'k': k}}
EAT = {
    'meat_small': {'hp': D(10, 16), 'stamina': D(10, 10)},
    'meat_beast': {'hp': D(25, 20), 'stamina': D(10, 20)},
    'meat_fine': {'hp': D(40, 28), 'stamina': D(25, 22)},
    'meat_dragon': {'hp': D(40, 40), 'stamina': D(40, 30), 'mp': D(25, 16)},
}
for mid, name, price in EXTRA:
    assert mid not in mats, mid
    mats[mid] = {'name': name, 'price': price}
    if mid in EAT: mats[mid]['eat'] = EAT[mid]
# 魔石・肉の割り当て（2026-12-08。ユーザー指示「魔石・肉の割り当て」。割り当て・確率は草案・仮。docs/drop-list.md 6 章）
#   魔石: アンデッド・妖精・悪魔・竜（飛竜系は除く）・ゴーレム（ミミックは除く）。ランク 1〜3 小・4〜6 中・7〜8 大・9〜10 極大。素材とは別に、もう 1 回判定する（草案。素材の確率と同じ。ボスは必ず 1 個）
#   肉: 獣・爬虫類・竜。素材の確率の半分（ボスも同じ）。獣は敵ごとに小動物／獣／上等な獣を割り当て、竜は SS 以上のみ竜の肉
STONE_FAM = {'undead', 'fairy', 'demon', 'dragon', 'golem'}
STONE_NOT = {'mimic', 'wyvern', 'water_dragon'}
STONE_ID = lambda r: 'magic_stone_s' if r <= 3 else 'magic_stone_m' if r <= 6 else 'magic_stone_l' if r <= 8 else 'magic_stone_xl'
MEAT_SMALL = {'giant_rat', 'sand_rat', 'giant_bat', 'horn_rabbit', 'almiraj', 'fat_sparrow', 'poison_toad', 'horned_toad', 'cobra'}
MEAT_FINE = {'griffon', 'chimera', 'manticore', 'cerberus', 'fenrir', 'hellhound', 'behemoth'}
for k, v in E.items():
    if v.get('family') == 'human':
        continue
    r, ex = v['rank'], []
    if v.get('family') in STONE_FAM and k not in STONE_NOT:
        ex.append({'id': STONE_ID(r), 'p': 1.0 if v.get('boss') else DROP_RATE[r - 1]})
    meat = None
    if v.get('family') == 'dragon' and r >= 9: meat = 'meat_dragon'
    elif k in MEAT_SMALL: meat = 'meat_small'
    elif k in MEAT_FINE: meat = 'meat_fine'
    elif v.get('family') in ('beast', 'reptile'): meat = 'meat_beast'
    if meat: ex.append({'id': meat, 'p': round(DROP_RATE[r - 1] / 2, 3)})
    if ex: drops[k]['extra'] = ex
human = [k for k, v in E.items() if v.get('family') == 'human']
missing = [k for k in E if k not in seen and k not in human]
assert not missing, missing
for k in human: drops[k] = {'gold': [HUMAN_GOLD[E[k]['rank'] - 1], HUMAN_GOLD[E[k]['rank'] - 1] * 3]}
drops['archmage']['extra'] = [{'id': 'archmage_orb', 'p': 1.0}]   # お金のほかに、必ず 1 個落とす
out = {'_comment': '敵の素材（ドロップ）の草案（仮。2026-12-06）。scripts/gen_materials.py が出力する。rate: 通常の敵のドロップ率（敵のランク 1〜10）。ボスは必ず落とし（count 個）、極上素材（rare）が 1 個付く。人間系の敵は素材の代わりにお金（gold の範囲）。武器・防具のドロップ（人間系 10%）は未実装。',
       'rate': DROP_RATE, 'materials': mats, 'drops': drops}
json.dump(out, open(os.path.join(ROOT, 'public/data/materials.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(mats), 'materials', len(drops), 'enemies')
