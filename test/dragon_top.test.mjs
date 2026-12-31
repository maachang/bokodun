// ランク 10 の竜 3 体の専用の攻撃（enemies.json の attacks・landing.strike・revive、js/monster/dragonLanding.js・bossRevive.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('dragontop-');
const { Monster, Projectile } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { movementMethods } = await import(path.join(dir, 'game/movement.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const { bossPoolMethods } = await import(path.join(dir, 'game/bossPools.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8'));
const tex = new Proxy({}, { get: () => ({}) });
globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };   // 結界の絵（js/monster/ward.js）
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
        player: { ...P(x, z), hp: 1000 }, projectiles: [], monsterAttackValue: () => 30, colliders, pop, hits: [], scene: { add() {}, remove() {} }, sound: {}, particles: { n: 0, spawnBurst() { this.n++; } },
        shakeCamera() {}, isFloating: () => false, isInsideWall: () => false, addPopup: (t) => pop.push(t), dealSlam: (o, mult, k, opt) => g.hits.push(opt.label)
    });
    return g;
}

const land = (id, atk, x, z, a = A(id, atk)) => { const g = game(x, z); g.bossAttackLand({ active: true, hp: 100, maxHp: 1000, x: 0, z: 0, floorY: 0, profile: { landing: {}, lifesteal: 0.35 } }, a, { x: 0, z: 0 }, { x: 0, z: 1 }, Math.hypot(x, z)); return g; };

test('3 体とも、専用の攻撃を全部使う。空中の攻撃は飛んでいる間だけ、地上の攻撃は降りている間だけ', () => {
    for (const id of ['golden_dragon', 'dark_dragon', 'dragon_emperor']) {
        const e = dragon(id, { hp: 0.4 }), p = P(0, 6);
        e.m.revived = true; e.m.wardState = 'up'; e.m.wardTimer = 1e9;
        e.run(p, 260, () => { e.m.hp = e.m.maxHp * 0.4; });   // 自動回復で、半分を超えないように
        for (const l of e.log) { const a = A(id, l.id); if (a && a.kind !== 'combo') assert.equal(l.state, a.phase ?? 'ground', `${id} ${l.id}`); }
        for (const a of defs[id].attacks) if (!a.back) assert.ok(e.log.some((l) => l.id === a.id), `${id}: ${a.id} を使う`);
    }
});

test('裁きの光: 結界を張っている間だけ使う。ためている間に破ると、失敗して 3 秒の隙（1.5 倍）。足元は安全', () => {
    const mk = (ward) => { const e = dragon('golden_dragon', { only: ['judgement'], state: 'ground', hp: 0.4 }); if (ward) { e.m.ward = { warn: 1.5, cool: 15, absorb: 0.1 }; e.m.wardState = 'up'; e.m.wardTimer = Infinity; e.m.wardLeft = 143; } return e; };
    const no = mk(false); no.run(P(0, 6), 10); assert.equal(no.log.length, 0, '結界がなければ使わない');
    const hit = mk(true); hit.run(P(0, 6), ATTACK_GAP + 2.7); assert.equal(hit.log.length, 1); assert.deepEqual(hit.note, ['needWard']);
    const br = mk(true); br.run(P(0, 6), ATTACK_GAP + 1); assert.equal(br.m.bossAtk.state, 'wind'); br.m.takeDamage(150, { x: 0, z: 0 }); br.run(P(0, 6), 0.1);
    assert.deepEqual(br.note, ['needWard', 'wardBroken']); assert.equal(br.m.bossAtk.state, 'rest'); assert.equal(br.m.damageTakenScale, 1.5); assert.equal(br.scene.items.size, 0, '予告が消える');
    br.run(P(0, 6), 2.7); assert.equal(br.m.bossAtk.state, 'rest'); br.run(P(0, 6), 0.4); assert.equal(br.log.length, 0); assert.equal(br.m.damageTakenScale, 1);
    assert.deepEqual([3.5, 6, 19, 21].map((z) => land('golden_dragon', 'judgement', 0, z).hits.length), [0, 1, 1, 0]);
    assert.ok(A('golden_dragon', 'judgement').inner >= defs.golden_dragon.radius + 0.4 + 1, '安全な足元に、体が当たらずに入れる');
});

