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
const { bossAttackMethods, inFan } = await import(path.join(dir, 'game/bossAttack.js'));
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
        assert.ok(['slam', 'rock', 'stomp', 'line', 'charge', 'fan', 'summon', 'combo', 'devour', 'doom', 'parry', 'drink', 'split'].includes(a.kind) && a.name, a.id);
        for (const k of ['range', 'windup', 'cool', 'rest', ...(['summon', 'combo', 'devour', 'doom', 'drink', 'split'].includes(a.kind) ? [] : ['mult']), ...({ split: ['t', 'heal', 'failRest', 'failVulnerable'], drink: ['heal', 'break', 'failRest', 'failVulnerable'], parry: ['hold', 'open', 'vulnerable', 'reach', 'radius', 'arc'], fan: ['radius', 'arc'], summon: ['count', 'max'], devour: ['heal', 'failRest', 'failVulnerable'], doom: ['t', 'cut', 'dmg', 'failRest', 'failVulnerable'], combo: ['stepWindup', 'vulnerable'], line: ['length', 'width'], charge: ['radius', 'dash', 'speed', 'lock', 'width', 'wallRest', 'wallVulnerable'] }[a.kind] ?? ['radius'])]) assert.ok([a[k]].flat().every((n) => n > 0), `${d.id} ${a.id} ${k}`);
        if (a.kind === 'rock') assert.ok(a.speed > 0);
        if (a.kind === 'split') assert.ok(defs[a.pieces.type] && a.pieces.count > 0 && a.pieces.scale > 0 && a.pieces.far > 0, a.id);
        for (const id of a.minions ?? (a.minion ? [a.minion] : [])) assert.ok(defs[id], id);
        for (const id of a.steps ?? []) assert.ok(d.attacks.some((x) => x.id === id), id);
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

// ---- キマイラ（2026-12-30）----
const C = (id) => boss(id, 'chimera');
const { wallBetween } = await import(path.join(dir, 'game/bossAttack.js'));
const flameGame = (x, z, colliders = []) => {
    const hits = [];
    const g = Object.assign(Object.create(bossAttackMethods), { player: P(x, z), colliders, hits, shakeCamera() {}, sound: {}, particles: { spawnBurst: (...a) => hits.push(['粒', a[0], a[2]]) }, dealSlam: (o, mult, k, opt) => hits.push(['当たり', mult, opt]) });
    g.hit = () => hits.filter((h) => h[0] === '当たり'); return g;
};
const CH = (id) => defs.chimera.attacks.find((a) => a.id === id);

test('キマイラ: 共通の突進と炎の弾はなくし、専用の 4 つ。三つ首の炎は HP 半分未満だけで、切ったら、次の攻撃で必ず 1 回', () => {
    const { m, log, run } = C();
    assert.deepEqual(m.profile.attacks.map((a) => a.id), ['claw', 'needle', 'breath', 'tribreath']);
    assert.equal(m.profile.charge, null); assert.ok(!m.profile.shoot);
    run(P(0, 4), 40); assert.ok(log.length > 4 && !log.some((l) => l.id === 'tribreath'));
    const h = C(); h.m.hp = h.m.maxHp * 0.4; h.run(P(0, 4), ATTACK_GAP + 2);
    assert.equal(h.log[0].id, 'tribreath');
});

test('炎ブレス: 正面 60 度だけ。三つ首の炎は正面 180 度で、背後は当たらない。壁のかげにも届かない', () => {
    const at = (id, x, z, walls) => { const g = flameGame(x, z, walls); g.bossAttackLand({}, CH(id), { x: 0, z: 0 }, { x: 0, z: 1 }, 5); return g.hit().length; };
    assert.equal(at('breath', 0, 10), 1); assert.equal(at('breath', 8, 8), 0, '45 度は、外'); assert.equal(at('breath', 0, 15), 0, '届かない距離');
    assert.equal(at('tribreath', 8, 1), 1); assert.equal(at('tribreath', 0, -2), 0, '背後');
    const wall = { minX: -2, maxX: 2, minZ: 4, maxZ: 5 };
    assert.equal(at('breath', 0, 10, [wall]), 0, '壁のかげ'); assert.equal(at('breath', 0, 3, [wall]), 1, '壁の手前');
    assert.equal(at('breath', 0, 10, [{ ...wall, blocksProjectiles: false }]), 1, '水などの低い物は、さえぎらない');
    assert.equal(wallBetween({ x: 0, z: 0 }, { x: 0, z: 0 }, [wall]), false);
    const g = flameGame(0, 10); g.bossAttackLand({}, CH('breath'), { x: 0, z: 0 }, { x: 0, z: 1 }, 10);
    assert.equal(g.hit()[0][1], 1.5); assert.equal(g.hit()[0][2].inflict.type, 'burn'); assert.equal(g.hit()[0][2].regenDelay, 5); assert.ok(g.hits.length > 5, '炎の粒');
});

test('炎の予告: 口元の炎が、ブレスは 1 つ・三つ首は 3 つ。向きは始めに決まり、撃つと消える。隙の間は、受けるダメージが増える', () => {
    for (const [id, heads, scale] of [['breath', 1, 1.3], ['tribreath', 3, 1.5]]) {
        const { m, scene, log, run } = C(id), p = P(0, 6); m.hp = m.maxHp * 0.4;
        run(p, ATTACK_GAP + 0.1);
        assert.equal(m.slamMesh.children.length, heads * 2, '芯と、まわりの炎'); p.x = 6; p.z = 0;
        run(p, CH(id).windup); assert.equal(log.length, 1); assert.ok(log[0].dir.z > 0.99, '向きは変わらない');
        assert.equal(scene.items.size, 0); assert.equal(m.damageTakenScale, scale);
    }
});

test('毒針: 2〜5 マス離れたときだけ。3 本が扇形に飛び、同じ印を共有する（当たるのは 1 本まで）', () => {
    const near = C('needle'); near.run(P(0, 6), 4); assert.equal(near.log.length, 0, '近いと使わない');
    const far = C('needle'); far.run(P(0, 12), ATTACK_GAP + 0.3); assert.equal(far.m.slamMesh.children.length, 5, '針 3 本（1 本目の節＋2 本と節）');
    far.run(P(0, 12), 0.6); assert.equal(far.log.length, 1);
    const g = Object.assign(Object.create(bossAttackMethods), { player: P(0, 12), projectiles: [], scene: { add() {} }, sound: {}, monsterAttackValue: () => 100 });
    g.bossAttackLand({ x: 0, z: 0, floorY: 0, baseScaleY: 3.2 }, CH('needle'), { x: 0, z: 0 }, { x: 0, z: 1 }, 12);
    const [l, c, r] = g.projectiles; assert.equal(g.projectiles.length, 3);
    assert.ok(Math.abs(c.dirX) < 1e-9 && c.damage === 60); assert.ok(Math.abs(l.dirX + r.dirX) < 1e-9 && Math.abs(Math.asin(r.dirX) * 180 / Math.PI - 12) < 0.01);
    assert.ok(l.volley && l.volley === c.volley && c.volley === r.volley); assert.equal(c.inflict.type, 'poison');
});

test('攻撃ごとの状態異常: 確率で決まり、力尽きていれば、かからない', () => {
    const got = [], g = Object.assign(Object.create(combatMethods), { player: { hp: 10 }, applyPlayerStatus: (t) => got.push(t) }), old = Math.random;
    try {
        Math.random = () => 0.49; g.rollInflict(CH('breath').inflict); Math.random = () => 0.51; g.rollInflict(CH('breath').inflict);
        Math.random = () => 0; g.rollInflict(undefined); g.player.hp = 0; g.rollInflict(CH('needle').inflict);
    } finally { Math.random = old; }
    assert.deepEqual(got, ['burn']);
});

