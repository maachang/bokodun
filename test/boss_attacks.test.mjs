// ボスごとの専用の攻撃（public/js/monster/bossAttacks.js・public/js/game/bossAttack.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('bossatk-');
const { Monster, Projectile } = await import(path.join(dir, 'entities.js'));
const { endBossAttack, ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8'));
const tex = new Proxy({}, { get: () => ({}) });
const DT = 1 / 60;

function boss(only, id = 'cyclops') {
    const def = { ...defs[id], id };
    if (only) def.attacks = def.attacks.filter((a) => a.id === only);
    const m = new Monster(id, 0, 0, tex, def);
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    const log = [];
    m.state = 'chase'; m.speed = 0;
    m.bossAttackHook = (o, a, pos, d, dist) => log.push({ id: a.id, t: m.clock, pos: { ...pos }, dir: d, dist });
    m.clock = 0;
    m.bossWallHook = () => log.push({ id: 'wall', t: m.clock });
    const run = (player, sec, each, walls = []) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, player, walls, [], null, scene, 1); each?.(); } };
    return { m, scene, log, run };
}
const P = (x, z = 0) => ({ x, z, radius: 0.4, floorY: 0 });

test('サイクロプス: 3 つの攻撃があり、突進はしない。数値がそろっている', () => {
    const { m } = boss();
    assert.deepEqual(m.profile.attacks.map((a) => a.id), ['slam', 'rock', 'stomp']);
    assert.equal(m.profile.charge, null);
    assert.equal(m.aiType, 'walk_chase');
    for (const d of Object.values(defs)) for (const a of d.attacks ?? []) {
        assert.ok(['slam', 'rock', 'stomp', 'line', 'charge', 'fan', 'summon'].includes(a.kind) && a.name, a.id);
        for (const k of ['range', 'windup', 'cool', 'rest', ...(a.kind === 'summon' ? [] : ['mult']), ...({ fan: ['radius', 'arc'], summon: ['count', 'max'], line: ['length', 'width'], charge: ['radius', 'dash', 'speed', 'lock', 'width', 'wallRest', 'wallVulnerable'] }[a.kind] ?? ['radius'])]) assert.ok(a[k] > 0, `${d.id} ${a.id} ${k}`);
        if (a.kind === 'rock') assert.ok(a.speed > 0);
        if (a.minion) assert.ok(defs[a.minion], a.minion);
    }
});

test('叩きつけ: 輪は狙った時点の足元に出て、動かない。予備動作 1.2 秒のあとに当たり、隙の間は被ダメージ 1.3 倍', () => {
    const { m, scene, log, run } = boss('slam'), p = P(3);
    run(p, ATTACK_GAP + 0.1);
    assert.equal(m.bossAtk.state, 'wind'); assert.equal(scene.items.size, 1);
    const began = m.clock; p.x = 5.5;
    run(p, 1.0); assert.equal(log.length, 0, '予備動作の間は、当たらない');
    run(p, 0.25);
    assert.equal(log.length, 1); assert.equal(log[0].pos.x, 3); assert.ok(log[0].t - began <= 1.2 + DT);
    assert.equal(scene.items.size, 0, '輪が消える');
    assert.equal(m.damageTakenScale, 1.3);
    run(p, 1.6);
    assert.equal(m.bossAtk.state, 'idle'); assert.equal(m.damageTakenScale, 1); assert.equal(m.sprite.scale.y, m.baseScaleY);
});

test('地踏みは自分の中心・岩投げは離れたときだけ。岩の向きは、投げる瞬間に決まる', () => {
    const s = boss('stomp'); s.run(P(3), ATTACK_GAP + 1.5);
    assert.deepEqual(s.log.map((l) => [l.id, l.pos.x, l.pos.z]), [['stomp', 0, 0]]);
    const near = boss('rock'); near.run(P(3), 4); assert.equal(near.log.length, 0, '近いと投げない');
    const far = boss('rock'), p = P(12); far.run(p, ATTACK_GAP + 0.3); p.x = 0; p.z = 12; far.run(p, 0.8);
    assert.equal(far.log.length, 1); assert.ok(far.log[0].dir.z > 0.99);
});

