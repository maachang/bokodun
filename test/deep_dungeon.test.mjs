// 入るたびに作り直す階（public/js/game/floorGen.js・deepDungeon.js。docs/places-ledger-spec.md 8 章）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('deep-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const F = await import(path.join(dir, 'game', 'floorGen.js'));
const { deepFloorSpec, isDeepMap } = await import(path.join(dir, 'game', 'deepDungeon.js'));
const defs = D('deepDungeons.json'), objects = D('objects.json'), enemies = D('enemies.json');
const KIND = Object.keys(F.KINDS), N = 60;
const floors = KIND.flatMap((kind) => Array.from({ length: N }, (_, i) => F.generateFloor(i * 7919 + 1, { ...deepFloorSpec(defs, 'deep_final_03'), kind })));
const count = (m, set) => [...m.layout.join('')].filter((c) => set.includes(c)).length;

test('どの型も、必ず通れる: よけられない罠を踏まずに、入口から階段と全部の宝箱へ行ける', () => {
    for (const m of floors) {
        assert.deepEqual(F.checkFloor(m), [], `${m.generated.kind} ${m.generated.seed}`);
        const goal = m.spawnFrom.deep_final_04, d = F.walkFrom(m.layout, m.spawn.x, m.spawn.z);
        assert.ok(d.get(`${goal.x},${goal.z}`) >= 12, '入口と階段は離れている');
        assert.ok(m.generated.tries <= 20, `作り直しが多すぎない: ${m.generated.tries}`);
    }
});

test('点検は、通れない階を見つける', () => {
    const m = structuredClone(floors[0]), key = Object.keys(m.links).find((k) => m.links[k].nextMap === 'deep_final_04'), [x, y] = key.split(',').map(Number);
    const set = (a, b, c) => { m.layout[b] = m.layout[b].slice(0, a) + c + m.layout[b].slice(a + 1); };
    for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) if (m.layout[y + dy][x + dx] !== '1') set(x + dx, y + dy, '^');
    assert.ok(F.checkFloor(m).some((s) => s.includes('階段')));
});

test('型ごとの特徴: 罠の回廊は罠が多く、広間は広く、暗闇は暗い。迷路は通路ばかり', () => {
    const avg = (kind, fn) => floors.filter((m) => m.generated.kind === kind).reduce((s, m) => s + fn(m), 0) / N;
    const traps = (m) => count(m, '^%!|+=*'), open = (m) => m.layout.join('').replaceAll('1', '').length;
    assert.ok(avg('trap', traps) > avg('maze', traps) * 2 && avg('trap', traps) > 30, `罠 ${avg('trap', traps)}`);
    assert.ok(avg('hall', open) > avg('trap', open) * 1.8, '広間がいちばん広い');
    for (const m of floors) assert.equal(!!m.environment.darkness, m.generated.kind === 'dark');
});

test('物・敵・罠は、定義にあるものだけ。敵は入口の近くにいない。大きい敵は、狭い通路にいない', () => {
    const band = defs.final.bands[0];
    for (const id of [...band.wide, ...band.slim, ...band.dark, ...band.turret]) assert.ok(enemies[id], id);
    for (const t of Object.values(F.TILES)) assert.ok(objects[t], t);
    for (const m of floors) {
        let foes = 0;
        m.layout.forEach((row, y) => [...row].forEach((c, x) => {
            assert.ok(c === '0' || m.legend[c] || m.enemies[c], `知らない文字 ${c}`);
            if (!m.enemies[c]) return;
            foes++;
            assert.ok(!m.legend[c], '敵と物の文字が重ならない');
            assert.ok(Math.max(Math.abs(x - m.spawn.x), Math.abs(y - m.spawn.z)) >= 5, '入口の近く');
            if (band.wide.includes(m.enemies[c])) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) assert.notEqual(m.layout[y + a][x + b], '1', `${m.enemies[c]} が壁ぎわ`);
        }));
        m.layout.forEach((row, y) => [...row].forEach((c, x) => {
            if (c === '*') assert.ok([[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dy]) => m.layout[y + dy][x + dx] === '1'), '矢の罠は、壁の横');
        }));
        assert.ok(foes >= 6 && foes <= 18, `${m.generated.kind} 敵 ${foes}`);
        assert.ok(count(m, 'SG') >= 1 && count(m, 'SG') <= 3, '宝箱 1〜3 個');
        assert.ok(objects[m.legend.S].rank === 'silver' && objects[m.legend.G].rank === 'gold');
    }
});

test('同じ種なら同じ階、違う種なら違う階。型の割合は、台帳のとおり', () => {
    const o = deepFloorSpec(defs, 'deep_final_02');
    assert.deepEqual(F.generateFloor(42, o), F.generateFloor(42, o));
    assert.notDeepEqual(F.generateFloor(42, o).layout, F.generateFloor(43, o).layout);
    assert.deepEqual(defs.final.kinds, { maze: 30, trap: 30, hall: 20, dark: 20 });
    const r = F.seeded(5), n = {};
    for (let i = 0; i < 4000; i++) { const k = F.pickWeight(r, defs.final.kinds); n[k] = (n[k] ?? 0) + 1; }
    for (const [k, w] of Object.entries(defs.final.kinds)) assert.ok(Math.abs(n[k] / 40 - w) < 4, `${k} ${n[k] / 40}`);
});

test('階のつながり: 1 階は外への扉、途中は上り下り、作ってあるいちばん奥は封じられた扉。ない階は作れない', () => {
    const at = (n) => F.generateFloor(9, deepFloorSpec(defs, `deep_final_0${n}`)), next = (m) => Object.values(m.links).map((l) => l.nextMap);
    assert.deepEqual(next(at(1)), ['deep_final_02']);
    assert.equal(count(at(1), 'X'), 1);
    assert.deepEqual(next(at(5)).sort(), ['deep_final_04', 'deep_final_06']);
    assert.deepEqual(next(at(9)), ['deep_final_08']);
    assert.equal(count(at(9), 'Z'), 1);
    for (const id of ['deep_final_00', 'deep_final_10', 'deep_nothing_01', 'cave']) assert.equal(deepFloorSpec(defs, id), null, id);
    assert.ok(isDeepMap('deep_final_01') && !isDeepMap('cave') && !isDeepMap(undefined));
});

test('ゲームへのつなぎ: 入るたびに作り直して覚えない。落ちた物も、前の形のまま残らない。宝箱は箱のランクの中身', async () => {
    const g = Object.create(GameEngine.prototype);
    Object.assign(g, { objectDefinitions: {}, world: {}, mapCache: {}, deepDefs: defs, dropItems: [], chests: [{ enemyDrop: true, rank: 'gold', x: 1, z: 1, age: 0 }] });
    const a = (await g.loadMapData({}, 'deep_final_02')).mapData, b = (await g.loadMapData({}, 'deep_final_02')).mapData;
    assert.notDeepEqual(a.layout, b.layout);
    assert.deepEqual(Object.keys(g.mapCache), []);
    assert.equal((await g.loadMapData({ params: { kind: 'dark' } }, 'deep_final_01')).mapData.generated.kind, 'dark');
    g.stashEnemyChests('deep_final_02'); assert.equal(g.chestStore, undefined);
    g.stashEnemyChests('cave'); assert.equal(g.chestStore.cave.length, 1);
    let opened = 0;
    Object.assign(g, { sound: { playChestOpen() {} }, openEnemyChest: () => { opened++; } });
    g.openChest({ rankLoot: true, rank: 'gold', isOpen: false });
    assert.equal(opened, 1);
});