// ---- フェンリル（2026-12-30）----
const F = (id) => boss(id, 'fenrir'), FE = (id) => defs.fenrir.attacks.find((a) => a.id === id);

test('フェンリル: 専用の 5 つ。狼の追い方（速さ・仲間の合流）は残る。最初は必ず氷のつぶて。遠吠えは HP 半分未満だけで、切ったら、次の攻撃で必ず 1 回', () => {
    const { m, log, run } = F();
    assert.deepEqual(m.profile.attacks.map((a) => a.id), ['bite', 'charge', 'iceshard', 'icebreath', 'howl']);
    assert.ok(m.profile.relentless && m.profile.pack && m.profile.lifesteal > 0); assert.equal(m.aiType, 'pack_chase');
    run(P(0, 4), 30); assert.ok(log.length > 4 && !log.some((l) => l.id === 'howl'));
    assert.equal(log[0].id, 'iceshard', '近くにいても、最初の 1 回は撃つ'); assert.equal(log.filter((l) => l.id === 'iceshard').length, 1, '2 回目からは、離れているときだけ');
    m.hp = m.maxHp * 0.4; const n = log.length; run(P(0, 4), 6); assert.equal(log[n].id, 'howl');
});

test('氷のつぶて: 3 本が 12 度ずつ開いて飛び、当たるのは 1 本まで。30% で鈍足。青い氷の形で、掲げた氷は、撃つと消える', () => {
    const f = F('iceshard'); f.run(P(0, 12), ATTACK_GAP + 0.3); assert.equal(f.m.slamMesh.children.length, 5, '氷 3 本（1 本目のかけら＋2 本とかけら）');
    f.run(P(0, 12), 0.6); assert.equal(f.log.length, 1); assert.equal(f.scene.items.size, 0);
    const g = Object.assign(Object.create(bossAttackMethods), { player: P(0, 12), projectiles: [], scene: { add() {} }, sound: {}, monsterAttackValue: () => 100 });
    g.bossAttackLand({ x: 0, z: 0, floorY: 0, baseScaleY: 4 }, FE('iceshard'), { x: 0, z: 0 }, { x: 0, z: 1 }, 12);
    const [l, c, r] = g.projectiles; assert.equal(g.projectiles.length, 3); assert.equal(c.damage, 100); assert.equal(c.color, 0x8fdcff); assert.ok(c.noSpin);
    assert.ok(Math.abs(Math.asin(r.dirX) * 180 / Math.PI - 12) < 0.01 && Math.abs(l.dirX + r.dirX) < 1e-9); assert.ok(l.volley && l.volley === c.volley && c.volley === r.volley);
    assert.deepEqual(c.inflict, { type: 'slow', chance: 0.3, t: 4, scale: 0.55 });
});

test('高速突進: HP 半分以上は 1 回。半分未満なら、0.5 秒で向き直って 2 回走り、隙は 2 回目のあと', () => {
    const dashes = (hp) => { const f = F('charge'), p = P(0, 15); f.m.baseSpeed = 0; f.m.hp = f.m.maxHp * hp; let n = 0, was = 'idle', winds = [], t0 = 0; f.run(p, 5.4, () => { const s = f.m.bossAtk.state; if (s !== was) { if (s === 'dash') { n++; winds.push(f.m.clock - t0); } if (s === 'wind') t0 = f.m.clock; if (s === 'dash') { p.x = 15; p.z = 20; } was = s; } }); return { ...f, n, winds }; };
    assert.equal(dashes(1).n, 1);
    const two = dashes(0.4); assert.equal(two.n, 2);
    assert.ok(Math.abs(two.winds[0] - 0.7) < 0.05 && Math.abs(two.winds[1] - 0.5) < 0.05, `${two.winds}`);
    assert.ok(two.m.x > 8, '2 回目は、動いたプレイヤーのほうへ向き直る'); assert.equal(two.scene.items.size, 0);
});

test('高速突進: 1 回目で壁に当たれば、2 回目は走らず、1.8 秒の隙', () => {
    const f = F('charge'); f.m.hp = f.m.maxHp * 0.4;
    f.run(P(0, 15), ATTACK_GAP + 1.6, null, [{ minX: -5, maxX: 5, minZ: 8, maxZ: 9 }]);
    assert.ok(f.log.some((l) => l.id === 'wall')); assert.equal(f.m.bossAtk.state, 'rest'); assert.equal(f.m.damageTakenScale, 1.3); assert.ok(f.m.z < 8);
});

test('氷ブレス: 正面 60 度・壁のかげには届かない。当たると、70% で鈍足（0.55 倍・4 秒）', () => {
    const at = (x, z, walls) => { const g = flameGame(x, z, walls); g.bossAttackLand({}, FE('icebreath'), { x: 0, z: 0 }, { x: 0, z: 1 }, 5); return g.hit(); };
    assert.equal(at(8, 8).length, 0); assert.equal(at(0, 10, [{ minX: -2, maxX: 2, minZ: 4, maxZ: 5 }]).length, 0);
    assert.deepEqual(at(0, 10)[0][2].inflict, { type: 'slow', chance: 0.7, t: 4, scale: 0.55 });
});

// ---- アークメイジ（2026-12-30）----
const AM = (id) => { const a = boss(id, 'archmage'); a.m.blinkTimer = 1e9; return a; }, AE = (id) => defs.archmage.attacks.find((a) => a.id === id);

test('アークメイジ: 赤い輪の攻撃はなくし、最初は魔法弾、そのあとは 炎 → 氷 → 雷 の順。三重魔法は HP 半分未満だけで、切ったら必ず 1 回', () => {
    const { m, log, run } = AM(); assert.equal(m.profile.slam, undefined); assert.ok(m.profile.blink);
    run(P(0, 6), 40); assert.equal(log[0].id, 'bolt');
    const magic = log.slice(1).map((l) => l.id); assert.ok(magic.length >= 6); magic.forEach((id, i) => assert.equal(id, ['flame', 'wave', 'thunder'][i % 3]));
    m.hp = m.maxHp * 0.4; const n = log.length; run(P(0, 6), 6); assert.equal(log[n].id, 'triple');
});

test('三重魔法: 炎・氷・雷を 0.8 秒ずつ、狙い直して続けて出す。隙は、全部終わってから 2.5 秒（1.5 倍）', () => {
    const f = AM(), p = P(0, 6); f.m.hp = f.m.maxHp * 0.4; f.m.bossAtk = { state: 'idle', timer: 0, gap: 0, cools: {}, used: { bolt: true }, atk: null };
    f.run(p, 0.1); assert.equal(f.log[0].id, 'triple'); assert.ok(f.m.orbMesh); p.x = 6; p.z = 0;
    f.run(p, 2.5); assert.deepEqual(f.log.map((l) => l.id), ['triple', 'flame', 'wave', 'thunder']);
    const t = f.log.map((l) => l.t); for (const i of [2, 3]) assert.ok(Math.abs(t[i] - t[i - 1] - 0.8) < 0.05);
    assert.ok(f.log[2].dir.x > 0.99, '狙い直す'); assert.equal(f.m.bossAtk.state, 'rest'); assert.equal(f.m.damageTakenScale, 1.5);
    assert.equal(f.scene.items.size, 0, '予告も、玉も残らない'); assert.equal(f.m.orbMesh, null);
    f.run(p, 2.6); assert.equal(f.m.damageTakenScale, 1); assert.ok(!f.m.bossAtk.combo);
});

