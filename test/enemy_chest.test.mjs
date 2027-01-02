import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const read = (p) => fs.readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const mod = async () => import(path.join(copyGameModules('chest-'), 'game', 'enemyChest.js'));

test('敵の宝箱: 落とす確率（通常 5%・強い 15%・レアとボス 100%）。手下とミミックは落とさない', async () => {
    const { chestChance } = await mod(), t = JSON.parse(read('data/combat.json')).enemyChest;
    assert.equal(chestChance(t, {}), 0.05);
    assert.equal(chestChance(t, { variant: 'weak' }), 0.05);
    assert.equal(chestChance(t, { variant: 'strong' }), 0.15);
    assert.equal(chestChance(t, { variant: 'rare' }), 1);
    assert.equal(chestChance(t, { isBoss: true }), 1);
    assert.equal(chestChance(t, { isBoss: true, noChest: true }), 0);
    assert.equal(chestChance(t, { type: 'mimic' }), 0);
});

test('敵の宝箱: 全ランクで、素材と消耗品がある', async () => {
    const { CHEST_LOOT, CHEST_ITEMS, enemyChestMethods } = await mod();
    const enemies = JSON.parse(read('data/enemies.json')), items = JSON.parse(read('data/items.json'));
    const g = { ...enemyChestMethods, materialDefs: JSON.parse(read('data/materials.json')), enemyDefinitions: enemies.enemies ?? enemies };
    for (const rank of Object.keys(CHEST_LOOT)) {
        assert.ok(g.chestMaterials(rank).length > 0, `${rank} の素材`);
        for (const id of CHEST_ITEMS[rank]) assert.ok(items[id], `${rank} の消耗品 ${id}`);
    }
});

// 中身を拾うところまで（js/game/dropItems.js の takeDrop と合わせて）
async function looter() {
    const dir = copyGameModules('chest-loot-'), G = (f) => import(path.join(dir, 'game', f));
    const [{ enemyChestMethods, CHEST_ITEMS }, { dropItemMethods }, { gearMethods }, { sellMethods }, { dropMark }] = await Promise.all(['enemyChest.js', 'dropItems.js', 'gear.js', 'sell.js', 'drops.js'].map(G));
    const J = (f) => JSON.parse(read(`data/${f}`)), eq = J('equipment.json'), enemies = J('enemies.json'), by = (l) => Object.fromEntries(l.map((x) => [x.id, x]));
    const accs = by(eq.accessories), fell = [];
    const g = Object.assign({}, enemyChestMethods, dropItemMethods, {
        items: { ...J('items.json'), ...by(eq.weapons.map((w) => ({ ...w, kind: 'weapon', weightRange: w.weight }))) }, gearDefs: { armor: by(eq.armors), helm: by(eq.helms), shield: by(eq.shields) },
        materialDefs: J('materials.json'), enemyDefinitions: enemies, rules: { combat: J('combat.json') }, player: { x: 0, z: 1.5, gold: 0, owned: {}, accessories: [] }, bag: {}, colliders: [],
        accessoryDef: (id) => accs[id] ?? null, accessoryList: () => Object.values(accs), equipDefOf: gearMethods.equipDefOf, isOwned: gearMethods.isOwned, equipPrice: gearMethods.equipPrice, equipSellBase: sellMethods.equipSellBase,
        defaultBuyWeight(id) { return this.equipDefOf(id).range[0]; }, addItem(id, n) { this.bag[id] = (this.bag[id] ?? 0) + n; return n; },
        sound: { playChestOpen() {}, playItemGet() {} }, particles: { spawnBurst() {} }, addPopup() {}, spawnDropAt: (id, n, x, z) => fell.push({ id, n, x, z })
    });
    return { g, fell, accs, eq, CHEST_ITEMS, dropMark };
}

