// 攻撃の属性・敵の弱点・ゴーストに効く武器（public/js/game/elementAttack.js）のテスト。仕様: docs/item-spec.md 8-2e・docs/enemy-spec.md 4 章
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { elementAttackMethods } from '../public/js/game/elementAttack.js';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const E = D('enemies.json'), acc = D('equipment.json').accessories, items = D('items.json'), shops = D('shops.json'), magic = D('magic.json').spells;
const ELEMS = ['fire', 'ice', 'thunder', 'holy', 'dark', 'poison'];
const foe = (type) => ({ type, x: 0, z: 0, radius: 1, active: true, isImmuneTo: (el) => E[type].immune?.includes('elemental') && !!el && el !== 'none' });
const stone = (el) => acc.find((a) => a.effects[0].type === 'attackElement' && a.effects[0].elements.length === 1 && a.effects[0].elements[0] === el).effects;
const rainbow = acc.find((a) => a.effects[0].type === 'attackElement' && a.effects[0].elements.length === 6).effects;
const engine = (effects = [], over = {}) => ({ ...elementAttackMethods, enemyDefinitions: E, accEffectsOf: (t) => effects.filter((e) => e.type === t), weaponPlus: (id) => (id === 'sword+1' ? 1 : 0), player: { buffs: {} }, ...over });
const sword = { id: 'sword' }, hit = (effects, type, w = sword) => { const g = engine(effects), m = foe(type); return [g.weaponDealt(m, 100, w), m.hitNote]; };

test('弱点の表: 全部の敵に正しい値が入り、ほとんどの敵に弱点がある', () => {
    const L = Object.values(E).filter((e) => e?.family); assert.equal(L.length, 137);
    for (const e of L) for (const [el, r] of Object.entries(e.magicRates ?? {})) { assert.ok(ELEMS.includes(el), e.name); assert.ok([0, 50, 150, 200].includes(r), e.name); }
    assert.deepEqual(L.filter((e) => !e.magicRates).map((e) => e.name).sort(), ['ガーゴイル', 'ドラゴンエンペラー']);
    for (const e of L) if (e.family === 'undead') assert.ok(e.magicRates.holy >= 150 && e.magicRates.poison === 0, e.name);
});

test('属性の付くアクセサリ: 半分が属性になる。虹ダイヤは、いちばん効く属性', () => {
    assert.deepEqual(hit([], 'white_dragon'), [100, '']);
    assert.deepEqual(hit(stone('fire'), 'white_dragon'), [125, '（弱点！）']);
    assert.deepEqual(hit(stone('ice'), 'white_dragon'), [75, '（効きにくい）']);
    assert.deepEqual(hit(stone('dark'), 'white_dragon'), [100, '']);
    assert.deepEqual(hit(stone('fire'), 'gargoyle'), [50, '（効きにくい）']);
    for (const t of ['white_dragon', 'red_dragon', 'golden_dragon', 'lich', 'orc_king', 'bandit_boss']) assert.deepEqual(hit(rainbow, t), [125, '（弱点！）'], t);
    assert.deepEqual(hit(rainbow, 'dragon_emperor'), [100, '']);
});

test('攻撃魔法: 全体に掛かる。無属性は変わらない', () => {
    const g = engine(), run = (type, el) => g.spellDealt(foe(type), 100, el);
    assert.deepEqual([run('white_dragon', 'fire'), run('white_dragon', 'ice'), run('white_dragon', 'none'), run('ghost', 'holy'), run('dragon_emperor', 'fire')], [150, 50, 100, 200, 100]);
    assert.equal(g.spellUseless(foe('ghost'), 'none'), true); assert.equal(g.spellUseless(foe('ghost'), 'fire'), false); assert.equal(g.spellUseless(foe('zombie'), 'none'), false); assert.equal(g.spellUseless(foe('gargoyle'), 'fire'), true);
});

