// 外のマップの端を越えたときの、敵の引き継ぎ（public/js/game/foeCarry.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { normalizeMap } from '../public/js/mapFormat.js';

const dir = copyGameModules('carry-');
const { wildMethods } = await import(path.join(dir, 'game/wildSpawn.js'));
const { foeCarryMethods } = await import(path.join(dir, 'game/foeCarry.js'));
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf-8'));
const D = read('wilds.json'), world = read('world.json'), enemies = read('enemies.json'), objects = read('objects.json');
const cache = {}, map = (id) => (cache[id] ??= normalizeMap(read(`maps/${id}.json`)));
const SIZE = 256;   // 64 マス × 4

function engine(id, x, z) {
    for (let r = 9; r <= 12; r++) for (let c = 6; c <= 10; c++) if (world.grid[r][c]) map(world.grid[r][c]);
    return { ...wildMethods, ...foeCarryMethods, wildDefs: D, world, mapCache: cache, currentMapId: id, currentMapData: map(id), mapData: map(id), objectDefinitions: objects, enemyDefinitions: enemies,
        currentTileSize: 4, heightStep: 1, monsters: [], projectiles: [], colliders: [], activeEnemyCards: [], player: { x, z }, scene: { added: [], add(o) { this.added.push(o); }, remove() {} },
        gameMinutes: () => 0, getFloorHeight: () => 0 };
}
const sprite = () => ({ position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } } });
const foe = (x, z, o = {}) => ({ type: 'slime', x, z, homeX: x, homeZ: z, hp: 7, active: true, state: 'chase', idleTarget: { x, z }, sprite: sprite(), ...o });
// game.js の loadMapBody と同じ順で、西の端を越える
function crossWest(g, to) {
    const x = g.player.x + SIZE, z = g.player.z;
    g.foeCarry = g.takeFoes({ edgeBlend: true, spawn: { x: x / 4 - 0.5, z: z / 4 - 0.5 } }, 4);
    g.monsters = []; g.projectiles = []; g.activeEnemyCards = []; g.wildReset();
    g.currentMapId = to; g.mapData = map(to); g.player.x = x; g.player.z = z; g.currentMapData = map(to);
    g.putFoes();
}

test('端を越えると、近くの敵・弾が、同じ間合いのまま付いてくる。遠い敵は消える', () => {
    const g = engine('w_10_08', -0.5, 100);
    g.wildSetup();
    const a = foe(3, 101), far = foe(200, 100), shot = { x: 2, z: 100, startX: 5, startZ: 100, active: true, mesh: sprite() };
    g.monsters.push(a, far); g.wild.groups.push({ mons: [a], type: 'slime', born: 0 }, { mons: [far], type: 'slime', born: 0 }); g.wild.t = 20;
    g.projectiles.push(shot); g.activeEnemyCards.push({ monster: a }, { monster: far });
    crossWest(g, 'w_10_07');
    assert.deepEqual(g.monsters, [a]);
    assert.ok(Math.abs(a.x - g.player.x - 3.5) < 1e-6 && a.z - g.player.z === 1);   // 間合いは変わらない
    assert.equal(a.homeX, 3 + SIZE); assert.equal(a.idleTarget, null); assert.equal(a.sprite.position.x, a.x);
    assert.equal(a.hp, 7); assert.equal(a.state, 'chase');
    assert.equal(g.projectiles[0], shot); assert.equal(shot.x, 2 + SIZE); assert.equal(shot.startX, 5 + SIZE);
    assert.deepEqual(g.activeEnemyCards.map((c) => c.monster), [a]);
    assert.equal(g.wild.groups.length, 1);   // 同時の数にも数える（越えるたびに増えない）
    assert.equal(g.wild.t - g.wild.groups[0].born, 20);
    a.x = g.player.x + (D.spawn.leave + 1) * 4;   // 引き継いだ敵も、離れれば消える
    g.updateWild(0.5);
    assert.equal(g.monsters.length, 0);
});

test('端の移動でない出入り（街・洞窟）では、引き継がない', () => {
    const g = engine('w_10_08', 10, 100);
    g.monsters.push(foe(12, 100));
    assert.equal(g.takeFoes({ spawn: { x: 1, z: 1 } }, 4), null);
    g.foeCarry = null; g.monsters = []; g.putFoes();
    assert.equal(g.monsters.length, 0);
});

test('端の外側では、隣のマップの高さ・壁に従い、端そのものは段差に関係なく越えられる。世界の外へは出ない', () => {
    const g = engine('w_10_08', 10, 100), west = map('w_10_07'), open = g.wildOpen(west);
    assert.equal(g.outerCell(10, 10), null);
    let shut = 0, free = 0;
    for (let r = 0; r < 64; r++) {
        const z = r * 4 + 2, o = g.outerCell(-2, z);
        assert.equal(o.open, open[r][63]); assert.equal(o.lv, parseInt(west.heights[r][63], 36));
        assert.equal(g.groundUnder(-2, z), o.lv);
        assert.equal(g.outerBlocked({ x: 1, z }, -1, z), !open[r][63]);   // 中 → 外
        assert.equal(g.outerBlocked({ x: -1, z }, 1, z), false);   // 外 → 中
        open[r][63] ? free++ : shut++;
    }
    assert.ok(free > 0, `${free}/${shut}`);
    assert.equal(g.outerBlocked({ x: 5, z: 5 }, 6, 5), undefined);
    const e = engine(world.grid.flat().find((id, i) => id && !world.grid.flat()[i - world.grid[0].length]), 10, 10);   // 北に隣がないマップ
    assert.equal(e.outerBlocked({ x: 1, z: 1 }, 1, -1), true);
});

test('端の外で倒した敵の落とし物は、今のマップの中に落ちる', () => {
    const g = engine('w_10_08', 1, 100);
    assert.deepEqual(g.insideMap({ x: -3, z: 100 }), { x: 1, z: 100 });
    assert.deepEqual(g.insideMap({ x: 50, z: 100 }), { x: 50, z: 100 });
});

test('山道に置いてある敵は、連れて出ても、戻ったときに二重に置かれない', () => {
    const g = engine('w_10_08', -0.5, 100), m = foe(3, 100, { foeKey: 'w_10_08:1' });
    g.monsters.push(m);
    crossWest(g, 'w_10_07');
    assert.equal(g.wild.groups.filter((x) => x.placed).length, 1);   // よそのマップでは、離れると消える
    g.foeCarry = g.takeFoes({ edgeBlend: true, spawn: { x: 0, z: 25 } }, 4);
    assert.equal(g.foeCarried('w_10_08', 1), true); assert.equal(g.foeCarried('w_10_08', 0), false);
    g.monsters = []; g.wildReset(); g.currentMapId = 'w_10_08'; g.currentMapData = g.mapData = map('w_10_08'); g.putFoes();
    assert.deepEqual(g.monsters, [m]); assert.equal(g.wild.groups.length, 0);
});