test('敵の宝箱: お金とほかの中身が、箱のまわりの別々の場所に落ちる。開けた位置からは、すぐには拾えない', async () => {
    const { g, fell } = await looter();
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 200; i++) {
        fell.length = 0;
        g.openEnemyChest({ rank: 'black', x: 0, z: 0, floorY: 0 }, rnd);
        assert.equal(fell[0].id, 'gold_large'); assert.ok(fell[0].n >= 2000); assert.ok(fell.length >= 4, `中身 ${fell.length}`);
        for (const [k, a] of fell.entries()) {
            assert.ok(Math.hypot(a.x - g.player.x, a.z - g.player.z) > 0.9, '拾える距離の外');
            for (const b of fell.slice(k + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.8, '重ならない');
        }
    }
    assert.deepEqual([g.player.gold, g.player.owned, g.player.accessories, g.bag], [0, {}, [], {}], '拾うまで、持ち物には入らない');
    g.colliders = [{ minX: -9, maxX: 9, minZ: -9, maxZ: 9 }];
    assert.deepEqual(g.chestDropSpots({ x: 3, z: 4 }), [{ x: 3, z: 4 }], 'まわりが壁なら、箱の位置');
});

test('拾う: 武器・防具・アクセサリは持ち物に入り、持っていればお金になる。道具は個数が増える', async () => {
    const { g } = await looter();
    for (const id of ['long_sword', 'kite_shield', 'ruby']) {
        const gold = g.player.gold;
        g.takeDrop(id, 1); assert.equal(g.player.gold, gold);
        assert.match(g.takeDrop(id, 1), /持っているので \d+G/); assert.ok(g.player.gold > gold, id);
    }
    assert.deepEqual(Object.keys(g.player.owned), ['long_sword', 'kite_shield']); assert.deepEqual(g.player.accessories, ['ruby']);
    assert.equal(g.takeDrop('potion', 2), 'ポーション ×2'); assert.equal(g.bag.potion, 2);
    const gold = g.player.gold; assert.equal(g.takeDrop('gold_small', 30), '30G'); assert.equal(g.player.gold, gold + 30);
    g.addItem = () => 0; assert.match(g.takeDrop('key', 1), /持ちきれない/);
});

test('落ちる画像: 装備・道具・鍵のアイコンが、すべてある。素材は、これまでの画像のまま。ID は重ならない。S 以上のアクセサリは、金色と光の柱', async () => {
    const { g, accs, eq, CHEST_ITEMS, dropMark } = await looter();
    const gear = [...eq.weapons, ...eq.armors, ...eq.helms, ...eq.shields].map((x) => x.id).filter((id) => id !== 'fists'), ids = [...new Set([...gear, ...Object.keys(accs).filter((id) => !accs[id].cursed), 'key', ...Object.values(CHEST_ITEMS).flat()])];
    assert.ok(ids.length > 100);
    for (const id of ids) {
        assert.equal(g.dropImage(id), `/images/icons/${id}.png`, `${id}: 素材と ID が重なる`);
        assert.ok(fs.existsSync(new URL(`../public${g.dropImage(id)}`, import.meta.url)), `${id}: 画像`);
    }
    for (const id of ['gold_small', 'gold_large']) { assert.equal(g.dropImage(id), `/images/drop/${id}.png`); assert.ok(fs.existsSync(new URL(`../public/images/drop/${id}.png`, import.meta.url)), id); }
    assert.equal(g.dropImage('wolf_fang'), '/images/drop/wolf_fang.png');
    assert.equal(gear.some((id) => accs[id] || CHEST_ITEMS.rainbow.includes(id)), false);
    assert.deepEqual(dropMark('ruby', false, true), { color: 0xfbbf24, beam: true }); assert.equal(dropMark('citrine').beam, false);
});

test('報酬の装備の下限（minSell）: 売値がそれより安い武器・防具は選ばない。アクセサリは残り、省略すれば、今までどおり全部から選ぶ', async () => {
    const { g, accs } = await looter(), N = 2000, all = (min) => new Set(Array.from({ length: N }, (_, i) => g.pickChestGear('', () => i / N, min)));
    const sell = (id) => g.equipSellBase(id, g.defaultBuyWeight(id)), free = all(), rich = all(100);
    assert.ok([...free].some((id) => !accs[id] && sell(id) < 100));
    assert.ok([...rich].every((id) => accs[id] || sell(id) >= 100)); assert.ok([...rich].some((id) => accs[id])); assert.ok([...rich].some((id) => !accs[id]));
});
