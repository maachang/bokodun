// ゲームの冒険者 ⇄ 保存データ（public/js/game/saveLoad.js）のテスト。保存データは、サーバーの検証（validates/character.js）を通ること
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const require = createRequire(import.meta.url);
const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const playerDef = D('player.json');
const defs = { combat: D('combat.json'), table: D('damageTable.json').table, jobs: D('jobs.json').jobs, races: D('races.json').races };
const validatePath = path.join(process.env.MAACHANG_HOME ?? '/home/maachang/project/maachang', 'modules/validate/validate.js');
const hasValidate = fs.existsSync(validatePath);
const schema = require(path.join(process.cwd(), 'validates/character.js'));

async function engine() {
    const dir = copyGameModules('save-');
    const { GameEngine } = await import(path.join(dir, 'game.js'));
    const g = Object.create(GameEngine.prototype);
    g.player = { hp: 1, mp: 1, stamina: 1, status: {}, gold: 0, stock: [...playerDef.stock], selMelee: playerDef.selMelee, selFocus: playerDef.selFocus, selMagic: playerDef.selMagic };
    g.items = buildItems(D('items.json'), D('equipment.json'), D('magic.json'), D('materials.json'));
    g.weaponClasses = D('weaponClasses.json');
    g.addPopup = () => {};
    g.updateEquipHud = () => {};
    g.setRules(defs.combat, defs.table, defs.jobs, defs.races, 99);
    g.setGearDefs(D('equipment.json'));
    g.applyCharacterDef(playerDef);
    g.recomputeStats(true);
    g.giveAllEquipment();   // 定義済みの武器・防具を、全部持っている状態（買う仕組みは、test/equip_shop.test.mjs）
    return g;
}

test('保存データは、サーバーの検証を通る', { skip: !hasValidate && 'validate.js が見つからない' }, async () => {
    const validate = require(validatePath);
    const g = await engine();
    const check = (data) => validate.check({ name: '冒険者', status: 'creating', rev: 1, data }, schema);
    const r = check(g.buildSaveData());
    assert.deepEqual(r.errors, []);
    // 変えた状態（職業・装備・端数の MP・所持金・防具なし）でも通る
    g.player.mp = 12.5; g.player.gold = 340; g.player.hp = 7;
    g.player.jobs.levels.sorcerer = 3; g.player.jobs.sub = 'sorcerer'; g.player.jobs.expStock = 77;
    g.player.equip = { armor: 'chain_mail', helm: null, shield: null };
    assert.deepEqual(check(g.buildSaveData()).errors, []);
});

test('保存して読み込むと、冒険者が元に戻る（能力値・職業・防具・HP/MP・所持金・ストック）', async () => {
    const a = await engine();
    a.player.abilities.str = 30; a.player.abilities.intel = 22;
    a.player.jobs = { primary: 'sorcerer', sub: 'fighter', levels: { fighter: 12, sorcerer: 8, apothecary: 4 }, expStock: 123 };
    a.syncJob();
    a.player.equip = { armor: 'robe', helm: 'iron_helm', shield: null };   // ソーサラーが着られる鎧は、布だけ（js/game/jobGear.js）
    a.player.magics.push('high_heal');
    a.setStockSlot(1, 'high_heal');
    a.recomputeStats(true);
    a.player.hp = 9; a.player.mp = 11.7; a.player.gold = 500;
    const saved = JSON.parse(JSON.stringify(a.buildSaveData()));   // サーバーを経由するのと同じ（JSON）

    const b = await engine();   // 初期の冒険者
    assert.equal(b.player.level, 1);
    assert.equal(b.applySaveData(saved), true);
    assert.equal(b.player.abilities.str, 30);
    assert.equal(b.player.abilities.intel, 22);
    assert.deepEqual(b.player.jobs, a.player.jobs);
    assert.equal(b.player.job, 'sorcerer');
    assert.equal(b.player.level, 8);
    assert.deepEqual(b.player.equip, { armor: 'robe', helm: 'iron_helm', shield: null, accessory: null });
    assert.equal(b.player.stock[1], 'high_heal');
    assert.equal(b.player.maxHp, a.player.maxHp);
    assert.equal(b.player.hp, 9);
    assert.equal(b.player.mp, 11, 'MP は、整数で保存される');
    assert.equal(b.player.gold, 500);
});

