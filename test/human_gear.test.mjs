// 人間系の敵の装備ドロップ（public/js/game/drops.js の rollHumanGear・combat.json の humanGear）
import { test, expect } from 'bun:test';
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
    expect(ranks.size).toBeGreaterThan(0);
    for (const r of ranks) expect(g.humanGearPool(r).length).toBeGreaterThan(0);
});

test('確率に当たると装備が手に入り、持っていればお金になる。外れれば何もない', () => {
    const g = game(), m = { type: 'bandit_grunt' };
    expect(g.rollHumanGear(m, () => 0.5)).toBeNull();
    const { id } = g.rollHumanGear(m, () => 0);
    expect(g.player.owned[id]).toBeDefined();
    expect(g.rollHumanGear(m, () => 0).id).toBe(id);
    expect(g.player.gold).toBeGreaterThanOrEqual(0);
    expect(Object.keys(g.player.owned)).toHaveLength(1);
    expect(g.rollHumanGear({ ...m, noChest: true }, () => 0)).toBeNull();
});