test('予備動作の玉: 属性ごとに色が違い、倒れると、玉も消える', () => {
    const color = (id) => { const f = AM(id); f.m.bossAtk = { state: 'idle', timer: 0, gap: 0, cools: {}, used: {}, seq: AE(id).seq, atk: null }; f.run(P(0, 6), 0.1); assert.equal(f.scene.items.size, 2); const c = f.m.orbMesh.children[0].material.color.getHex(); f.m.clearSlam(); assert.equal(f.scene.items.size, 0); return c; };
    assert.equal(new Set(['flame', 'wave', 'thunder'].map((id) => color(id))).size, 3);
});

test('攻撃と隙の間は、瞬間移動も、結界の張り直しもしない。その予兆の間は、攻撃を始めない', () => {
    const f = AM(), p = { ...P(0, 6), angle: 0 }; f.m.ward = { warn: 1.5, cool: 15, absorb: 0.1 }; f.m.setWard = (s, t) => { f.m.wardState = s; f.m.wardTimer = t; }; f.m.blinkTimer = 0; f.m.wardState = 'cool'; f.m.wardTimer = 0;
    f.m.bossAtk = { state: 'rest', timer: 1, gap: 0, cools: {}, used: {}, atk: AE('thunder') };
    f.run(p, 0.9); assert.equal(f.m.blinkState, 'idle'); assert.equal(f.m.wardState, 'cool'); assert.equal(f.m.z, 0);
    f.run(p, 0.3); assert.equal(f.m.wardState, 'warn'); assert.equal(f.m.blinkState, 'wind');
    const n = f.log.length; f.run(p, 1.2); assert.equal(f.log.length, n); assert.equal(f.m.bossAtk.state, 'idle');
});

test('氷の波は正面 90 度、雷の帯は正面の細い帯。どちらも壁のかげには届かない。専用の攻撃では、体当たりの沈黙が付かない', () => {
    const at = (id, x, z, walls) => { const g = flameGame(x, z, walls); g.bossAttackLand({}, AE(id), { x: 0, z: 0 }, { x: 0, z: 1 }, 5); return g.hit().length; };
    assert.equal(at('wave', 5, 7), 1); assert.equal(at('wave', 7, 5), 0); assert.equal(at('thunder', 1, 18), 1); assert.equal(at('thunder', 3, 10), 0);
    const wall = { minX: -9, maxX: 9, minZ: 4, maxZ: 5 }; for (const id of ['wave', 'thunder']) assert.equal(at(id, 0, 10, [wall]), 0, id);
    const got = [], g = Object.assign(Object.create(combatMethods), { player: { hp: 10 }, applyPlayerStatus: (t) => got.push(t) }), old = Math.random, owner = { profile: AM().m.profile };
    try { Math.random = () => 0; g.onPlayerHitBy(owner, 5, true); assert.deepEqual(got, []); g.onPlayerHitBy(owner, 5); assert.deepEqual(got, ['silence']); } finally { Math.random = old; }
});

// ---- ゴブリンエンペラー（2026-12-30）----
const GE = (id) => defs.goblin_emperor.attacks.find((a) => a.id === id);
const E = (n = 0, only) => { const e = boss(only, 'goblin_emperor'); e.men = n; e.m.minionCountHook = () => e.men; e.m.speed = e.m.baseSpeed = 0; return e; };

test('ゴブリンエンペラー: 赤い輪と、一定間隔の召喚はなくし、最初は軍団召喚。手下が多い間は呼ばない。親衛隊は HP 半分で 1 回だけ', () => {
    const e = E(4), p = P(0, 4); assert.equal(e.m.profile.slam, undefined); assert.ok(!e.m.profile.summon); assert.ok(e.m.profile.enrage);
    e.run(p, 20); assert.ok(e.log.length > 3 && !e.log.some((l) => ['legion', 'guards', 'volley'].includes(l.id)), '4 体いる間は、呼ばない');
    const f = E(1); f.run(p, 40); assert.equal(f.log[0].id, 'legion'); assert.ok(!f.log.some((l) => l.id === 'guards'));
    f.m.hp = f.m.maxHp * 0.4; const n = f.log.length; f.run(p, 50); assert.equal(f.log.filter((l) => l.id === 'guards').length, 1); assert.ok(f.log.slice(n, n + 2).some((l) => l.id === 'guards'));
});

test('矢の雨: 足元を狙い直しながら 3 回（1.0 秒、続けて 0.7 秒ずつ）。輪の中に矢が降り、終わると残らない', () => {
    const e = E(1, null), p = P(0, 12); e.m.profile = { ...e.m.profile, attacks: [GE('rain'), GE('volley')] };
    e.run(p, ATTACK_GAP + 0.9); const arrows = e.m.slamMesh.children.filter((o) => o.userData.fall != null); assert.ok(arrows.length > 10 && arrows.every((o) => o.visible)); const z = arrows[0].position.z;
    e.run(p, 0.05); assert.ok(arrows[0].position.z < z, '降りてくる'); e.run(p, 0.1); p.x = 5; e.run(p, 1.5);
    assert.deepEqual(e.log.map((l) => l.id), ['rain', 'volley', 'volley', 'volley']); assert.ok(Math.abs(e.log[2].t - e.log[1].t - 0.7) < 0.05); assert.equal(e.log[1].pos.x, 0); assert.equal(e.log[3].pos.x, 5);
    assert.equal(e.scene.items.size, 0); assert.equal(e.m.bossAtk.state, 'rest');
});

test('手下が全滅すると、2 秒ひるむ（1.5 倍）。攻撃の途中なら、終わってから。1 度に 1 回', () => {
    const e = E(2, 'sweep'), p = P(0, 4); e.run(p, ATTACK_GAP + 0.3); assert.equal(e.m.bossAtk.state, 'wind'); e.men = 0; e.run(p, 0.2);
    assert.equal(e.m.bossAtk.state, 'wind', '攻撃は、続ける'); e.run(p, 0.5 + 1.2); assert.deepEqual(e.log.map((l) => l.id), ['sweep', 'stagger']);
    assert.equal(e.m.damageTakenScale, 1.5); e.run(p, 2.1); assert.equal(e.m.damageTakenScale, 1); e.run(p, 8); assert.equal(e.log.filter((l) => l.id === 'stagger').length, 1);
    const c = boss(null, 'cyclops'); c.m.minionCountHook = () => 0; c.run(p, 5); assert.ok(!c.log.some((l) => l.id === 'stagger'));
});

test('号令: 手下だけを 6 秒強める（速さと攻撃 1.3 倍）。召喚は、ソルジャーとアーチャーを 1 体ずつ', () => {
    const own = {}, mine = { active: true, minionOf: own }, other = { active: true }, pop = [], called = [];
    const g = Object.assign(Object.create(bossAttackMethods), { player: P(0, 30), monsters: [mine, other], sound: {}, shakeCamera() {}, slamAttack() {}, addPopup: (t) => pop.push(t), summonMinion: (o, type, max) => called.push([type, max]) });
    g.bossAttackLand(own, GE('command'), { x: 0, z: 0 }, { x: 0, z: 1 }, 30); assert.deepEqual(mine.rally, { t: 6, rate: 1.3 }); assert.equal(other.rally, undefined); assert.equal(pop.length, 1);
    g.bossAttackLand(own, GE('legion'), { x: 0, z: 0 }, { x: 0, z: 1 }, 5); assert.deepEqual(called, [['goblin_soldier', 4], ['goblin_archer', 4]]);
    const s = boss(null, 'goblin_soldier'), t = boss(null, 'goblin_soldier'); for (const x of [s, t]) { x.m.speed = 2; x.m.baseSpeed = 2; } s.m.rally = { t: 6, rate: 1.3 };
    s.run(P(0, 9), 1); t.run(P(0, 9), 1); assert.ok(s.m.z > t.m.z * 1.2, `${s.m.z} > ${t.m.z}`); s.run(P(0, 30), 5.2); assert.equal(s.m.rally, null);
});

