// 属性の守り（守り石・属性の無効。public/js/game/elementGuard.js）のテスト。仕様: docs/item-spec.md 8-2d
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { attackHit, shotHit, poolElement } from '../public/js/game/elementGuard.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const acc = D('equipment.json').accessories, enemies = Object.values(D('enemies.json')).filter((e) => e?.attacks);
const idOf = (type, el) => acc.find((a) => a.effects[0].type === type && a.effects[0].elements.length === 1 && a.effects[0].elements[0] === el).id;
const ELEMS = ['fire', 'ice', 'thunder', 'holy', 'dark', 'poison'];
const atk = (boss, id) => enemies.find((e) => e.name === boss).attacks.find((a) => a.id === id);

const { GameEngine } = await import(path.join(copyGameModules('elem-'), 'game.js'));
function engine(id) {
    const g = Object.create(GameEngine.prototype), noop = () => {};
    Object.assign(g, { accDefs: acc, accessoryDef: (x) => acc.find((a) => a.id === x) ?? null, popups: [], wornGearEffects: () => [], reduceByDefense: (n) => n, onPlayerHitBy: noop, flashDamageScreen: noop, flashScreen: noop, interruptChestMenu: noop, monsterAttackValue: () => 40, shakeCamera: noop, playerDie() { this.died = true; }, sound: new Proxy({}, { get: () => noop }), particles: { spawnBurst: noop } });
    g.addPopup = (m) => g.popups.push(m);
    g.player = { x: 5, z: 5, hp: 1000, maxHp: 1000, radius: 0.6, status: {}, invincibleTimer: 0, isInvincible: false, knockback: { copy() { return this; }, multiplyScalar() { return this; } }, equip: { accessory: id ?? null } };
    return g;
}
const lost = (id, hit) => { const g = engine(id); g.dealSlam({}, 1, {}, { label: 'x', hit }); return 1000 - g.player.hp; };

test('1 発: ブレス・魔法は 80%、体を使う技は 50% が属性の分。守り石は 25% 減り、無効でも物理の分は受ける', () => {
    for (const el of ELEMS) {
        const guard = idOf('guardElement', el), nul = idOf('nullElement', el), b = { el, share: 0.8 }, c = { el, share: 0.5 };
        assert.deepEqual([lost(null, b), lost(guard, b), lost(nul, b), lost(guard, c), lost(nul, c)], [40, 32, 8, 35, 20], el);
        const other = ELEMS.find((x) => x !== el); assert.equal(lost(nul, { el: other, share: 0.8 }), 40); assert.equal(lost(nul, null), 40, '無属性は減らない');
    }
    const all = acc.find((a) => a.effects[0].type === 'guardElement' && a.effects[0].elements.length === 6).id;
    for (const el of ELEMS) assert.equal(lost(all, { el, share: 0.8 }), 32);
    assert.equal(engine(idOf('nullElement', 'fire')).reduceByElement(1, { el: 'fire', share: 0.8 }), 1, '最低 1');
});

test('継続ダメージ: 守り石は平均 25% 減り（端数を持ち越す）、無効なら受けない。炎・毒の無効は、火傷・毒・猛毒にかからない', () => {
    const run = (id, type, dps) => { const g = engine(id); g.player.status = { [type]: { t: 99, tick: 0, dps } }; for (let i = 0; i < 40; i++) g.updatePlayerStatus(0.5); return 1000 - g.player.hp; };
    for (const [type, el] of [['burn', 'fire'], ['poison', 'poison'], ['venom', 'poison']]) {
        const base = run(null, type, 4), g = engine(idOf('nullElement', el));
        assert.ok(base > 0); assert.ok(Math.abs(run(idOf('guardElement', el), type, 4) - base * 0.75) <= 1, type); assert.equal(run(idOf('nullElement', el), type, 4), 0);
        assert.equal(g.applyPlayerStatus(type, { t: 5, dps: 4 }), false); assert.equal(g.player.status[type], undefined);
        assert.equal(engine(idOf('guardElement', el)).applyPlayerStatus(type, { t: 5, dps: 4 }), true, '守り石では、かかる');
    }
    for (const type of ['slow', 'curse', 'silence']) for (const el of ['ice', 'dark']) assert.equal(engine(idOf('nullElement', el)).applyPlayerStatus(type, { t: 5 }), true);
});

