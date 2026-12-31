// ノーライフキング 2 体（沼城の王・森の魔女）の専用の攻撃と復活（enemies.json の attacks・revive）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('nolifeking-');
const { Monster } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const { bossPoolMethods } = await import(path.join(dir, 'game/bossPools.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8'));
const tex = new Proxy({}, { get: () => ({}) }), DT = 1 / 60, KING = 'no_life_king', WITCH = 'no_life_king_f';
const A = (id, atk) => defs[id].attacks.find((a) => a.id === atk);
const P = (x, z) => ({ x, z, radius: 0.4, floorY: 0 });

function boss(id, { only, hp = 1, revived } = {}) {
    const def = structuredClone({ ...defs[id], id });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id) || a.step);
    const m = new Monster(id, 0, 0, tex, def), log = [], note = [], shots = [];
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    m.speed = m.baseSpeed = 0; m.hp = m.maxHp * hp; m.revived = revived; m.clock = 0;
    m.bossAttackHook = (o, a) => { log.push({ id: a.id, t: m.clock }); };
    m.bossNoteHook = (o, w) => note.push(w);
    const run = (p, sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, p, [], shots, null, scene, 1); each?.(); } };
    return { m, log, note, scene, shots, run };
}
function land(id, atk, x, z, pos = { x: 0, z: 0 }) {
    const hits = [], pools = [], owner = { active: true, hp: 100, maxHp: 1000, x: 0, z: 0, floorY: 0, baseScaleY: 3, profile: { lifesteal: 0.35 } };
    const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods, ...bossPoolMethods }), {
        player: { ...P(x, z), hp: 1000 }, projectiles: [], colliders: [], scene: { add() {}, remove() {} }, sound: {}, particles: { spawnBurst() {} }, monsterAttackValue: () => 30,
        shakeCamera() {}, isFloating: () => false, isInsideWall: () => false, addPopup() {}, dealSlam(o, mult, k, opt) { hits.push(opt); this.player.hp -= 30 * mult; }, spawnBossPool: (o, px, pz, r, pool) => pools.push(pool.kind)
    });
    g.bossAttackLand(owner, A(id, atk), pos, { x: 0, z: 1 }, Math.hypot(x, z));
    return { hits, pools, owner, g };
}

test('2 体は、強さが同じで、攻撃は別。魔法弾と、足元を叩く汎用の攻撃は使わない', () => {
    assert.deepEqual(defs[KING].stats, defs[WITCH].stats);
    const ids = (id) => defs[id].attacks.map((a) => a.id);
    assert.ok(!ids(KING).some((i) => ids(WITCH).includes(i)));
    for (const id of [KING, WITCH]) { const e = boss(id); assert.ok(!e.m.profile.shoot && !e.m.profile.slam); assert.equal(e.m.profile.aiType, 'ranged_maintain'); assert.ok(e.m.profile.lifesteal > 0, '触れたときの吸血は残る'); assert.ok(!defs[id].attacks.some((a) => a.kind === 'summon'), '手下は呼ばない'); }
});

test('専用の攻撃を、全部使う（近くと遠くを行き来したとき）', () => {
    for (const id of [KING, WITCH]) {
        const e = boss(id, { hp: 0.4, revived: true }), p = P(0, 4);
        e.run(p, 260, () => { e.m.hp = e.m.maxHp * 0.4; p.z = e.m.clock % 24 < 12 ? 4 : 10; });
        for (const a of defs[id].attacks) assert.ok(e.log.some((l) => l.id === a.id), `${id}: ${a.id} を使う`);
        assert.equal(e.shots.length, 0);
    }
});

