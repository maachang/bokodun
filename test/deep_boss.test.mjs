// 最終ダンジョンの主の強化（public/js/game/deepBoss.js・public/js/monster/ward.js。docs/places-ledger-spec.md 12.3）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };
const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('deepboss-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { Monster } = await import(path.join(dir, 'entities.js'));
const tex = new Proxy({}, { get: () => ({}) }), enemies = D('enemies.json'), deep = D('deepDungeons.json'), B = deep.final.bosses;
const engine = (mapId) => Object.assign(Object.create(GameEngine.prototype), { deepDefs: deep, currentMapId: mapId, log: [], hurt: [], player: { x: 0, z: 5, status: {} }, addPopup(s) { this.log.push(s); }, playerTakeDamage(n) { this.hurt.push(n); } });
const spawn = (g, id) => { const m = new Monster(id, 0, 0, tex, { ...enemies[id], id }); m.type = id; m.applied = g.applyDeepBoss(m); m.state = 'chase'; return m; };
const run = (m, sec) => { for (let i = 0; i < Math.round(sec * 20); i++) m.updateWard(0.05); };

test('主の HP は、最終ダンジョンだけ 3 倍（30 階は 2 倍）。ほかの場所の同じボスと、主でない敵は、変わらない。自動回復の量は増えない', () => {
    for (const [map, id] of [['final_10', 'earth_dragon'], ['final_20', 'arch_devil'], ['final_30', 'demon_lord'], ['final_30', 'diamond_golem'], ['final_30', 'mithril_golem']]) {
        const base = spawn(engine('field'), id), m = spawn(engine(map), id);
        assert.equal(m.maxHp, base.maxHp * (map === 'final_30' ? 2 : 3), id); assert.equal(m.hp, m.maxHp); assert.equal(m.regenHp, base.maxHp);
        assert.equal(!!m.ward, /golem/.test(id));
    }
    for (const map of ['dragon_valley', 'cathedral_crypt']) assert.equal(spawn(engine(map), 'earth_dragon').applied, false);
    assert.equal(spawn(engine('final_20'), 'arch_demon').applied, false);
});

test('バリア: 予兆 → 張る → 時間で切れる → 張り直す。張っている間のダメージは通らず、吸い切ると破れて、はみ出した分だけ通る', () => {
    const g = engine('final_30'), m = spawn(g, 'diamond_golem'), W = B.skills.diamond_golem.ward, hit = (n) => m.takeDamage(n, { x: 0, z: 1, magic: true });
    m.state = 'unaware'; run(m, 60); assert.equal(m.wardState, 'cool', '戦う前は、張らない');
    m.state = 'chase'; m.wardTimer = 0.01; run(m, 0.1); assert.equal(m.wardState, 'warn');
    hit(10); assert.equal(m.hp, m.maxHp - 10, '予兆の間は、まだ効く'); assert.equal(m.lastWarded, false);
    run(m, W.warn); assert.equal(m.wardState, 'up');
    hit(50); assert.equal(m.hp, m.maxHp - 10); assert.equal(m.lastWarded, true);
    hit(m.maxHp * W.absorb); assert.equal(Math.round(m.hp), m.maxHp - 60); assert.equal(m.wardState, 'cool'); assert.equal(m.wardMesh, null);
    assert.ok(g.log.includes('バリアを破った！'));
    run(m, W.cool + W.warn + 0.2); assert.equal(m.wardState, 'up'); run(m, W.up); assert.equal(m.wardState, 'cool', '時間で切れる');
});

test('反射: 魔法だけを 30% 跳ね返す。剣と矢は返さない。バリアのない間は、何も起きない', () => {
    const g = engine('final_30'), m = spawn(g, 'mithril_golem');
    m.takeDamage(100, { x: 0, z: 1, magic: true }); assert.equal(g.wardFeedback(m, 100, true), false); assert.deepEqual(g.hurt, []);
    m.wardState = 'up'; m.wardTimer = 5; m.wardLeft = 999;
    m.takeDamage(100, { x: 0, z: 1, magic: true });
    assert.equal(g.wardFeedback(m, 100, false), true); assert.deepEqual(g.hurt, []);
    assert.equal(g.wardFeedback(m, 100, true), true); assert.deepEqual(g.hurt, [30]);
    m.takeDamage(99999, { x: 0, z: 1, magic: true }); assert.equal(m.hp <= 0, true); m.updateDeath(0.05); assert.equal(m.wardMesh ?? null, null);
});

test('防御低下: ゴーレムの攻撃でかかり、防具の効きが半分になる。時間で治る', () => {
    const g = engine('final_30'), m = spawn(g, 'diamond_golem'), f = m.profile.inflict.find((x) => x.type === 'armorDown');
    assert.ok(f); g.isStatusImmune = () => false; g.applyPlayerStatus(f.type, f);
    assert.ok(g.log.some((s) => s.includes('防御低下')));
    g.updatePlayerStatus(f.t + 0.1); assert.equal(g.player.status.armorDown, undefined);
});
