// 話せる相手のメニュー（js/game/parley.js）。沼城のノーライフキング（草案 2026-12-18）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parleyMethods } from '../public/js/game/parley.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf-8'));
const shops = rd('public/data/shops.json'), npcs = rd('public/data/npcs.json'), enemies = rd('public/data/enemies.json');
const defs = enemies.enemies ?? enemies;

test('話せる相手のデータ: 店主の NPC・戦う相手の敵・セリフ・取引の品がそろい、沼城に置かれている', () => {
    const shop = shops.parley_no_life_king;
    assert.ok(shop.parley.talk.length >= 3 && shop.parley.title && shop.goods.length >= 1);
    assert.equal(npcs[shop.keeper].shopId, 'parley_no_life_king', '店主の NPC が、このメニューを開く');
    assert.ok(defs[shop.parley.fight.enemy]?.boss, '戦う相手は、ボスの敵データ');
    assert.ok(shop.parley.fight.line);
    const castle = rd('public/data/maps/swamp_castle.json');
    assert.ok(castle.npcs.some(n => n.id === shop.keeper), '沼城にいる');
    assert.ok(!Object.values(castle.enemies).some(id => defs[id]?.boss), '城の敵に、ボスはいない（ノーライフキングは、戦うを選んだときだけ敵になる）');
});

function make() {
    const log = [];
    const npc = { shopId: 'parley_no_life_king' };
    const g = { ...parleyMethods, shops: { parley_no_life_king: shops.parley_no_life_king }, npcs: [npc], shopMenu: { shopId: 'parley_no_life_king', screen: 'top', index: 0, note: '' },
        closeShopMenu() { log.push('close'); }, revealAmbusher(n) { log.push(['reveal', n.ambush.enemy]); } };
    return { g, log, npc, m: g.shopMenu, shop: shops.parley_no_life_king };
}

test('話す: セリフが順に出て、最後まで行くと最初に戻る', () => {
    const { g, m, shop } = make();
    const talk = g.parleyChoices(m, shop).find(c => c.label === '話す');
    const seen = [];
    for (let i = 0; i < shop.parley.talk.length + 1; i++) { talk.act(); seen.push(m.note); }
    assert.deepEqual(seen.slice(0, shop.parley.talk.length), shop.parley.talk);
    assert.equal(seen.at(-1), shop.parley.talk[0]);
});

test('取引する: 販売一覧の画面へ。戦うは、確認の画面を挟み、「戦う」を選んだときだけ、NPC が敵になる', () => {
    const { g, log, m, shop, npc } = make();
    g.parleyChoices(m, shop).find(c => c.label === '取引する').act();
    assert.equal(m.screen, 'buy');
    m.screen = 'top';
    g.parleyChoices(m, shop).find(c => c.label === '戦う').act();
    assert.equal(m.screen, 'fight');
    assert.deepEqual(log, [], 'まだ戦わない');
    g.parleyChoices(m, shop).find(c => c.label === 'やめておく').act();
    assert.equal(m.screen, 'top');
    g.parleyChoices(m, shop).find(c => c.label === '戦う').act();
    g.parleyChoices(m, shop).find(c => c.label === '戦う').act();
    assert.deepEqual(log, ['close', ['reveal', 'no_life_king']]);
    assert.equal(npc.ambush.enemy, 'no_life_king');
    assert.equal(g.parleyTitle({ screen: 'top' }, shop), shop.parley.title);
});

