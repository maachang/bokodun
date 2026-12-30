// ボス専用の装備（public/js/game/bossGear.js）のテスト。数値は仮なので、効果が働く・働かない条件を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const equipment = D('equipment.json'), recipes = D('recipes.json'), { drops } = D('materials.json'), enemies = D('enemies.json');
const boss = ['weapons', 'armors', 'helms', 'shields'].flatMap((k) => equipment[k]).filter((e) => e.boss);
const dir = copyGameModules('boss-gear-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { monsterStatusMethods } = await import(path.join(dir, 'monster/monsterStatus.js'));

function engine(over = {}) {
    const g = Object.create(GameEngine.prototype), wc = D('weaponClasses.json'), combat = D('combat.json');
    Object.assign(g, { recipes, enemyDefinitions: enemies, staminaDef: combat.stamina, sound: { playHurt() {} }, popups: [], items: buildItems(D('items.json'), equipment, D('magic.json'), D('materials.json')), weaponClasses: wc.classes ?? wc, updateEquipHud() {}, updateUI() {}, flashDamageScreen() {}, addPopup(t) { this.popups.push(t); } });
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {} };
    g.setRules(combat, D('damageTable.json').table, D('jobs.json').jobs, D('races.json').races); g.setGearDefs(equipment); g.applyCharacterDef(D('player.json'));
    Object.assign(g.player, { plus: {}, stock: [null, null, null], selMelee: null, selFocus: null, equip: {}, status: {}, buffs: {} }, over);
    return g;
}
const foe = (over = {}) => Object.assign(Object.create(monsterStatusMethods), { hp: 1000, facing: 0, damageTakenScale: 1, x: 0, z: 0, absorbByWard: (n) => n, knockback: { set() {} }, profile: {} }, over);

test('10 種と杖: ボス 1 体に武器と防具が 1 つずつ（杖は、アークメイジの宝珠で作る）。必ず効果があり、説明の文がある。極上の素材は、そのボスだけが落とす', () => {
    const tier = recipes.tiers.at(-1).recipes, g = engine();
    assert.equal(boss.length, 11); assert.deepEqual(Object.keys(tier).sort(), boss.map((e) => e.id).sort());
    const by = {};
    for (const e of boss) {
        if (e.id === 'tricolor_staff') { assert.deepEqual(Object.keys(drops).filter((k) => drops[k].extra?.some((x) => x.id === 'archmage_orb' && x.p === 1)), ['archmage']); assert.ok(drops.archmage.gold && tier[e.id].archmage_orb); assert.match(g.gearEffectText(g.equipDefOf(e.id).def), /違う属性.*\+20%/); continue; }
        const rare = Object.keys(tier[e.id]).find((k) => k.endsWith('_rare')), from = Object.keys(drops).filter((k) => drops[k].rare === rare);
        assert.equal(from.length, 1, rare); assert.ok(enemies[from[0]].boss && enemies[from[0]].attacks?.length);
        (by[from[0]] ??= []).push(g.equipDefOf(e.id).kind === 'weapon' ? 'weapon' : 'gear');
        assert.ok(g.gearEffectText(g.equipDefOf(e.id).def).length > 5); for (const x of e.effects) assert.ok(!g.gearEffectText({ effects: [x] }).includes(x.type), x.type);
    }
    for (const [b, kinds] of Object.entries(by)) assert.deepEqual(kinds.sort(), ['gear', 'weapon'], b);
});

test('宝箱・人間の敵の落とす装備には、出ない', () => {
    const g = engine(), ids = new Set(boss.map((e) => e.id));
    for (let r = 1; r <= 10; r++) for (const id of g.humanGearPool(r)) assert.ok(!ids.has(id), id);
    for (let i = 0; i < 400; i++) assert.ok(!ids.has(g.pickChestGear('', () => i / 400)));
});

test('巨人の戦槌: 盾・硬い敵にも半分通る。ふつうの武器・ほかの敵には、変わらない', () => {
    const front = { x: 0, z: -1 }, hammer = { ...front, pierce: 0.5 }, dealt = (m, k) => { m.takeDamage(100, k); return 1000 - m.hp; };
    const shield = { profile: { guard: { arc: 120, reduction: 0.25 } } };
    assert.equal(dealt(foe(shield), front), 25); const m = foe(shield); assert.equal(dealt(m, hammer), 50); assert.equal(m.lastBlocked, false); assert.equal(m.lastPierced, 50);
    assert.equal(dealt(foe({ hardLimit: 200 }), front), 1); const h = foe({ hardLimit: 200 }); assert.equal(dealt(h, hammer), 50); assert.equal(h.lastHard, false);
    const g = engine(); assert.equal(g.defenseFeedback(h, 100, false), true); assert.match(g.popups[0], /打ち抜いた! -50/);
    const n = foe(); assert.equal(dealt(n, hammer), 100); assert.equal(n.lastPierced, 0); assert.equal(g.defenseFeedback(n, 100, false), false);
});

test('甲王の角槍: 体勢を崩した敵だけ +20%', () => {
    const g = engine(), w = g.items.beetle_spear;
    assert.equal(g.breakBonus(w, { damageTakenScale: 1.3 }, 100), 120); assert.equal(g.breakBonus(w, { damageTakenScale: 1 }, 100), 100); assert.equal(g.breakBonus(g.items.spear, { damageTakenScale: 1.3 }, 100), 100);
});

