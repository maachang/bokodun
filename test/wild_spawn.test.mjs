// 外のマップに湧く敵（public/js/game/wildSpawn.js・public/data/wilds.json）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { normalizeMap } from '../public/js/mapFormat.js';

const { wildMethods, wildCell, wildBand, wildHabitat, wildPool } = await import(path.join(copyGameModules('wild-'), 'game/wildSpawn.js'));
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url), 'utf-8'));
const D = read('wilds.json'), world = read('world.json'), enemies = read('enemies.json'), objects = read('objects.json');
const ids = world.grid.flat().filter(Boolean), cache = {};
const map = (id) => (cache[id] ??= normalizeMap(read(`maps/${id}.json`)));
const seeded = (s) => () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;

function engine(id, x, z) {
    const m = map(id), hm = m.heights.map((r) => Array.from(r, (c) => parseInt(c, 36) || 0));
    for (const row of world.grid) for (const n of row) if (n && Math.hypot(wildCell(world, n).row - wildCell(world, id).row, wildCell(world, n).col - wildCell(world, id).col) < 1.5) map(n);
    const g = { ...wildMethods, wildDefs: D, world, mapCache: cache, currentMapId: id, currentMapData: m, objectDefinitions: objects, enemyDefinitions: enemies, currentTileSize: 4, monsters: [], now: 0,
        player: { x: (x ?? m.spawn.x) * 4 + 2, z: (z ?? m.spawn.z) * 4 + 2 }, scene: { remove() {} }, gameMinutes() { return this.now; },
        heightLevelAtTile: (r, c) => hm[r]?.[c] ?? 0,
        placeEnemy(type, r, c) { const o = { type, x: c * 4 + 2, z: r * 4 + 2, active: true, hp: 100, maxHp: 100, profile: {} }; this.monsters.push(o); return o; } };
    return g;
}
const run = (g, sec) => { for (let i = 0; i < sec * 2; i++) { g.now += 0.5; g.updateWild(0.5); } };

test('表: 敵はすべて定義にあり、ボス・衛兵はいない。竜・悪魔は、ワイバーン以外、奥地のランクだけ', () => {
    const deep = Math.min(...D.bands.filter((b) => b.deep).flatMap((b) => b.ranks));
    for (const [k, list] of Object.entries(D.pools)) for (const t of list) {
        const e = enemies[t];
        assert.ok(e && !e.boss && !/^guard/.test(t), `${k}: ${t}`);
        if (['dragon', 'demon'].includes(e.family) && t !== 'wyvern') assert.ok(e.rank >= deep, `${k}: ${t}`);
    }
    for (const k of Object.keys(D.pools)) for (const b of D.bands) for (const o of [{}, { lowest: true }, { half: true }]) assert.ok(wildPool(D, enemies, k, b.ranks, o).length, `${k} ${b.ranks}`);
});

test('強さの帯: 始まりの平地は G〜F ランク。遠いほど強い', () => {
    const band = (id) => wildBand(D, wildCell(world, id), wildHabitat(D, map(id).name));
    assert.deepEqual(band('w_10_08').ranks, [1, 2]); assert.deepEqual(band('w_09_08').ranks, [1, 2]);
    assert.deepEqual(band('w_02_13').ranks, [5, 7]);   // A の国
    assert.equal(band('w_01_14').deep, true);
});

test('全部の外のマップ: 湧く場所は、歩いて来られて、近すぎず、門の近くでなく、強さは帯の上限まで', () => {
    let some = 0;
    for (const id of ids) {
        const g = engine(id);
        if (g.wildSetup().off) { assert.ok(map(id).foes?.length, id); continue; }
        const rnd = seeded(7);
        let n = 0;
        for (let i = 0; i < 12; i++) if (g.spawnWildGroup(rnd)) n++;
        if (n) some++;
        for (const m of g.monsters) {
            const c = Math.floor(m.x / 4), r = Math.floor(m.z / 4);
            assert.ok(g.wild.open[r][c], `${id}: 通れないマス`);
            assert.ok(Math.hypot(m.x - g.player.x, m.z - g.player.z) >= (D.spawn.near - 1.5) * 4, `${id}: 近すぎる`);
            assert.ok(enemies[m.type].rank <= g.wild.band.ranks[1], `${id}: ${m.type}`);
        }
        for (const gr of g.wild.groups) assert.ok(!g.wild.gates.some((q) => Math.hypot(q.x - (gr.mons[0].x / 4 - 0.5), q.z - (gr.mons[0].z / 4 - 0.5)) <= q.r), `${id}: 門の近く`);
    }
    assert.ok(some >= 165, `湧くマップ ${some}`);
});

test('同時の数は上限まで。離れると消え、倒した扱いにならない。すぐ倒し続けると、次が遅くなり、時間で戻る', () => {
    const g = engine('w_09_08');
    run(g, 60);
    const cap = D.caps[g.wildPlace(Math.floor(g.player.x / 4), Math.floor(g.player.z / 4)).kind];
    assert.equal(g.wild.groups.length, cap);
    const kill = () => { for (const m of g.monsters) m.active = false; g.wild.groups.forEach((q) => { q.born = g.wild.t; }); run(g, 0.5); g.monsters.length = 0; };
    kill();
    const first = g.wild.next - g.wild.t; assert.ok(first >= D.respawn.base);
    assert.equal(g.wild.groups.length, 0);
    run(g, 200); kill();
    assert.ok(g.wildDelay('w_09_08') > 1);
    g.now += 1000; assert.ok(g.wildDelay('w_09_08') < 1.01);
    run(g, 200); assert.ok(g.monsters.length > 0);
    const before = g.wildDelay('w_09_08');
    g.wild.next = 1e9; g.player.x += 4000; run(g, 0.5);
    assert.equal(g.monsters.length, 0); assert.equal(g.wild.groups.length, 0); assert.ok(g.wildDelay('w_09_08') <= before);
});

