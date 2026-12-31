// ランク 9 のドラゴン 4 体の専用の攻撃（enemies.json の attacks・landing.strike、js/monster/dragonLanding.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('dragonatk-');
const { Monster, Projectile } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { movementMethods } = await import(path.join(dir, 'game/movement.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const { bossPoolMethods } = await import(path.join(dir, 'game/bossPools.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8'));
const tex = new Proxy({}, { get: () => ({}) });
const DT = 1 / 60, near = (a, b, e = 0.05) => assert.ok(Math.abs(a - b) < e, `${a} ≒ ${b}`);
const A = (id, atk) => defs[id].attacks.find((a) => a.id === atk);
const P = (x, z = 0) => ({ x, z, radius: 0.4, floorY: 0 });

// only: 使わせる攻撃（なければ全部） / state: 竜の状態（ground なら、降りているところから始める）
function dragon(id, { only, state, stay = 99, hp = 1 } = {}) {
    const def = structuredClone({ ...defs[id], id });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id));
    const m = new Monster(id, 0, 0, tex, def), log = [], note = [], shots = [];
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    m.speed = m.baseSpeed = 0; m.hp = m.maxHp * hp; m.clock = 0;
    if (state) { m.landing = { state, timer: stay, from: 0 }; m.baseY = state === 'ground' ? 0.1 : 3.2; }
    m.bossAttackHook = (o, a, pos, d, dist) => { log.push({ id: a.id, name: a.name, mult: a.mult, t: m.clock, pos: { ...pos }, y: m.baseY, state: m.landing?.state, dist }); };
    m.bossNoteHook = (o, w) => note.push(w);
    const run = (p, sec, each, walls = []) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, p, walls, shots, null, scene, 1); each?.(); } };
    const until = (p, cond, max = 30) => { for (let t = 0; t < max && !cond(); t += DT) run(p, DT * 0.9); assert.ok(cond(), '時間切れ'); };
    return { m, log, note, scene, shots, run, until };
}
function game(x, z, colliders = []) {
    const pop = [];
    const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods, ...bossPoolMethods }), {
        player: { ...P(x, z), hp: 1000 }, colliders, pop, hits: [], scene: { add() {}, remove() {} }, sound: {}, particles: { n: 0, spawnBurst() { this.n++; } },
        shakeCamera() {}, isFloating: () => false, isInsideWall: () => false, addPopup: (t) => pop.push(t), dealSlam: (o, mult, k, opt) => g.hits.push(opt.label)
    });
    return g;
}

test('4 体とも、攻撃の種類が違う。空中の攻撃は飛んでいる間だけ、地上の攻撃は降りている間だけ使う', () => {
    const kinds = ['red_dragon', 'green_dragon', 'white_dragon', 'earth_dragon'].map((id) => defs[id].attacks.map((a) => a.id).join());
    assert.equal(new Set(kinds).size, 4);
    for (const id of ['red_dragon', 'green_dragon', 'white_dragon']) {
        const e = dragon(id, { hp: 0.4 }), p = P(0, 6);
        e.run(p, 240);
        assert.ok(e.log.length > 12, `${id} ${e.log.length}`);
        for (const l of e.log) {
            const a = A(id, l.id);
            if (!a) { assert.equal(l.id, 'dive'); assert.ok(l.y < 0.5); continue; }
            assert.equal(l.state, a.phase ?? 'ground', `${id} ${l.id}`);
            if (a.phase === 'air') assert.ok(l.y > 2, `${id} ${l.id}: 高さ ${l.y}`); else assert.ok(l.y < 1.2, `${id} ${l.id}: 高さ ${l.y}`);
        }
        for (const a of defs[id].attacks) if (!a.back) assert.ok(e.log.some((l) => l.id === a.id), `${id}: ${a.id} を使う`);
    }
});