test('1 回だけ、2 秒で、HP 50% に立ち上がる。復活後だけの攻撃を、そのあと最初に使い、3 秒の隙', () => {
    for (const [id, atk, n] of [[KING, 'realm', 3], [WITCH, 'cauldron', 3]]) {
        const e = boss(id), p = P(0, 6), k = { x: 0, z: 1 };
        e.run(p, 40, () => { e.m.hp = e.m.maxHp; }); assert.ok(!e.log.some((l) => l.id === atk), '復活の前は使わない');
        assert.equal(e.m.takeDamage(1e5, k), false); assert.equal(e.m.hp, Math.round(e.m.maxHp / 2)); assert.equal(e.m.slamMesh, null);
        const from = e.log.length; e.run(p, 1.9); assert.equal(e.m.takeDamage(500, k), false); assert.equal(e.m.untouchable, true);
        e.run(p, 0.2); assert.equal(e.m.untouchable, false); assert.deepEqual(e.note.slice(-2), ['revive', 'revived']);
        e.run(p, 7, () => { if (e.m.bossAtk.state === 'rest' && e.log.length > from + n) assert.equal(e.m.damageTakenScale, 1.5); });
        assert.deepEqual(e.log.slice(from).map((l) => l.id), [atk, ...A(id, atk).steps]); assert.equal(A(id, atk).rest, 3);
        assert.equal(e.m.takeDamage(1e5, k), true, '2 回目は倒れる');
    }
});

test('死者の国: 外側 → 内側 → 外側。近づく・離れる・近づくで、全部よけられる', () => {
    assert.deepEqual(A(KING, 'realm').steps, ['realm_out', 'realm_in', 'realm_out']);
    assert.equal(land(KING, 'realm_out', 0, 4).hits.length, 0); assert.equal(land(KING, 'realm_out', 0, 9).hits.length, 1);
    assert.equal(land(KING, 'realm_in', 0, 4).hits.length, 1); assert.equal(land(KING, 'realm_in', 0, 9).hits.length, 0);
    const outer = A(KING, 'realm_out'), inner = A(KING, 'realm_in'); assert.ok(outer.inner < inner.radius && inner.radius - outer.inner <= 2, '行き来する距離は短い');
});

test('死の杖・命すすり: 与えた分だけ回復する。外れたら回復しない', () => {
    for (const [id, atk] of [[KING, 'staff'], [WITCH, 'suck']]) {
        const dealt = Math.round(30 * A(id, atk).mult);
        const hit = land(id, atk, 0, 5); assert.equal(hit.hits.length, 1); assert.equal(hit.owner.hp, 100 + Math.round(dealt * 0.65), '触れたときの吸血（0.35）と合わせて 1 倍');
        const miss = land(id, atk, 5, 5); assert.equal(miss.hits.length, 0); assert.equal(miss.owner.hp, 100);
    }
});

test('薬を飲む: HP 半分未満だけ。最大 HP の 4% を殴ると、瓶が割れて 3 秒の隙。殴らなければ 10% 回復', () => {
    const full = boss(WITCH, { only: ['drink'] }); full.run(P(0, 6), 10); assert.equal(full.log.length, 0);
    const e = boss(WITCH, { only: ['drink'], hp: 0.4 }), p = P(0, 6); e.run(p, ATTACK_GAP + 0.3);
    assert.deepEqual(e.note, ['drink']); assert.ok(e.m.slamMesh, '瓶を掲げる');
    e.m.takeDamage(e.m.maxHp * 0.03, { x: 0, z: 0 }); e.run(p, 0.1); assert.equal(e.m.bossAtk.state, 'wind', '3% では割れない');
    e.m.takeDamage(e.m.maxHp * 0.015, { x: 0, z: 0 }); e.run(p, 0.1); assert.deepEqual(e.note, ['drink', 'drinkBroken']); assert.equal(e.m.bossAtk.state, 'rest'); assert.equal(e.m.damageTakenScale, 1.5); assert.equal(e.m.slamMesh, null);
    e.run(p, 2.7); assert.equal(e.m.bossAtk.state, 'rest'); e.run(p, 0.3); assert.equal(e.m.bossAtk.state, 'idle'); assert.equal(e.log.length, 0);
    const ok = boss(WITCH, { only: ['drink'], hp: 0.4 }); ok.run(p, ATTACK_GAP + 2.7); assert.deepEqual(ok.log.map((l) => l.id), ['drink']);
    assert.equal(land(WITCH, 'drink', 0, 6).owner.hp, 200);
});

