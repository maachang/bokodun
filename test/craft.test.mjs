// 鍛冶屋の作成（public/js/game/craft.js・data/recipes.json）のテスト。素材の割り当て・数値は仮なので、崩れてはいけない関係を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const equipment = D('equipment.json'), shops = D('shops.json'), recipes = D('recipes.json'), { materials, drops } = D('materials.json');
const all = Object.assign({}, ...recipes.tiers.map((t) => t.recipes));
const { GameEngine } = await import(path.join(copyGameModules('craft-'), 'game.js'));
const { GATHER_RULES } = await import('../public/js/game/gather.js').catch(async () => import(path.join(copyGameModules('craft-g-'), 'game/gather.js')));

function engine(over = {}) {
    const g = Object.create(GameEngine.prototype), wc = D('weaponClasses.json');
    Object.assign(g, { shops, recipes, sound: {}, items: buildItems(D('items.json'), equipment, D('magic.json'), D('materials.json')), weaponClasses: wc.classes ?? wc, updateEquipHud() {}, updateUI() {}, addPopup() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {} };
    g.setRules(D('combat.json'), D('damageTable.json').table, D('jobs.json').jobs, D('races.json').races); g.setGearDefs(equipment); g.applyCharacterDef(D('player.json'));
    Object.assign(g.player, { gold: 10000, plus: {}, owned: {}, stock: [null, null, null], selMelee: null, selFocus: null, equip: {}, inventory: { ogre_horn: 5, iron_lump: 3 } }, over);
    return g;
}

test('レシピは、どの店でも売っていない武器・防具の、すべて（宝箱だけの、呪いの武器・防具は除く）。店で売るものは入れない', () => {
    const sold = new Set(Object.values(shops).flatMap((s) => s?.goods ?? []).map((g) => g.equipId).filter(Boolean));
    const unsold = ['weapons', 'armors', 'helms', 'shields'].flatMap((k) => equipment[k].filter((e) => !e.cursed).map((e) => e.id)).filter((id) => !sold.has(id));
    assert.deepEqual(Object.keys(all).sort(), unsold.sort());
    assert.equal(recipes.tiers.reduce((n, t) => n + Object.keys(t.recipes).length, 0), unsold.length, '2 つの段階に重ならない');
});

test('素材は、敵のドロップか採取で手に入る。段階が上がるほど、素材の値打ちが高い（ボス専用の装備は、ボスごとに違うので除く）', () => {
    const got = new Set([...Object.values(drops).flatMap((d) => [d.material, d.rare, ...(d.extra ?? []).map((x) => x.id)]), ...GATHER_RULES.flatMap((r) => r.mats.map(([id]) => id))]);
    const worth = (r) => Object.entries(r).reduce((s, [id, n]) => s + materials[id].price * n, 0);
    for (const [id, r] of Object.entries(all)) for (const [mid, n] of Object.entries(r)) { assert.ok(got.has(mid), `${id}: ${mid} の入手先がない`); assert.ok(Number.isInteger(n) && n > 0); }
    const range = recipes.tiers.slice(0, -1).map((t) => Object.values(t.recipes).map(worth));
    for (let i = 1; i < range.length; i++) assert.ok(Math.min(...range[i]) > Math.max(...range[i - 1]), `段階 ${i + 1}: ${Math.min(...range[i])} > ${Math.max(...range[i - 1])}`);
});

test('作って売っても、もうからない（商人ランクの上乗せが最高でも）', () => {
    const best = Math.max(...JSON.stringify(D('quests.json')).match(/"perk":\d+/g).map((s) => Number(s.slice(7)))), g = engine();
    for (const [id, r] of Object.entries(all)) {
        const w = g.equipDefOf(id).range[1], sell = g.equipSellBase(id, w) * (1 + best / 100), mats = Object.entries(r).reduce((s, [m, n]) => s + materials[m].price * n, 0);
        assert.ok(sell < g.craftPrice(id, w) + mats, `${id}: 売値 ${sell}・費用 ${g.craftPrice(id, w) + mats}`);
    }
});

test('作る: 素材と代金が減り、選んだ重さで手に入る。足りなければ、何も減らない', () => {
    const g = engine(), price = Math.floor(g.equipPrice('morning_star', 20) / 2);
    assert.ok(g.craftEquipment('morning_star', 20).ok); assert.equal(g.player.owned.morning_star, 20); assert.equal(g.player.gold, 10000 - price); assert.deepEqual(g.player.inventory, { ogre_horn: 3, iron_lump: 2 });
    assert.equal(g.craftEquipment('morning_star', 20).ok, false, '同じ重さは、持っている'); assert.equal(g.craftEquipment('morning_star', 99).ok, false); assert.equal(g.craftEquipment('long_sword', 12).ok, false, '店で売るものは作れない');
    const r = g.craftEquipment('claymore', 30); assert.match(r.message, /巨人の眼球 あと 2 個/); assert.deepEqual(g.player.inventory, { ogre_horn: 3, iron_lump: 2 });
    const poor = engine({ gold: 0 }); assert.equal(poor.craftEquipment('morning_star', 20).ok, false); assert.equal(poor.itemCount('ogre_horn'), 5);
    const plus = engine({ owned: { morning_star: 20 }, plus: { morning_star: 1 } }); assert.equal(plus.craftEquipment('morning_star', 21).ok, false); assert.equal(plus.player.owned.morning_star, 20);
});

test('入れ替えで、持てない重さになったら、外れる', () => {
    const g = engine({ owned: { morning_star: 15 }, stock: ['morning_star', null, null], selMelee: 0 }); g.player.abilities.str = 14;
    assert.ok(g.craftEquipment('morning_star', 35).ok); assert.equal(g.player.selMelee, null);
});

test('画面: 強化する・作る → 段階 → 一覧 → 重さ。←→ で重さが変わり、Esc で 1 つずつ戻る', () => {
    const g = engine(); g.renderShopMenu = () => {}; let closed = 0; g.closeShopMenu = () => closed++;
    const m = g.shopMenu = { shopId: 'smith', screen: 'top', index: 1, note: '' }, key = (code) => g.shopMenuKey({ code, preventDefault() {} });
    key('Enter'); assert.equal(m.screen, 'craft'); assert.equal(g.shopMenuChoices().length, 6); m.index = 2; key('Enter'); assert.equal(m.screen, 'craftList');
    m.index = g.shopMenuChoices().findIndex((c) => c.icon === 'morning_star'); assert.match(g.shopMenuChoices()[m.index].label, /◎ モーニングスター.*オーガの角 5\/2・鉄塊 3\/1/); key('Enter'); assert.equal(m.screen, 'craftMake');
    const w = m.weight; key('ArrowLeft'); assert.equal(m.weight, w - 1); assert.match(g.smithInfo(m), /オーガの角 2 個（所持 5）/); key('Enter'); assert.equal(g.player.owned.morning_star, w - 1);
    for (const s of ['craftList', 'craft', 'top']) { key('Escape'); assert.equal(m.screen, s); assert.ok(s === 'top' || (g.smithTitle(m) && g.smithSpeech(m))); }
    key('Escape'); assert.equal(closed, 1);
});

test('「作る」で最初に出る重さは、武器屋と同じ: シーフ系の武器だけ、得意な重さまで軽くする。ほかの職業・防具は、持てる最大', () => {
    const first = (job) => Object.fromEntries(recipes.tiers.flatMap((t, tier) => Object.keys(t.recipes).map((id, i) => {
        const g = engine(), p = g.player; p.abilities.str = 30; p.jobs = { primary: job, sub: null, levels: { [job]: 1 }, expStock: 0 }; g.syncJob?.();
        const m = { screen: 'craftList', tier, index: i, note: '' }; g.craftChoices(m)[i].act(); assert.equal(m.screen, 'craftMake'); assert.equal(m.weight, g.jobBuyWeight(id), `${job} ${id}`);
        return [id, [m.weight, g.defaultBuyWeight(id), g.equipDefOf(id)]];
    })));
    for (const [w, max] of Object.values(first('fighter'))) assert.equal(w, max);
    const T = first('thief'); assert.ok(T.scimitar[0] < T.scimitar[1]); for (const [w, max, e] of Object.values(T)) { if (e.kind !== 'weapon') assert.equal(w, max); assert.ok(w >= e.range[0] && w <= max); }
});