test('急降下: 輪は、狙った時点の足元に 1.6 秒出て、動かない。外すと 2 秒の隙（1.3 倍）、当たると 0.6 秒', () => {
    for (const move of [false, true]) {
        const e = dragon('red_dragon', { only: [] , state: 'air', stay: 0.01 }); e.m.profile.attacks = [];
        const p = P(0, 9), L = e.m.profile.landing;
        e.run(p, 0.1); assert.equal(e.m.landing.state, 'wind'); assert.equal(e.scene.items.size, 1); assert.equal(e.m.slamMesh.position.z, 9);
        const began = e.m.clock; if (move) p.x = 6;
        e.until(p, () => e.log.length, 4); near(e.m.clock - began, L.windup + L.dive, 0.15);
        assert.equal(e.scene.items.size, 0, '輪が消える'); assert.ok(e.m.z > 6 && e.m.z < 8, `輪の中の、プレイヤーの手前に降りる ${e.m.z}`); assert.ok(e.m.baseY < 0.3);
        assert.equal(e.m.damageTakenScale, move ? 1.3 : 1); assert.deepEqual(e.note, move ? ['stuck'] : []);
        e.run(p, move ? 1.8 : 0.5); assert.equal(e.m.bossAtk.state, 'rest'); e.run(p, 0.3); assert.equal(e.m.bossAtk.state, 'idle'); assert.equal(e.m.damageTakenScale, 1); assert.ok(e.m.baseY < 0.3, '隙のあとも、地面にいる');
    }
});

test('急降下: 壁に止められて輪に届かなければ、当たらない。予備動作と降下の間は、触れても体当たりを受けない', () => {
    const e = dragon('red_dragon', { state: 'air', stay: 0.01 }); e.m.profile.attacks = [];
    const p = P(0, 14); e.run(p, 0.1); const h = (m) => movementMethods.isHoveringDiver(m); assert.equal(h(e.m), true);
    e.run(p, 2, null, [{ minX: -9, maxX: 9, minZ: 4, maxZ: 5 }]); assert.equal(e.log.length, 0); assert.equal(e.m.damageTakenScale, 1.3);
    assert.equal(h(e.m), false); assert.equal(h({ profile: { landing: {} }, landing: { state: 'dive' } }), false, 'ランク 10 の竜は、これまでどおり');
});

test('二連急降下: グリーンだけ、HP 半分未満で、狙い直して 2 回。隙は 2 回目のあと', () => {
    const go = (hp) => { const e = dragon('green_dragon', { state: 'air', stay: 0.01, hp }); e.m.profile.attacks = []; const p = P(0, 9); e.until(p, () => e.m.landing.state === 'dive', 5); p.x = 6; e.until(p, () => e.log.length === 1, 5); const t = e.m.clock; e.run(p, 3); return { e, t }; };
    assert.equal(go(1).e.log.length, 1);
    const { e, t } = go(0.4); assert.equal(e.log.length, 2); assert.ok(e.log.every((l) => l.name === '二連急降下' && l.mult === 1.4));
    near(e.log[1].t - t, 0.7 + e.m.profile.landing.dive, 0.1); near(e.log[1].pos.x, 6); assert.equal(e.m.landing.state, 'ground');
});

test('地上の時間は、攻撃の間も進む。終わりの直前には、新しい攻撃を始めず、飛び立つ', () => {
    const e = dragon('white_dragon', { state: 'ground', stay: 8 }), p = P(0, 6); let t = 0;
    e.until(p, () => e.m.landing.state === 'climb', 20); t = e.m.clock; assert.ok(t >= 8 && t < 12, String(t)); assert.equal(e.m.bossAtk.state, 'idle');
});

test('尻尾払い: 背後にいるときだけ使い、後ろへ打つ。向きを変えるのが遅いので、背後に回れる', () => {
    const e = dragon('red_dragon', { only: ['tail'], state: 'ground' }); e.m.facing = 0; e.run(P(0, 4), 5); assert.equal(e.log.length, 0);
    const b = dragon('red_dragon', { only: ['tail'], state: 'ground' }); b.m.facing = 0; b.run(P(0, 4), 0.1); b.m.facing = 0; b.run(P(0, -4), 0.1); assert.equal(b.m.bossAtk.atk.id, 'tail'); assert.ok(b.m.bossAtk.dir.z < -0.9);
});