// ---- リッチ（2026-12-30）----
const LI = (id) => defs.lich.attacks.find((a) => a.id === id), L = (n = 0, only) => { const e = boss(only, 'lich'); e.men = n; e.m.minionCountHook = () => e.men; e.m.ward = null; e.m.speed = e.m.baseSpeed = 0; e.m.bossAttackHook = (o, a, pos, d) => e.log.push({ id: a.id + (a.phase ? `:${a.phase}` : ''), t: e.m.clock, pos: { ...pos }, a }); return e; };
const { bossPoolMethods } = await import(path.join(dir, 'game/bossPools.js'));

test('リッチ: 最初は死者召喚。魂喰いは、手下がいて、HP が 9 割未満のときだけ。冥府の沼は HP 半分で必ず 1 回', () => {
    const e = L(0), p = P(0, 4); assert.equal(e.m.profile.slam, undefined); assert.ok(!e.m.profile.summon);
    e.m.hp = e.m.maxHp * 0.8; e.run(p, 30); assert.equal(e.log[0].id, 'raise'); assert.ok(!e.log.some((l) => /devour|abyss/.test(l.id)), '手下がいない');
    const f = L(2); f.run(p, 30); assert.ok(!f.log.some((l) => /devour|raise/.test(l.id)), 'HP が満タン近く・手下が多い');
    f.m.hp = f.m.maxHp * 0.4; const n = f.log.length; f.run(p, 6); assert.ok(f.log.slice(n, n + 3).some((l) => l.id === 'abyss')); f.run(p, 25); assert.ok(f.log.some((l) => l.id === 'devour'));
});

test('魂喰い: 2 秒後に吸い取る。予備動作の間に手下がいなくなると、失敗して 2.5 秒の隙（1.5 倍）。玉は残らない', () => {
    const ok = L(2, 'devour'), p = P(0, 6); ok.m.hp = ok.m.maxHp * 0.5; ok.run(p, ATTACK_GAP + 0.1); assert.ok(ok.m.orbMesh); ok.run(p, 2.0); assert.deepEqual(ok.log.map((l) => l.id), ['devour:start', 'devour']); assert.equal(ok.scene.items.size, 0);
    const ng = L(2, 'devour'); ng.m.hp = ng.m.maxHp * 0.5; ng.run(p, ATTACK_GAP + 1); ng.men = 0; ng.run(p, 0.1); assert.deepEqual(ng.log.map((l) => l.id), ['devour:start', 'devour:fail']);
    assert.equal(ng.m.damageTakenScale, 1.5); assert.equal(ng.scene.items.size, 0); ng.run(p, 2.2); assert.equal(ng.m.bossAtk.state, 'rest'); ng.run(p, 0.4); assert.equal(ng.m.damageTakenScale, 1);
});

const poolGame = (x, z) => { const pop = []; const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods, ...bossPoolMethods }), { player: { ...P(x, z), hp: 100 }, monsters: [], pop, bossPools: [], scene: { n: 0, add() { this.n++; }, remove() { this.n--; } }, sound: {}, shakeCamera() {}, particles: { spawnBurst() {} }, isFloating: () => false, isInsideWall: () => false, addPopup: (t) => pop.push(t), playerDie: (t) => pop.push(t), hits: 0, dealSlam() { this.hits++; } }); return g; };

test('冥府の沼: 輪は 4 つで、すき間がある。どれに入っても当たるのは 1 回。跡に、沼が 4 つ残る', () => {
    const e = L(2, 'abyss'); e.m.hp = e.m.maxHp * 0.4; e.run(P(0, 6), ATTACK_GAP + 1.7); const pos = e.log[0].pos; assert.equal(pos.more.length, 3); for (const o of pos.more) assert.ok(Math.abs(Math.hypot(o.x, o.z - 6) - 7) < 1e-6); assert.equal(e.scene.items.size, 0);
    const own = { active: true }, at = (o) => { const g = poolGame(o.x, o.z); g.bossAttackLand(own, LI('abyss'), pos, { x: 0, z: 1 }, 5); return g; };
    for (const o of [pos, ...pos.more]) { const g = at(o); assert.equal(g.hits, 1); assert.equal(g.bossPools.length, 4); }
    const [a, b] = pos.more; assert.equal(at({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }).hits, 0, '外の輪の間は、すき間');
});

test('沼: 入っている間だけ毎秒 4。重なっても 1 つ分。浮遊中は受けない。8 秒で消え、作った敵が倒れても消える', () => {
    const own = { active: true }, make = () => { const g = poolGame(0, 0); for (let i = 0; i < 2; i++) g.spawnBossPool(own, 0, 0, 3.4, { t: 8, dps: 4 }); return g; }, run = (g, s) => { for (let t = 0; t < s - 1e-9; t += 0.05) g.updateBossPools(0.05); };
    const g = make(); run(g, 2); assert.equal(g.player.hp, 92); g.player.x = 5; run(g, 2); assert.equal(g.player.hp, 92); run(g, 4.2); assert.equal(g.bossPools.length, 0); assert.equal(g.scene.n, 0);
    const f = make(); f.isFloating = () => true; run(f, 2); assert.equal(f.player.hp, 100); own.active = false; run(f, 0.1); assert.equal(f.bossPools.length, 0); own.active = true;
    const d = make(); d.player.hp = 1; run(d, 0.1); assert.ok(d.pop.some((t) => /力尽きた/.test(t)));
});

test('魂喰いの回復: 手下 1 体につき最大 HP の 5%。自分の手下だけを吸い取り、最大 HP は超えない', () => {
    const g = poolGame(0, 9), own = { active: true, hp: 500, maxHp: 1000, x: 0, z: 0, floorY: 0 }, men = [1, 2].map(() => ({ active: true, minionOf: own, x: 0, z: 0 })), other = { active: true }; g.monsters = [...men, other];
    g.devourMinions(own, { ...LI('devour'), phase: 'start' }); assert.equal(men[0].drain, 2); assert.equal(own.hp, 500);
    g.devourMinions(own, LI('devour')); assert.equal(own.hp, 600); assert.ok(men.every((m) => !m.active) && other.active); own.hp = 990; men[0].active = true; g.devourMinions(own, LI('devour')); assert.equal(own.hp, 1000);
});

test('闇弾: 追ってくるが、急には曲がれない。4 秒で消え、壁に当たっても消える', () => {
    const shot = () => { const g = Object.assign(Object.create(bossAttackMethods), { player: P(0, 12), projectiles: [], scene: { add() {} }, sound: {}, monsterAttackValue: () => 100 }); g.bossAttackLand({ x: 0, z: 0, floorY: 0, baseScaleY: 2.6 }, LI('darkball'), { x: 0, z: 0 }, { x: 0, z: 1 }, 12); return g.projectiles[0]; };
    const fly = (b, p, s, walls = []) => { for (let t = 0; t < s && b.active; t += DT) { b.steer(p, 1, DT); b.update(DT, walls, null); } return b; };
    const b = fly(shot(), P(12, 6), 1); assert.ok(b.dirX > 0.7, '追ってくる'); assert.equal(b.damage, 110); const c = shot(); c.steer(P(0, -9), 1, 0.1); assert.ok(c.dirZ > 0.98, '急には、振り向けない');
    assert.equal(fly(shot(), P(0, 90), 3.9).active, true); assert.equal(fly(shot(), P(0, 90), 4.1).active, false); assert.equal(fly(shot(), P(0, 12), 2, [{ minX: -2, maxX: 2, minZ: 4, maxZ: 5 }]).active, false);
});

