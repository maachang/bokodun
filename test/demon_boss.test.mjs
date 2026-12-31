// アーチデビル・デーモンロードの専用の攻撃（enemies.json の attacks）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('demonboss-');
const { Monster } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const { bossPoolMethods } = await import(path.join(dir, 'game/bossPools.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8'));
const tex = new Proxy({}, { get: () => ({}) }), DT = 1 / 60, DEVIL = 'arch_devil', LORD = 'demon_lord';
const A = (id, atk) => defs[id].attacks.find((a) => a.id === atk);
const P = (x, z) => ({ x, z, radius: 0.4, floorY: 0 });

function boss(id, { only, hp = 1, hit } = {}) {
    const def = structuredClone({ ...defs[id], id });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id) || a.step);
    const m = new Monster(id, 0, 0, tex, def), log = [], note = [], shots = [], pulls = [];
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    m.speed = m.baseSpeed = 0; m.hp = m.maxHp * hp; m.clock = 0;
    m.bossAttackHook = (o, a) => { log.push({ id: a.id, t: m.clock }); return hit; };
    m.bossNoteHook = (o, w) => note.push(w);
    m.bossPullHook = (o, a, dt) => pulls.push(a.pull * dt);
    m.minionCountHook = () => 0;
    const run = (p, sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, p, [], shots, null, scene, 1); each?.(); } };
    return { m, log, note, scene, pulls, run };
}
function game(x, z, over = {}) {
    const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods, ...bossPoolMethods }), {
        player: { ...P(x, z), hp: 1000 }, projectiles: [], colliders: [], hits: [], pools: [], scene: { add() {}, remove() {} }, sound: {}, particles: { spawnBurst() {} }, monsterAttackValue: () => 30,
        shakeCamera() {}, isFloating: () => false, isInsideWall: () => false, addPopup() {}, movePlayer(dx, dz) { this.player.x += dx; this.player.z += dz; },
        dealSlam(o, mult, k, opt) { this.hits.push(opt.label); this.player.hp -= 30 * mult; }, spawnBossPool(o, px, pz, r, pool) { this.pools.push(pool.kind ?? 'swamp'); }, ...over
    });
    return g;
}
const owner = () => ({ active: true, hp: 100, maxHp: 1000, x: 0, z: 0, floorY: 0, baseScaleY: 4, profile: { lifesteal: 0.35 } });
const land = (id, atk, x, z, pos = { x: 0, z: 0 }) => { const g = game(x, z), o = owner(); g.result = g.bossAttackLand(o, A(id, atk), pos, { x: 0, z: 1 }, Math.hypot(x, z)); g.owner = o; return g; };

test('汎用の「足元を叩く」と召喚は使わず、専用の攻撃を全部使う。復活はしない', () => {
    for (const id of [DEVIL, LORD]) {
        const e = boss(id, { hp: 0.4 }), p = P(0, 4), used = new Set();
        assert.ok(!e.m.profile.slam && !e.m.profile.summon && !e.m.profile.revive); assert.ok(e.m.profile.lifesteal > 0);
        e.run(p, 900, () => { e.m.hp = e.m.maxHp * 0.4; used.add(e.m.bossAtk?.atk?.id).add(e.m.bossAtk?.combo?.a.id); e.m.x = e.m.z = 0; p.z = e.m.clock % 24 < 12 ? 4 : 10; });
        for (const a of defs[id].attacks) assert.ok(used.has(a.id), `${id}: ${a.id} を使う`);
    }
});

test('三叉槍の突き: 横へよけると、槍が床に刺さり、1.8 秒の隙。槍投げは戻ってくる', () => {
    assert.equal(land(DEVIL, 'thrust', 0, 8).result, true); assert.equal(land(DEVIL, 'thrust', 3, 6).result, false);
    const e = boss(DEVIL, { only: ['thrust'], hit: false }); e.run(P(0, 5), ATTACK_GAP + 1.1);
    assert.deepEqual(e.note, ['stuck']); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.4); assert.ok(e.m.bossAtk.timer > 1.4);
    const g = land(DEVIL, 'throw', 0, 12); assert.equal(g.projectiles.length, 1); assert.equal(g.projectiles[0].shape, 'trident'); assert.equal(g.projectiles[0].boomerang, 18);
});

