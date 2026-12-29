// 敵の防御の能力: 硬質・結界・反射（public/js/game/enemyDefense.js・public/js/monster/ward.js。docs/enemy-spec.md「特殊能力の値」）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('defense-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { Monster } = await import(path.join(dir, 'entities.js'));
const tex = new Proxy({}, { get: () => ({}) }), enemies = D('enemies.json'), combat = D('combat.json'), deep = D('deepDungeons.json'), V = combat.enemyDefense;
const engine = (map = 'field') => Object.assign(Object.create(GameEngine.prototype), { rules: { combat }, enemyDefinitions: enemies, deepDefs: deep, currentMapId: map, log: [], hurt: [], player: { x: 0, z: 5, status: {} }, addPopup(s) { this.log.push(s); }, playerTakeDamage(n) { this.hurt.push(n); } });
const spawn = (g, id) => { const m = new Monster(id, 0, 0, tex, { ...enemies[id], id }); m.type = id; m.facing = 0; g.applyDeepBoss(m); g.attachMonsterHooks(m); m.state = 'chase'; return m; };   // facing: 向きは乱数で決まるので、盾で防がれない向き（背後から攻撃）に固定する
const run = (m, sec) => { for (let i = 0; i < Math.round(sec * 20); i++) m.updateWard(0.05); };
const back = { x: 0, z: 1 };

test('能力を持つ全部の敵に付き、持たない敵には付かない', () => {
    const g = engine();
    for (const [id, e] of Object.entries(enemies)) {
        if (!e.stats) continue;
        const m = spawn(g, id), ab = e.abilities ?? [];
        assert.equal(!!m.hardLimit, ab.includes('armorBreak'), id); assert.equal(!!m.reflectRate, ab.includes('reflect'), id); assert.equal(!!m.ward, ab.includes('barrier'), id);
    }
});

test('硬質: 弱い 1 発は 1 になり、基準以上はそのまま通る。燃焼と、もともと 1 の攻撃は、対象外', () => {
    const g = engine(), m = spawn(g, 'stone_golem'), L = m.maxHp * V.hard.normal; let hp = m.hp;
    m.takeDamage(L - 0.5, back); assert.equal(m.hp, hp - 1); assert.equal(g.defenseFeedback(m, 8, false), true); assert.ok(g.log.at(-1).includes('硬くて通らない'));
    hp = m.hp; m.takeDamage(L, back); assert.equal(m.hp, hp - L); assert.equal(g.defenseFeedback(m, L, false), false);
    hp = m.hp; m.takeDamage(3, null); assert.equal(m.hp, hp - 3);
    m.takeDamage(1, back); assert.equal(m.lastHard, false, 'ファンブルは、ふつうの表示');
    const n = spawn(g, 'slime'); hp = n.hp; n.takeDamage(2, back); assert.equal(n.hp, hp - 2);
});

test('硬質の基準は、元の HP で決まる（最終ダンジョンの主の HP 3 倍でも、上がらない）', () => {
    const a = spawn(engine(), 'earth_dragon'), b = spawn(engine('final_10'), 'earth_dragon');
    assert.equal(b.maxHp, a.maxHp * 3); assert.equal(b.hardLimit, a.hardLimit); assert.equal(a.hardLimit, enemies.earth_dragon.stats.hp * V.hard.boss);
});

test('結界: 通常の敵は 1 回きり。ボスは、破って 15 秒後に張り直す。破られるまで切れない', () => {
    for (const [id, once] of [['wizard', true], ['lich', false]]) {
        const g = engine(), m = spawn(g, id), W = m.ward;
        m.state = 'unaware'; run(m, 30); assert.equal(m.wardState, 'cool', '戦う前は、張らない'); m.state = 'chase';
        run(m, W.first + W.warn + 0.2); assert.equal(m.wardState, 'up'); run(m, 120); assert.equal(m.wardState, 'up');
        const hp = m.hp; m.takeDamage(Math.round(m.maxHp * W.absorb) + 5, back); assert.equal(m.hp, hp - 5); assert.equal(m.wardMesh, null); assert.ok(g.log.includes('バリアを破った！'));
        run(m, 14); assert.notEqual(m.wardState, 'up'); run(m, 4); assert.equal(m.wardState, once ? 'done' : 'up', id);
    }
});