test('床: 溶岩・毒の床と、ボスが残す沼・炎も、属性で減る。墨は無属性', () => {
    const floor = (id, hazardType) => { const g = engine(id); g.fallDamagePerLevel = 5; g.terrainGrid = [{ minX: 0, maxX: 10, minZ: 0, maxZ: 10, depth: 0, damagePerSec: 24, hazardType }]; for (let i = 0; i < 4; i++) g.updateTerrainEffects(0.6, 0, 0); return 1000 - g.player.hp; };
    for (const el of ['fire', 'poison']) assert.deepEqual([floor(null, el), floor(idOf('guardElement', el), el), floor(idOf('nullElement', el), el)], [48, 36, 0]);
    const pool = (id, el) => { const g = engine(id); g.bossPools = [{ owner: { active: true }, x: 5, z: 5, radius: 3, t: 99, bubble: 99, dps: 8, el, look: { name: '沼' }, mesh: { material: {}, children: [{ material: {} }] } }]; for (let i = 0; i < 4; i++) g.updateBossPools(0.5); return 1000 - g.player.hp; };
    assert.deepEqual([pool(null, 'dark'), pool(idOf('guardElement', 'dark'), 'dark'), pool(idOf('nullElement', 'dark'), 'dark')], [16, 12, 0]);
    assert.deepEqual(['swamp', 'fire', 'poison', 'acid', 'ink'].map(poolElement), ['dark', 'fire', 'poison', 'poison', null]);
});

test('ボスの技と敵の弾の属性', () => {
    const want = { アント女王: { acid: 'poison', claw: null }, フェンリル: { iceshard: 'ice', icebreath: 'ice', bite: null }, キマイラ: { needle: 'poison', breath: 'fire' }, リッチ: { darkball: 'dark', swamp: 'dark' }, ノーライフキング: { orbs: 'dark' }, レッドドラゴン: { firerain: 'fire' }, ホワイトドラゴン: { icicle: 'ice' }, ゴールデンドラゴン: { pillar: 'holy' }, ダークドラゴン: { darkorbs: 'dark' }, ドラゴンエンペラー: { firerain: 'fire', icicle: 'ice', imp_venom: 'poison' }, アークメイジ: { bolt: null, thunder: 'thunder' }, ヴァンパイアロード: {}, デュラハン: { head: null } };
    for (const [boss, m] of Object.entries(want)) for (const [id, el] of Object.entries(m)) assert.equal(attackHit(atk(boss, id))?.el ?? null, el, `${boss} ${id}`);
    for (const e of enemies) for (const a of e.attacks) { const h = attackHit(a); if (h) { assert.ok(ELEMS.includes(h.el), a.name); assert.equal(h.share, a.kind === 'charge' ? 0.5 : 0.8); } if (a.fall && !['crystal', 'rock'].includes(a.fall) && ['fireball', 'icicle', 'light', 'acid'].includes(a.fall)) assert.ok(h, `${e.name} ${a.name}`); }
    assert.equal(shotHit({ type: 'arrow' }), null); assert.equal(shotHit({ type: 'magic' }), null); assert.equal(shotHit({ type: 'rock', element: 'ice' }).el, 'ice'); assert.equal(shotHit({ type: 'breath_venom' }).el, 'poison'); assert.equal(shotHit({ type: 'fire_bolt' }).el, 'fire');
});

test('死の宣告は、属性の無効でも減らない', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'public/js/game/bossDoom.js'), 'utf-8'); assert.doesNotMatch(src, /elementTick|reduceByElement/);
});