// ---- デュラハン（2026-12-30）----
const DU = (id) => defs.dullahan.attacks.find((a) => a.id === id), Du = (only) => { const e = boss(only, 'dullahan'); e.m.speed = e.m.baseSpeed = 0; return e; };
const { bossDoomMethods } = await import(path.join(dir, 'game/bossDoom.js'));

test('デュラハン: 瞬間移動と、前の突進はしない。向きを変えるのが遅い。死の宣告は、HP 半分で必ず 1 回', () => {
    const e = Du(), p = P(0, 6); assert.equal(e.m.profile.blink, undefined); assert.ok(!e.m.profile.charge); assert.equal(e.m.aiType, 'walk_chase');
    const f = Du('doom'); f.m.facing = 0; f.run(P(0, -6), 0.5); assert.ok(Math.abs(Math.abs(f.m.facing) - 0.8) < 0.05, '毎秒 1.6 ラジアン');
    const g = Du('doom'); g.run(p, 10); assert.equal(g.log.length, 0); g.m.hp = g.m.maxHp * 0.4; g.run(p, 20); assert.equal(g.log.filter((l) => l.id === 'doom').length, 1); g.run(p, 20); assert.equal(g.log.length, 2, '次は 30 秒後');
});

test('後ろ蹴り: 真後ろにいるときだけ、間を置かずに使う。後ろへ打ち、体の向きは変えない。正面・真横では使わない', () => {
    const e = Du('kick'); e.m.facing = 0; e.run(P(0, -3), 0.1); assert.equal(e.m.bossAtk.state, 'wind', '攻撃の間を待たない'); const face = e.m.facing; e.run(P(0, -3), 0.7); const l = e.log[0];
    assert.equal(l.id, 'kick'); assert.ok(l.dir.z < -0.95); assert.equal(e.m.facing, face); assert.ok(inFan(0, -3, l.dir, DU('kick'))); assert.ok(!inFan(3, 0, l.dir, DU('kick')), '真横は当たらない');
    for (const p of [P(0, 3), P(3, 0)]) { const f = Du('kick'); f.m.facing = 0; f.run(p, 6); assert.equal(f.log.length, 0); }
    const s = Du('slash'); s.m.facing = 0; s.m.profile.turn = 1e-6; s.run(P(0, -4), 5); assert.equal(s.log.length, 0, '馬上斬りは、背後には使わない');
});

test('騎馬突撃: まっすぐ 5 マス。HP 半分からは 2 回続け、隙は 2 回目のあとだけ', () => {
    const far = P(0, 60), e = Du('ride'); e.m.profile.attacks[0] = { ...DU('ride'), range: 99 }; e.run(far, ATTACK_GAP + 0.9 + 1.1); assert.ok(Math.abs(e.m.z - 20) < 0.5); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.3);
    const f = Du('ride'); f.m.profile.attacks[0] = { ...DU('ride'), range: 99 }; f.m.hp = f.m.maxHp * 0.4; f.run(far, ATTACK_GAP + 0.9 + 1.1); assert.equal(f.m.bossAtk.state, 'wind'); f.run(far, 0.6 + 1.0); assert.ok(f.m.z > 39); assert.equal(f.m.bossAtk.state, 'rest');
});

const throwHelm = () => { const own = { x: 0, z: 0, floorY: 0, baseScaleY: 3.2, active: true }, g = Object.assign(Object.create(bossAttackMethods), { player: P(0, 9), projectiles: [], scene: { add() {} }, sound: {}, monsterAttackValue: () => 100 }); g.bossAttackLand(own, DU('head'), { x: 0, z: 0 }, { x: 0, z: 1 }, 9); return { own, b: g.projectiles[0] }; };

test('首投げ: 4 マスで折り返して、手元に戻る。行きと帰りで 1 回ずつ当たる。壁でも折り返し、投げた敵が倒れたら消える', () => {
    const go = (b, s, walls = []) => { let far = 0; for (let t = 0; t < s && b.active; t += DT) { b.update(DT, walls, null); far = Math.max(far, b.z); } return far; };
    const { own, b } = throwHelm(); assert.equal(own.thrown, b); assert.equal(b.damage, 90); b.volley.hit = true; const far = go(b, 1.6); assert.ok(far >= 16 && far < 16.5); assert.equal(b.returning, true); assert.equal(b.volley.hit, false, '帰りも当たる'); go(b, 1.6); assert.equal(b.active, false); assert.ok(b.z < 1);
    const w = throwHelm().b; assert.ok(go(w, 4, [{ minX: -2, maxX: 2, minZ: 8, maxZ: 9 }]) < 9); assert.equal(w.active, false); assert.ok(w.z < 1, '壁で折り返して、戻る');
    const d = throwHelm(); go(d.b, 1.7); d.own.active = false; go(d.b, 0.05); assert.equal(d.b.active, false);
});

test('首投げ: 兜が戻るまで、動けず、受けるダメージ 1.3 倍', () => {
    const e = Du('head'), p = P(0, 9), b = { active: true }; e.m.bossAttackHook = () => { e.m.thrown = b; }; e.run(p, ATTACK_GAP + 0.9 + 3); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.3); b.active = false; e.run(p, 0.5); assert.equal(e.m.bossAtk.state, 'idle'); assert.equal(e.m.damageTakenScale, 1);
});

const doomGame = () => { const g = Object.assign(Object.create(bossDoomMethods), { player: { ...P(0, 5), hp: 100, maxHp: 200 }, sound: {}, particles: { spawnBurst() {} }, shakeCamera() {}, pop: [], addPopup(t) { this.pop.push(t); }, playerDie(t) { this.pop.push(t); } }), own = { name: 'デュラハン', active: true, hp: 350, maxHp: 700, x: 0, z: 0, bossAtk: {} }; g.startDoom(own, DU('doom')); return { g, own, run: (s) => { for (let t = 0; t < s - 1e-9; t += 0.05) g.updateBossDoom(0.05); } }; };

test('死の宣告: 10 秒で最大 HP の半分を失う。12% を削ると解けて、2.5 秒ひるむ。倒すと消える', () => {
    const a = doomGame(); assert.equal(a.g.doomLeft(), 84); assert.match(a.g.doomText(a.own), /10 秒.*84/); assert.equal(a.g.doomText({}), ''); a.run(9.9); assert.equal(a.g.player.hp, 100); a.run(0.2); assert.equal(a.g.player.hp, 0); assert.ok(a.g.pop.some((t) => /力尽きた/.test(t))); assert.equal(a.g.bossDoom, null);
    const b = doomGame(); b.run(5); b.own.hp -= 83; b.run(0.1); assert.ok(b.g.bossDoom); b.own.hp -= 1; b.run(0.1); assert.equal(b.g.bossDoom, null); assert.equal(b.own.bossAtk.stagger.sec, 2.5); b.run(10); assert.equal(b.g.player.hp, 100);
    const c = doomGame(); c.own.active = false; c.run(11); assert.equal(c.g.player.hp, 100);
    const e = Du('doom'); e.m.hp = e.m.maxHp * 0.4; e.m.bossAtk = { state: 'idle', timer: 0, gap: 9, cools: {}, used: {}, atk: null, stagger: b.own.bossAtk.stagger }; e.run(P(0, 5), 0.1); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.5); e.run(P(0, 5), 2.5); assert.equal(e.m.damageTakenScale, 1);
});

