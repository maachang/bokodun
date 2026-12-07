// 敵のドロップ（素材・お金。materials.json は草案・仮）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const J = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const mat = J('materials.json'), enemies = J('enemies.json');

test('全部の敵に、ドロップの定義がある。素材は、素材の定義と、売値がある', () => {
    for (const id of Object.keys(enemies)) assert.ok(mat.drops[id], `${id}: ドロップ`);
    for (const d of Object.values(mat.drops)) for (const k of [d.material, d.rare].filter(Boolean)) assert.ok(mat.materials[k]?.price > 0, k);
    assert.equal(mat.rate.length, 10);
});

async function engine(items = {}) {
    const { dropMethods } = await import(path.join(copyGameModules('drop-'), 'game', 'drops.js'));
    const stock = {};
    return { ...dropMethods, materialDefs: mat, enemyDefinitions: enemies, player: { gold: 0 }, items: buildItems(items, { weapons: [] }, { spells: {} }, mat), stock, addItem(id, n) { stock[id] = (stock[id] ?? 0) + n; }, spawnDrop(id, n) { stock[id] = (stock[id] ?? 0) + n; } };
}

test('通常の敵: 確率で素材 1 個。ボス: 必ず 2〜3 個＋極上 1 個。人間系: お金', async () => {
    const g = await engine();
    assert.deepEqual(g.rollEnemyDrop({ type: 'slime' }, () => 0.99), null, '外れ');
    assert.deepEqual(g.rollEnemyDrop({ type: 'slime' }, () => 0).materials, { slime_jelly: 1 });
    const b = g.rollEnemyDrop({ type: 'lich' }, () => 0.99);
    assert.deepEqual(b.materials, { lich_crystal: 3, lich_crystal_rare: 1 });
    const h = g.rollEnemyDrop({ type: 'thief' }, () => 0);
    assert.ok(h.gold > 0 && g.player.gold === h.gold);
    assert.equal(g.items.lich_crystal_rare.price, 1500 * 3, '極上素材は、ランクの売値の 3 倍（リッチは r8 = 1500G）');
    assert.equal(g.items.slime_jelly.kind, 'material');
});

test('落ちたドロップの目印と寿命: 極上は金色＋光の柱。3 分で消え、最後の 10 秒は点滅', async () => {
    const { dropMark, dropVisible, DROP_LIFE, DROP_BLINK } = await import(path.join(copyGameModules('drop-'), 'game', 'drops.js'));
    assert.equal(dropMark('lich_crystal').beam, false);
    assert.deepEqual(dropMark('lich_crystal_rare'), { color: 0xfbbf24, beam: true });
    assert.equal(DROP_LIFE, 180);
    assert.equal(dropVisible(0), true);
    assert.equal(dropVisible(DROP_LIFE - DROP_BLINK - 1), true);
    const flick = [0, 0.25, 0.5, 0.75].map((t) => dropVisible(DROP_LIFE - DROP_BLINK + 5 + t));
    assert.ok(flick.includes(true) && flick.includes(false), '点滅する');
    assert.equal(dropVisible(DROP_LIFE), null);
});

test('ドロップ画像: 素材（極上を含む）の画像が、すべて public/images/drop/ にある', () => {
    for (const id of Object.keys(mat.materials)) assert.ok(fs.existsSync(path.join(process.cwd(), 'public/images/drop', `${id}.png`)), id);
});

test('マップを替えても、落ちているドロップは消えない（そのマップに戻れば残っている）。経過時間も引き継ぐ', async () => {
    const { dropItemMethods } = await import(path.join(copyGameModules('drop-'), 'game', 'dropItems.js')).catch(() => ({}));
    assert.ok(dropItemMethods, 'dropItems.js を読み込めない');
    const removed = [];
    const g = { ...dropItemMethods, dropItems: [{ id: 'a', n: 2, x: 1, z: 2, age: 30 }], removeDrop(i) { removed.push(i); this.dropItems.splice(i, 1); }, spawnDropAt(id, n, x, z, age) { this.dropItems.push({ id, n, x, z, age }); } };
    g.stashDrops('m1');
    assert.equal(g.dropItems.length, 0);
    g.restoreDrops('m2'); assert.equal(g.dropItems.length, 0, '別のマップには出ない');
    g.restoreDrops('m1');
    assert.equal(g.dropItems.length, 1); assert.ok(g.dropItems[0].age >= 30 && g.dropItems[0].age < 31, '経過時間を引き継ぐ');
    g.stashDrops('m1');
    g.dropStore.m1[0].at -= 200 * 1000;   // 200 秒、離れていた
    g.restoreDrops('m1');
    assert.equal(g.dropItems.length, 0, '離れている間も進み、3 分たっていたら、消えている');
});
