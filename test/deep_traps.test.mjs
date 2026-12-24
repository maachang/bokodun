// 深いダンジョンの罠 7 種（public/js/game/deepTraps.js。docs/places-ledger-spec.md 10 章）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('deeptrap-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const F = await import(path.join(dir, 'game', 'floorGen.js'));
const { TRAPS, spotTiles } = await import(path.join(dir, 'game', 'deepTraps.js'));
const { deepFloorSpec } = await import(path.join(dir, 'game', 'deepDungeon.js'));
const defs = D('deepDungeons.json'), objects = D('objects.json');
const quiet = new Proxy({}, { get: () => () => {} });

function engine(o = {}) {
    const g = Object.create(GameEngine.prototype), log = [];
    Object.assign(g, { log, sound: quiet, particles: quiet, scene: { fog: { far: 100 } }, monsters: [], colliders: [], deepTraps: [], blown: null, currentTileSize: 4, mapData: {},
        player: { x: 0, z: 0, radius: 0.6, hp: 100, maxHp: 100, status: {}, jobs: { levels: {} }, knockback: { set() {}, copy() { return this; }, multiplyScalar() {} } },
        addPopup: (s) => log.push(s), isFloating: () => false, flashScreen() {}, flashDamageScreen() {}, shakeCamera() {},
        applyPlayerStatus: (k, v) => { g.player.status[k] = v; }, movePlayer: (x, z) => { g.player.x += x; g.player.z += z; } }, o);
    return g;
}
const add = (g, kind, o = {}) => { const t = { kind, x: 0, z: 0, half: 2, timer: 0, state: 'ready', found: false, mark: { visible: false }, ...o }; g.deepTraps.push(t); return t; };

test('型ごとの罠は、台帳の割り当てどおり。定義がある', () => {
    const has = (kind) => [...new Set([...F.KINDS[kind].lane.set, ...F.KINDS[kind].floor.set])].map((c) => objects[F.TILES[c]].trap ?? F.TILES[c]).sort();
    assert.deepEqual(has('maze'), ['pit', 'rock', 'warp']);
    assert.deepEqual(has('hall'), ['alarm', 'blow']);
    assert.deepEqual(has('dark'), ['gas', 'pit', 'spike_trap']);
    for (const k of Object.keys(TRAPS)) { assert.ok(has('trap').includes(k), k); assert.equal(objects[`deep_trap_${k}`].type, 'deep_trap'); }
    for (const c of 'OPNAJ') assert.ok(F.HARD.has(c), '踏む罠は、よけて通れる所だけに置く');
});

for (const kind of Object.keys(F.KINDS)) test(`落ちてくる所・転送先は、階段まで行ける何もない床: ${kind}`, () => {
    for (let i = 0; i < 20; i++) {
        const m = F.generateFloor(i * 53 + 3, { ...deepFloorSpec(defs, 'deep_final_12'), kind }), d = F.walkFrom(m.layout, m.spawn.x, m.spawn.z);
        assert.equal(m.pitTo, 'deep_final_13');
        assert.ok(m.warpSpots.length >= 2 && m.warpSpots.includes(m.fallSpot));
        for (const s of m.warpSpots) { assert.equal(m.layout[s.z][s.x], '0'); assert.ok(d.has(`${s.x},${s.z}`)); }
    }
});

test('踏む罠: 毒ガスと警報は 1 回だけ。麻痺トゲは少したつとまた作動する。浮遊中は作動しない', () => {
    const g = engine({ isFloating: () => true }), gas = add(g, 'gas');
    g.updateDeepTraps(0.1); assert.equal(gas.state, 'ready');
    g.isFloating = () => false; g.updateDeepTraps(0.1);
    assert.deepEqual(g.player.status.poison, { t: 10, dps: 3 }); assert.equal(gas.state, 'spent');
    const n = engine(); add(n, 'needle'); n.updateDeepTraps(0.1);
    assert.equal(n.player.status.paralysis.t, 3); n.player.status = {};
    n.updateDeepTraps(3); assert.deepEqual(n.player.status, {}); n.updateDeepTraps(4); n.updateDeepTraps(0.1); assert.ok(n.player.status.paralysis);
    const foe = (x, o) => ({ active: true, x, z: 0, hp: 9, state: 'unaware', ...o });
    const a = engine({ monsters: [foe(47), foe(49), foe(5, { isBoss: true })] }); add(a, 'alarm'); a.updateDeepTraps(0.1);
    assert.deepEqual(a.monsters.map((m) => m.state), ['chase', 'unaware', 'unaware'], '半径 12 マス。ボスは除く');
});

