// 素材の品質と、錬金術師の合成（public/js/game/quality.js・combat.json の combine）のテスト。数値は仮なので、値そのものより、関係を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';
import { baseItemId, qualityId, qualityOf } from '../public/js/game/qualityId.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), equipment = D('equipment.json'), materials = D('materials.json'), jobs = D('jobs.json').jobs, wc = D('weaponClasses.json');
const items = buildItems(D('items.json'), equipment, D('magic.json'), materials), dir = copyGameModules('quality-');
const { GameEngine } = await import(path.join(dir, 'game.js')), { CHEST_LOOT } = await import(path.join(dir, 'game/enemyChest.js')), { dropMark } = await import(path.join(dir, 'game/drops.js'));
const by = (l) => Object.fromEntries(l.map((x) => [x.id, x])), S = combat.smith;

function engine(levels = {}, player = {}) {
    const g = Object.assign(Object.create(GameEngine.prototype), { items, shops: D('shops.json'), materialDefs: materials, enemyDefinitions: D('enemies.json'), weaponClasses: wc.classes ?? wc, iconIds: new Set(['magic_stone_m']), sound: {}, addPopup() {}, updateUI() {}, updateEquipHud() {}, renderShopMenu() {} });
    g.rules = { combat, table: D('damageTable.json').table, jobs, races: D('races.json').races };
    g.gearDefs = { armor: by(equipment.armors), helm: by(equipment.helms), shield: by(equipment.shields) };
    g.player = { gold: 0, inventory: {}, owned: {}, plus: {}, stock: Array(9).fill(null), selMelee: null, selFocus: null, equip: {}, jobs: { primary: 'fighter', levels: { fighter: 1, ...levels }, expStock: 0 }, ...player };
    return g;
}

test('品質つきの素材: 肉以外の全素材に +1〜+3 があり、ID は元に戻せて、保存の検証も同じものを受け付ける', () => {
    for (const [id, m] of Object.entries(materials.materials)) for (const q of [1, 2, 3]) {
        const x = qualityId(id, q); assert.deepEqual([baseItemId(x), qualityOf(x), qualityOf(id), baseItemId(id)], [id, q, 0, id]);
        if (m.eat) assert.equal(items[x], undefined, x); else assert.deepEqual([items[x].name, items[x].price, items[x].kind], [`${m.name}+${q}`, m.price * 2 ** q, 'material']);
    }
    const schema = createRequire(import.meta.url)('../validates/character.js'), check = (inv) => schema.data.custom({ inventory: inv }, {});
    const why = (inv) => String(check(inv));
    assert.doesNotMatch(why({ magic_stone_m_q3: 2 }), /定義にない/); assert.match(why({ magic_stone_m_q4: 1 }), /定義にない/); assert.match(why({ meat_small_q1: 1 }), /定義にない/);
});

test('宝箱: 素材の品質は、箱のランクの確率どおり。肉には付かない。絵と目印は、元の素材と同じ', () => {
    const g = engine(), N = 1000;
    for (const [rank, { quality: p }] of Object.entries(CHEST_LOOT)) {
        const n = [0, 0, 0, 0]; for (let i = 0; i < N; i++) n[qualityOf(g.rollQuality('wolf_fang', p, () => (i + 0.5) / N))]++;
        assert.deepEqual(n, [N - p.reduce((a, b) => a + b) * 10, ...p.map((x) => x * 10)], rank);
        assert.equal(g.rollQuality('meat_small', p, () => 0.999), 'meat_small');
    }
    const fell = []; Object.assign(g, { particles: { spawnBurst() {} }, colliders: [], spawnDropAt: (id) => fell.push(id), accessoryList: () => [] }); g.sound = { playChestOpen() {}, playItemGet() {} }; Object.assign(g.player, { x: 0, z: 1.5 });
    for (let i = 0; i < 60; i++) g.openEnemyChest({ rank: 'rainbow', x: 0, z: 0, floorY: 0 });
    const mats = fell.filter((id) => items[id]?.kind === 'material'); assert.ok(mats.length && mats.every((id) => qualityOf(id) || materials.materials[id].eat), '虹色は、必ず +1 以上');
    assert.equal(g.dropImage('wolf_fang_q2'), g.dropImage('wolf_fang')); const rare = Object.keys(materials.materials).find((id) => id.endsWith('_rare')); assert.deepEqual(dropMark(`${rare}_q1`), dropMark(rare));
});

test('合成: レベルで、作れる品質が増え、成功率は下がらない。錬金術師でなければ、できない', () => {
    const rate = (lv, q) => engine(lv ? { alchemist: lv } : {}, { inventory: { [qualityId('wolf_fang', q)]: 2 } }).combinePlan(qualityId('wolf_fang', q))?.rate ?? 0;
    for (const q of [0, 1, 2]) for (const [a, b] of [[0, 1], [1, 10], [10, 20], [20, 30], [30, 99]]) assert.ok(rate(b, q) >= rate(a, q));
    assert.deepEqual([0, 1, 10, 20, 30].map((lv) => [0, 1, 2, 3].filter((q) => rate(lv, q)).length), [0, 1, 2, 3, 3]);
    assert.equal(engine({ alchemist: 99 }, { inventory: { meat_small: 9, potion: 9 } }).combinePlan('meat_small'), null); assert.equal(engine({ alchemist: 99 }).combinePlan('potion'), null);
});

