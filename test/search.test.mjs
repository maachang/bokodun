// 索敵（ミニマップに敵・罠・宝箱を出す。public/js/game/search.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('search-'), mod = (f) => import(path.join(dir, 'game', f));
const { searchMethods, threatColor, isUnknownFoe } = await mod('search.js');
const { accessoryMethods } = await mod('accessory.js'), { characterMethods } = await mod('character.js'), { inventoryMethods } = await mod('inventory.js');
const D = (f) => JSON.parse(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf-8'));
const items = D('items.json'), magic = D('magic.json').spells, shops = D('shops.json');
const foe = (x, o = {}) => ({ type: 'slime', active: true, hp: 10, x, z: 0, state: 'unaware', stats: { level: 10 }, ...o });
function engine(o = {}) {
    const g = { ...accessoryMethods, ...characterMethods, ...inventoryMethods, ...searchMethods, items, currentTileSize: 4, monsters: [], chests: [], popups: [],
        player: { x: 0, z: 0, level: 10, abilities: { intel: 14 }, equip: {}, inventory: { search_powder: 2, search_bell: 1, search_crystal: 1 } },
        addPopup(m) { this.popups.push(m); }, updateEquipHud() {}, particles: { spawnBurst() {} }, sound: {}, ...o };
    g.setAccessoryDefs(D('equipment.json'));
    return g;
}

test('何も使っていなければ、円はない。道具を使うと、円の中の敵・罠・宝箱が出て、箱は見つけた箱になる', () => {
    const g = engine();
    assert.equal(g.activeSearch(), null);
    g.monsters = [foe(31), foe(33), foe(4, { active: false }), foe(4, { hp: 0 })];
    g.chests = [31, 33].map((x) => ({ x, z: 0, group: { visible: true } }));
    g.popSpikes = [{ x: 8, z: 0 }]; g.buzzsaws = [{ baseX: 12, baseZ: 0 }];
    g.terrainGrid = [{ minX: 14, maxX: 18, minZ: -2, maxZ: 2, isTrap: true }, { minX: 18, maxX: 22, minZ: -2, maxZ: 2, isBarrier: true }, { minX: 0, maxX: 4, minZ: 0, maxZ: 4, depth: 1 }];
    g.crumblingFloors = [{ x: 4, z: 4, state: 'intact' }, { x: 4, z: 8, state: 'fallen' }]; g.deepTraps = [{ x: 4, z: 0, state: 'spent' }, { x: 40, z: 0, state: 'ready' }];
    assert.equal(g.useItem('search_powder').ok, true);
    const s = g.activeSearch(), r = g.searchTargets(s);
    assert.deepEqual([s.radius, s.left, s.full], [8, 60, true]);
    assert.deepEqual(r.foes.map((f) => f.x), [31]);
    assert.deepEqual(r.traps, [{ x: 16, z: 0 }, { x: 20, z: 0 }, { x: 8, z: 0 }, { x: 12, z: 0 }, { x: 4, z: 4 }]);
    assert.deepEqual(g.chests.map((c) => !!c.found), [true, false]);
    g.player.buffs.search.t = 0;
    assert.equal(g.activeSearch(), null);
});

test('広い効果が続いている間は、狭いものを使えず、減らない', () => {
    const g = engine();
    assert.equal(g.useItem('search_crystal').ok, true);
    assert.equal(g.useItem('search_powder').ok, false);
    assert.equal(g.player.inventory.search_powder, 2);
    assert.ok(g.selfSpellUseless({ type: 'support', effect: magic.search.effect }), '魔法 12 マスも、水晶 16 マスより狭い');
});

test('魔法は、レベルと知力で広がる（最大 24）', () => {
    const g = engine(), spell = { ...items.search, effect: magic.search.effect };
    assert.equal(g.selfSpellUseless(spell), null);
    g.castSelfSpell(spell, 0);
    assert.deepEqual(g.player.buffs.search, { t: 60, radius: 12 });
    Object.assign(g.player, { level: 99, abilities: { intel: 50 } });
    assert.equal(g.searchRadius(spell.effect), 24);
});

test('アクセサリは、着けている間ずっと、位置だけ。魔法・道具より狭い', () => {
    const g = engine({ monsters: [foe(20), foe(28), foe(8, { type: 'ghost', stats: { level: 99 } })] });
    g.player.equip.accessory = 'iolite';
    g.chests = [{ x: 4, z: 0, group: { visible: true } }]; g.popSpikes = [{ x: 4, z: 0 }];
    const s = g.activeSearch(), r = g.searchTargets(s);
    assert.deepEqual([s.radius, s.full], [6, false]);
    assert.equal(r.foes.length, 2); assert.equal(new Set(r.foes.map((f) => f.color)).size, 1); assert.ok(r.foes.every((f) => !f.unknown));
    assert.deepEqual(r.traps, []); assert.ok(!g.chests[0].found);
    for (const id of ['search_powder', 'search_bell', 'search_crystal']) assert.ok(items[id].effect.radius > 6);
});

test('色は、レベルの差の 5 段階。隠れる敵は不明', () => {
    assert.equal(new Set([-15, -5, 0, 5, 15].map((d) => threatColor(50 + d, 50))).size, 5);
    assert.equal(threatColor(46, 50), threatColor(54, 50));
    assert.ok(isUnknownFoe(foe(0, { type: 'wraith', state: 'chase' })) && isUnknownFoe(foe(0, { cloaked: true })) && isUnknownFoe(foe(0, { stealth: 'high' })));
    assert.ok(!isUnknownFoe(foe(0, { stealth: 'high', state: 'chase' })) && !isUnknownFoe(foe(0)));
});

test('店: 粉と鈴は道具屋、サーチは魔法ギルド。水晶は売らない。値段は定義と同じ', () => {
    for (const k of ['item_shop', 'item_shop_f', 'item_shop_g']) for (const id of ['search_powder', 'search_bell']) assert.equal(shops[k].goods.find((g) => g.itemId === id)?.price, items[id].price);
    assert.equal(shops.magic_guild.goods.find((g) => g.spellId === 'search').price, magic.search.price);
    assert.ok(!Object.values(shops).some((s) => s.goods?.some?.((g) => g.itemId === 'search_crystal')));
});