test('攻撃は 1 つずつで、隙のあと 1.5 秒以上あく。怒りの間は、次に使うまでが 0.7 倍', () => {
    const { m, log, run } = boss(); let prevEnd = null, min = 99, was = 'idle';
    run(P(3), 60, () => { const st = m.bossAtk.state; if (was === 'rest' && st === 'idle') prevEnd = m.clock; if (was === 'idle' && st === 'wind' && prevEnd !== null) min = Math.min(min, m.clock - prevEnd); was = st; });
    assert.ok(log.length >= 8 && new Set(log.map((l) => l.id)).size === 2, `${log.length}`);
    assert.ok(min >= ATTACK_GAP - 2 * DT, `間 ${min}`);
    const gap = (hp) => { const b = boss('stomp'); b.m.hp = b.m.maxHp * hp; b.run(P(3), 25); return b.log[1].t - b.log[0].t; };
    assert.ok(Math.abs(gap(1) - 10) < 0.1); assert.ok(Math.abs(gap(0.4) - 7) < 0.1);
});

test('途中で倒れる・マップを移ると、輪が消えて、攻撃は出ない', () => {
    const a = boss('stomp'); a.run(P(3), ATTACK_GAP + 0.3); endBossAttack(a.m); a.m.clearSlam();
    assert.equal(a.scene.items.size, 0); assert.equal(a.m.bossAtk.state, 'idle');
    const b = boss('stomp'); b.run(P(3), ATTACK_GAP + 0.3); b.m.takeDamage(1e6, { x: 1, z: 0 }, 1); b.m.updateDeath(DT); b.run(P(3), 2);   // 倒れたあとは、ゲーム側が updateDeath を呼ぶ
    assert.equal(b.scene.items.size, 0); assert.equal(b.log.length, 0);
});

function engine(px) {
    const g = { ...combatMethods, ...bossAttackMethods, player: { x: px, z: 0, hp: 100, maxStamina: 50, stamina: 50, floorY: 0, isInvincible: false, invincibleTimer: 0, knockback: { copy() { return this; }, multiplyScalar(k) { g.knock = k; } } },
        particles: { spawnBurst() {} }, sound: { playHurt() {} }, scene: { add() {} }, projectiles: [], popups: [], addPopup(t) { this.popups.push(t); }, isFloating: () => false, shakeCamera() {}, flashDamageScreen() {},
        monsterAttackValue: () => 20, reduceByDefense: (v) => v - 5, onPlayerHitBy() {}, useStamina(v) { this.player.stamina -= v; } };
    return g;
}
const A = (id) => defs.cyclops.attacks.find((a) => a.id === id), owner = { x: 0, z: 0, floorY: 0, baseScaleY: 5 };

test('当たり: 威力・スタミナ 20%・表示は減らしたあとの値。輪の外は無傷。被弾直後の無敵は破り、長い無敵は破らない', () => {
    const g = engine(3); g.bossAttackLand(owner, A('stomp'), { x: 0, z: 0 });
    assert.equal(g.player.hp, 100 - (16 - 5)); assert.equal(g.player.stamina, 40); assert.equal(g.knock, 8 * 4);
    assert.ok(g.popups.includes('地踏み! -11'));
    const out = engine(7.5); out.bossAttackLand(owner, A('stomp'), { x: 0, z: 0 }); assert.equal(out.player.hp, 100); assert.equal(out.player.stamina, 50);
    const inv = engine(0.5); Object.assign(inv.player, { isInvincible: true, invincibleTimer: 0.3 }); inv.bossAttackLand(owner, A('slam'), { x: 0, z: 0 }); assert.equal(inv.player.hp, 100 - (36 - 5));
    const long = engine(3); Object.assign(long.player, { isInvincible: true, invincibleTimer: 1.5 }); long.bossAttackLand(owner, A('stomp'), { x: 0, z: 0 });
    assert.equal(long.player.hp, 100); assert.equal(long.player.stamina, 50, '無敵なら、スタミナも減らない');
});

test('岩: 威力 0.7 倍の弾が、狙った向きへ、プレイヤーの胴の高さに届く。柱に当たると砕ける', () => {
    const g = engine(13); g.bossAttackLand(owner, A('rock'), { x: 0, z: 0 }, { x: 1, z: 0 }, 13);
    const r = g.projectiles[0]; assert.ok(r instanceof Projectile); assert.equal(r.damage, 14); assert.equal(r.radius, 0.8);
    for (let i = 0; i < 60; i++) r.update(DT, [], null);
    assert.ok(Math.abs(r.x - 13) < 0.3 && Math.abs(r.y - 1) < 0.2, `${r.x} ${r.y}`);
    r.update(DT, [{ minX: 12, maxX: 15, minZ: -1, maxZ: 1 }], null); assert.equal(r.active, false);
});

const K = (id) => boss(id, 'orc_king');

