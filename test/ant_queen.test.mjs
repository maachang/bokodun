// アント女王の専用の攻撃（enemies.json の attacks）と、卵（js/game/bossEggs.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('antqueen-');
const { Monster } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const { bossPoolMethods } = await import(path.join(dir, 'game/bossPools.js'));
const { bossEggMethods } = await import(path.join(dir, 'game/bossEggs.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8')), ID = 'ant_queen';
const tex = new Proxy({}, { get: () => ({}) }), DT = 1 / 60, A = (id) => defs[ID].attacks.find((a) => a.id === id);

// ゲームと女王を、つないで動かす。only: 使う攻撃 / wall: 壁の中かを返す関数
function game({ only, hp = 1, x = 0, z = 14, wall = () => false } = {}) {
    const def = structuredClone({ ...defs[ID], id: ID });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id) || a.step);
    const m = new Monster(ID, 0, 0, tex, def), items = new Set(), pop = [], hits = [];
    const scene = { items, add(o) { items.add(o); o.parent = scene; }, remove(o) { items.delete(o); } };
    const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods, ...bossPoolMethods, ...bossEggMethods }), {
        player: { x, z, radius: 0.4, floorY: 0, hp: 1000 }, monsters: [m], colliders: [], scene, sound: {}, textures: tex, enemyDefinitions: defs, particles: { spawnBurst() {} },
        shakeCamera() {}, addPopup: (t) => pop.push(t), isInsideWall: wall, monsterTerrainBlocked: () => false, getFloorHeight: () => 0, isFloating: () => false,
        dealSlam(o, mult, k, opt) { hits.push(opt.label); }
    });
    g.attachMonsterHooks(m); m.speed = m.baseSpeed = 0; m.hp = m.maxHp * hp;
    const run = (sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.x = m.z = 0; m.update(DT, g.player, [], [], null, scene, 1); g.updateBossEggs(DT); g.updateBossPools(DT); each?.(); } };
    const men = () => g.monsters.filter((o) => o.minionOf === m && o.active);
    return { g, m, pop, hits, scene, run, men };
}
const LAID = ATTACK_GAP + 1.3;   // 卵を産み終わるまで

test('専用の攻撃を全部使う。自動回復・一定間隔の召喚はなく、触れただけでは毒にならない', () => {
    const e = game({ hp: 0.4 }), used = new Set(), pr = e.m.profile;
    assert.ok(!pr.regen && !pr.summon); assert.deepEqual(pr.inflict, []); assert.equal(pr.aiType, 'walk_chase'); assert.equal(A('acid').inflict.type, 'poison');
    let t = 0;
    e.run(240, () => { t += DT; e.m.hp = e.m.maxHp * 0.4; used.add(e.m.bossAtk?.atk?.id).add(e.m.bossAtk?.combo?.a.id); e.g.player.z = t % 24 < 12 ? 4 : 10; });
    for (const a of defs[ID].attacks) assert.ok(used.has(a.id), `${a.id} を使う`);
});

test('産卵: 3 つ産み、6 秒でアントポーン 3 体になる。残っている間は、次を産まない', () => {
    const e = game({ only: ['lay'] }); e.run(LAID);
    assert.equal(e.g.bossEggs.length, 3); assert.ok(e.g.bossEggs.every((o) => o.type === 'ant_pawn' && Math.abs(Math.hypot(o.x, o.z) - 7) < 0.01)); assert.equal(e.men().length, 0);
    const at = e.g.bossEggs.map((o) => [o.x, o.z]); e.run(5.5); assert.equal(e.g.bossEggs.length, 3);
    e.run(0.6); assert.equal(e.g.bossEggs.length, 0); assert.deepEqual(e.men().map((o) => o.type), ['ant_pawn', 'ant_pawn', 'ant_pawn']); assert.ok(e.men().every((o) => at.some(([x, z]) => Math.hypot(o.x - x, o.z - z) < 0.01)), '卵のあった所に出る');
    assert.ok(e.men().every((o) => o.noChest)); e.run(40); assert.equal(e.g.bossEggs.length, 0); assert.equal(e.men().length, 3);
});

test('卵は、踏むと割れる（離れている・浮いている間は割れない）。全部割ると、女王が 3 秒ひるむ', () => {
    const e = game({ only: ['lay'] }); e.run(LAID);
    const eggs = [...e.g.bossEggs], step = (o, off = 0) => { e.g.player.x = o.x + off; e.g.player.z = o.z; e.run(0.05); };
    step(eggs[0], 1.6); assert.equal(e.g.bossEggs.length, 3); e.g.isFloating = () => true; step(eggs[0]); assert.equal(e.g.bossEggs.length, 3); e.g.isFloating = () => false;
    step(eggs[0]); assert.equal(e.g.bossEggs.length, 2); step(eggs[1]); e.run(1.2); assert.equal(e.m.damageTakenScale, 1, '1 つ残っている間は、ひるまない');
    step(eggs[2]); e.run(0.1); assert.equal(e.g.bossEggs.length, 0); assert.equal(e.m.damageTakenScale, 1.5); assert.ok(e.m.bossAtk.timer > 2.7);
    assert.ok(e.pop.some((t) => /兵を失って/.test(t))); assert.equal(e.men().length, 0); assert.ok(eggs.every((o) => !e.scene.items.has(o.mesh)), '画面に残らない');
});