test('瓶: 毒は霧、火は 3 か所の燃える床が残る。高笑いは、呪いと沈黙を、別々に決める', () => {
    assert.deepEqual(land(WITCH, 'poison', 0, 6, { x: 0, z: 6 }).pools, ['poison']);
    assert.deepEqual(land(WITCH, 'fire', 0, 6, { x: 0, z: 6, more: [{ x: 7, z: 6 }, { x: -7, z: 6 }] }).pools, ['fire', 'fire', 'fire']);
    const got = [], r = Math.random; Math.random = () => 0;
    try { combatMethods.rollInflict.call({ player: { hp: 10 }, applyPlayerStatus: (t) => got.push(t) }, A(WITCH, 'laugh').inflict); combatMethods.rollInflict.call({ player: { hp: 10 }, applyPlayerStatus: (t) => got.push(t) }, A(KING, 'hands').inflict); } finally { Math.random = r; }
    assert.deepEqual(got, ['curse', 'silence', 'slow']);
});

test('骨の手・瓶は、予備動作の終わりに動いて見え、片付くと残らない', () => {
    for (const [id, atk] of [[KING, 'hands'], [WITCH, 'fire'], [WITCH, 'poison']]) {
        const e = boss(id, { only: [atk] }), p = P(0, 8); e.run(p, ATTACK_GAP + 0.2);
        const props = () => e.m.slamMesh.children.filter((o) => o.userData.rise || o.userData.toss);
        assert.ok(props().length && props().every((o) => !o.visible), atk);
        while (e.m.bossAtk.timer > 0.06) e.run(p, DT * 0.9);
        const spots = 1 + (A(id, atk).more?.n ?? 0); assert.equal(props().length, spots * (atk === 'hands' ? 3 : 1)); assert.ok(props().every((o) => o.visible));
        if (atk !== 'hands') { const o = props()[0]; assert.ok(Math.hypot(o.position.x, o.position.y) < 1.2, '輪の中心へ届く'); }
        e.run(p, 0.2); assert.equal(e.m.slamMesh, null); assert.equal(e.scene.items.size, 0);
    }
});

test('気づいたあとは、部屋の端まで離れても見失わず、近づいてくる。暗い城・壁の向こうでも同じ。煙玉は効く。リッチは、これまでどおり', () => {
    const go = (id, z, sec, { state = 'chase', walls = [], buffs } = {}) => {
        const m = new Monster(id, 0, 0, tex, { ...defs[id], id }); m.state = state; m.profile.attacks = null;
        for (let t = 0; t < sec; t += DT) m.update(DT, { ...P(0, z), buffs }, walls, [], null, { add() {}, remove() {} }, 0.7);
        return m;
    };
    for (const id of [KING, WITCH]) {
        const m = go(id, 90, 6); assert.equal(m.state, 'chase', id); assert.ok(m.z > m.speed * 1.4 * 5, `${id} ${m.z}`);
        assert.equal(go(id, 40, 6, { walls: [{ minX: -50, maxX: 50, minZ: 20, maxZ: 21 }] }).state, 'chase', '壁の向こう');
        assert.equal(go(id, 40, 1, { state: 'unaware' }).state, 'unaware', '気づく距離は変わらない');
        assert.equal(go(id, 40, 1, { buffs: { smoke: { t: 9 } } }).state, 'unaware', '煙玉');
    }
    const lich = go('lich', 40, 6); assert.equal(lich.state, 'unaware'); assert.ok(Math.abs(lich.z) < 1);
});