test('隠者の賢者: 戦えない（戦うが出ない）。魔法を教わる＝魔法ギルドで売らない上級魔法を、買って覚える', () => {
    const shop = shops.parley_hermit, magic = rd('public/data/magic.json').spells;
    assert.equal(npcs[shop.keeper].shopId, 'parley_hermit');
    assert.ok(!shop.parley.fight, '戦闘は、魔女とノーライフキングだけ（台帳 5 章）');
    const guildIds = new Set(shops.magic_guild.goods.map(g => g.spellId));
    for (const g of shop.goods) {
        assert.ok(magic[g.spellId], `${g.spellId}: 魔法の定義`);
        assert.equal(rd('public/data/items.json')[g.spellId]?.kind, 'spell', `${g.spellId}: 覚えられる魔法（道具の定義が spell。アンロック・トラップは未実装）`);
        assert.ok(!guildIds.has(g.spellId), `${g.spellId}: 魔法ギルドでは売らない魔法`);
        assert.equal(g.price, magic[g.spellId].price, `${g.spellId}: 価格`);
        if (g.requires) assert.ok(shop.jobGroups[g.requires.group], `${g.spellId}: 条件の職業グループ`);
    }
    assert.ok(shop.goods.some(g => magic[g.spellId].tier === 'high'), '上級魔法を教える');
    const castle = rd('public/data/maps/hermit_tower.json');
    assert.ok(castle.npcs.some(n => n.id === shop.keeper) && Object.keys(castle.enemies).length === 0, '塔に賢者がいる。敵はいない');
    const g = { ...parleyMethods, shops: { parley_hermit: shop } };
    const labels = g.parleyChoices({ screen: 'top' }, shop).map(c => c.label);
    assert.deepEqual(labels, ['話す', '魔法を教わる', 'やめる']);
});

test('竜の老爺: 話す・霊薬を分けてもらう・やめる（戦闘なし）', () => {
    const shop = shops.parley_old_dragon, items = rd('public/data/items.json');
    assert.equal(npcs[shop.keeper].shopId, 'parley_old_dragon');
    assert.ok(!shop.parley.fight, '戦闘は、魔女とノーライフキングだけ（台帳 5 章）');
    for (const g of shop.goods) {
        assert.equal(items[g.itemId]?.name, g.name, `${g.itemId}: 名前`);
        assert.equal(items[g.itemId]?.price, g.price, `${g.itemId}: 価格`);
    }
    const cave = rd('public/data/maps/old_dragon_cave.json');
    assert.ok(cave.npcs.some(n => n.id === shop.keeper) && Object.keys(cave.enemies).length === 0, '洞に老ドラゴンがいる。敵はいない');
    const g = { ...parleyMethods, shops: { parley_old_dragon: shop } };
    const labels = g.parleyChoices({ screen: 'top' }, shop).map(c => c.label);
    assert.deepEqual(labels, ['話す', '霊薬を分けてもらう', 'やめる']);
});

test('砂漠の幻の市: 旅商人 2 人（話す・買う・やめる。戦闘なし）と、夜だけ開く扉（営業時間）', () => {
    const cave = rd('public/data/maps/phantom_market.json'), items = rd('public/data/items.json');
    assert.equal(Object.keys(cave.enemies).length, 0, '敵はいない');
    for (const id of ['parley_phantom_a', 'parley_phantom_b']) {
        const shop = shops[id];
        assert.equal(npcs[shop.keeper].shopId, id);
        assert.ok(!shop.parley.fight, '戦闘は、魔女とノーライフキングだけ（台帳 5 章）');
        assert.ok(cave.npcs.some(n => n.id === shop.keeper), `${id}: 市に店主がいる`);
        for (const g of shop.goods) {
            assert.equal(items[g.itemId]?.name, g.name, `${g.itemId}: 名前`);
            assert.equal(items[g.itemId]?.price, g.price, `${g.itemId}: 価格`);
        }
        const gm = { ...parleyMethods, shops: { [id]: shop } };
        assert.deepEqual(gm.parleyChoices({ screen: 'top' }, shop).map(c => c.label).filter((l, i, a) => i !== 1 || a.length === 3), ['話す', shop.parley.tradeLabel, 'やめる']);
    }
    const hours = rd('public/data/ambience.json').weather.life.hours.find(h => new RegExp(h.match).test('phantom_market|'));
    assert.deepEqual([hours.open, hours.close], [19, 5], '夜（19 時〜5 時）だけ開く');
});