test('読み込み: 形の合わない項目・定義にない ID は捨てて、初期値のまま', async () => {
    const g = await engine();
    const ok = g.applySaveData({
        profile: { race: 'robot' }, abilities: { str: 99, dex: 'x' }, jobs: { primary: 'no_job', levels: {} },
        gold: -5, equipment: { armor: 'no_armor', helm: 'full_plate', shield: 'buckler' }, vitals: { hp: 0, mp: 5 },
        stock: { slots: ['no_item', 'herb', 'dagger', null, null, null, null, null, null], melee: 0 }
    });
    assert.equal(ok, true);
    assert.equal(g.player.race, 'human');
    assert.equal(g.player.abilities.str, 14);
    assert.equal(g.player.abilities.dex, 14);
    assert.equal(g.player.jobs.primary, 'fighter');
    assert.equal(g.player.gold, playerDef.gold);
    assert.equal(g.player.equip.armor, null, '定義にない鎧');
    assert.equal(g.player.equip.helm, null, '筋力で持てない兜');
    assert.equal(g.player.equip.shield, 'buckler');
    assert.deepEqual(g.player.stock.slice(0, 3), [null, null, 'dagger'], 'ストックに入れられないもの・定義にないものは空き');
    assert.equal(g.player.hp, 1, 'HP は、最低 1');
    assert.equal(g.applySaveData(null), false);
});

test('読み込み: 作ったばかり（装備の項目がない）なら、最初の防具を着けて始まる。自分で外して保存したときは、外れたまま', async () => {
    const g = await engine();
    assert.equal(g.applySaveData({ profile: { race: 'human' }, abilities: { str: 21 }, jobs: { primary: 'thief', sub: null, levels: { thief: 1 }, expStock: 0 } }), true);
    assert.deepEqual(g.player.equip, { armor: 'leather_armor', helm: 'leather_cap', shield: null, accessory: null });
    assert.equal(g.applySaveData({ equipment: { armor: null, helm: null, shield: null, accessory: null } }), true);
    assert.deepEqual(g.player.equip, { armor: null, helm: null, shield: null, accessory: null });
    for (const [str, armor, w] of [[14, 'leather_armor', 14], [9, 'leather_armor', 9], [4, null, 5]]) {   // 筋力が低ければ、持てる重さまで軽くする。いちばん軽い 5 でも持てなければ、着けない
        const weak = await engine(); weak.player.owned.leather_armor = 14; weak.player.owned.leather_cap = 8;
        weak.applySaveData({ profile: { race: 'human' }, abilities: { str } });
        assert.equal(weak.player.equip.armor, armor, `筋力 ${str}`); assert.equal(weak.player.owned.leather_armor, w); assert.equal(weak.player.equip.helm, 'leather_cap');
    }
});

test('読み込み: 両手武器を選んでいて盾の保存があるときは、盾を外す', async () => {
    const g = await engine();
    g.applySaveData({ stock: { slots: ['claymore', null, null, null, null, null, null, null, null], melee: 0 }, abilities: { str: 50 }, equipment: { shield: 'buckler' } });
    assert.equal(g.player.stock[0], 'claymore');
    assert.equal(g.getMeleeItem().twoHanded, true);
    assert.equal(g.player.equip.shield, null);
});

test('依頼の保存: 受けている依頼・達成済みを保存し、読み込みで戻す。定義にない依頼・形の合わない値は捨てる', async () => {
    const g = await engine();
    g.questDefs = D('quests.json');
    g.quest = { current: { id: 'herb_gathering', acceptedAt: 1234, place: '冒険者ギルド', progress: 2 }, done: [] };
    const data = g.buildSaveData();
    assert.deepEqual(data.quest, { current: { id: 'herb_gathering', acceptedAt: 1234, place: '冒険者ギルド', progress: 2 }, done: [] });
    const g2 = await engine(); g2.questDefs = D('quests.json'); g2.applySaveData(data);
    assert.deepEqual(g2.questState(), g.quest);
    g.quest = { current: null, done: ['herb_gathering'] };
    const g3 = await engine(); g3.questDefs = D('quests.json'); g3.applySaveData(g.buildSaveData());
    assert.deepEqual(g3.questState(), { current: null, done: ['herb_gathering'] });
    const g4 = await engine(); g4.questDefs = D('quests.json');
    g4.applySaveData({ ...data, quest: { current: { id: 'gone', acceptedAt: 1 }, done: ['gone', 'herb_gathering', 5] } });
    assert.deepEqual(g4.questState(), { current: null, done: ['herb_gathering'] }, '定義にない依頼は、捨てる');
    const g5 = await engine(); g5.questDefs = D('quests.json');
    g5.applySaveData({ ...data, quest: { current: { id: 'herb_gathering', acceptedAt: -3, progress: 'x' }, done: [] } });
    assert.deepEqual(g5.questState().current, { id: 'herb_gathering', acceptedAt: 0, place: '', progress: 0 }, '形の合わない値は、初期値に');
});

