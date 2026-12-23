// 店で売る処理（public/js/game/sell.js・interact.js の売る画面）のテスト。数値（売値＝買値の半額）は仮（ユーザー決定 2026-11-29: 半額・店の種類ごと・個数を聞く）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const shops = read('public/data/shops.json');
const itemsJson = read('public/data/items.json'); const items = itemsJson.items ?? itemsJson;

async function mk(over = {}) {
    const dir = copyGameModules('sell-');
    const { sellMethods } = await import(path.join(dir, 'game/sell.js'));
    const { interactMethods } = await import(path.join(dir, 'game/interact.js'));
    const { inventoryMethods } = await import(path.join(dir, 'game/inventory.js'));
    const calls = [];
    const defs = { short_sword: { kind: 'weapon', def: { name: 'ショートソード' } }, leather: { kind: 'armor', def: { name: '革の鎧' } } };
    const g = Object.assign(Object.create(interactMethods), inventoryMethods, sellMethods, {
        shops, items, equipDefOf: (id) => defs[id], equipPrice: (id, w) => w * 100,
        player: { gold: 100, inventory: { herb: 5, potion: 1, key: 1 }, owned: { short_sword: 3, leather: 2 }, plus: {}, stock: ['fists', 'short_sword', null], selMelee: null, selFocus: null, equip: {} },
        sound: { playSell: () => calls.push('sell') }, updateUI: () => calls.push('ui'), updateEquipHud: () => calls.push('hud'), ...over });
    g.calls = calls; return g;
}

test('売値は買値の半額（端数切り捨て）。買値のない道具（鍵）は売れない', async () => {
    const g = await mk();
    assert.equal(g.itemSellPrice('herb'), 10); assert.equal(g.itemSellPrice('potion'), 30); assert.equal(g.itemSellPrice('key'), null);
});

test('道具: 個数を指定して売ると、道具が減ってお金が増え、硬貨の音が鳴る', async () => {
    const g = await mk(); const r = g.sellItem('herb', 3);
    assert.ok(r.ok); assert.equal(g.itemCount('herb'), 2); assert.equal(g.player.gold, 130); assert.ok(g.calls.includes('sell'));
    g.sellItem('herb', 99); assert.equal(g.itemCount('herb'), 0, '持っている数まで'); assert.equal(g.player.gold, 150); assert.equal('herb' in g.player.inventory, false);
    assert.equal(g.sellItem('key', 1).ok, false);
});

test('店の種類ごと: 道具屋は道具だけ・武器屋は武器防具だけ・魔法ギルドと宿は買い取らない', async () => {
    const g = await mk();
    assert.deepEqual(g.sellList(shops.item_shop).map((s) => s.id).sort(), ['herb', 'potion']);
    assert.deepEqual(g.sellList(shops.weapon_shop).map((s) => s.id).sort(), ['leather', 'short_sword']);
    assert.equal(g.sellList(shops.magic_guild).length, 0); assert.equal(g.sellList(shops.inn).length, 0);
    const m = { shopId: 'magic_guild', screen: 'sell', index: 0, note: '' };
    assert.deepEqual(g.sellChoices(m, shops.magic_guild).map((c) => c.label), ['もどる']);
});

test('武器・防具: 売ると、持ち物・武器の枠から消えてお金が増える。装備中は売れない', async () => {
    const g = await mk();
    g.player.equip = { armor: 'leather' };
    assert.equal(g.sellEquipment('leather').ok, false, '着けている防具は売れない');
    assert.deepEqual(g.sellList(shops.weapon_shop).map((s) => s.id), ['short_sword']);
    g.player.selMelee = 1; assert.equal(g.sellEquipment('short_sword').ok, false, '選んでいる武器は売れない');
    g.player.selMelee = null;
    const r = g.sellEquipment('short_sword'); assert.ok(r.ok);
    assert.equal(g.player.gold, 100 + 150); assert.equal('short_sword' in g.player.owned, false); assert.equal(g.player.stock[1], null);
});