test('魔女の館: 森の魔女は、話す・薬を買う・戦う（正体は女性のノーライフキング）', () => {
    const shop = shops.parley_witch, defs = rd('public/data/enemies.json'), items = rd('public/data/items.json');
    assert.equal(npcs[shop.keeper].shopId, 'parley_witch');
    assert.equal(shop.parley.fight.enemy, 'no_life_king_f');
    assert.ok(defs.no_life_king_f.boss && shop.parley.fight.line);
    assert.equal(npcs[shop.keeper].texture, '/images/' + 'enemies/' + defs.no_life_king_f.imageFile, '魔女の絵＝正体の絵（sdServer 526）');
    for (const g of shop.goods) {
        assert.equal(items[g.itemId]?.name, g.name, `${g.itemId}: 名前`);
        assert.equal(items[g.itemId]?.price, g.price, `${g.itemId}: 価格`);
    }
    const house = rd('public/data/maps/witch_house.json');
    assert.ok(house.npcs.some(n => n.id === shop.keeper) && Object.keys(house.enemies).length === 0, '館に魔女がいる。ほかの敵はいない');
    const gm = { ...parleyMethods, shops: { parley_witch: shop }, quest: { current: null, done: [] }, questState() { return this.quest; } };
    assert.deepEqual(gm.parleyChoices({ screen: 'top' }, shop).map(c => c.label), ['話す', '薬を買う', 'やめる'], '正体を明かすまでは、戦えない');
});

test('魔女のイベント: 依頼 3 件のあとに話すと、正体を明かす。見逃すと品をもらえ、そのあとは戦える', () => {
    const shop = shops.parley_witch, r = shop.parley.reveal, quests = rd('public/data/quests.json').quests, items = rd('public/data/items.json');
    for (const id of r.needs) assert.ok(quests[id], id);
    assert.equal(r.needs.length, 3);
    for (const id of Object.keys(r.reward)) assert.ok(items[id], id);
    const o = quests.odd_witch_delivery.objective;
    assert.ok(rd(`public/data/maps/${o.map}.json`).npcs.some(n => n.id === o.npc), '届け先がいる');
    const make = (done) => {
        const g = { ...parleyMethods, shops: { parley_witch: shop }, currentMapId: 'witch_house', quest: { current: null, done }, got: {}, fought: 0, npcs: [{ shopId: 'parley_witch' }],
            questState() { return this.quest; }, questDef: (id) => quests[id], addItem(id, n) { this.got[id] = n; return n; }, closeShopMenu() { this.shopMenu = null; }, revealAmbusher(n) { this.fought++; assert.equal(n.ambush.enemy, 'no_life_king_f'); } };
        return g;
    };
    const npc = { type: 'forest_witch', shopId: 'parley_witch' };
    const early = make(r.needs.slice(0, 2));
    assert.equal(early.parleyStart('parley_witch'), null); assert.equal(early.storyBrief(npc), null);
    const run = (g) => { const m = { shopId: 'parley_witch', ...g.parleyStart('parley_witch') }; for (let i = 1; i < r.lines.length; i++) { g.parleyChoices(m, shop)[0].act(); assert.equal(m.note, r.lines[i]); } return m; };
    const g = make([...r.needs]);
    assert.equal(g.storyBrief(npc), r.greet);
    const m = run(g); assert.equal(g.revealSeen(shop), false, '選ぶまでは、見たことにならない');
    g.parleyChoices(m, shop)[0].act();
    assert.deepEqual(g.got, r.reward); assert.deepEqual(g.quest.events, ['witch_reveal']); assert.equal(g.parleyStart('parley_witch'), null, '2 回は起きない');
    assert.deepEqual(g.parleyChoices(m, shop).map(c => c.label), ['話す', '薬を買う', '戦う', 'やめる']);
    assert.equal(g.parleyTitle(m, shop), r.after.title); assert.equal(g.storyBrief(npc), r.after.greet);
    const f = make([...r.needs]), fm = run(f);
    f.parleyChoices(fm, shop)[1].act();
    assert.equal(f.fought, 1); assert.deepEqual(f.got, {}); assert.deepEqual(f.quest.events, ['witch_reveal']);
});