test('裁きの光: HP 半分未満で地上にいるとき、結界がなければ張り直して、ほかの攻撃より先に使う', () => {
    const go = (hp, state) => { const e = dragon('golden_dragon', { state, hp }); e.m.ward = { warn: 1.5, cool: 15, absorb: 0.1 }; e.m.wardState = 'cool'; e.m.wardTimer = 15; const h = e.m.hp; e.run(P(0, 6), 7, () => { e.m.hp = h; }); return e.log.map((l) => l.id); };
    assert.ok(go(0.4, 'ground').includes('judgement')); assert.ok(!go(1, 'ground').includes('judgement')); assert.ok(!go(0.4, 'air').includes('judgement'));
});

test('光の柱: 輪は 4 つ。落ちる光は、終わると残らない', () => {
    const e = dragon('golden_dragon', { only: ['pillar'], state: 'air' }), p = P(0, 9); e.run(p, ATTACK_GAP + 0.9);
    assert.equal(e.m.slamMesh.children.filter((o) => o.userData.fall != null).length, 40); e.run(p, 0.8); assert.equal(e.log.length, 1); assert.equal(e.m.slamMesh, null);
});

test('吸命の牙: 与えたダメージの 2 倍を回復する。外すと 1.8 秒の隙', () => {
    const a = A('dark_dragon', 'lifebite'), g = game(0, 5), owner = { hp: 100, maxHp: 1000, x: 0, z: 0, floorY: 0, profile: { landing: {}, lifesteal: 0.35 } };
    g.dealSlam = () => { g.player.hp -= 40; owner.hp += 14; };   // 14: 体当たりと同じ吸血（35%）の分
    assert.equal(g.bossAttackLand(owner, a, { x: 0, z: 0 }, { x: 0, z: 1 }, 5), true); near(owner.hp, 180, 1.1);
    owner.hp = 100; g.player.x = 6; assert.equal(g.bossAttackLand(owner, a, { x: 0, z: 0 }, { x: 0, z: 1 }, 5), false); assert.equal(owner.hp, 100);
    const e = dragon('dark_dragon', { only: ['lifebite'], state: 'ground' }); e.m.bossAttackHook = () => false; e.run(P(0, 6), ATTACK_GAP + 0.95); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.4); assert.deepEqual(e.note, ['stuck']);
});

test('闇の玉: 飛んでいる竜の体の下から 3 つ。追ってくる弾で、胸の高さまで下りる', () => {
    const g = land('dark_dragon', 'darkorbs', 0, 9, { ...A('dark_dragon', 'darkorbs') });
    assert.equal(g.projectiles?.length ?? 0, 3);
    for (const s of g.projectiles) { assert.ok(s.homing > 0); near(s.y, 3.4); }
});

test('影の急降下: HP 半分未満のダークだけ。姿を消し、背後の影から現れる。離れれば当たらず、壁の中には出ない', () => {
    const go = (hp, walls = []) => { const e = dragon('dark_dragon', { state: 'air', stay: 0.01, hp }); e.m.profile.attacks = []; const p = { ...P(0, 9), angle: 0 }; e.run(p, 0.5, null, walls); return { e, p }; };
    assert.equal(go(1).e.m.cloaked, false); assert.equal(go(1).e.m.landing.a.name, '急降下');
    const { e, p } = go(0.4); assert.equal(e.m.landing.a.name, '影の急降下'); assert.equal(e.m.cloaked && e.m.untouchable, true); assert.deepEqual(e.note, ['shadow']); near(e.m.landing.at.z, 10);
    e.run(p, 0.9); assert.equal(e.log.length, 1); near(e.log[0].t, 1.2, 0.1); assert.equal(e.m.cloaked || e.m.untouchable, false); assert.ok(e.m.z > 11 && e.m.baseY < 0.3, '背後の地面にいる'); assert.equal(e.m.damageTakenScale, 1);
    const away = go(0.4); away.p.z = 2; away.e.run(away.p, 0.9); assert.equal(away.e.m.damageTakenScale, 1.3, '離れると、外れて隙ができる');
    const wall = [{ minX: -30, maxX: 30, minZ: 11, maxZ: 13 }], w = go(0.4, wall); w.e.run(w.p, 0.9, null, wall); assert.equal(w.e.m.checkWallCollision(w.e.m.x, w.e.m.z, wall), false);
});

test('三色のブレスは 炎 → 氷 → 毒 の順。空中の火球とつららは、別に数えて交互', () => {
    const e = dragon('dragon_emperor', { only: ['firebreath', 'icebreath', 'venombreath', 'firerain', 'icicle'] }); e.run(P(0, 6), 120);
    const of = (ids) => e.log.map((l) => l.id).filter((x) => ids.includes(x)), order = (ids) => of(ids).forEach((x, i) => assert.equal(x, ids[i % ids.length]));
    order(['firebreath', 'icebreath', 'venombreath']); order(['firerain', 'icicle']); assert.ok(of(['firebreath', 'icebreath', 'venombreath']).length >= 4 && of(['firerain', 'icicle']).length >= 4);
});