test('売る画面: 道具を選ぶと個数の画面になり、決定で売る。売り切ると一覧に戻る', async () => {
    const g = await mk(); const shop = shops.item_shop;
    const m = g.shopMenu = { shopId: 'item_shop', screen: 'sell', index: 0, note: '' };
    g.sellChoices(m, shop).find((c) => c.icon === 'potion').act();
    assert.equal(m.screen, 'sellQty'); assert.equal(m.sellId, 'potion');
    g.sellChoices(m, shop)[0].act();
    assert.equal(g.itemCount('potion'), 0); assert.equal(m.screen, 'sell'); assert.match(m.note, /ポーション/);
});

test('階段（ポータルの link.type が stairs）: 上り・下りの足音が鳴り、ほかの出入口は、これまでの音のまま', async () => {
    const dir = copyGameModules('stairs-');
    const { updateObjectMethods } = await import(path.join(dir, 'game/updateObjects.js'));
    const calls = [];
    const mk = (link) => Object.assign(Object.create(updateObjectMethods), {
        player: { x: 0, z: 0 }, portals: [{ x: 0, z: 0, halfSize: 1, mesh: null, link }],
        sound: { playStairs: (d) => calls.push(['stairs', d]), playLevelClear: () => calls.push('clear') }, addPopup() {}, enterMap() {}, keys: {} });
    mk({ type: 'stairs', direction: 'up', nextMap: 'a' }).updatePortals(0.01);
    mk({ type: 'stairs', direction: 'down', nextMap: 'b' }).updatePortals(0.01);
    mk({ type: 'gateway', nextMap: 'c' }).updatePortals(0.01);
    assert.deepEqual(calls, [['stairs', 'up'], ['stairs', 'down'], 'clear']);
});

test('「+」付きの武器: 売値は、買値の半額 ×（1 + 「+」の数字）。「+」なしは従来どおり（草案・仮 2026-12-21）', async () => {
    const g = await mk();
    assert.equal(g.equipSellBase('short_sword', 3), 150, '+0: 300 の半額');
    g.player.plus = { short_sword: 2 };
    assert.equal(g.equipSellBase('short_sword', 3), 450, '+2: 半額 150 × 3');
    assert.equal(g.sellList(shops.weapon_shop).find((s) => s.id === 'short_sword').unit, 450, '一覧の売値にも反映');
    g.player.stock = ['fists', null, null];
    const gold = g.player.gold, r = g.sellEquipment('short_sword');
    assert.ok(r.ok); assert.equal(g.player.gold, gold + 450, '売ると +2 の値で増える');
    assert.equal('short_sword' in g.player.plus, false, '売ったら「+」も消える');
});

test('素材: price が売値そのもの（半額にしない）。道具は従来どおり買値の半額（2026-12-22）', async () => {
    const g = await mk({ items: { herb: { price: 20 }, slime_jelly: { kind: 'material', name: 'スライムゼリー', price: 5 } } });
    assert.equal(g.itemSellPrice('slime_jelly'), 5);
    assert.equal(g.itemSellPrice('herb'), 10);
});

test('素材の買取: ギルドは素材だけ。ランクの上乗せは、得意な素材だけ（道具屋は上乗せなし）', async () => {
    const g = await mk({
        items: { herb: { price: 20 }, wolf_fang: { kind: 'material', name: '狼の牙', price: 100 }, iron_ore: { kind: 'material', name: '鉄鉱石', price: 100 } },
        guildPerk: (k) => (k === 'adv' ? 10 : 20)
    });
    g.player.inventory = { herb: 1, wolf_fang: 1, iron_ore: 1 };
    const units = (shop) => Object.fromEntries(g.sellList(shop).map((s) => [s.id, s.unit]));
    assert.deepEqual(units(shops.adventurer_guild), { wolf_fang: 110, iron_ore: 100 });
    assert.deepEqual(units(shops.merchant_guild), { wolf_fang: 100, iron_ore: 120 });
    assert.equal(units(shops.item_shop).wolf_fang, 100);
    assert.equal(units(shops.item_shop).iron_ore, 100);
    g.sellItem('iron_ore', 1, shops.merchant_guild);
    assert.equal(g.player.gold, 220);
});
