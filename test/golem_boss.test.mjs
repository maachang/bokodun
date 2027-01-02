// ミスリルゴーレム・ダイヤモンドゴーレムの専用の攻撃と、最終 30 階の封印の結界のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const D = (f) => JSON.parse(fs.readFileSync(path.join('public/data', f), 'utf-8'));
const dir = copyGameModules('golemboss-');
const { Monster } = await import(path.join(dir, 'entities.js'));
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const defs = D('enemies.json'), deep = D('deepDungeons.json'), tex = new Proxy({}, { get: () => ({}) }), DT = 1 / 60, MI = 'mithril_golem', DI = 'diamond_golem', LORD = 'demon_lord';
const A = (id, atk) => defs[id].attacks.find((a) => a.id === atk);
const P = (x, z) => ({ x, z, radius: 0.4, floorY: 0, hp: 100, status: {} });
const FRONT = { x: 0, z: -1, melee: true };   // +z にいるプレイヤーが、正面から殴る

function boss(id, { only, hp = 1 } = {}) {
    const def = structuredClone({ ...defs[id], id });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id) || a.step);
    const m = new Monster(id, 0, 0, tex, def), log = [], note = [];
    const scene = { items: new Set(), add(o) { this.items.add(o); o.parent = scene; }, remove(o) { this.items.delete(o); } };
    m.speed = m.baseSpeed = 0; m.hp = m.maxHp * hp; m.clock = 0;
    m.bossAttackHook = (o, a) => { log.push(a.id); };
    m.bossNoteHook = (o, w) => note.push(w);
    const run = (p, sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.clock += DT; m.update(DT, p, [], [], null, scene, 1); each?.(); } };
    return { m, log, note, scene, run };
}
const hit = (m, n) => { const h = m.hp; m.hardLimit = 0; m.takeDamage(n, FRONT, 0); return h - m.hp; };

test('2 体とも、専用の攻撃を全部使う。汎用の範囲攻撃・自動回復は使わない', () => {
    for (const id of [MI, DI]) {
        const e = boss(id, { hp: 0.4 }), p = P(0, 4), used = new Set();
        assert.ok(!e.m.profile.slam && !e.m.profile.regen && e.m.profile.guard);
        e.run(p, 900, () => { e.m.hp = e.m.maxHp * 0.4; used.add(e.m.bossAtk?.atk?.id).add(e.m.bossAtk?.combo?.a.id); e.m.x = e.m.z = 0; p.z = e.m.clock % 24 < 12 ? 4 : 10; });
        for (const a of defs[id].attacks) assert.ok(used.has(a.id), `${id}: ${a.id} を使う`);
    }
});

test('大きな攻撃のあとの隙は、正面の守りが開く。予備動作の間と、隙のあとは、防がれる', () => {
    for (const [id, atk] of [[MI, 'iron'], [MI, 'shock'], [DI, 'crystal'], [DI, 'quake']]) {
        const a = A(id, atk), e = boss(id, { only: [atk] }), p = P(0, 5);
        e.run(p, ATTACK_GAP + a.windup / 2); assert.equal(e.m.bossAtk.state, 'wind', atk); assert.equal(hit(e.m, 40), 10, `${atk}: 予備動作`);
        e.run(p, a.windup / 2 + 0.2); assert.equal(e.m.bossAtk.state, 'rest', atk); assert.equal(hit(e.m, 40), 40, `${atk}: 隙`);
        e.run(p, a.rest); assert.equal(e.m.bossAtk.state, 'idle'); assert.equal(hit(e.m, 40), 10, `${atk}: 隙のあと`);
    }
});

test('噴射突進: HP 半分未満だけ。壁に当たると 2.5 秒、守りが開く', () => {
    const full = boss(MI, { only: ['jet'] }); full.run(P(0, 6), 6); assert.equal(full.log.length, 0);
    const e = boss(MI, { only: ['jet'], hp: 0.4 }); e.m.checkWallCollision = (x, z) => z > 8;
    for (let t = 0; t < 8 && e.m.bossAtk?.state !== 'rest'; t += DT) e.run(P(0, 6), DT);
    assert.equal(e.m.bossAtk.state, 'rest'); assert.ok(e.m.bossAtk.timer > 2.4); assert.equal(e.m.guardDown, true);
});