test('三つ首の弓: 当てた 3 本目だけ ×1.5。ふつうの弓は数えない', () => {
    const g = engine(), hit = (id) => g.arrowHitDamage({ weapon: g.items[id] }, 100);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(() => hit('chimera_bow')), [100, 100, 150, 100, 100, 150]);
    assert.deepEqual([1, 2, 3].map(() => hit('long_bow')), [100, 100, 100]);
});

test('氷狼の剣: 当てたあと 2 秒だけ速い。猪王の大斧・氷狼の毛皮: スタミナの消費が減る', () => {
    const g = engine(); g.meleeHitEffects(g.items.long_sword); assert.equal(g.player.buffs.hitSpeed, undefined);
    g.meleeHitEffects(g.items.fenrir_sword); assert.deepEqual(g.player.buffs.hitSpeed, { t: 2, rate: 1.15 }); assert.equal(g.hitSpeedRate(), 1.15); g.updateStamina(2.1); assert.equal(g.hitSpeedRate(), 1);
    assert.equal(g.gearStaminaRate('attack'), 1); assert.equal(g.gearStaminaRate('dash'), 1);
    g.player.stock[0] = 'orc_king_axe'; g.player.selMelee = 0; g.player.equip = { armor: 'fenrir_fur' };
    assert.equal(g.gearStaminaRate('attack'), 0.8); assert.equal(g.gearStaminaRate('dash'), 0.85);
});

test('防具: 着けている間だけ、状態異常・スタミナ・吹き飛ばし・索敵の効果が働く', () => {
    const g = engine(), wear = (kind, id) => { g.player.equip = { [kind]: id }; g.player.status = {}; };
    assert.equal(g.applyPlayerStatus('burn', { t: 4 }), true);
    wear('armor', 'chimera_armor'); for (const s of ['poison', 'venom', 'burn']) assert.equal(g.applyPlayerStatus(s, { t: 4 }), false, s); assert.equal(g.applyPlayerStatus('slow', { t: 4 }), true);
    wear('armor', 'fenrir_fur'); assert.equal(g.applyPlayerStatus('slow', { t: 4 }), false);
    wear('helm', 'cyclops_helm'); assert.deepEqual(g.activeSearch(), { radius: 6, full: false });
    wear('shield', 'beetle_shield'); assert.equal(g.gearKnockScale(4), 2); assert.equal(g.gearKnockScale(1.2), 1); assert.equal(g.gearKnockScale(1), 1, 'ふつうの体当たりは変えない'); assert.equal(g.gearKnockScale(0.5), 0.5);
    const lost = () => { Object.assign(g.player, { hp: 500, maxHp: 500, stamina: 100, maxStamina: 100, isInvincible: false, staminaExhausted: false, knockback: { copy() { return { multiplyScalar() {} }; } } }); g.onPlayerHitBy = () => {}; g.dealSlam({ stats: null, attackPower: 60 }, 1, {}, { label: '咆哮', staminaLoss: 0.2 }); return 100 - g.player.stamina; };
    wear('armor', null); assert.equal(lost(), 20); wear('armor', 'orc_king_armor'); assert.equal(lost(), 0);
});

test('三色の杖: 直前と違う属性だけ +20%。無属性は数えない。1 回の魔法の 2 発目・2 体目も同じ。ふつうの杖では増えない', () => {
    const g = engine(), use = (id) => { g.player.stock[0] = id; g.player.selFocus = 0; }, hit = (el, cast = {}) => g.spellHitDamage(cast, el, 100);
    use('magic_staff'); assert.equal(g.getFocusItem().id, 'magic_staff'); assert.deepEqual(['fire', 'ice'].map((e) => hit(e)), [100, 100]);
    use('tricolor_staff'); assert.deepEqual(['fire', 'fire', 'ice', 'none', 'ice', 'thunder', undefined, 'fire'].map((e) => hit(e)), [100, 100, 120, 100, 100, 120, 100, 120]);
    const cast = {}; assert.deepEqual([hit('ice', cast), hit('ice', cast)], [120, 120]); assert.equal(hit('ice'), 100); assert.equal(g.spellHitDamage(undefined, 'fire', 100), 100);
});

test('アークメイジ: お金と宝珠を落とす。杖は、鍛冶屋で作れて、強化はできない', () => {
    const g = engine({ gold: 1e7, inventory: {}, owned: {} }), got = []; g.materialDefs = D('materials.json'); g.spawnDrop = (id, n) => got.push([id, n]); g.rollHumanGear = () => null;
    const r = g.rollEnemyDrop({ type: 'archmage' }, () => 0.5); assert.equal(r.materials.archmage_orb, 1); assert.ok(r.gold > 0); assert.ok(got.some(([id]) => id === 'archmage_orb'));
    assert.deepEqual(g.craftMaterials('tricolor_staff').map((m) => m.name), ['大魔導師の宝珠', '極大魔石']); g.player.owned.tricolor_staff = 5; assert.equal(g.canSmith('tricolor_staff'), false);
});