test('三連急降下: HP 半分未満で 3 回。3 回目を外すと 3 秒の隙（1.5 倍）', () => {
    const e = dragon('dragon_emperor', { state: 'air', stay: 0.01, hp: 0.4 }); e.m.profile.attacks = []; const p = P(0, 9); e.until(p, () => e.log.length === 2, 10); e.until(p, () => e.m.landing.state === 'dive', 3); p.x = 9; e.until(p, () => e.log.length === 3, 3);
    assert.ok(e.log.every((l) => l.name === '三連急降下')); e.run(p, 0.1); assert.equal(e.m.damageTakenScale, 1.5); e.run(p, 2.6); assert.equal(e.m.bossAtk.state, 'rest'); e.run(p, 0.5); assert.equal(e.log.length, 3); assert.equal(e.m.bossAtk.state, 'idle');
});

test('エンペラーは、1 回だけ、HP 50% で立ち上がる。2 秒は攻撃を受けない。そのあと、帝王の息吹を使う', () => {
    const e = dragon('dragon_emperor', { state: 'air' }), p = P(0, 9), k = { x: 0, z: 1 }; e.run(p, ATTACK_GAP + 0.3); assert.ok(e.m.slamMesh);
    assert.equal(e.m.takeDamage(1e5, k), false); assert.equal(e.m.active, true); assert.equal(e.m.hp, Math.round(e.m.maxHp / 2)); assert.equal(e.m.slamMesh, null, '予告が消える'); assert.deepEqual(e.note, ['revive']);
    const n = e.log.length; e.run(p, 1.8); assert.equal(e.m.takeDamage(500, k), false); assert.equal(e.m.hp, Math.round(e.m.maxHp / 2)); assert.equal(e.m.untouchable, true); assert.equal(e.log.length, n);
    e.run(p, 0.3); assert.equal(e.m.untouchable, false); assert.equal(e.m.spriteMat.rotation, 0); assert.deepEqual(e.note, ['revive', 'revived']); assert.equal(e.m.landing.state, 'ground');
    e.until(p, () => e.log.some((l) => l.id === 'imp_venom'), 12); assert.deepEqual(e.log.slice(n).map((l) => l.id), ['imperial', 'imp_fire', 'imp_ice', 'imp_venom']); assert.equal(e.m.damageTakenScale, 1.5);
    assert.equal(e.m.takeDamage(1e5, k), true, '2 回目は倒れる'); assert.equal(e.m.active, false);
});

test('立ち上がるのは、エンペラーだけ（ほかのボスは、能力 revive があっても、まだ立ち上がらない）', () => {
    assert.deepEqual(Object.keys(defs).filter((id) => defs[id].revive), ['dragon_emperor']);
    const m = new Monster('no_life_king', 0, 0, tex, { ...defs.no_life_king, id: 'no_life_king' }); assert.equal(m.takeDamage(1e6, { x: 0, z: 1 }), true);
});

test('竜のボス 6 体: 気づいたあとは、離れても近づいてくる。見失うのは 10 マス（40）より遠くで 4 秒。気づく距離は変わらない', () => {
    for (const id of ['red_dragon', 'green_dragon', 'white_dragon', 'golden_dragon', 'dark_dragon', 'dragon_emperor']) {
        const go = (z, state, sec) => { const m = new Monster(id, 0, 0, tex, { ...defs[id], id }); m.state = state; m.landing = { state: 'air', timer: 99, from: 0 }; m.profile.attacks = null; m.shootTimer = 99; for (let t = 0; t < sec; t += DT) m.update(DT, P(0, z), [], [], null, { add() {}, remove() {} }, 0.7); return m; };
        const m = go(35, 'chase', 6); assert.equal(m.state, 'chase', id); assert.ok(m.z > m.speed * 1.4 * 5, `${id} ${m.z}`);
        const far = go(45, 'chase', 5); assert.equal(far.state, 'unaware'); assert.ok(Math.abs(far.z) < 0.5, '遠すぎれば追わない');
        assert.equal(go(12, 'unaware', 1).state, 'unaware');
    }
    const moth = new Monster('poison_moth', 0, 0, tex, { ...defs.poison_moth, id: 'poison_moth' }); assert.ok(!moth.profile.landing, '雑魚の飛ぶ敵は、これまでどおり');
});