test('自己修復: 3 秒で 10% 回復。その間は守りが開き、4% を殴ると止まって 3 秒の隙。バリアの間は使わない', () => {
    const e = boss(DI, { only: ['repair'], hp: 0.4 }), p = P(0, 4); e.run(p, ATTACK_GAP + 1);
    assert.deepEqual(e.note, ['repair']); assert.equal(e.m.guardDown, true);
    hit(e.m, e.m.maxHp * 0.05); e.run(p, 0.1);
    assert.deepEqual(e.note, ['repair', 'repairBroken']); assert.equal(e.m.bossAtk.state, 'rest'); assert.ok(e.m.bossAtk.timer > 2.8); assert.equal(e.m.guardDown, true); assert.equal(e.log.length, 0); assert.equal(e.scene.items.size, 0);
    const f = boss(DI, { only: ['repair'], hp: 0.4 }); f.run(p, ATTACK_GAP + 3.2); assert.deepEqual(f.log, ['repair']);
    const w = boss(DI, { only: ['repair'], hp: 0.4 }); w.m.ward = { up: 99, warn: 1, cool: 9, absorb: 1 }; w.m.wardState = 'up'; w.m.wardTimer = 99; w.run(p, 6); assert.equal(w.note.length, 0);
});

test('結晶の雨: 輪 4 つに、立体の結晶が降る。片付くと残らない', () => {
    const e = boss(DI, { only: ['rain'] }), p = P(0, 8); e.run(p, ATTACK_GAP + 1);
    assert.equal(e.m.bossAtk.pos.more.length, 3); assert.equal(e.m.slamMesh.children.filter((o) => o.userData.fall != null).length, 16);
    e.run(p, 0.6); assert.equal(e.m.slamMesh, null); assert.equal(e.scene.items.size, 0);
});

function floor30(ids, mapId = 'final_30') {
    const g = Object.assign(Object.create(GameEngine.prototype), { deepDefs: deep, currentMapId: mapId, log: [], monsters: [], player: P(0, 8), sound: {}, particles: { spawnBurst() {} }, shakeCamera() {}, addPopup(s) { this.log.push(s); } });
    ids.forEach((id, i) => { const m = new Monster(id, i * 40, 0, tex, { ...defs[id], id }); m.type = id; m.profile.attacks = null; m.shootTimer = 99; g.applyDeepBoss(m); g.monsters.push(m); });
    g.run = (sec) => { for (let t = 0; t < sec; t += DT) { g.updateBossSeal(DT); g.monsters[0].update(DT, g.player, [], [], null, { add() {}, remove() {} }, 1); } };
    return g;
}
test('30 階の封印: デーモンロードは、ゴーレム 2 体を倒すまで動かず、狙われない。倒すと 3 秒で割れて、追ってくる', () => {
    const g = floor30([LORD, MI, DI]), [m, a, b] = g.monsters;
    g.run(5); assert.ok(m.sealed && m.untouchable && m.sealMesh); assert.equal(m.state, 'unaware'); assert.equal(m.z, 0); assert.equal(m.appearAlpha, 1);
    assert.equal(g.log.filter((s) => s.includes('先に守護者を倒せ')).length, 1, '近づくと、知らせる');
    g.bgmDef = { bossRange: 999 }; assert.ok(!g.bossBarChoose().includes(m), 'HP バーは、まだ出さない');
    a.active = false; a.hp = 0; g.run(1); assert.equal(m.sealed.t, null, '1 体では、割れない');
    b.active = false; b.hp = 0; g.run(2.8); assert.ok(m.sealed); assert.equal(m.z, 0);
    g.run(0.4); assert.equal(m.sealed, null); assert.equal(m.untouchable, false); assert.equal(m.sealMesh, null);
    g.run(1); assert.equal(m.state, 'chase'); assert.ok(Math.hypot(m.x, m.z) > 0, '動き出す（距離を保って、横へ動くこともある）'); assert.ok(g.bossBarChoose().includes(m));
});
test('30 階以外のデーモンロードと、ゴーレムには、封印がない', () => {
    assert.ok(!floor30([LORD], 'cathedral_crypt').monsters[0].sealed); assert.ok(!floor30([MI, DI]).monsters.some((m) => m.sealed));
});
