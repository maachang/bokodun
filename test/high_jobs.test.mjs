// 非戦闘職の上位職だけの効果と、作った装備の売値の上限（public/js/game/highJobs.js・combat.json の highJobs。docs/character-spec.md「非戦闘職」）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), jobs = D('jobs.json').jobs, player = D('player.json'), quests = D('quests.json'), shops = D('shops.json'), recipes = D('recipes.json'), equipment = D('equipment.json'), materials = D('materials.json');
const items = buildItems(D('items.json'), equipment, D('magic.json'), materials), { GameEngine } = await import(path.join(copyGameModules('high-'), 'game.js'));
function mk(levels = {}, rank = 'G') {
    const g = Object.assign(Object.create(GameEngine.prototype), { items, shops, recipes, materialDefs: materials, enemyDefinitions: D('enemies.json'), weaponClasses: D('weaponClasses.json'), sound: {}, addPopup() {}, updateEquipHud() {}, updateUI() {}, rankDefs: () => quests.guildRank, merchRank: rank });
    g.player = { hp: 1, mp: 1, stamina: 1, buffs: {}, status: {}, stock: Array(9).fill(null), selMelee: null, selFocus: null, selMagic: null };
    g.setRules(combat, D('damageTable.json').table, jobs, D('races.json').races); g.setGearDefs(equipment);
    g.applyCharacterDef({ ...player, jobs: { primary: 'fighter', levels: { fighter: 1, ...levels }, expStock: 0 } }); g.recomputeStats(true);
    return g;
}

test('大賢者: Lv10 で、敵の経験値と落とす素材がカードに出る。Lv30 で、もらう経験値 +10%', () => {
    const card = (lv, type = 'goblin') => mk({ sage: 20, archsage: lv }).foeCardText({ monster: { type, name: 'x', hp: 1, maxHp: 1, exp: 100, profile: {} }, hp: 1, maxHp: 1 }).loot;
    assert.equal(card(9), ''); assert.equal(card(10), '経験値 100　ゴブリンの牙'); assert.match(card(30), /^経験値 110/); assert.match(card(10, 'bandit_grunt'), /お金/);
    const exp = (lv) => { const g = mk({ archsage: lv }); g.gainExp(100); return g.player.jobs.expStock; }; assert.deepEqual([exp(29), exp(30)], [100, 110]);
});

test('盗賊の頭領: Lv10 で宝箱のお金 +20%、Lv30 で敵が宝箱を落とす確率 1.5 倍', () => {
    assert.deepEqual([9, 10].map((lv) => mk({ scoutmaster: lv }).chestGold(100)), [100, 120]);
    const p = combat.enemyChest.normal, drop = (lv, r) => { const g = mk({ scoutmaster: lv }); Object.assign(g, { enemyChestSpot: () => ({ x: 0, z: 0 }), insideMap: (a) => a, spawnEnemyChest() {} }); return g.rollEnemyChest({ type: 'goblin' }, () => r); };
    assert.equal(drop(29, p * 1.2), false); assert.equal(drop(30, p * 1.2), true); assert.equal(drop(30, p * 1.6), false);
});

test('探検家: Lv10 で、いつもの探知の円の中の宝箱が見つかる。Lv30 で採取 +1', () => {
    const near = (lv) => { const g = mk({ ranger: 20, explorer: lv }); g.currentTileSize = 4; g.player.x = g.player.z = 0; g.monsters = []; g.chests = [30, 34].map((x) => ({ x, z: 0, group: { visible: true } })); g.searchTargets(g.activeSearch()); return g.chests.map((c) => !!c.found); };
    assert.deepEqual(near(9), [false, false]); assert.deepEqual(near(10), [true, false]);
    assert.deepEqual([29, 30].map((lv) => mk({ explorer: lv }).highPerk('explorer', 'gather')), [0, 1]);
});

