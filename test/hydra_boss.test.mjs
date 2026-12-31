// キングヒドラの専用の攻撃（enemies.json の attacks）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('hydraboss-');
const { Monster } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8')), ID = 'king_hydra';
const tex = new Proxy({}, { get: () => ({}) }), DT = 1 / 60, A = (id) => defs[ID].attacks.find((a) => a.id === id);
const P = (x, z) => ({ x, z, radius: 0.4, floorY: 0 });

function boss({ only, hp = 1 } = {}) {
    const def = structuredClone({ ...defs[ID], id: ID });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id) || a.step);
    const m = new Monster(ID, 0, 0, tex, def), log = [], note = [];
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    m.speed = m.baseSpeed = 0; m.hp = m.maxHp * hp; m.clock = 0;
    m.bossAttackHook = (o, a) => { log.push(a.id); };
    m.bossNoteHook = (o, w) => note.push(w);
    const run = (p, sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, p, [], [], null, scene, 1); each?.(); } };
    return { m, log, note, scene, run };
}
function land(id, x, z) {
    const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods }), {
        player: { ...P(x, z), hp: 1000 }, colliders: [], hits: [], pools: [], breaths: 0, sound: {}, particles: { spawnBurst() {} }, shakeCamera() {}, addPopup() {}, isInsideWall: () => false,
        spawnBreath() { this.breaths++; }, dealSlam(o, mult, k, opt) { this.hits.push(opt); }, spawnBossPool(o, px, pz, r, pool) { this.pools.push(pool.kind); }
    });
    g.bossAttackLand({ active: true, x: 0, z: 0, profile: {} }, A(id), { x: 0, z: 0 }, { x: 0, z: 1 }, Math.hypot(x, z));
    return g;
}

test('専用の攻撃を全部使う。炎の弾・自動回復はなく、触れただけでは猛毒にならない', () => {
    const e = boss({ hp: 0.4 }), p = P(0, 4), used = new Set(), pr = e.m.profile;
    assert.ok(!pr.shoot && !pr.regen && pr.enrage); assert.deepEqual(pr.inflict, []); assert.equal(pr.aiType, 'walk_chase');
    e.run(p, 1200, () => { e.m.hp = e.m.maxHp * 0.4; used.add(e.m.bossAtk?.atk?.id).add(e.m.bossAtk?.combo?.a.id); e.m.x = e.m.z = 0; e.m.facing = e.m.clock % 30 < 8 && e.m.bossAtk?.state === 'idle' ? Math.PI : e.m.facing; p.z = e.m.clock % 24 < 12 ? 4 : 10; });
    for (const a of defs[ID].attacks) if (a.id !== 'tail') assert.ok(used.has(a.id), `${a.id} を使う`);
    for (const id of ['bite', 'snap', 'venombreath']) assert.equal(A(id).inflict.type, 'venom');
});

test('五つ首の炎: 5 本の炎に当たり、間と背後は安全。予告も 5 本で、片付くと残らない', () => {
    const at = (deg, d) => land('fiveflames', Math.sin(deg * Math.PI / 180) * d, Math.cos(deg * Math.PI / 180) * d);
    for (const deg of [-64, -32, 0, 32, 64]) assert.equal(at(deg, 8).hits.length, 1, `${deg} 度`);
    for (const deg of [-48, -16, 16, 48, 180]) assert.equal(at(deg, 8).hits.length, 0, `${deg} 度`);
    assert.equal(at(0, 8).breaths, 5); assert.equal(at(0, 8).hits[0].inflict.type, 'burn');
    const full = boss({ only: ['fiveflames'] }); full.run(P(0, 6), 6); assert.equal(full.log.length, 0, 'HP 半分までは使わない');
    const e = boss({ only: ['fiveflames'], hp: 0.4 }); e.run(P(0, 6), ATTACK_GAP + 1);
    const kids = e.m.slamMesh.children; assert.equal(kids.filter((o) => o.userData.ray).length, 4); assert.equal(kids.filter((o) => !o.userData.ray).length, 10, '5 つの口に、炎がたまる');
    assert.ok(kids.filter((o) => o.userData.ray).every((o) => o.scale.x === 1));
    e.run(P(0, 6), 1); assert.equal(e.m.slamMesh, null); assert.equal(e.scene.items.size, 0); assert.equal(e.m.bossAtk.state, 'rest'); assert.ok(e.m.bossAtk.timer > 2);
});

test('首の連撃は 3 回で、終わると 2 秒の隙。毒の息は毒の霧が残る', () => {
    const e = boss({ only: ['snaps'] }); e.run(P(0, 5), ATTACK_GAP + 2.3); assert.deepEqual(e.log, ['snaps', 'snap', 'snap', 'snap']); assert.equal(e.m.bossAtk.state, 'rest'); assert.ok(e.m.bossAtk.timer > 1.6);
    assert.deepEqual(land('venombreath', 0, 8).pools, ['poison']); assert.equal(land('venombreath', 0, -4).hits.length, 0);
});

test('首の再生: 殴る（4%）か、火の魔法 1 発で止まる。ほかの魔法と、始まる前の火では止まらない', () => {
    const hit = (m, element, n = 1) => m.takeDamage(n, { x: 0, z: -1, magic: true, element }, 0), p = P(0, 4), start = () => { const e = boss({ only: ['regrow'], hp: 0.4 }); return e; };
    const f = start(); hit(f.m, 'fire'); f.run(p, ATTACK_GAP + 1); assert.deepEqual(f.note, ['repair'], '前の火では止まらない');
    hit(f.m, 'ice'); f.run(p, 0.1); assert.deepEqual(f.note, ['repair']);
    hit(f.m, 'fire'); f.run(p, 0.1); assert.deepEqual(f.note, ['repair', 'repairBroken']); assert.ok(f.m.bossAtk.timer > 2.8); assert.equal(f.log.length, 0);
    const g = start(); g.run(p, ATTACK_GAP + 1); hit(g.m, null, g.m.maxHp * 0.05); g.run(p, 0.1); assert.deepEqual(g.note, ['repair', 'repairBroken']);
    const h = start(); h.run(p, ATTACK_GAP + 3.2); assert.deepEqual(h.log, ['regrow']);
});

test('気づいたあとは、部屋の中では見失わずに近づき、部屋の外（10 マスより遠く）へ逃げると、追うのをやめる', () => {
    const go = (d) => { const m = new Monster(ID, 0, 0, tex, { ...defs[ID], id: ID }); m.state = 'chase'; m.profile.attacks = null; for (let t = 0; t < 12; t += DT) m.update(DT, P(0, m.z + d), [], [], null, { add() {}, remove() {} }, 0.4); return m; };
    const near = go(30); assert.equal(near.state, 'chase'); assert.ok(near.z > 10); assert.equal(go(60).state, 'unaware');
});