test('オークキング: 共通の突進はなくし、専用の 3 つ。咆哮は HP 半分未満だけで、切ったら、次の攻撃で必ず 1 回', () => {
    const { m, log, run } = K();
    assert.equal(m.aiType, 'walk_chase'); assert.equal(m.profile.charge, null); assert.deepEqual(m.profile.attacks.map((a) => a.id), ['axe', 'charge', 'roar']);
    run(P(3), 30); assert.ok(log.length > 3 && log.every((l) => l.id === 'axe'), '半分までは、近くでは振り下ろしだけ');
    m.hp = m.maxHp * 0.45; const n = log.length; run(P(3), 12);
    const after = log.slice(n).map((l) => l.id); assert.ok(after.indexOf('roar') >= 0 && after.indexOf('roar') <= 1, after.join());
    const far = K(); far.m.hp = far.m.maxHp * 0.4; far.run(P(12), ATTACK_GAP + 1.6); assert.equal(far.log[0].id, 'roar', '離れていても、最初は咆哮');
});

test('振り下ろし: 帯の向きは、予備動作の始めに決まる。横へよければ当たらない', () => {
    const { m, scene, log, run } = K('axe'), p = P(3);
    run(p, ATTACK_GAP + 0.1); assert.equal(scene.items.size, 1);
    p.x = 0; p.z = 3; run(p, 1.0);
    assert.ok(log[0].dir.x > 0.99 && log[0].pos.x === 0); assert.equal(m.damageTakenScale, 1.3); assert.equal(scene.items.size, 0);
    const a = defs.orc_king.attacks[0], hp = (x, z) => { const g = engine(x); g.player.z = z; g.bossAttackLand(owner, a, { x: 0, z: 0 }, { x: 1, z: 0 }, 3); return g.player.hp; };
    assert.equal(hp(3, 0), 100 - (32 - 5)); assert.equal(hp(3, 1.3), 100 - 27); assert.equal(hp(3, 1.6), 100); assert.equal(hp(7.5, 0), 100); assert.equal(hp(-2, 0), 100);
});

test('突進: 走り出す 0.3 秒前に向きが決まり、当たるのは 1 回。横へよければ当たらず、4 マス先で止まる', () => {
    const a = K('charge'), p = P(10); a.run(p, ATTACK_GAP + 0.55); p.z = 6; a.run(p, 2.2);
    assert.equal(a.log.length, 0); assert.ok(a.m.z === 0 || Math.abs(a.m.z) < 0.5, `曲がらない ${a.m.z}`); assert.ok(Math.abs(a.m.x - 16) < 0.5, `${a.m.x}`);
    const b = K('charge'); b.run(P(10), ATTACK_GAP + 2.2); assert.deepEqual(b.log.map((l) => l.id), ['charge']);
});

test('突進: 壁に当たると止まり、2 秒の隙と、受けるダメージ 1.5 倍。壁に入らない', () => {
    const a = K('charge'), walls = [{ minX: 9, maxX: 13, minZ: -20, maxZ: 20 }], p = P(8, 0);
    a.run(p, ATTACK_GAP + 0.6, null, walls); p.z = 5; a.run(p, 0.9, null, walls);
    assert.deepEqual(a.log.map((l) => l.id), ['wall']); assert.equal(a.m.damageTakenScale, 1.5); assert.ok(a.m.x < 9);
    a.run(p, 1.2, null, walls); assert.equal(a.m.bossAtk.state, 'rest'); a.run(p, 0.9, null, walls); assert.equal(a.m.bossAtk.state, 'idle'); assert.equal(a.m.damageTakenScale, 1);
});

test('スタン: 予備動作と突進の間は効かない。歩いている間と、隙の間は効く。専用の攻撃がない敵には、これまでどおり効く', () => {
    const a = K('axe'), p = P(3); a.run(p, 0.1); a.m.stun(0.5); assert.equal(a.m.stunTimer, 0.5, '歩いている間');
    a.run(p, 0.5 + ATTACK_GAP); assert.equal(a.m.bossAtk.state, 'wind'); a.m.stun(0.5); assert.ok(a.m.stunTimer <= 0, '予備動作');
    a.run(p, 1.0); assert.equal(a.log.length, 1); assert.equal(a.m.bossAtk.state, 'rest'); a.m.stun(0.5); assert.equal(a.m.stunTimer, 0.5, '隙');
    const c = K('charge'); c.run(P(12), ATTACK_GAP + 1.0); assert.equal(c.m.bossAtk.state, 'dash'); c.m.stun(0.5); assert.ok(c.m.stunTimer <= 0, '突進');
    const o = boss(null, 'orc_warrior'); o.m.stun(0.5); assert.equal(o.m.stunTimer, 0.5);
});

const Z = (id) => boss(id, 'bandit_boss');
const Q = (id) => defs.bandit_boss.attacks.find((a) => a.id === id);