test('かえった手下を全滅させても、ひるむ。女王が倒れると、卵は消える', () => {
    const e = game({ only: ['lay'] }); e.run(LAID + 6.2); assert.equal(e.men().length, 3); e.men().slice(1).forEach((o) => { o.active = false; }); e.run(0.2); assert.equal(e.m.damageTakenScale, 1);
    e.men()[0].active = false; e.run(0.1); assert.equal(e.m.damageTakenScale, 1.5);
    const d = game({ only: ['lay'] }); d.run(LAID); const eggs = [...d.g.bossEggs]; d.m.active = false; d.g.updateBossEggs(DT); assert.equal(d.g.bossEggs.length, 0); assert.ok(eggs.every((o) => !d.scene.items.has(o.mesh))); assert.equal(d.men().length, 0);
});

test('HP が半分未満なら、卵の 1 つがアントナイト。壁の中には産まない', () => {
    const e = game({ only: ['lay'], hp: 0.4 }); e.run(LAID); assert.deepEqual(e.g.bossEggs.map((o) => o.type).sort(), ['ant_knight', 'ant_pawn', 'ant_pawn']);
    const w = game({ only: ['lay'], wall: (x, z) => Math.hypot(x, z) > 4 }); w.run(LAID); assert.equal(w.g.bossEggs.length, 3); assert.ok(w.g.bossEggs.every((o) => Math.hypot(o.x, o.z) <= 4));
});

test('女王の号令: HP 半分未満で使い、まわり 2 マスに当たり、手下が 8 秒速くなる', () => {
    const full = game({ only: ['decree'], z: 6 }); full.run(8); assert.equal(full.hits.length, 0);
    const e = game({ only: ['decree'], hp: 0.4, z: 6 }), ant = e.g.summonMinion(e.m, 'ant_pawn', 3); e.run(ATTACK_GAP + 1.5); assert.deepEqual(e.hits, ['女王の号令']); assert.deepEqual(ant.rally, { t: 8, rate: 1.3 }); assert.ok(e.m.bossAtk.timer > 1.2);
    const far = game({ only: ['decree'], hp: 0.4, z: 8.5 }); far.run(ATTACK_GAP + 1.5); assert.equal(far.hits.length, 0);
});

test('蟻酸: 輪 3 つに酸の沼が残り、4 秒で消える。鉤爪は 2 回で、背後と遠くは安全', () => {
    const e = game({ only: ['acid'], z: 9 }); e.run(ATTACK_GAP + 1.3); assert.deepEqual(e.hits, ['蟻酸']); assert.equal(e.g.bossPools.length, 3); assert.ok(e.g.bossPools.every((o) => o.look.name === '酸の沼')); e.run(4.1); assert.equal(e.g.bossPools.length, 0);
    const c = game({ only: ['claws'], z: 4 }); c.run(ATTACK_GAP + 1.4); assert.deepEqual(c.hits, ['鉤爪', '鉤爪']);
    const at = (z) => { const g = game({ z }); g.g.bossAttackLand(g.m, A('claw'), { x: 0, z: 0 }, { x: 0, z: 1 }, Math.abs(z)); return g.hits.length; };
    assert.equal(at(5), 1); assert.equal(at(6.2), 0); assert.equal(at(-3), 0);
});

test('飛びかかりは、壁に当たると 2 秒の隙', () => {
    assert.equal(A('leap').wallRest, 2); assert.equal(A('leap').kind, 'charge');
    const m = new Monster(ID, 0, 0, tex, { ...structuredClone(defs[ID]), id: ID, attacks: [A('leap')] }); let walls = 0; m.bossWallHook = () => walls++;
    for (let t = 0; t < ATTACK_GAP + 1.5; t += DT) { m.state = 'chase'; m.update(DT, { x: 0, z: 12, radius: 0.4, floorY: 0 }, [{ minX: -20, maxX: 20, minZ: 6, maxZ: 7 }], [], null, { add() {}, remove() {} }, 1); if (walls) break; }
    assert.equal(walls, 1); assert.equal(m.bossAtk.state, 'rest'); assert.equal(m.bossAtk.timer, 2); assert.equal(m.damageTakenScale, 1.3);
});