// ---- ヴァンパイアロード（2026-12-30）----
const VA = (id) => defs.vampire_lord.attacks.find((a) => a.id === id), Va = (...only) => { const e = boss(null, 'vampire_lord'); if (only.length) e.m.profile.attacks = e.m.profile.attacks.filter((a) => only.includes(a.id)); e.m.speed = e.m.baseSpeed = 0; e.miss = 0; e.m.bossNoteHook = (o, w) => { if (w === 'miss') e.miss++; }; return e; };

test('ヴァンパイアロード: 弾・前の瞬間移動・スケルトンの召喚はしない。歩いて近づく。最初はコウモリ、HP 半分で影の舞踏', () => {
    const e = Va(), p = { ...P(0, 6), angle: 0 }, f = e.m.profile; assert.ok(!f.shoot && !f.blink && !f.summon && !e.m.canShoot); assert.equal(e.m.aiType, 'walk_chase'); assert.equal(f.lifesteal, 0.35);
    e.run(p, 4); assert.equal(e.log[0].id, 'bats'); e.m.hp = e.m.maxHp * 0.4; const n = e.log.length; e.run(p, 12); assert.ok(e.log.slice(n).filter((l) => l.id === 'dance_step').length === 3);
});

test('影渡り: 離れていると使う。背後の影に沈んで消え、攻撃を受けず、影から現れて打つ。壁の中には出ない', () => {
    const e = Va('shadow'), p = { ...P(0, 12), angle: 0 }; e.run(p, ATTACK_GAP + 0.1); assert.deepEqual(e.m.bossAtk.pos, { x: 0, z: 13 }, 'angle 0 は -z を向くので、背後は +z'); assert.ok(!e.m.untouchable);
    e.run(p, 0.4); assert.ok(e.m.untouchable && e.m.cloaked); p.z = 7; e.run(p, 0.6); assert.equal(e.log.length, 1); assert.equal(e.m.z, 13, '影から出る'); assert.ok(!e.m.untouchable && !e.m.cloaked); assert.equal(e.m.damageTakenScale, 1.3); assert.equal(e.scene.items.size, 0);
    const w = Va('shadow'), q = { ...P(0, 12), angle: 0 }; w.run(q, ATTACK_GAP + 0.1, null, [{ minX: -9, maxX: 9, minZ: 13.3, maxZ: 18 }]); assert.equal(w.m.bossAtk.pos.z, 12.5, '壁の手前');
    const near = Va('shadow'); near.run({ ...P(0, 5), angle: 0 }, 6); assert.equal(near.log.length, 0);
    const d = Va('shadow'); d.run({ ...P(0, 12), angle: 0 }, ATTACK_GAP + 0.6); assert.ok(d.m.untouchable); endBossAttack(d.m); assert.ok(!d.m.untouchable && !d.m.cloaked, '途中でやめても、姿が戻る');
});

test('影の舞踏: 影渡りを 3 回。1 回ごとに狙い直し、最後に 2 秒の大きな隙', () => {
    const e = Va('dance', 'dance_step'), p = { ...P(0, 6), angle: 0 }; e.m.hp = e.m.maxHp * 0.4; e.run(p, ATTACK_GAP + 1.05); p.x = 9; e.run(p, 1.5); const s = e.log.filter((l) => l.id === 'dance_step'); assert.equal(s.length, 3); assert.equal(s[0].pos.x, 0); assert.equal(s[2].pos.x, 9); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.5); assert.ok(!e.m.untouchable);
});

test('吸血の牙: 当たると止まる。外すと 1.8 秒の隙（1.5 倍）。与えたダメージの 1.5 倍を回復する', () => {
    const hit = Va('fang'); hit.run(P(0, 5), ATTACK_GAP + 0.8 + 0.4); assert.equal(hit.log.length, 1); assert.ok(hit.m.z < 5); assert.equal(hit.miss, 0); assert.equal(hit.m.damageTakenScale, 1);
    const p = P(0, 5), ng = Va('fang'); ng.run(p, ATTACK_GAP + 0.65); p.x = 4; ng.run(p, 0.8); assert.equal(ng.log.length, 0); assert.equal(ng.miss, 1); assert.equal(ng.m.damageTakenScale, 1.5); ng.run(p, 1.2); assert.equal(ng.m.bossAtk.state, 'rest');
    const g = Object.assign(Object.create(bossAttackMethods), { player: { ...P(0, 2), hp: 100 }, sound: {}, particles: { spawnBurst() {} }, shakeCamera() {}, addPopup() {}, dealSlam() { this.player.hp -= 40; } }), own = { x: 0, z: 0, floorY: 0, hp: 300, maxHp: 608, profile: { lifesteal: 0.35 } };
    g.bossAttackLand(own, VA('fang'), { x: 0, z: 0 }, { x: 0, z: 1 }, 1); assert.equal(own.hp, 346, '40 × (1.5 − 0.35)。残りの 0.35 は、体当たりと同じ吸血の分'); own.hp = 600; g.bossDrain(own, 1.5, 40); assert.equal(own.hp, 608); own.hp = 0; g.bossDrain(own, 1.5, 40); assert.equal(own.hp, 0);
});

// ---- オーガキング（2026-12-30）----
const OG = (id) => defs.ogre_king.attacks.find((a) => a.id === id), Og = (hit, ...only) => { const e = boss(null, 'ogre_king'); if (only.length) e.m.profile.attacks = e.m.profile.attacks.filter((a) => only.includes(a.id)); e.m.speed = e.m.baseSpeed = 0; e.note = []; e.m.bossNoteHook = (o, w) => e.note.push(w); e.m.bossAttackHook = (o, a, pos, d) => { e.log.push({ id: a.id, t: e.m.clock, dir: d }); return hit; }; return e; };

test('オーガキング: 前の突進はしない。怒りは残る。大暴れは HP 半分で必ず 1 回、なぎ払い → 振り下ろし → 地割れの順', () => {
    const e = Og(true), p = P(0, 6); assert.ok(!e.m.profile.charge && e.m.profile.enrage); assert.equal(e.m.aiType, 'walk_chase'); e.run(p, 12); assert.ok(!e.log.some((l) => /^r/.test(l.id)));
    const f = Og(false, 'rampage', 'r_sweep', 'r_club', 'r_quake'); f.m.hp = f.m.maxHp * 0.4; f.run(p, ATTACK_GAP + 0.9 + 0.8 + 1.0 + 0.2); assert.deepEqual(f.log.map((l) => l.id), ['rampage', 'r_sweep', 'r_club', 'r_quake']);
    const gap = f.log.map((l) => l.t); assert.ok(Math.abs(gap[2] - gap[1] - 0.8) < 0.05 && Math.abs(gap[3] - gap[2] - 1.0) < 0.05); assert.deepEqual(f.note, [], '途中の振り下ろしは、刺さらない'); assert.equal(f.m.damageTakenScale, 1.5); f.run(p, 2.1); assert.equal(f.m.bossAtk.state, 'rest'); f.run(p, 0.6); assert.equal(f.m.damageTakenScale, 1);
});