test('合成: 成功で 2 個が 1 つ上の 1 個に。失敗で 2 個ともなくなり、Lv30 からは 1 個残る。足りない・持ちきれないときは、減らない', () => {
    const run = (lv, inv, r) => { const g = engine({ alchemist: lv }, { inventory: inv }), x = g.combineMaterial('wolf_fang', () => r); return [x.ok, g.player.inventory]; };
    assert.deepEqual(run(1, { wolf_fang: 3 }, 0), [true, { wolf_fang: 1, wolf_fang_q1: 1 }]);
    assert.deepEqual(run(1, { wolf_fang: 3 }, 0.999), [true, { wolf_fang: 1 }]); assert.deepEqual(run(30, { wolf_fang: 3 }, 0.999), [true, { wolf_fang: 2 }]);
    assert.deepEqual(run(30, { wolf_fang: 1 }, 0), [false, { wolf_fang: 1 }]); assert.deepEqual(run(30, { wolf_fang: 5, wolf_fang_q1: 99 }, 0), [false, { wolf_fang: 5, wolf_fang_q1: 99 }]);
    const full = (n) => ({ wolf_fang: n, ...Object.fromEntries(Array.from({ length: 98 }, (_, i) => [`x${i}`, 1])) });
    assert.equal(run(30, full(3), 0)[0], false, '種類がいっぱい'); assert.equal(run(30, full(2), 0)[1].wolf_fang_q1, 1, '2 個を使い切れば、1 種類空く');
});

test('売値: 品質で 2・4・8 倍。合成して売っても、平均でもうからない（どの素材・店・レベルでも）', () => {
    const shops = [{ goods: [{ itemId: 'potion' }] }, { guild: true }, { merchantGuild: true }];
    for (const lv of [1, 10, 20, 30]) {
        const g = engine({ alchemist: lv, merchant: 99 }); g.guildPerk = () => 20;
        for (const shop of shops) for (const [id, m] of Object.entries(materials.materials)) if (!m.eat) for (const q of [0, 1, 2]) {
            const from = qualityId(id, q), plan = g.combinePlan(from), a = g.itemSellPrice(from, shop), b = g.itemSellPrice(qualityId(id, q + 1), shop);
            assert.equal(b, a * 2); if (plan) assert.ok(plan.rate * b + (1 - plan.rate) * plan.keep * a < 2 * a, from);
        }
    }
});

test('強化: 品質の高い魔石ほど、成功率が上がる（上限あり）。選んだ魔石だけが減る', () => {
    const inv = { magic_stone_l: 1, magic_stone_l_q2: 1, mithril_ore_raw: 2, magic_stone_m_q3: 1 }, g = engine({}, { gold: 1e7, inventory: { ...inv }, owned: { long_sword: 15 }, plus: { long_sword: 1 } });
    const rates = [0, 1, 2, 3].map((q) => g.smithPlan('long_sword', q).rate); for (let q = 1; q < 4; q++) assert.ok(rates[q] > rates[q - 1]); assert.equal(rates[0], S.rate[1]);
    assert.deepEqual(g.smithStones('long_sword'), [0, 2]);
    assert.ok(g.smithEquipment('long_sword', () => 0, 2).success); assert.deepEqual(g.player.inventory, { magic_stone_l: 1, mithril_ore_raw: 1, magic_stone_m_q3: 1 });
    g.player.plus = {}; g.player.jobs.levels.smith = 99; assert.equal(g.smithPlan('long_sword', 3).rate, combat.supportJobs.smith.max);
});

test('鍛冶屋の画面: 合成は錬金術師にだけ出る。はじめのカーソルは「やめる」。合成も強化も、選んだ結果を自動でセーブする', async () => {
    const shopId = Object.entries(D('shops.json')).find(([, s]) => s.smith)[0], open = (g) => { let n = 0; g.saveCharacter = async () => (n++, { ok: true }); g.shopMenu = { shopId, screen: 'top', index: 0, note: '' }; return { m: g.shopMenu, labels: () => g.shopMenuChoices().map((c) => c.label), pick: (re) => g.shopMenuChoices().find((c) => re.test(c.label)).act(), saved: () => n }; };
    assert.equal(open(engine()).labels().some((l) => /合成/.test(l)), false);
    const g = engine({ alchemist: 1 }, { gold: 1e7, inventory: { wolf_fang: 2, magic_stone_m: 1, magic_stone_m_q1: 1, iron_ore: 3 }, owned: { long_sword: 15 } }), u = open(g);
    u.pick(/合成/); assert.equal(u.m.screen, 'combine'); assert.match(g.smithInfo(u.m), /2 個/); u.pick(/^狼|^.*牙/); assert.equal(u.m.screen, 'combineOk'); assert.match(g.shopMenuChoices()[u.m.index].label, /やめる/); assert.match(g.smithInfo(u.m), /2 個とも/); assert.equal(g.smithBack(u.m), 'combine');
    await u.pick(/合成する/); assert.equal(u.saved(), 1); assert.match(u.m.note, /セーブしました/); assert.equal(g.itemCount('wolf_fang'), 0);
    u.m.screen = 'enhance'; u.pick(/\+1 へ/); assert.equal(u.labels().length, 3); assert.match(g.shopMenuChoices()[u.m.index].label, /やめる/); u.m.index = 1; assert.match(g.smithInfo(u.m), /魔石の品質 \+3/);
    await u.pick(/\+1を使う/); assert.equal(u.saved(), 2); assert.equal(g.itemCount('magic_stone_m'), 1); assert.equal(g.itemCount('magic_stone_m_q1'), 0);
});

test('訓練所の文と、職業の説明: 合成の段と、レベルが一致する', () => {
    const g = engine(); assert.deepEqual(jobs.alchemist.unlocks.map((u) => u.level), combat.combine.levels.map((s) => s.level));
    for (const s of combat.combine.levels) assert.ok(g.combineNews('alchemist', s.level)); assert.equal(g.combineNews('alchemist', 2), ''); assert.equal(g.combineNews('smith', 1), ''); assert.match(g.combineNews('alchemist', 30), /1 個残る/);
});