test('山賊のボス: 手下を呼ぶのは HP 半分未満だけ（始めからの召喚は、なし）。半分を切ったら、次の攻撃で必ず口笛', () => {
    const { m, log, run } = Z();
    assert.equal(m.profile.summon ?? null, null); assert.equal(m.profile.charge, null);
    run(P(3), 25); assert.deepEqual([...new Set(log.map((l) => l.id))].sort(), ['legs', 'sweep']);   // 近くでは、斧を投げない
    const f = Z(); f.m.hp = f.m.maxHp * 0.4; f.run(P(30), ATTACK_GAP + 1.1); assert.equal(f.log[0].id, 'whistle'); assert.equal(f.scene.items.size, 0);
    const g = engine(3), called = []; g.summonMinion = (o, type, max) => called.push([type, max]); g.bossAttackLand(owner, Q('whistle'), { x: 0, z: 0 }, { x: 1, z: 0 }, 3);
    assert.deepEqual(called, [['bandit_grunt', 3], ['bandit_grunt', 3]]); assert.equal(g.player.hp, 100);
});

test('なぎ払い: 正面 180 度に当たり、背後と、半径の外には当たらない。予告の扇も、同じ向き', () => {
    const hp = (x, z) => { const g = engine(x); g.player.z = z; g.bossAttackLand(owner, Q('sweep'), { x: 0, z: 0 }, { x: 1, z: 0 }, 3); return g.player.hp; };
    assert.equal(hp(3, 0), 100 - (28 - 5)); assert.equal(hp(0.5, 5), 77); assert.equal(hp(-1, 0.5), 100); assert.equal(hp(6.6, 0), 100);
    const { m, run } = Z('sweep'); run(P(3), ATTACK_GAP + 0.2);
    m.slamMesh.parent = null; m.slamMesh.updateMatrixWorld(true); m.slamMesh.geometry.computeBoundingBox();
    const box = m.slamMesh.geometry.boundingBox.clone().applyMatrix4(m.slamMesh.matrixWorld);
    assert.ok(box.min.x > -0.01 && Math.abs(box.max.x - 6.4) < 0.1 && Math.abs(box.max.z - 6.4) < 0.1, JSON.stringify(box));
});

test('足払い: スタミナの自然回復が、持久力に応じて止まる。止まっている間に攻撃しても、短くならない', async () => {
    const g = engine(2); g.player.abilities = { end: 14 }; g.bossAttackLand(owner, Q('legs'), { x: 0, z: 0 });
    assert.ok(Math.abs(g.player.staminaPause - 5 / 1.28) < 1e-9);
    const { interactMethods } = await import(path.join(dir, 'game/interact.js'));
    const e = { player: { stamina: 50, staminaPause: 3.9 }, staminaDef: { regenPause: 1 } };
    interactMethods.useStamina.call(e, 5); assert.equal(e.player.staminaPause, 3.9);
    e.player.staminaPause = 0.2; interactMethods.useStamina.call(e, 5); assert.equal(e.player.staminaPause, 1);
});

test('なぎ払い・振り下ろし: 予備動作の間にボスが押されると、予告も付いて動く（向きは変わらない）', () => {
    for (const b of [Z('sweep'), K('axe')]) {
        const p = P(3); b.run(p, ATTACK_GAP + 0.2);
        b.m.x = -4; p.x = -1; p.z = 0.5; b.run(p, 0.05); assert.equal(b.m.slamMesh.position.x, -4);
        b.run(p, 0.9); assert.equal(b.log[0].pos.x, -4); assert.ok(b.log[0].dir.x > 0.999);
    }
});

const B = (id) => boss(id, 'beetle_king');
const front = (m, dmg = 8) => { const hp = m.hp; m.takeDamage(dmg, { x: -Math.sin(m.facing), z: -Math.cos(m.facing) }); m.knockback.set(0, 0, 0); return hp - m.hp; };

test('ビートルキング: 角突きは、正面にいるときだけ。攻撃の間は向きを変えないので、横へ回れば、守りが効かない', () => {
    const back = B('horn'); back.m.facing = -Math.PI / 2; back.run(P(3), ATTACK_GAP + 0.1, () => { back.m.facing = -Math.PI / 2; });
    assert.equal(back.m.bossAtk.state, 'idle', '背後にいる間は、出さない');
    const { m, log, run } = B('horn'); m.facing = Math.PI / 2 - 0.5; const p = P(3);
    run(p, ATTACK_GAP + 0.1); assert.equal(m.bossAtk.state, 'wind'); assert.ok(Math.abs(m.facing - Math.PI / 2) < 1e-6);
    p.x = 0; p.z = 3; run(p, 1.2);
    assert.equal(log.length, 1); assert.ok(log[0].dir.x > 0.999); assert.equal(m.bossAtk.state, 'rest'); assert.ok(Math.abs(m.facing - Math.PI / 2) < 1e-6, '隙の間も、向きはそのまま');
    assert.equal(front(m), 2, '正面は 1/4'); m.takeDamage(8, { x: 0, z: -1 }); assert.equal(m.lastBlocked, false, '横からは、防がない');
    m.knockback.set(0, 0, 0); run(p, 1.2); assert.ok(m.facing < Math.PI / 2 - 0.1, '終われば、また向き直る');
});