test('反射: アイアンゴーレムは、魔法の 20% をいつでも跳ね返す。武器と、倒した一撃は返さない。最終ダンジョンのゴーレムは、専用の動きのまま', () => {
    const g = engine(), m = spawn(g, 'iron_golem');
    m.takeDamage(50, { ...back, magic: true }); assert.equal(g.defenseFeedback(m, 50, true), false); assert.deepEqual(g.hurt, [10]);
    m.takeDamage(20, back); g.defenseFeedback(m, 20, false); m.takeDamage(999, { ...back, magic: true }); g.defenseFeedback(m, 999, true); assert.deepEqual(g.hurt, [10]);
    const f = engine('final_30'), d = spawn(f, 'diamond_golem');
    assert.equal(d.reflectRate, undefined); assert.equal(d.ward, deep.final.bosses.skills.diamond_golem.ward); d.takeDamage(50, { ...back, magic: true }); f.defenseFeedback(d, 50, true); assert.deepEqual(f.hurt, []);
});

test('盾: 正面で防がれたら知らせ、続けて 3 回で、その敵に 1 度だけ、回り込みを案内する。背後からの攻撃・魔法では出ない', () => {
    const front = { x: 0, z: -1 }, HINT = '横か背後へ回り込もう';
    const hit = (g, m, dir) => { m.hp = m.maxHp; m.takeDamage(30, dir); return g.defenseFeedback(m, 30, !!dir.magic); };
    const g = engine(), m = spawn(g, 'guard_heavy_spear'), hints = () => g.log.filter(s => s === HINT).length;
    assert.equal(hit(g, m, back), false, '背後は、ふつうの表示');
    assert.equal(hit(g, m, front), true); assert.equal(g.log.at(-1), 'ガード! 正面は硬い');
    hit(g, m, front); hit(g, m, back); hit(g, m, front); hit(g, m, front); assert.equal(hints(), 0, '途中で効いたら、数え直す');
    assert.equal(hit(g, m, { ...front, magic: true }), false, '魔法は、盾で防げない');
    hit(g, m, front); assert.equal(hints(), 1, '3 回続けて防がれたら、案内する');
    for (let i = 0; i < 10; i++) hit(g, m, front);
    assert.equal(hints(), 1, '同じ敵には、繰り返さない');
    const n = spawn(g, 'slime'); for (let i = 0; i < 5; i++) hit(g, n, front); assert.equal(hints(), 1, '盾のない敵には、出ない');
});

test('範囲魔法: 盾持ちの正面でも、防がれない（魔法は盾で防げない）。ビートルキングだけ、正面は半分', () => {
    const noop = () => {}, fx = { sound: { playSpellHit: noop, playBigExplosion: noop }, particles: { spawnBurst: noop }, requestHitStop: noop, notifyEnemyEngaged: noop, onEnemyDefeated: noop, wildDealt: null };
    const spell = { name: 'アースクエイク', blastRadius: 9, element: 'none' };
    const shields = Object.keys(enemies).filter((id) => enemies[id].stats && spawn(engine(), id).profile.guard);
    assert.ok(shields.length >= 11, `${shields.length}`);
    for (const id of shields) for (const cast of [(g) => g.areaHit(0, 3, spell, 40), (g) => g.blastAt(0, 3, 9, 40)]) {
        const g = Object.assign(engine(), fx), m = spawn(g, id);
        m.ward = null; m.hp = m.maxHp = 500; g.monsters = [m]; cast(g);   // 中心は、敵の正面（+Z）
        assert.equal(500 - m.hp, id === 'beetle_king' ? 20 : 40, id);
    }
});
