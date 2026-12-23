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
