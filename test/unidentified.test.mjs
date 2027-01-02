// 宝箱の未鑑定の品と、鑑定（public/js/game/unidentified.js・combat.json の identify）のテスト。数値は仮なので、値そのものより、関係を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), equipment = D('equipment.json'), materials = D('materials.json'), jobs = D('jobs.json').jobs, shops = D('shops.json'), wc = D('weaponClasses.json'), I = combat.identify;
const items = buildItems(D('items.json'), equipment, D('magic.json'), materials), dir = copyGameModules('unknown-');
const { GameEngine } = await import(path.join(dir, 'game.js')), { CHEST_LOOT } = await import(path.join(dir, 'game/enemyChest.js'));
const A = equipment.accessories.find((a) => a.rank === 'S').id, B = equipment.accessories.find((a) => a.rank === 'B').id;

function engine(sage = 0, over = {}) {
    const g = Object.create(GameEngine.prototype);
    Object.assign(g, { items, shops, materialDefs: materials, enemyDefinitions: D('enemies.json'), weaponClasses: wc.classes ?? wc, sound: {}, popups: [], addPopup(t) { this.popups.push(t); }, updateUI() {}, updateEquipHud() {}, renderShopMenu() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {} };
    g.setRules(combat, D('damageTable.json').table, jobs, D('races.json').races); g.setGearDefs(equipment); g.applyCharacterDef(D('player.json'));
    Object.assign(g.player, { stock: Array(9).fill(null), selMelee: null, selFocus: null, selMagic: null, magics: [] });
    if (sage) g.player.jobs.levels.sage = sage;
    Object.assign(g.player, { gold: 1000, owned: {}, plus: {}, accessories: [] }, over);
    return g;
}
const take = (g, id, r = 0.999) => g.takeUnknown(`unknown:${id}`, () => r);

test('宝箱: 装備・アクセサリは、必ず未鑑定で出る。拾っても、名前は分からず、持ち物にもまだ入らない', () => {
    const g = engine(), fell = []; Object.assign(g, { particles: { spawnBurst() {} }, colliders: [], spawnDropAt: (id) => fell.push(id) }); g.sound = { playChestOpen() {}, playItemGet() {} }; Object.assign(g.player, { x: 0, z: 1.5 });
    for (const rank of Object.keys(CHEST_LOOT)) for (let i = 0; i < 60; i++) g.openEnemyChest({ rank, x: 0, z: 0, floorY: 0 });
    const un = fell.filter((id) => id.startsWith('unknown:')); assert.ok(un.length > 20); assert.ok(fell.every((id) => id.startsWith('unknown:') || !(g.equipDefOf(id) || g.accessoryDef(id))));
    for (const id of un) { g.player.unknown = []; const name = g.takeDrop(id, 1), def = g.accessoryDef(id.slice(8)) ?? g.equipDefOf(id.slice(8)).def; assert.match(name, /^未鑑定の/); assert.equal(name.includes(def.name), false); }
    assert.deepEqual([g.player.owned, g.player.accessories], [{}, []]);
    for (const k of ['long_sword', 'plate_mail', 'iron_helm', 'kite_shield', 'ruby']) assert.ok(fs.existsSync(path.join(process.cwd(), 'public/images/icons', `${k}.png`)), k);
});

test('鑑定: セージのレベルで、無料で分かるものが増える。力が足りなければ、道具屋で払う。お金が足りなければ、そのまま', () => {
    for (const [lv, free] of [[0, [false, false, false]], [I.sage.low, [true, true, false]], [I.sage.high, [true, true, true]]]) assert.deepEqual(['long_sword', B, A].map((id) => engine(lv).canIdentify({ id })), free);
    const arch = engine(); arch.player.jobs.levels.archsage = I.sage.high; assert.ok(arch.canIdentify({ id: A }), '大賢者も、セージと同じ');
    const g = engine(); take(g, 'long_sword'); take(g, A);
    assert.equal(g.identifyItem(0).ok, false); assert.equal(g.player.unknown.length, 2);
    assert.match(g.identifyItem(0, true).message, /ロングソード/); assert.equal(g.player.gold, 1000 - I.fee.low); assert.ok(g.isOwned('long_sword'));
    g.player.gold = I.fee.high - 1; assert.equal(g.identifyItem(0, true).ok, false); assert.equal(g.player.unknown.length, 1);
    g.player.gold = I.fee.high; assert.ok(g.identifyItem(0, true).ok); assert.deepEqual([g.player.gold, g.player.accessories, g.player.unknown], [0, [A], []]);
    const s = engine(1); take(s, 'long_sword'); s.identifyItem(0, true); assert.equal(s.player.gold, 1000, 'セージは、道具屋でも無料');
});

test('「+1」付き: 武器・防具だけに、低い確率で付く。持っているものは +1 になり、同じか上なら、お金になる', () => {
    const plus = (id, r) => { const g = engine(1); take(g, id, r); return g.player.unknown[0].plus; };
    assert.deepEqual([plus('long_sword', 0), plus('plate_mail', 0), plus('long_sword', I.plusChance), plus(A, 0), plus('wand', 0)], [1, 1, undefined, undefined, undefined]);
    const run = (over) => { const g = engine(1, over); take(g, 'long_sword', 0); g.identifyItem(0); return g; };
    let g = run({}); assert.equal(g.weaponPlus('long_sword'), 1);
    g = run({ owned: { long_sword: 20 } }); assert.deepEqual([g.player.owned.long_sword, g.weaponPlus('long_sword'), g.player.gold], [20, 1, 1000]);
    for (const n of [1, 3]) { g = run({ owned: { long_sword: 20 }, plus: { long_sword: n } }); assert.equal(g.weaponPlus('long_sword'), n); assert.equal(g.player.gold - 1000, g.equipSellBase('long_sword', g.defaultBuyWeight('long_sword'), 1), '値段は、出たものの「+」で決まる'); }
});

test('持てる数: いっぱいなら拾わずに残り、知らせは 1 回だけ。空けば拾える', () => {
    const g = engine(1); for (let i = 0; i < I.max; i++) take(g, 'long_sword'); assert.ok(g.unknownFull());
    Object.assign(g.player, { x: 0, z: 0, floorY: 1.3 }); const V = () => ({ position: {}, scale: { set() {} }, material: {} });
    g.scene = { remove() {} }; g.dropItems = [{ id: 'unknown:mace', n: 1, x: 0, z: 0, y: 0, age: 0, g: { traverse() {} }, item: V(), diamond: V(), halo: V() }];
    g.updateDrops(0.1); g.updateDrops(0.1); assert.equal(g.dropItems.length, 1); assert.equal(g.popups.length, 1);
    g.identifyItem(0); g.updateDrops(0.1); assert.equal(g.dropItems.length, 0); assert.equal(g.player.unknown.at(-1).id, 'mace');
});

test('セーブ: 未鑑定の品が、そのまま戻る。検証は、形の違うものを断る', () => {
    const g = engine(1); take(g, 'long_sword', 0); take(g, A); const data = JSON.parse(JSON.stringify(g.buildSaveData())), h = engine();
    h.applySaveData(data); assert.deepEqual(h.player.unknown, [{ id: 'long_sword', plus: 1 }, { id: A }]);
    const schema = createRequire(import.meta.url)('../validates/character.js'), why = (unknown) => String(schema.data.custom({ ...data, unknown }, { status: 'confirmed' }));
    assert.equal(why(data.unknown), 'true'); assert.equal('unknown' in engine().buildSaveData(), false);
    for (const bad of [{}, [{ id: 'nope' }], [{ id: 'long_sword', plus: 2 }], [{ id: A, plus: 1 }], [{ id: 'long_sword', x: 1 }], [null], [{ id: 'constructor' }]]) assert.match(why(bad), /^unknown/);
    h.applySaveData({ ...data, unknown: [{ id: 'nope' }, null, { id: 'fists' }, { id: 'mace', plus: 9 }] }); assert.deepEqual(h.player.unknown, [{ id: 'mace' }]);
});

test('道具屋の画面: 「鑑定する」は道具屋だけ。道具の画面は、力が足りるものだけにボタンが出る', () => {
    const g = engine(1), open = (shopId) => { g.shopMenu = { shopId, screen: 'top', index: 0, note: '' }; return g.shopMenuChoices(); };
    assert.deepEqual(Object.keys(shops).filter((k) => shops[k]?.identify), ['item_shop', 'item_shop_f', 'item_shop_g']); assert.equal(open('dark_shop').some((c) => /鑑定/.test(c.label)), false);
    take(g, 'long_sword'); take(g, A); const c = open('item_shop').find((x) => /鑑定する（未鑑定の品 2 個）/.test(x.label)); c.act();
    assert.deepEqual(g.shopMenuChoices().map((x) => /無料/.test(x.label) ? 'free' : /500G/.test(x.label) ? 'fee' : x.label), ['free', 'fee', 'もどる']); assert.match(g.identifyInfo(), /2\/20/);
    const html = g.unknownHtml(); assert.equal(html.match(/data-identify/g).length, 1); assert.match(html, /道具屋で鑑定（500G）/);
    g.shopMenuChoices()[1].act(); assert.equal(g.player.accessories[0], A); assert.match(g.shopMenu.note, /未鑑定のアクセサリは、/);
    assert.ok(g.identifyNews('sage', I.sage.high) === '' && engine(I.sage.high).identifyNews('sage', I.sage.high));
});