test('火球の雨: 輪は 3 つ。跡に、燃える床が 3 秒残り、名前が出る。毒の霧も同じ仕組み', () => {
    const a = A('red_dragon', 'firerain'), e = dragon('red_dragon', { only: ['firerain'], state: 'air' }); e.run(P(0, 9), ATTACK_GAP + 0.2);
    assert.equal(e.m.bossAtk.pos.more.length, 2); assert.equal(e.m.slamMesh.children.filter((o) => o.userData.fall != null).length, 6, '火球は、輪ごとに芯と炎');
    const g = game(0, 9), owner = { active: true }; g.bossAttackLand(owner, a, { x: 0, z: 9, more: e.m.bossAtk.pos.more }, { x: 0, z: 1 }, 9);
    assert.deepEqual(g.hits, ['火球の雨']); assert.equal(g.bossPools.length, 3); g.updateBossPools(DT); assert.ok(g.pop.some((t) => /^燃える床 -4/.test(t))); g.updateBossPools(3); assert.equal(g.bossPools.length, 0);
    const v = game(0, 7); v.bossAttackLand(owner, A('green_dragon', 'venombreath'), { x: 0, z: 0 }, { x: 0, z: 1 }, 7); assert.equal(v.bossPools.length, 1); assert.equal(v.bossPools[0].z, 7); v.updateBossPools(DT); assert.ok(v.pop.some((t) => /^毒の霧 -3/.test(t)));
    const w = game(0, 3, [{ minX: -5, maxX: 5, minZ: 5, maxZ: 6 }]); w.bossAttackLand(owner, A('green_dragon', 'venombreath'), { x: 0, z: 0 }, { x: 0, z: 1 }, 3); near(w.bossPools[0].z, 4.2, 0.01);
});

test('焼き払いは正面の帯・吹雪は足元だけ安全・地割れは足元だけ安全', () => {
    const at = (id, atk, x, z) => { const g = game(x, z); g.bossAttackLand({ active: true }, A(id, atk), { x: 0, z: 0 }, { x: 0, z: 1 }, Math.hypot(x, z)); assert.ok(g.particles.n > 0); return g.hits.length; };
    assert.deepEqual([[0, 20], [4, 10], [0, -3], [0, 26]].map((q) => at('red_dragon', 'scorch', ...q)), [1, 0, 0, 0]);
    assert.deepEqual([3.5, 6, 19, 21].map((z) => at('white_dragon', 'blizzard', 0, z)), [0, 1, 1, 0]);
    assert.deepEqual([3.5, 6, 13, 15].map((z) => at('earth_dragon', 'quake', 0, z)), [0, 1, 1, 0]);
    for (const [id, atk] of [['white_dragon', 'blizzard'], ['earth_dragon', 'quake']]) assert.ok(A(id, atk).inner >= defs[id].radius + 0.4 + 1, '安全な足元に、体が当たらずに入れる');
});

test('つらら・火球・毒のブレスの見た目: 輪の中へ落ちる物が、終わると残らない。飛ぶ弾の色は、竜ごとに違う', () => {
    const e = dragon('white_dragon', { only: ['icicle'], state: 'air' }), p = P(0, 9); e.run(p, ATTACK_GAP + 0.9);
    assert.equal(e.m.slamMesh.children.filter((o) => o.userData.fall != null).length, 16); e.run(p, 0.8); assert.equal(e.log.length, 1); assert.equal(e.m.slamMesh, null);
    const color = (id) => { const s = dragon(id, { state: 'air' }); s.m.profile.attacks = null; s.run(P(0, 9), 5); assert.ok(s.shots[0] instanceof Projectile); return s.shots[0].color; };
    assert.equal(new Set(['red_dragon', 'green_dragon', 'white_dragon'].map(color)).size, 3);
});

test('アースドラゴン: 飛ばず、弾も撃たない。突進は HP 半分未満なら 2 回。壁に当たると 2.5 秒の隙（1.5 倍）', () => {
    const { m } = dragon('earth_dragon'); assert.ok(!m.flying && !m.profile.landing && !m.profile.shoot); assert.equal(m.aiType, 'walk_chase');
    const go = (hp, walls = []) => { const e = dragon('earth_dragon', { only: ['rush'], hp }); let dash = 0, was = null; e.run(P(0, 12), 6, () => { const s = e.m.bossAtk.state; if (s === 'dash' && was !== 'dash') dash++; was = s; e.vul = Math.max(e.vul ?? 0, e.m.damageTakenScale); }, walls); return [dash, e.vul]; };
    assert.deepEqual(go(1), [1, 1]); assert.deepEqual(go(0.4), [2, 1]); assert.deepEqual(go(1, [{ minX: -9, maxX: 9, minZ: 16, maxZ: 18 }]), [1, 1.5]);
});
