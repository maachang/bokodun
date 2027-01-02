// 商人のレベルで増える品（public/js/game/merchantShop.js・combat.json の merchantShop）のテスト。品と値段は仮なので、値そのものより、関係を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), equipment = D('equipment.json'), materials = D('materials.json'), jobs = D('jobs.json').jobs, shops = D('shops.json'), quests = D('quests.json'), M = combat.merchantShop;
const items = buildItems(D('items.json'), equipment, D('magic.json'), materials), { GameEngine } = await import(path.join(copyGameModules('mshop-'), 'game.js'));
const RANKED = Object.keys(shops).filter((k) => shops[k]?.merchantGoods);

function engine(levels = {}, over = {}) {
    const g = Object.create(GameEngine.prototype), wc = D('weaponClasses.json');
    Object.assign(g, { items, shops, questDefs: quests, recipes: D('recipes.json'), materialDefs: materials, weaponClasses: wc.classes ?? wc, sound: {}, addPopup() {}, updateUI() {}, updateEquipHud() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {} };
    g.setRules(combat, D('damageTable.json').table, jobs, D('races.json').races); g.setGearDefs(equipment); g.setAccessoryDefs(equipment); g.applyCharacterDef(D('player.json'));
    Object.assign(g.player.jobs.levels, levels); Object.assign(g.player, { gold: 1e6, inventory: {}, accessories: [] }, over);
    return g;
}
const open = (g, shopId) => { const m = g.shopMenu = { shopId, screen: 'top', index: 0, note: '' }; return { m, labels: () => g.shopMenuChoices().map((c) => c.label), pick: (re) => g.shopMenuChoices().find((c) => re.test(c.label)).act() }; };

test('品は、すべて定義にあり、道具屋の元の品と重ならない。鍵・煙玉・A ランク以上のアクセサリは売らない', () => {
    assert.deepEqual(RANKED, ['item_shop', 'item_shop_f', 'item_shop_g']);
    const g = engine(), all = [...M.more.goods, ...M.special.goods];
    for (const x of all) { assert.ok(x.price > 0); if (x.accessoryId) assert.equal(g.accessoryDef(x.accessoryId).rank, 'B'); else assert.ok(items[x.itemId] && !['key', 'smoke_bomb'].includes(x.itemId), x.itemId); }
    for (const k of RANKED) for (const x of all) assert.equal(shops[k].goods.some((y) => y.itemId && y.itemId === x.itemId), false);
    assert.equal(new Set(all.map((x) => x.itemId ?? x.accessoryId)).size, all.length);
});

test('レベル: 届くと品が増え、特別品の棚が出る。大商人・ブローカーも同じ。ほかの店では増えない', () => {
    const n = (levels, kind, shop = 'item_shop') => engine(levels).merchantGoods(shops[shop], kind).length;
    for (const job of ['merchant', 'tycoon', 'broker']) for (const kind of ['more', 'special']) { assert.equal(n({ [job]: M[kind].level - 1 }, kind), 0); assert.equal(n({ [job]: M[kind].level }, kind), M[kind].goods.length); }
    assert.equal(n({ merchant: 99 }, 'more', 'dark_shop'), 0);
    for (const k of RANKED) assert.equal(open(engine({ merchant: M.special.level - 1 }), k).labels().some((l) => /特別品/.test(l)), false);
    assert.deepEqual(jobs.merchant.unlocks.filter((u) => /品/.test(u.text)).map((u) => u.level), [M.more.level, M.special.level]);
    const g = engine({ merchant: 50 }); assert.match(g.supportNews('merchant', 50), /特別品/); assert.match(engine({ merchant: 10 }).supportNews('merchant', 10), /品が増えた/); assert.equal(engine({ merchant: 11 }).supportNews('merchant', 11), '');
});

test('画面: 販売一覧のページが増え、特別品を買うと、割引後の代金が減って手に入る。同じアクセサリは 2 つ買えない', () => {
    const g = engine({ merchant: 99 }), u = open(g, 'item_shop'), seen = [];
    u.pick(/^買う/); for (;;) { seen.push(...u.labels()); if (!u.labels().some((l) => /次のページ/.test(l))) break; u.pick(/次のページ/); }
    for (const x of M.more.goods) assert.ok(seen.some((l) => l.startsWith(`${items[x.itemId].name}　`)), x.itemId); assert.equal(seen.some((l) => /極大魔石/.test(l)), false);
    u.pick(/もどる/); u.pick(/特別品/); assert.match(u.labels()[0], /中魔石/);
    u.pick(/^大魔石/); assert.equal(g.itemCount('magic_stone_l'), 1); const cost = 1e6 - g.player.gold; assert.ok(cost < 2700 && cost > items.magic_stone_l.price);
    while (!u.labels().some((l) => /シトリン/.test(l))) u.pick(/次のページ/); const at = g.player.gold; u.pick(/シトリン/); assert.deepEqual(g.player.accessories, ['citrine']); assert.ok(g.player.gold < at);
    const now = g.player.gold; u.pick(/シトリン/); assert.equal(g.player.gold, now); assert.match(u.m.note, /もう持っています/); assert.ok(u.labels().some((l) => /シトリン.*持っている/.test(l)));
    const poor = engine({ merchant: 99 }, { gold: 1 }); assert.equal(poor.buyAccessory({ accessoryId: 'jade', name: '翡翠', price: 5000 }).ok, false); assert.deepEqual(poor.player.accessories, []);
    u.m.screen = 'top'; u.pick(/^買う/); assert.match(u.labels()[0], /たいまつ/, '特別品のあとで「買う」を選ぶと、ふつうの一覧');
});

test('買ってすぐ売っても、合成してから売っても、もうからない（商人 Lv99・ギルド S・錬金術師 Lv99）', () => {
    const g = engine({ merchant: 99, tycoon: 99, broker: 99, alchemist: 99 }); Object.assign(g, { advRank: 'S', merchRank: 'S', advContribution: 1e9, merchContribution: 1e9 });
    assert.ok(g.guildPerk('merchant') > 0);
    for (const shop of [shops.item_shop, { guild: true }, { merchantGuild: true }]) for (const x of [...M.more.goods, ...M.special.goods]) if (x.itemId) {
        const buy = g.shopPrice(x.price); assert.ok((g.itemSellPrice(x.itemId, shop) ?? 0) <= buy, x.itemId);
        for (let q = 1, id = x.itemId, need = 2; q <= 3 && g.combinePlan(id); q++, need *= 2) { const plan = g.combinePlan(id); assert.ok(plan.rate < 1); id = plan.to; assert.ok(g.itemSellPrice(id, shop) <= buy * need, `${id}: 一度も失敗しなくても、もうからない`); }
    }
});