test('棍棒の振り下ろし: 外すと刺さって 2.2 秒の隙（1.4 倍）。当たると 0.8 秒で、増えない', () => {
    const p = P(0, 6), ng = Og(false, 'club'); ng.run(p, ATTACK_GAP + 1.1); assert.deepEqual(ng.note, ['stuck']); assert.equal(ng.m.damageTakenScale, 1.4); ng.run(p, 1.9); assert.equal(ng.m.bossAtk.state, 'rest'); ng.run(p, 0.4); assert.equal(ng.m.bossAtk.state, 'idle');
    const ok = Og(true, 'club'); ok.run(p, ATTACK_GAP + 1.1); assert.deepEqual(ok.note, []); assert.equal(ok.m.damageTakenScale, 1); ok.run(p, 0.9); assert.equal(ok.m.bossAtk.state, 'idle');
    const at = (x, z) => { const g = poolGame(x, z); return [g.bossAttackLand({ active: true }, OG('club'), { x: 0, z: 0 }, { x: 0, z: 1 }, 5), g.hits]; }; assert.deepEqual(at(0, 9), [true, 1]); assert.deepEqual(at(2.5, 5), [false, 0]);
});

test('地割れ: 1.25〜3.75 マスだけ当たる。懐と、遠くは安全。床の内側は塗らない', () => {
    for (const [z, n] of [[3, 0], [4.9, 0], [6, 1], [14, 1], [15.5, 0]]) { const g = poolGame(0, z); g.bossAttackLand({ active: true }, OG('quake'), { x: 0, z: 0 }, { x: 0, z: 1 }, z); assert.equal(g.hits, n, String(z)); }
    const e = Og(true, 'quake'); e.run(P(0, 6), ATTACK_GAP + 0.3); assert.equal(e.m.slamMesh.children[0].geometry.parameters.innerRadius, 5); e.run(P(0, 6), 1.3); assert.equal(e.scene.items.size, 0);
});

test('岩盤投げ: 離れていると 2 個。1 個ごとに狙い直す', () => {
    const e = Og(true, 'slabs', 'slab'), p = P(0, 12); e.run(p, ATTACK_GAP + 1.05); p.x = 12; p.z = 0; e.run(p, 0.7); const s = e.log.filter((l) => l.id === 'slab'); assert.equal(s.length, 2); assert.ok(s[0].dir.z > 0.9 && s[1].dir.x > 0.9); const n = Og(true, 'slabs', 'slab'); n.run(P(0, 6), 5); assert.equal(n.log.length, 0);
});

test('突進で殴ったときの反撃: ボスは 0.3 倍、ふつうの敵は 0.5 倍', async () => {
    const { movementMethods } = await import(path.join(dir, 'game/movement.js')), rules = { combat: JSON.parse(fs.readFileSync('public/data/combat.json', 'utf-8')) };
    const took = (isBoss) => { let d = null; const g = { rules, player: {}, weaponClasses: {}, sound: { playAttack() {} }, getMeleeItem: () => null, isChargingAt: () => true, isHoveringDiver: () => false, useStamina() {}, staminaCost: () => 0, weaponWeight: () => 1, rollWeaponAttack: () => ({ damage: 0, kind: 'miss' }), accEffectsOf: () => [], takesCounter: movementMethods.takesCounter, monsterAttackValue: () => 100, playerTakeDamage: (n) => { d = n; }, addPopup() {}, notifyEnemyEngaged() {} }; movementMethods.resolveYsBump.call(g, { isBoss, x: 0, z: 0 }, 0, 1, 1); return d; };
    assert.equal(took(true), 30); assert.equal(took(false), 50);
});

// ---- ゴブリンキング（2026-12-30）----
const Gk = (hit, ...only) => { const e = boss(null, 'goblin_king'); if (only.length) e.m.profile.attacks = e.m.profile.attacks.filter((a) => only.includes(a.id)); e.m.speed = e.m.baseSpeed = 0; e.note = []; e.m.bossNoteHook = (o, w) => e.note.push(w); e.m.bossAttackHook = (o, a) => { e.log.push({ id: a.id, t: e.m.clock }); return hit; }; return e; };

test('ゴブリンキング: 定期の召喚はなく、怒りは残る。手下は、始めの 8 秒は呼ばない', () => {
    const e = Gk(true, 'call'), p = P(0, 4), n = []; assert.ok(!e.m.profile.summon && e.m.profile.enrage); e.m.minionCountHook = () => 0; e.m.summonHook = e.m.summonAttackHook = () => n.push(e.m.clock);
    e.run(p, 7.5); assert.notEqual(e.m.bossAtk.state, 'wind'); assert.equal(e.log.length, 0); e.run(p, 1); assert.equal(e.m.bossAtk.atk.id, 'call');
});

test('ゴブリンキング: 振り下ろしを外すと 2.5 秒の隙（1.4 倍）。二連斬りは HP 半分で必ず出て、なぎ払い → 振り下ろし', () => {
    const p = P(0, 4), ng = Gk(false, 'down'); ng.run(p, ATTACK_GAP + 1.3); assert.deepEqual(ng.note, ['stuck']); assert.equal(ng.m.damageTakenScale, 1.4); ng.run(p, 2.2); assert.equal(ng.m.bossAtk.state, 'rest'); ng.run(p, 0.4); assert.equal(ng.m.bossAtk.state, 'idle');
    const f = Gk(false); f.run(p, 5); assert.ok(!f.log.some((l) => /^f/.test(l.id)));
    const h = Gk(false, 'fury', 'f_sweep', 'f_down'); h.m.hp = h.m.maxHp * 0.4; h.run(p, ATTACK_GAP + 1.0 + 0.9 + 0.2); assert.deepEqual(h.log.map((l) => l.id), ['fury', 'f_sweep', 'f_down']); assert.deepEqual(h.note, []); assert.equal(h.m.damageTakenScale, 1.4);
});

test('武器が刺さった知らせは、武器の名前で出す', () => {
    for (const [id, w] of [['goblin_king', '大剣'], ['ogre_king', '棍棒']]) { const out = [], atk = defs[id].attacks.find((a) => a.miss); bossAttackMethods.bossNote.call({ addPopup: (t) => out.push(t) }, { x: 0, z: 0, bossAtk: { atk } }, 'stuck'); assert.deepEqual(out, [`${w}が床に刺さった！ 今だ！`]); }
});

// ---- 山賊のリーダー（2026-12-30）----
const Bl = (...only) => { const e = boss(null, 'bandit_leader'); if (only.length) e.m.profile.attacks = e.m.profile.attacks.filter((a) => only.includes(a.id)); e.m.speed = e.m.baseSpeed = 0; e.m.bossAttackHook = (o, a, pos, d) => { e.log.push({ id: a.id, t: e.m.clock, dir: d }); return false; }; return e; };

test('山賊のリーダー: 定期の召喚はなく、口笛と乱れ投げは HP 半分から。口笛は必ず先に出る', () => {
    const e = Bl(), p = P(0, 4); assert.ok(!e.m.profile.summon && e.m.profile.enrage); e.m.minionCountHook = () => 0; e.run(p, 12); assert.ok(e.log.some((l) => l.id === 'slash')); assert.ok(!e.log.some((l) => ['whistle', 'barrage', 'flurry'].includes(l.id)));
    const h = Bl(); h.m.minionCountHook = () => 0; h.m.hp = h.m.maxHp * 0.4; h.run(p, ATTACK_GAP + 0.3); assert.equal(h.m.bossAtk.atk.id, 'whistle');
});

