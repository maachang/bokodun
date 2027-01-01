// スライムエンペラーの専用の攻撃（enemies.json の attacks）と、分裂（js/monster/bossLeapSplit.js・js/game/bossSplit.js）のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const dir = copyGameModules('slimeemp-');
const { Monster } = await import(path.join(dir, 'entities.js'));
const { ATTACK_GAP } = await import(path.join(dir, 'monster/bossAttacks.js'));
const { combatMethods } = await import(path.join(dir, 'game/combat.js'));
const { bossAttackMethods } = await import(path.join(dir, 'game/bossAttack.js'));
const { bossEggMethods } = await import(path.join(dir, 'game/bossEggs.js'));
const { bossSplitMethods } = await import(path.join(dir, 'game/bossSplit.js'));
const defs = JSON.parse(fs.readFileSync('public/data/enemies.json', 'utf-8')), ID = 'slime_emperor';
const tex = new Proxy({}, { get: () => ({}) }), DT = 1 / 60, A = (id) => defs[ID].attacks.find((a) => a.id === id);

// ゲームと王を、つないで動かす。only: 使う攻撃 / walls: 壁
function game({ only, hp = 1, z = 10, walls = [] } = {}) {
    const def = structuredClone({ ...defs[ID], id: ID });
    if (only) def.attacks = def.attacks.filter((a) => only.includes(a.id));
    const m = new Monster(ID, 0, 0, tex, def), pop = [], hits = [];
    const scene = { add(o) { o.parent = scene; }, remove() {} };
    const g = Object.assign(Object.create({ ...combatMethods, ...bossAttackMethods, ...bossEggMethods, ...bossSplitMethods }), {
        player: { x: 0, z, radius: 0.4, floorY: 0, hp: 1000 }, monsters: [m], colliders: walls, projectiles: [], scene, sound: { playSpellHit() {}, playBigExplosion() {} }, textures: tex, enemyDefinitions: defs, particles: { spawnBurst() {} },
        shakeCamera() {}, addPopup: (t) => pop.push(t), isInsideWall: () => false, monsterTerrainBlocked: () => false, getFloorHeight: () => 0, isFloating: () => false,
        monsterAttackValue: () => 16, requestHitStop() {}, notifyEnemyEngaged() {}, onEnemyDefeated() {}, dealSlam(o, mult, k, opt) { hits.push(opt.label); }
    });
    g.attachMonsterHooks(m); m.speed = m.baseSpeed = 0; m.hp = Math.floor(m.maxHp * hp);
    const run = (sec, each) => { for (let t = 0; t < sec; t += DT) { m.state = 'chase'; m.update(DT, g.player, walls, [], null, scene, 1); each?.(); } };
    return { g, m, pop, hits, run, pieces: () => g.splitPieces(m) };
}
const SPLIT = ATTACK_GAP + 1.6;   // 分かれ終わるまで

test('専用の攻撃を全部使う。自動回復・一定間隔の召喚はない', () => {
    const e = game({ hp: 0.2 }), used = new Set(), pr = e.m.profile;
    assert.ok(!pr.regen && !pr.summon); assert.equal(pr.aiType, 'walk_chase');
    let t = 0;
    e.run(200, () => { t += DT; used.add(e.m.bossAtk?.atk?.id); e.g.player.z = e.m.z + (t % 24 < 12 ? 4 : 11); });
    for (const a of defs[ID].attacks) assert.ok(used.has(a.id), `${a.id} を使う`);
});

test('のしかかり: プレイヤーの手前へ跳んで落ち、潰れて隙ができる。走って離れれば当たらない', () => {
    const e = game({ only: ['press'] }); let high = 0;
    e.run(ATTACK_GAP + 1.1, () => { high = Math.max(high, e.m.baseY); });
    assert.deepEqual(e.hits, ['のしかかり']); assert.ok(Math.abs(e.m.z - 8.8) < 0.01, `z=${e.m.z}`); assert.ok(high > 2.5);
    assert.equal(e.m.damageTakenScale, 1.3); assert.ok(e.m.sprite.scale.y < e.m.baseScaleY * 0.7); assert.equal(e.m.baseY, 0);
    const f = game({ only: ['press'] }); f.run(ATTACK_GAP + 1.1, () => { if (f.m.bossAtk?.state === 'wind') f.g.player.z = 13.5; }); assert.equal(f.hits.length, 0);
});