test('ゴースト・ファントム: +1 以上・ボス専用・エンチャントの魔法と道具なら効く。ふつうの武器と素手は 0', () => {
    for (const t of ['ghost', 'phantom']) {
        const d = (w, buffs = {}, eff = []) => engine(eff, { player: { buffs } }).weaponDealt(foe(t), 100, w);
        assert.equal(d(sword), 0); assert.equal(d(null), 0);
        assert.equal(d({ id: 'sword+1' }), 100); assert.equal(d({ id: 'x', boss: true }), 100);
        assert.equal(d(sword, { attackRate: { t: 5, rate: 1.25 } }), 100); assert.equal(d(sword, { enchant: { t: 5 } }), 100);
        assert.equal(d(sword, { attackRate: { t: 0 }, enchant: { t: -0.1 } }), 0, '時間が切れたら、効かない');
        assert.equal(d(sword, {}, stone('holy')), 100, '属性の分だけ通る（50 × 200%）'); assert.equal(d(sword, {}, stone('poison')), 0);
        assert.equal(d(sword, { enchant: { t: 5 } }, stone('holy')), 150);
    }
    assert.equal(engine().weaponDealt(foe('skeleton'), 100, sword), 100);
    assert.equal(magic.enchant.effect.type, 'attackRate');
});

test('体当たりと矢: 効かない武器は HP が減らず、知らせが出る。エンチャントの粉を使うと減る', async () => {
    const { GameEngine } = await import(path.join(copyGameModules('elatk-'), 'game.js'));
    const noop = () => {}, g = Object.create(GameEngine.prototype), pops = [];
    Object.assign(g, { items, enemyDefinitions: E, weaponClasses: {}, rules: { combat: { bumpCounter: { normal: 0, boss: 0 } } }, accessoryEffects: () => [], wornGearEffects: () => [], getBumpWeapon: () => sword, isChargingAt: () => true, useStamina: noop, staminaCost: () => 0, weaponWeight: () => 1, rollWeaponAttack: () => ({ kind: 'normal', damage: 10 }), takesCounter: () => false, notifyEnemyEngaged: noop, monsterAttackValue: () => 1, playerHitFeedback: noop, meleeHitEffects: noop, updateEquipHud: noop, updateUI: noop, sound: new Proxy({}, { get: () => noop }), particles: { spawnBurst: noop } });
    g.addPopup = (t) => pops.push(t); g.player = { buffs: {}, inventory: { enchant_powder: 1 }, equip: {} };
    const m = { ...foe('ghost'), hp: 62, takeDamage(n) { this.hp -= n; return false; } };
    g.resolveYsBump(m, 1, 0, 1); g.resolveYsBump(m, 1, 0, 1); assert.equal(m.hp, 62); assert.deepEqual(pops, ['武器が効かない！', 'エンチャントか「+1」なら効く', '武器が効かない！']);
    const arrow = { type: 'arrow', damage: 10, weapon: sword, hitMonsters: new Set(), active: true, x: 0, y: 1, z: 0, dirX: 1, dirZ: 0, hitsLeft: 1 };
    assert.equal(g.hitMonsterWithProjectile(arrow, m), true); assert.equal(m.hp, 62); assert.equal(arrow.active, false);
    assert.equal(g.useItem('enchant_powder').ok, true); assert.equal(g.itemCount('enchant_powder'), 0); assert.equal(g.player.buffs.enchant.t, 120);
    g.resolveYsBump(m, 1, 0, 1); assert.equal(m.hp, 52); assert.match(pops.at(-1), /ボコッ! -10/);
    for (const k of ['item_shop', 'item_shop_f', 'item_shop_g']) assert.equal(shops[k].goods.find((x) => x.itemId === 'enchant_powder')?.price, items.enchant_powder.price);
});

test('セージのカードに出す弱点', () => {
    const g = engine(); assert.equal(g.foeWeakText(foe('ghost')), '弱点 炎・聖'); assert.equal(g.foeWeakText(foe('dragon_emperor')), '');
});