test('山賊のリーダー: 連撃は 2 回で、終わると 2 秒の隙（1.3 倍）。ナイフは離れたときだけで、2 本・乱れ投げは 4 本', () => {
    const e = Bl('slashes', 'slash'); e.run(P(0, 4), ATTACK_GAP + 0.9 + 0.6 + 0.1); assert.deepEqual(e.log.map((l) => l.id), ['slashes', 'slash', 'slash']); assert.equal(e.m.damageTakenScale, 1.3); e.run(P(0, 4), 1.7); assert.equal(e.m.bossAtk.state, 'rest');
    const near = Bl('knives', 'knife'); near.run(P(0, 4), 5); assert.equal(near.log.length, 0);
    const f = Bl('knives', 'knife'), p = P(0, 12); f.run(p, ATTACK_GAP + 0.85); p.x = 12; p.z = 0; f.run(p, 0.6); const k = f.log.filter((l) => l.id === 'knife'); assert.equal(k.length, 2); assert.ok(k[0].dir.z > 0.9 && k[1].dir.x > 0.9);
    const b = Bl('barrage', 'flurry'); b.m.hp = b.m.maxHp * 0.4; b.run(P(0, 12), ATTACK_GAP + 0.9 + 1.5 + 0.2); assert.equal(b.log.filter((l) => l.id === 'flurry').length, 4); assert.equal(b.m.damageTakenScale, 1.3);
});

test('投げナイフ: 立体で、平たい面を向けたまま回って飛ぶ。当たるとスタミナの回復が止まる（持久力で短くなる）', () => {
    const a = defs.bandit_leader.attacks.find((x) => x.id === 'knife'), k = new Projectile(0, 0, 1, 0, false, a.speed, 5, { type: 'rock', shape: a.shape, radius: a.radius, regenDelay: a.regenDelay });
    assert.equal(k.regenDelay, 3); assert.equal(k.aura.children.length, 2); assert.ok(Math.abs(k.mesh.rotation.y + Math.PI / 2) < 1e-6); k.update(0.1, []); assert.ok(Math.abs(k.aura.rotation.z + 1.4) < 1e-6 && k.aura.rotation.x === 0);
    const g = { player: { abilities: { end: 10 } }, addPopup() {} }; combatMethods.delayStaminaRegen.call(g, 0); assert.equal(g.player.staminaPause, undefined); combatMethods.delayStaminaRegen.call(g, 3); assert.ok(Math.abs(g.player.staminaPause - 2.5) < 1e-9);
});

test('ボスへの反撃は 1 秒に 1 回まで（ふつうの敵は毎回）。予備動作・突進・隙の間は、触れても体当たりを受けない', async () => {
    const { movementMethods: V } = await import(path.join(dir, 'game/movement.js')), rules = { combat: JSON.parse(fs.readFileSync('public/data/combat.json', 'utf-8')) };
    const g = { rules, player: { bossCounterCooldown: 0, contactCooldown: 0.5 } }, b = { isBoss: true }; let n = 0, m = 0;
    for (let i = 0; i < 100; i++) { if (V.takesCounter.call(g, b)) n++; if (V.takesCounter.call(g, {})) m++; V.tickBumpCooldowns.call(g, 0.03); } assert.equal(n, 3); assert.equal(m, 100); assert.ok(g.player.contactCooldown <= 0);
    const touch = (state) => { let hit = 0; const h = { rules, player: { contactCooldown: 0 }, weaponClasses: {}, getMeleeItem: () => null, isChargingAt: () => false, isHoveringDiver: () => false, monsterAttackValue: () => 10, playerTakeDamage() { hit++; }, notifyEnemyEngaged() {} }; V.resolveYsBump.call(h, { isBoss: true, bossAtk: state && { state } }, 0, 1, 1); return [hit, h.player.contactCooldown]; };
    for (const s of ['wind', 'dash', 'rest']) assert.deepEqual(touch(s), [0, 0], s); for (const s of ['idle', null]) assert.deepEqual(touch(s), [1, 0.22], String(s));
});

// ---- 海賊船長（2026-12-31）----
const Pc = (...only) => { const e = boss(null, 'pirate_captain'); if (only.length) e.m.profile.attacks = e.m.profile.attacks.filter((a) => only.includes(a.id)); e.m.speed = e.m.baseSpeed = 0; e.note = []; e.m.bossNoteHook = (o, w) => e.note.push(w); e.m.bossAttackHook = (o, a) => { e.log.push(a.id); }; return e; };
const hitBy = (m, z, o = {}) => m.takeDamage(20, { x: 0, z, ...o });   // z = -1: 正面（+z 側）から / 1: 背後から

test('受け流しの構え: 合図 0.6 秒の間は通る。構えの間に正面から殴ると、防がれて、すぐ斬り返される', () => {
    const e = Pc('parry'), p = P(0, 3); e.run(p, ATTACK_GAP + 0.2); assert.equal(e.m.bossAtk.state, 'wind'); assert.deepEqual(e.note, ['parry']);
    let hp = e.m.hp; hitBy(e.m, -1, { melee: true }); assert.ok(e.m.hp < hp); e.m.knockback.set(0, 0, 0);
    e.run(p, 0.6); assert.equal(e.m.bossAtk.state, 'guard'); assert.ok(e.m.slamMesh); hp = e.m.hp; assert.equal(hitBy(e.m, -1, { melee: true }), false); assert.equal(e.m.hp, hp); assert.ok(e.m.lastParried); assert.equal(e.m.knockback.lengthSq(), 0);
    e.run(p, 0.05); assert.deepEqual(e.log, ['parry']); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1); assert.equal(e.scene.items.size, 0);
});

test('受け流しの構え: 魔法・矢は弾くだけ。背後と燃焼は通る。何もされずに終わると 2 秒の隙（1.4 倍）', () => {
    const e = Pc('parry'), p = P(0, 3); e.run(p, ATTACK_GAP + 0.8); const hp = e.m.hp;
    hitBy(e.m, -1, { magic: true }); hitBy(e.m, -1, { magic: false }); assert.equal(e.m.hp, hp); assert.equal(e.m.applyStatus({ type: 'burn', duration: 3, dps: 2 }), false);
    hitBy(e.m, 1, { melee: true }); assert.ok(e.m.hp < hp); assert.ok(!e.m.lastParried); e.m.knockback.set(0, 0, 0); const h2 = e.m.hp; e.m.takeDamage(3, null); assert.ok(e.m.hp < h2);
    e.run(p, 1.5); assert.deepEqual(e.log, []); assert.deepEqual(e.note, ['parry', 'parryEnd']); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.4); e.run(p, 2.1); assert.equal(e.m.damageTakenScale, 1);
});

test('斬り返しは、届く距離だけ。海賊の部下は、HP 半分から 2 人', () => {
    const a = defs.pirate_captain.attacks.find((x) => x.id === 'parry'); for (const [d, n] of [[3, 1], [8, 0]]) { const g = poolGame(0, d); g.bossAttackLand({ active: true }, a, { x: 0, z: 0 }, { x: 0, z: 1 }, d); assert.equal(g.hits, n); }
    const e = Pc(); e.m.minionCountHook = () => 0; e.run(P(0, 3), 10); assert.ok(!e.log.includes('crew')); const h = Pc(); h.m.minionCountHook = () => 0; h.m.hp = h.m.maxHp * 0.4; h.run(P(0, 3), ATTACK_GAP + 0.2); assert.equal(h.m.bossAtk.atk.id, 'crew');
});