test('街道の上は、群れを作らず、その帯のいちばん弱い敵だけ。山道・街の中では湧かない', () => {
    assert.ok(Object.values(D.caps).every((n) => n >= D.caps.road));
    assert.deepEqual([...new Set(wildPool(D, enemies, 'road', [3, 5], { lowest: true }).map((x) => enemies[x.type].rank))], [3]);
    assert.equal(engine('w_02_10').wildSetup().off, true);
    const t = engine('w_10_08'); t.currentMapId = 'town_d'; assert.equal(t.wildSetup().off, true);
});

test('強さ: 同じレベルまでは、そのまま。格上には、与えるダメージが減り、受けるダメージが増える。ダンジョンの敵・ボスは、変えない', () => {
    const g = engine('w_10_08'), said = [];
    g.rules = { jobs: read('jobs.json').jobs }; g.addPopup = (t) => said.push(t);
    g.player.level = 1; g.player.jobs = { levels: { fighter: 1 } };
    const foe = (type) => g.applyWildPower({ type, hp: 100, maxHp: 100 });
    assert.equal(foe('giant_rat').maxHp, 58); assert.equal(foe('ogre').maxHp, 100);
    assert.equal(foe('giant_rat').atkScale, 0.7); assert.equal(foe('horn_rabbit').atkScale, 0.7); assert.equal(foe('ogre').atkScale, undefined, 'E ランク以上の攻撃は、そのまま');
    assert.ok(Math.abs(g.applyWildPower({ type: 'giant_rat', hp: 100, maxHp: 100, atkScale: 1.2 }).atkScale - 0.84) < 1e-9, '強い個体の倍率に重ねる');
    assert.equal(g.wildDealt(foe('giant_rat'), 10), 10); assert.equal(g.wildThreat(foe('giant_rat')), 1);
    const e = foe('hobgoblin_male');   // Lv10
    assert.equal(g.wildDealt(e, 20), 11); assert.ok(Math.abs(g.wildThreat(e) - 1.9) < 1e-9);
    g.wildDealt(e, 20); assert.equal(said.length, 1, '格上の案内は、その敵で 1 度だけ');
    assert.equal(g.wildDealt(e, 0), 0, '外れは 0 のまま'); assert.equal(g.wildDealt(foe('ogre'), 1), 1);
    assert.equal(g.wildThreat(foe('ogre')), D.power.taken.max);
    assert.equal(g.wildDealt({ type: 'ogre' }, 20), 20); assert.equal(g.wildThreat({ type: 'ogre' }), 1);
    g.player.jobs.levels = { fighter: 40, knight: 1, sage: 99 };   // 転職した直後は、いちばん育てた戦闘職で比べる
    assert.equal(g.wildGap(foe('ogre')), 0); assert.equal(g.wildGap(foe('ogre_general')), 10);
});

test('夜: 顔ぶれが替わり、強く・多くなる。始まりの帯と街道の上は、強く・多くしない。経験値と素材は 1.5 倍', () => {
    const N = D.night; assert.deepEqual([N.exp, N.drop], [1.5, 1.5]);
    for (const t of N.pool) assert.ok(enemies[t] && !enemies[t].boss, t);
    for (const b of D.bands) for (const x of wildPool(D, enemies, 'night', b.ranks)) assert.ok(enemies[x.type].rank <= b.ranks[1], x.type);
    for (const b of D.bands.slice(0, 2)) assert.ok(!wildPool(D, enemies, 'night', b.ranks).some((x) => enemies[x.type].weaponImmunity), '弱い地域に、武器の効かない敵は出ない');
    const only = (id, phase) => {   // 昼の顔ぶれにいない敵の割合と、強さ
        const g = engine(id), rnd = seeded(5); g.clockPhase = () => phase; g.wildSetup();
        let dark = 0, n = 0; const day = new Set(Object.values(D.pools).flat()), foes = [];
        for (let i = 0; i < 200; i++) { const q = g.spawnWildGroup(rnd); if (!q) continue; n++; foes.push(...q.mons); if (!day.has(q.type)) dark++; }
        return { g, dark, n, foes };
    };
    const plain = ids.find((id) => wildBand(D, wildCell(world, id), wildHabitat(D, map(id).name)) === D.bands[2] && !map(id).foes?.length);
    const d = only(plain, 'day'), k = only(plain, 'night'), start = only('w_10_08', 'night');
    assert.equal(d.dark, 0); assert.ok(d.foes.every((m) => !m.dropScale && !m.atkScale), '昼は、そのまま');
    assert.ok(k.dark > 0 && k.foes.every((m) => m.dropScale === N.drop)); assert.ok(k.foes.some((m) => m.atkScale === N.atk));
    assert.ok(start.foes.every((m) => !(m.atkScale >= N.atk)), '始まりの帯は、強くしない');
    assert.equal(k.g.wildNightHard('road'), false); assert.equal(k.g.wildNightHard('plains'), true); assert.equal(start.g.wildNightHard('plains'), false);
});

test('夜の知らせ: 夜になったとき・明けたときに、1 回ずつ', () => {
    const g = engine('w_10_08'), say = []; let ph = 'day'; g.clockPhase = () => ph; g.addPopup = (t) => say.push(t);
    run(g, 2); assert.equal(say.length, 0);
    ph = 'night'; run(g, 3); ph = 'dawn'; run(g, 3);
    assert.deepEqual(say, ['夜になった。魔物が活発になる', '夜が明けた']);
});
