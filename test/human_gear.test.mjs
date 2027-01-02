// 人間系の敵の装備ドロップ（public/js/game/drops.js の rollHumanGear・combat.json の humanGear）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(`public/data/${f}`, 'utf-8'));
const combat = read('combat.json'), equipment = read('equipment.json'), enemies = read('enemies.json'), materials = read('materials.json');
const dir = copyGameModules('human-gear-');
const { dropMethods } = await import(`${dir}/game/drops.js`);
const { gearMethods } = await import(`${dir}/game/gear.js`);
const { sellMethods } = await import(`${dir}/game/sell.js`);

const enemyList = Object.values(enemies.enemies ?? enemies);
const defs = Object.fromEntries(enemyList.map((e) => [e.id, e]));
function game() {
    const items = Object.fromEntries(equipment.weapons.map((w) => [w.id, { ...w, kind: 'weapon', weightRange: w.weight }]));
    const g = {
        items, enemyDefinitions: defs, rules: { combat }, player: { gold: 0, owned: {} },
        gearDefs: Object.fromEntries([['armor', 'armors'], ['helm', 'helms'], ['shield', 'shields']].map(([k, key]) => [k, Object.fromEntries(equipment[key].map((x) => [x.id, x]))])),
        equipDefOf: gearMethods.equipDefOf, equipPrice: gearMethods.equipPrice, isOwned: gearMethods.isOwned, equipSellBase: sellMethods.equipSellBase,
        defaultBuyWeight(id) { return this.equipDefOf(id).range[0]; }
    };
    return Object.assign(g, dropMethods);
}

test('お金を落とす敵（人間系）の、どのランクにも、落とす装備がある', () => {
    const g = game();
    const ranks = new Set(Object.entries(materials.drops).filter(([, d]) => d.gold).map(([id]) => defs[id].rank));
    assert.ok(ranks.size > 0);
    for (const r of ranks) assert.ok(g.humanGearPool(r).length > 0);
});

test('確率に当たると、装備が 1 つ地面に落ちる（まだ持ち物には入らない）。外れ・手下は、何も落とさない', () => {
    const fell = [], g = Object.assign(game(), { spawnDrop: (...a) => fell.push(a) }), m = { type: 'bandit_grunt' };
    assert.equal(g.rollHumanGear(m, () => 0.5), null);
    assert.equal(g.rollHumanGear({ ...m, noChest: true }, () => 0), null);
    assert.equal(fell.length, 0);
    const id = g.rollHumanGear(m, () => 0);
    assert.deepEqual(fell, [[id, 1, m]]);
    assert.deepEqual(g.player.owned, {});
});

test('人間系のお金・鍵も、地面に落ちる（拾うまで、所持金は増えない）', () => {
    const fell = [], g = Object.assign(game(), { materialDefs: materials, spawnDrop: (id, n) => fell.push([id, n]), addPopup() {} });
    const got = g.rollEnemyDrop({ type: 'bandit_grunt' }, () => 0);
    assert.deepEqual(fell, [['gold_small', got.gold], [got.gear, 1], ['key', 1]]);
    assert.equal(g.player.gold, 0);
});
