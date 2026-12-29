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

function boss(only) {
    const def = { ...defs.cyclops, id: 'cyclops' };
    if (only) def.attacks = def.attacks.filter((a) => a.id === only);
    const m = new Monster('cyclops', 0, 0, tex, def);
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    const log = [];
    m.state = 'chase'; m.speed = 0;
    m.bossAttackHook = (o, a, pos, d, dist) => log.push({ id: a.id, t: m.clock, pos: { ...pos }, dir: d, dist });
    m.clock = 0;
    const run = (player, sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, player, [], [], null, scene, 1); each?.(); } };
    return { m, scene, log, run };
}
const P = (x, z = 0) => ({ x, z, radius: 0.4, floorY: 0 });

test('サイクロプス: 3 つの攻撃があり、突進はしない。数値がそろっている', () => {
    const { m } = boss();
    assert.deepEqual(m.profile.attacks.map((a) => a.id), ['slam', 'rock', 'stomp']);
    assert.equal(m.profile.charge, null);
    assert.equal(m.aiType, 'walk_chase');
    for (const d of Object.values(defs)) for (const a of d.attacks ?? []) {
        assert.ok(['slam', 'rock', 'stomp'].includes(a.kind) && a.name, a.id);
        for (const k of ['range', 'windup', 'radius', 'mult', 'cool', 'rest']) assert.ok(a[k] > 0, `${d.id} ${a.id} ${k}`);
        if (a.kind === 'rock') assert.ok(a.speed > 0);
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