test('強制依頼の保存: 依頼主に会ったか（met）と、次に来る時刻（forcedNext）を保存し、読み込みで戻す。サーバーの検証も通る', { skip: !hasValidate && 'validate.js が見つからない' }, async () => {
    const validate = require(validatePath), schema = require('../validates/character.js');
    const g = await engine(); g.questDefs = D('quests.json');
    g.quest = { current: { id: 'forced_dullahan', acceptedAt: 10, place: 'ギルド', progress: 0, met: true }, done: [], forcedNext: 9000 };
    const data = g.buildSaveData(), check = (quest) => validate.check({ name: 'テスト', status: 'confirmed', rev: 1, data: { ...data, quest } }, schema);
    assert.deepEqual(check(data.quest).errors ?? [], []);
    const g2 = await engine(); g2.questDefs = D('quests.json'); g2.applySaveData(data);
    assert.deepEqual(g2.questState(), g.quest);
    assert.equal(check({ ...data.quest, forcedNext: -1 }).valid, false);
    assert.equal(check({ ...data.quest, current: { ...data.quest.current, met: 'yes' } }).valid, false);
});

test('直接依頼の保存: 次に来る時刻（directNext）と、断った依頼の一覧（directSkip）を保存し、読み込みで戻す。サーバーの検証も通る', { skip: !hasValidate && 'validate.js が見つからない' }, async () => {
    const validate = require(validatePath), schema = require('../validates/character.js');
    const g = await engine(); g.questDefs = D('quests.json');
    g.quest = { current: { id: 'direct_lich', acceptedAt: 10, place: 'ギルド', progress: 0, met: true }, done: [], directNext: 9000, directSkip: ['direct_hydra', 'direct_orc_king'] };
    const data = g.buildSaveData(), check = (quest) => validate.check({ name: 'テスト', status: 'confirmed', rev: 1, data: { ...data, quest } }, schema);
    assert.deepEqual(check(data.quest).errors ?? [], []);
    const g2 = await engine(); g2.questDefs = D('quests.json'); g2.applySaveData(data);
    assert.deepEqual(g2.questState(), g.quest);
    assert.equal(check({ ...data.quest, directNext: -1 }).valid, false); assert.equal(check({ ...data.quest, directSkip: ['<x>'] }).valid, false); assert.equal(check({ ...data.quest, directSkip: 'direct_hydra' }).valid, false); assert.equal(check({ ...data.quest, directLast: 'direct_hydra' }).valid, true, '前の形も受け付ける');
    const g3 = await engine(); g3.questDefs = D('quests.json'); g3.applySaveData({ ...data, quest: { current: null, done: [], directNext: 9000, directLast: 'direct_hydra' } }); assert.deepEqual(g3.quest.directSkip, ['direct_hydra'], '前の形は、一覧に直して読む');
});

test('見たイベントの保存（quest.events。魔女の正体など）: 保存し、読み込みで戻す。サーバーの検証も通る', { skip: !hasValidate && 'validate.js が見つからない' }, async () => {
    const validate = require(validatePath), schema = require('../validates/character.js');
    const g = await engine(); g.questDefs = D('quests.json');
    g.quest = { current: null, done: ['odd_witch'], events: ['witch_reveal'] };
    const data = g.buildSaveData(), check = (quest) => validate.check({ name: 'テスト', status: 'confirmed', rev: 1, data: { ...data, quest } }, schema);
    assert.deepEqual(check(data.quest).errors ?? [], []);
    const g2 = await engine(); g2.questDefs = D('quests.json'); g2.applySaveData(data);
    assert.deepEqual(g2.questState(), g.quest);
    assert.equal(check({ ...data.quest, events: ['<x>'] }).valid, false);
});