test('大商人: 依頼の報酬のお金 +5%（Lv10）・+10%（Lv30）。受け取る額も、同じ', () => {
    assert.deepEqual([9, 10, 30].map((lv) => mk({ tycoon: lv }).questGold(1000)), [1000, 1050, 1100]); assert.equal(mk({ tycoon: 30 }).questGold(undefined), 0);
    const g = mk({ tycoon: 30 }), def = { name: 'x', objective: { type: 'defeat', enemy: 'goblin', count: 1 }, reward: { gold: 1000 } };
    Object.assign(g, { questDef: () => def, questDefs: { quests: {} }, quest: { current: { id: 'q', progress: 1 }, done: [] }, questCheckExpire: () => false, questTiming: () => null, questContributionOf: () => 0, isForcedQuest: () => false, isDirectQuest: () => false, questChanged() {} });
    const at = g.player.gold; assert.match(g.reportQuest().message, /1100G/); assert.equal(g.player.gold - at, 1100);
});

test('名匠: 「作る」の代金 −10%（Lv10）・−20%（Lv30）', () => {
    const fee = (lv) => mk({ mastersmith: lv }).craftPrice('claymore', 30), base = fee(9); assert.equal(fee(10), Math.floor(base * 0.9)); assert.equal(fee(30), Math.floor(base * 0.8));
});

test('ブローカー: 闇の店の買値だけ −10%（Lv10）・−20%（Lv30）。武器・防具にも効く', () => {
    const at = (lv, shopId) => { const g = mk({ broker: lv }); g.shopMenu = { shopId }; g.merchantPerk = () => 0; return [g.shopPrice(1000), g.gearBuyPrice('dagger', 8) / g.equipPrice('dagger', 8)]; };
    assert.deepEqual(at(9, 'dark_shop'), [1000, 1]); assert.equal(at(10, 'dark_shop')[0], 900); assert.equal(at(30, 'dark_shop')[0], 800); assert.ok(at(30, 'dark_shop')[1] < 0.85); assert.deepEqual(at(30, 'item_shop'), [1000, 1]);
});

test('買って売っても、作って売っても、もうからない: 商人・名匠・ブローカー・ランクが最高でも', () => {
    for (const rank of ['G', 'S']) for (const lv of [1, 30, 99]) {
        const g = mk({ merchant: lv, mastersmith: lv, broker: lv }, rank);
        for (const [shopId, s] of Object.entries(shops)) for (const x of s?.goods ?? []) {
            g.shopMenu = { shopId };
            const buy = x.itemId ? g.shopPrice(x.price) : x.equipId ? g.gearBuyPrice(x.equipId, g.equipDefOf(x.equipId).range[1]) : null;
            if (buy === null) continue;
            g.shopMenu = { shopId: 'item_shop' };
            const sell = x.itemId ? g.itemSellPrice(x.itemId) : g.gearSellPrice(x.equipId, g.equipDefOf(x.equipId).range[1]);
            assert.ok(sell <= buy, `${rank} ${lv} ${shopId} ${x.itemId ?? x.equipId}: 買 ${buy}・売 ${sell}`);
        }
        for (const t of recipes.tiers) for (const [id, r] of Object.entries(t.recipes)) for (const w of g.equipDefOf(id).range) {
            const cost = g.craftPrice(id, w) + Object.entries(r).reduce((s, [m, n]) => s + g.itemSellPrice(m) * n, 0); assert.ok(g.gearSellPrice(id, w) <= cost, `${rank} ${lv} ${id}`);
        }
    }
    const g = mk({}); assert.equal(g.gearSellPrice('scale_mail', 38), g.equipSellBase('scale_mail', 38), 'ふつうの売値は、変わらない');
    const p = mk({ merchant: 99 }, 'S'); p.player.plus = { scale_mail: 1 }; assert.equal(p.gearSellPrice('scale_mail', 38), p.sellBonus(p.equipSellBase('scale_mail', 38)), '「+」付きは、上限なし');
});

test('訓練所の文と、職業の説明: 効果が付くレベルが、データと合っている', () => {
    for (const [job, d] of Object.entries(combat.highJobs)) {
        if (job.startsWith('_')) continue;
        const at = [...new Set(Object.values(d).flatMap((t) => t.map(([lv]) => lv)))].sort((a, b) => a - b); assert.deepEqual(jobs[job].unlocks.map((u) => u.level), at, job);
        for (const lv of at) assert.ok(mk({}).highNews(job, lv).length > 5); assert.equal(mk({}).highNews(job, 11), '');
    }
    assert.ok(!JSON.stringify(jobs).includes('修理'));
});