test('落とし穴: 落ちきると、ダメージを受けて 1 階下へ。倒れたら、下へは行かない', () => {
    const went = [], g = engine({ mapData: { pitTo: 'deep_final_04' }, enterMap: (id, l) => went.push([id, l]) });
    g.player.lastSafePos = { x: 0, z: 0 }; add(g, 'pit'); g.updateDeepTraps(0.1);
    assert.equal(g.player.isFalling, true); g.finishPlayerFall();
    assert.equal(g.player.hp, 65); assert.deepEqual(went, [['deep_final_04', { params: { fell: true } }]]);
    let died = 0; const k = engine({ mapData: { pitTo: 'x' }, enterMap: () => went.push('NG'), playerDie: () => { died++; } });
    k.player.hp = 5; k.player.lastSafePos = { x: 0, z: 0 }; add(k, 'pit'); k.updateDeepTraps(0.1); k.finishPlayerFall();
    assert.equal(died, 1); assert.equal(went.length, 1);
});

test('転送: 離れた場所へ。吹き飛ばし: 4 マス飛ぶ。1 周期に 1 回', () => {
    const g = engine({ mapData: { warpSpots: [{ x: 1, z: 1 }, { x: 20, z: 3 }] } }); add(g, 'warp'); g.updateDeepTraps(0.1);
    assert.deepEqual([g.player.x, g.player.z], [82, 14]);
    const b = engine(); let hurt = 0; b.playerTakeDamage = (n) => { hurt++; assert.ok(n >= 1 && n <= 6); };
    b.player.x = 1; const t = add(b, 'blow', { timer: 4.6 });
    b.updateDeepTraps(0.02); assert.equal(hurt, 0); 
    for (let i = 0; i < 60; i++) b.updateDeepTraps(0.02);
    assert.equal(hurt, 1); assert.ok(Math.abs(b.player.x - 17) < 0.01, `${b.player.x}`); assert.equal(b.blown, null); assert.equal(t.hit, false);
});

test('落石: 近づくと 8 秒ふさぐ。下に人や敵がいる間は落ちない。1 回だけ', () => {
    const g = engine(), t = add(g, 'rock', { collider: { disabled: true }, mesh: { visible: false, position: { y: 9 } }, restY: 3, topY: 9 });
    g.updateDeepTraps(0.1); assert.equal(t.state, 'ready', '真下');
    g.player.x = 4; g.monsters = [{ x: 1, z: 0, hp: 5, radius: 0.5 }]; g.updateDeepTraps(0.1); assert.equal(t.state, 'ready', '敵が下にいる');
    g.monsters = []; g.updateDeepTraps(0.1); assert.equal(t.collider.disabled, false);
    for (let i = 0; i < 79; i++) g.updateDeepTraps(0.1);
    assert.equal(t.collider.disabled, false); g.updateDeepTraps(0.2);
    assert.equal(t.collider.disabled, true); g.updateDeepTraps(0.1); assert.equal(t.state, 'spent');
});

test('スカウトの見破り: 近づくと見える。レベルで遠くなり、暗いと明かりの範囲まで。スカウトでなければ見えない', () => {
    assert.deepEqual([0, 1, 30, 99].map(spotTiles), [0, 3, 6, 12]);
    const g = engine(), t = add(g, 'pit', { x: 20 });
    g.updateDeepTraps(0.1); assert.equal(t.found, false);
    g.player.jobs.levels.scout = 30; g.scene.fog.far = 14; g.updateDeepTraps(0.1); assert.equal(t.found, false, '暗い');
    g.scene.fog.far = 36; g.updateDeepTraps(0.1); assert.equal(t.mark.visible, true);
});