test('預かりの保存: 預けた道具・武器・防具（重さと +値）を保存し、読み込みで戻す。範囲外・定義にないものは捨てる。サーバーの検証も通る', { skip: !hasValidate && 'validate.js が見つからない' }, async () => {
    const validate = require(validatePath);
    const g = await engine();
    const check = (data) => validate.check({ name: '冒険者', status: 'creating', rev: 1, data }, schema);
    g.player.inventory = { herb: 5 }; const gid = Object.keys(g.player.owned).find((id) => id !== 'fists' && !g.isGearInUse(id));
    assert.ok(gid, '預けられる武器・防具がある');
    g.depositItem('herb', 5); g.depositGear(gid);
    const data = g.buildSaveData();
    assert.deepEqual(data.guild.storage, { herb: 5 });
    assert.deepEqual(Object.keys(data.guild.gear), [gid]);
    assert.deepEqual(check(data).errors.map((e) => e.message), [], 'サーバーの検証を通る');
    const g2 = await engine(); g2.player.owned = {}; g2.applySaveData(data);
    assert.deepEqual(g2.guildBox(), g.guildBox());
    // 範囲外の重さ・定義にない ID・個数 0・各 99 超は、捨てる
    const bad = { ...data, guild: { lastId: null, storage: { herb: 5, no_such: 1, potion: 0, antidote: 100 }, gear: { [gid]: { weight: 9999 }, no_such: { weight: 1 } } } };
    const g3 = await engine(); g3.applySaveData(bad);
    assert.deepEqual(g3.guildBox(), { items: { herb: 5 }, gear: {} });
    // サーバーの検証: 同じ内容を、サーバーは断る
    assert.notDeepEqual(check({ ...data, guild: bad.guild }).errors, []);
    assert.notDeepEqual(check({ ...data, guild: { lastId: null, storage: { herb: 100 } } }).errors, [], '各 99 を超える預かりは、断る');
});

test('最初の所持金: 作ったばかり（保存データに所持金の項目がない）なら 300G。使い切って保存したときは 0G のまま', async () => {
    const g = await engine();
    g.applyCharacterDef(playerDef);
    assert.equal(playerDef.gold, 300); assert.equal(g.player.gold, 300);
    assert.equal(g.applySaveData({ profile: { race: 'human' } }), true);
    assert.equal(g.player.gold, 300);
    g.applySaveData({ gold: 0 });
    assert.equal(g.player.gold, 0);
});

test('素材も、持ち物と預かりに残る。持ち物に入る種類（武器・魔法を除く）は、どれも読み込みで捨てない', { skip: !hasValidate && 'validate.js が見つからない' }, async () => {
    const validate = require(validatePath), g = await engine();
    g.player.inventory = { herb: 3, iron_ore: 5 }; g.guildBox().items = { magic_stone_m: 4 };
    const data = g.buildSaveData(), g2 = await engine();
    assert.deepEqual(validate.check({ name: '冒険者', status: 'creating', rev: 1, data }, schema).errors, []);
    g2.applySaveData(data);
    assert.deepEqual(g2.player.inventory, { herb: 3, iron_ore: 5 }); assert.deepEqual(g2.guildBox().items, { magic_stone_m: 4 });
    const kinds = Object.fromEntries(Object.values(g.items).filter((i) => !['weapon', 'spell'].includes(i.kind)).map((i) => [i.kind, i.id]));   // 種類ごとに 1 つ
    for (const [kind, id] of Object.entries(kinds)) { const h = await engine(); h.applySaveData({ ...data, inventory: { [id]: 1 } }); assert.deepEqual(h.player.inventory, { [id]: 1 }, kind); }
});

test('作ったばかりの冒険者の武器: 持てる重さまで軽くする。持てる武器を手に持って始まり、セーブして再開しても、素手にならない', async () => {
    const start = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data/player.json'), 'utf8'));
    for (const [str, id, w] of [[25, 'long_sword', 14], [14, 'long_sword', 14], [13, 'long_sword', 13], [10, 'long_sword', 10], [9, 'dagger', 8], [5, 'dagger', 5], [4, 'dagger', 4], [1, 'dagger', 1]]) {
        const g = await engine(); g.applyCharacterDef(start); g.player.stock = [...start.stock]; g.player.selMelee = start.selMelee;
        g.applySaveData({ profile: { name: 'a', race: 'human' }, abilities: { ...start.abilities, str }, jobs: { primary: 'fighter', sub: null, levels: { fighter: 1 }, expStock: 0 } });
        const now = () => { const it = g.getMeleeItem(); return [it.id, g.player.owned[it.id], g.canCarry(it)]; };
        assert.deepEqual(now(), [id, w, true], `筋力 ${str}`); assert.ok(Object.keys(start.owned).every((k) => g.player.owned[k] <= start.owned[k]), '元より重くしない');
        g.applySaveData(JSON.parse(JSON.stringify(g.buildSaveData()))); assert.deepEqual(now(), [id, w, true], `筋力 ${str}・再開`);
    }
});