test('のしかかり: 壁は跳び越えず、手前に落ちる', () => {
    const e = game({ only: ['press'], walls: [{ minX: -20, maxX: 20, minZ: 5, maxZ: 6 }] });
    e.run(ATTACK_GAP + 1.2); assert.ok(e.m.z < 5, `z=${e.m.z}`);
});

test('粘液は 3 つ飛び、鈍足 3 秒。ぷるぷる波は 1.75 マスまで', () => {
    const e = game({ only: ['spit'] }); e.run(ATTACK_GAP + 0.9);
    assert.equal(e.g.projectiles.length, 3); assert.ok(e.g.projectiles.every((p) => p.shape === 'slime' && p.inflict.type === 'slow' && p.inflict.t === 3));
    const at = (z) => { const g = game({ z }); g.g.bossAttackLand(g.m, A('wobble'), { x: 0, z: 0 }, { x: 0, z: 1 }, z); return g.hits.length; };
    assert.equal(at(6.9), 1); assert.equal(at(7.2), 0);
});

test('召喚は、ふつうのスライムを 2 体。残っている間は呼ばない', () => {
    const e = game({ only: ['call'] }); e.run(60);
    assert.deepEqual(e.g.monsters.filter((o) => o.minionOf === e.m).map((o) => o.type).sort(), ['slime', 'slime']);
});

test('分裂: HP 25% 未満で 1 回だけ。3 体に分かれ、その間、王は魔法も受けない', () => {
    const no = game({ only: ['split'], hp: 0.3 }); no.run(6); assert.equal(no.pieces().length, 0);
    const e = game({ only: ['split'], hp: 0.2 }), hp = e.m.hp; e.run(SPLIT);
    assert.equal(e.pieces().length, 3); assert.ok(e.pieces().every((o) => o.type === 'slime' && o.noChest && o.baseScaleY < e.m.baseScaleY)); assert.ok(e.m.untouchable && e.m.cloaked);
    e.pieces().forEach((o) => { o.x = 50; });
    e.g.areaHit(0, 0, { blastRadius: 5, element: 'ice', name: 'x' }, 30); e.g.blastAt(0, 0, 5, 30); assert.equal(e.m.hp, hp);
});

test('10 秒以内に全部倒すと、4 秒ひるむ（1.5 倍）。2 回目の分裂はない', () => {
    const e = game({ only: ['split'], hp: 0.2 }), hp = e.m.hp; e.run(SPLIT);
    e.pieces().slice(1).forEach((o) => { o.active = false; }); e.run(0.2); assert.equal(e.m.bossAtk.state, 'split', '1 体残っている間は、戻らない');
    e.pieces()[0].active = false; e.run(0.05);
    assert.ok(!e.m.untouchable && !e.m.cloaked && !e.m.splitApart); assert.equal(e.m.damageTakenScale, 1.5); assert.ok(e.m.bossAtk.timer > 3.8); assert.equal(e.m.hp, hp);
    assert.ok(e.pop.some((t) => /今だ/.test(t))); e.run(20); assert.equal(e.pieces().length, 0);
});

test('残すと、10 秒で合体し、1 体につき最大 HP の 8% を回復する', () => {
    const e = game({ only: ['split'], hp: 0.2 }), hp = e.m.hp; e.run(SPLIT); e.pieces()[0].active = false;
    e.run(9); assert.ok(e.m.untouchable); e.run(1); assert.ok(!e.m.untouchable); assert.equal(e.pieces().length, 0);
    assert.equal(e.m.hp, hp + Math.round(e.m.maxHp * 0.16)); assert.equal(e.m.damageTakenScale, 1); assert.ok(e.pop.some((t) => /合体した/.test(t)));
});