test('ビートルキングの突進: 壁に当たると 2.5 秒ひっくり返り、正面も硬くない。終わると、絵も守りも戻る', () => {
    const wall = [{ minX: 5, maxX: 6, minZ: -9, maxZ: 9 }], { m, log, run } = B('charge');
    m.facing = Math.PI / 2; run(P(10), ATTACK_GAP + 1.5, null, wall);
    assert.ok(log.some((l) => l.id === 'wall')); assert.equal(m.bossAtk.state, 'rest'); assert.equal(m.flipped, true); assert.equal(m.sprite.center.y, 1);
    assert.ok(Math.abs(front(m) - 8 * 1.3) < 1e-9); assert.equal(m.lastBlocked, false);
    run(P(10), 2.4, null, wall); assert.equal(m.flipped, false); assert.equal(m.sprite.center.y, 0); assert.equal(m.spriteMat.rotation, 0); assert.equal(front(m), 2);
    const d = B('charge'); d.m.facing = Math.PI / 2; d.run(P(10), ATTACK_GAP + 1.5, null, wall); d.m.takeDamage(1e4, { x: 1, z: 0 }); d.m.updateDeath(DT); assert.equal(d.m.sprite.center.y, 0, '倒れたら、元に戻る');
});

test('羽ばたき: HP 半分未満で必ず 1 回。終わったあとの 1.2 秒は、正面の守りがなくなる', () => {
    const { m, log, run } = B(); m.hp = m.maxHp * 0.4; m.facing = Math.PI / 2;
    run(P(3), ATTACK_GAP + 1.3); assert.equal(log[0].id, 'wings'); assert.equal(m.bossAtk.state, 'rest'); assert.equal(front(m), 8);
    run(P(3), 1.3); assert.equal(m.guardDown, false); assert.equal(front(m), 2);
});

test('斧投げ: 2〜5 マス離れたときだけ。頭の上の斧が予告で、投げた斧は立体。威力 1.2 倍で、まっすぐ届く', () => {
    const near = Z('throw'); near.run(P(4), 4); assert.equal(near.log.length, 0, '近いと投げない');
    const { m, scene, log, run } = Z('throw'); run(P(12), ATTACK_GAP + 0.2);
    assert.equal(scene.items.size, 1); assert.equal(m.slamMesh.children.length, 2); assert.ok(m.slamMesh.position.y > m.baseScaleY);
    run(P(12), 0.6); assert.equal(log.length, 1); assert.equal(scene.items.size, 0);
    const g = engine(12); g.bossAttackLand(owner, Q('throw'), { x: 0, z: 0 }, { x: 1, z: 0 }, 12);
    const r = g.projectiles[0]; assert.equal(r.damage, 24); assert.equal(r.label, '斧投げ'); assert.ok(r.aura.isMesh && r.aura.children.length === 2);
    for (let i = 0; i < 45; i++) r.update(DT, [], null);
    assert.ok(Math.abs(r.x - 12) < 0.4 && Math.abs(r.y - 1) < 0.2, `${r.x} ${r.y}`); assert.ok(r.aura.rotation.x === 0 && r.aura.rotation.y === 0 && r.aura.rotation.z !== 0, '平たい面を向けたまま回る');
});

test('ビートルキングの正面は、魔法も半分になる。横・背後と、ひっくり返った間は、全部通る。ほかの盾持ちは、魔法を防がない', () => {
    const hit = (m, dx, dz) => { const hp = m.hp; m.takeDamage(20, { x: dx, z: dz, magic: true }); return hp - m.hp; };
    const { m } = B(); m.facing = 0;
    assert.equal(hit(m, 0, -1), 10); assert.equal(m.lastBlocked, true); assert.equal(hit(m, 1, 0), 20); assert.equal(hit(m, 0, 1), 20);
    m.guardDown = true; assert.equal(hit(m, 0, -1), 20);
    const g = boss(null, 'stone_golem').m; g.facing = 0; assert.equal(hit(g, 0, -1), 20);
});