test('業火は燃える床が 3 つ、奈落の炎は黒い沼が 4 つ残る', () => {
    const more = (n) => ({ x: 0, z: 6, more: Array.from({ length: n }, (_, i) => ({ x: 7 + i * 7, z: 6 })) });
    assert.deepEqual(land(DEVIL, 'hellfire', 0, 6, more(2)).pools, ['fire', 'fire', 'fire']); assert.equal(land(LORD, 'abyss', 0, 6, more(3)).pools.length, 4);
});

test('奈落の引力: 2 秒の間だけ引き寄せる。外へ逃げると、1.5 秒の隙', () => {
    const e = boss(LORD, { only: ['pull'], hit: false }), p = P(0, 6); e.run(p, ATTACK_GAP + 2.2);
    assert.ok(Math.abs(e.pulls.reduce((a, b) => a + b, 0) - 5) < 0.15, '2 秒で、引く力は 5（1.25 マス）'); assert.deepEqual(e.note, ['pull', 'stuck']); assert.equal(e.m.damageTakenScale, 1.4); assert.ok(e.m.bossAtk.timer > 1.1);
    assert.equal(land(LORD, 'pull', 0, 7).result, true); assert.equal(land(LORD, 'pull', 0, 9).result, false); assert.equal(land(LORD, 'pull', 0, 9).hits.length, 0);
    const g = game(0, 6), o = owner(), a = A(LORD, 'pull'); for (let t = 0; t < 1; t += DT) g.bossPull(o, a, DT); assert.ok(Math.abs(g.player.z - 3.5) < 0.1);
    for (let t = 0; t < 5; t += DT) g.bossPull(o, a, DT); assert.ok(g.player.z >= 1.49, '体には重ならない');
    const f = game(0, 6, { isFloating: () => true }); f.bossPull(o, a, 1); assert.equal(f.player.z, 6, '浮遊中は引かれない');
    const far = game(0, 30); far.bossPull(o, a, 1); assert.equal(far.player.z, 30, '遠すぎると引かれない');
});

test('終焉: HP 半分未満で必ず使う。引力 → 外側の輪 → 奈落の順で、終わると 3 秒の隙（1.5 倍）', () => {
    const full = boss(LORD, { only: ['end'] }); full.run(P(0, 6), 12); assert.equal(full.log.length, 0);
    const e = boss(LORD, { hp: 0.4 }); e.run(P(0, 6), ATTACK_GAP + 5); assert.deepEqual(e.log.map((l) => l.id), ['end', 'end_pull', 'end_ring', 'end_abyss']);
    assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.5); assert.ok(e.m.bossAtk.timer > 2);
    assert.equal(land(LORD, 'end_ring', 0, 4).hits.length, 0, '足元は安全'); assert.equal(land(LORD, 'end_ring', 0, 9).hits.length, 1);
});

test('魔王の爪: 2 回。与えた分だけ回復する。渦と槍は、片付くと残らない', () => {
    assert.deepEqual(A(LORD, 'claws').steps, ['claw', 'claw']);
    assert.equal(land(LORD, 'claw', 0, 4).owner.hp, 100 + Math.round(24 * 0.65)); assert.equal(land(LORD, 'claw', 0, -4).owner.hp, 100);
    for (const [id, atk] of [[LORD, 'pull'], [DEVIL, 'throw']]) {
        const e = boss(id, { only: [atk] }), p = P(0, 9); e.m.shootTimer = 99; e.run(p, ATTACK_GAP + 0.5); assert.ok(e.scene.items.size > 0);
        if (atk === 'pull') assert.ok(e.m.slamMesh.children.filter((o) => o.userData.swirl).length >= 12);
        e.run(p, 1.8); assert.equal(e.m.slamMesh, null); assert.equal(e.scene.items.size, 0);
    }
});

test('2 体とも、気づいたあとは、離れても見失わず、近づいてくる', () => {
    for (const id of [DEVIL, LORD]) {
        const m = new Monster(id, 0, 0, tex, { ...defs[id], id }); m.state = 'chase'; m.profile.attacks = null; m.shootTimer = 99;
        for (let t = 0; t < 6; t += DT) m.update(DT, P(0, 60), [], [], null, { add() {}, remove() {} }, 0.7);
        assert.equal(m.state, 'chase', id); assert.ok(m.z > m.speed * 5, id);
    }
});
