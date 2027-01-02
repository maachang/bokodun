// 呪いの武器・防具（public/js/game/curseGear.js）のテスト。仕様: docs/item-spec.md 8-5。数値は仮なので、データの値と比べる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const playerDef = D('player.json'), equipment = D('equipment.json'), shops = D('shops.json'), combat = D('combat.json'), icons = D('icons.json');
const dir = copyGameModules('curse-gear-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const KEY = { weapons: 'weapon', armors: 'armor', helms: 'helm', shields: 'shield' };
const cursed = Object.keys(KEY).flatMap((k) => equipment[k].filter((e) => e.cursed).map((e) => ({ ...e, slot: k === 'weapons' ? (e.weaponClass === 'staff' ? 'focus' : 'melee') : KEY[k] })));
const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) <= d, `${a} ≒ ${b}`);

function engine(...ids) {
    const g = Object.create(GameEngine.prototype), popups = [];
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {}, buffs: {}, isInvincible: false, gold: 0, x: 0, z: 0, stock: Array(9).fill(null), selMelee: null, selFocus: null, selMagic: null };
    Object.assign(g, { weaponClasses: D('weaponClasses.json'), items: buildItems(D('items.json'), equipment, D('magic.json')), sound: {}, particles: { spawnBurst() {} }, monsters: [], addPopup: (m) => popups.push(m), updateUI() {} });
    g.updateEquipHud = () => g.recomputeStats(false);
    g.setRules(combat, D('damageTable.json').table, D('jobs.json').jobs, D('races.json').races);
    g.setGearDefs(equipment); g.staminaDef = combat.stamina;
    g.applyCharacterDef({ ...playerDef });
    g.player.abilities = { ...g.player.abilities, str: 40 };
    g.player.equip = { armor: null, helm: null, shield: null, accessory: null };
    g.player.stock = ['long_sword', 'magic_staff', null, null, null, null, null, null, null]; g.player.selMelee = 0; g.player.selFocus = null;
    g.giveAllEquipment(); g.giveAllAccessories(); g.recomputeStats(true); g.player.gold = 0;
    const base = { maxHp: g.player.maxHp, maxMp: g.player.maxMp, speed: g.player.speed };
    for (const id of ids) wear(g, id);
    return { g, p: g.player, popups, base };
}
function wear(g, id) {
    const c = cursed.find((x) => x.id === id);
    if (c.slot !== 'melee' && c.slot !== 'focus') return assert.equal(g.equipGear(c.slot, id), true, id);
    const at = g.player.stock.indexOf(null); g.setStockSlot(at, id); g.selectSlot(at, true); assert.equal(g.curseIn(c.slot)?.id, id);
}

test('定義: 13 個（武器 9・防具 4）。説明文と、画面に出るアイコンがある。店・鍛冶屋・人の敵からは出ない', () => {
    const { g } = engine(), rec = new Set(D('recipes.json').tiers.flatMap((t) => Object.keys(t.recipes))), sold = new Set(Object.values(shops).flatMap((s) => s?.goods ?? []).map((x) => x.equipId));
    assert.deepEqual([cursed.length, cursed.filter((c) => ['melee', 'focus'].includes(c.slot)).length], [13, 9]);
    for (const c of cursed) {
        assert.match(g.gearEffectText(c), /^【呪い】/); for (const e of c.effects) assert.ok(!/undefined|NaN/.test(g.gearEffectText({ effects: [e] })) && g.gearEffectText({ effects: [e] }) !== e.type, e.type);
        assert.ok(icons[g.iconIdOf(c.id)], c.id); assert.ok(!sold.has(c.id) && !rec.has(c.id), c.id);
    }
    for (let r = 1; r <= 10; r++) assert.ok(!g.humanGearPool(r).some((id) => cursed.some((c) => c.id === id)));
});

test('外せない・替えられない。神殿で代金を払うと外れ、品は残る。ビショップ Lv20 は無料。13 個とも', () => {
    for (const c of cursed) {
        const { g, p } = engine(c.id), fee = combat.curse.gearFee;
        if (c.slot === 'melee') { g.selectSlot(0, true); assert.equal(g.getMeleeItem().id, c.id); } else if (c.slot === 'focus') { g.selectSlot(1, true); g.selectSlot(p.selFocus, true); assert.equal(g.getFocusItem().id, c.id); } else { assert.equal(g.equipGear(c.slot, null), false); assert.equal(p.equip[c.slot], c.id); }
        if (c.slot === 'melee' || c.slot === 'focus') assert.equal(g.setStockSlot(p.stock.indexOf(c.id), null), false);
        assert.ok(g.isGearInUse(c.id)); assert.match(g.curseChoices({}, shops.temple)[0].label, new RegExp(`${c.name}.*10,000G`));
        p.gold = fee - 1; assert.equal(g.liftCurse(true, c.slot).ok, false); p.gold = fee; assert.equal(g.liftCurse(false, c.slot).ok, false);
        assert.equal(g.liftCurse(true, c.slot).ok, true); assert.equal(p.gold, 0); assert.equal(g.curseIn(c.slot), null); assert.ok(g.isOwned(c.id));
        p.jobs.levels.bishop = 20; if (c.slot === 'melee' || c.slot === 'focus') g.selectSlot(p.stock.indexOf(c.id), true); else g.equipGear(c.slot, c.id);
        assert.equal(g.liftCurse(false, c.slot).ok, true);
    }
});

test('枠から選ぶと、先に確認が出る。枠に入れただけでは、自動で手に持たない', () => {
    const { g, p } = engine(), asked = []; g.onCurseAsk = (slot, item) => asked.push(item.id);
    p.selMelee = null; g.setStockSlot(3, 'muramasa'); assert.equal(p.selMelee, null);
    g.selectSlot(3); assert.deepEqual(asked, ['muramasa']); assert.equal(p.selMelee, null);
    g.selectSlot(3, true); assert.equal(p.selMelee, 3); g.selectSlot(3); assert.equal(asked.length, 1);
    g.setStockSlot(4, 'long_bow'); g.selectSlot(4); assert.equal(p.selMagic, 4, '弓は使える');
});

test('盾と両手武器: 呪いの盾を着けていると両手武器を持てない。呪いの両手武器を持っていると盾を着けられない', () => {
    const a = engine('greed_shield'); a.g.setStockSlot(3, 'claymore'); a.g.selectSlot(3); assert.equal(a.g.getMeleeItem().id, 'long_sword');
    const b = engine('tyrfing'); assert.equal(b.g.equipGear('shield', 'buckler'), false);
});

test('職業を変えても、セーブから再開しても、外れない', () => {
    const { g, p } = engine('bound_armor', 'greed_shield', 'muramasa');
    p.job = p.jobs.primary = 'wizard'; assert.deepEqual(g.dropJobGear(), []); assert.equal(p.equip.armor, 'bound_armor');
    const saved = JSON.parse(JSON.stringify(g.buildSaveData())), b = engine();   // 魔術師は、重装備の鎧も盾も着けられないが、呪いのものは外れない
    assert.equal(b.g.applySaveData(saved), true);
    assert.deepEqual([b.p.equip.armor, b.p.equip.shield, b.g.getMeleeItem().id], ['bound_armor', 'greed_shield', 'muramasa']);
    assert.equal(g.getBumpWeapon().id, 'muramasa', '杖で殴って、呪いの武器を避けることはできない');
});

test('効果: 防具と、武器の代償は、いつも働く。武器の良い効果は、その武器だけ', () => {
    const t = engine('tyrfing'); assert.equal(t.p.maxHp, Math.floor(t.base.maxHp * 0.65));
    assert.equal(t.g.cursedWeaponRate(t.g.items.tyrfing), 1.4); assert.equal(t.g.cursedWeaponRate(t.g.items.long_bow), 1); assert.equal(t.g.accRate('weaponPower'), 1);
    const b = engine('berserker_axe'); assert.equal(b.g.accRate('damageTaken'), 1.3); assert.equal(b.g.cursedWeaponRate(b.g.items.berserker_axe), 1.3);
    const w = engine('witch_staff'); assert.equal(w.p.maxMp, Math.floor(w.base.maxMp * 0.75)); assert.equal(w.g.accSpellPower(100), 130);
    near(engine('muramasa').g.accRate('staminaUse'), 1.25); const ns = engine('nessus_shirt'); near(ns.g.accRate('weaponPower'), 1.15); near(ns.g.accRate('spellPower'), 1.15);
    const a = engine('bound_armor'); assert.equal(a.g.accRate('damageTaken'), 0.65); assert.equal(a.g.accRate('weaponPower'), 1); assert.equal(a.g.expGain(100), 80); assert.match(a.g.gearEffectText({ effects: [{ type: 'speed', pct: -10 }] }), /歩く速さ -10%/);
    assert.equal(engine('fafnir_helm').g.accRate('chestDrop'), 1.5);
    const s = engine('greed_shield'); assert.equal(s.g.expGain(100), 130); assert.equal(s.g.accRate('weaponPower'), 0.85);
    const k = engine('gandring_kris'); assert.equal(k.g.breakBonus(k.g.items.gandring_kris, { damageTakenScale: 1.5 }, 100), 140); assert.equal(k.g.breakBonus(k.g.items.gandring_kris, {}, 100), 100);
    assert.equal(engine('dainsleif').g.accRate('healHp'), 0.5);
    const d = engine('shadow_dagger'), sd = d.g.items.shadow_dagger, wt = d.g.weaponWeight(sd);
    assert.equal(d.g.weaponCritInfo(sd, wt).rate - d.g.weaponCritInfo({ ...sd, effects: [] }, wt).rate, 15);
    assert.equal(d.g.cursedWeaponRate(sd), 1.2); assert.ok(d.g.isMagicWeapon(sd), 'ゴーストにも効く');
    const both = engine('berserker_axe'); both.g.equipAccessory('blue_diamond'); near(both.g.accRate('damageTaken'), 1.3 * 1.4);
});

test('HP が減る代償: 10 秒ごとに 3%（亡者の剣は 1%。重なると、合わせた分）。これで倒れることはない', () => {
    const { g, p } = engine('nessus_shirt'); p.maxHp = 500; p.hp = 100;
    for (let i = 0; i < 99; i++) g.updateCurseGear(0.1); assert.equal(p.hp, 100); g.updateCurseGear(0.2); assert.equal(p.hp, 85);
    p.hp = 3; for (let i = 0; i < 5; i++) g.updateCurseGear(10); assert.equal(p.hp, 1);
    const two = engine('nessus_shirt', 'dead_sword'); two.p.maxHp = 500; two.p.hp = 100; two.g.updateCurseGear(10); assert.equal(two.p.hp, 80);
});

test('亡者の剣: その剣のダメージの 8% を回復。ほかの武器では回復しない', () => {
    const { g, p } = engine('dead_sword'); p.maxHp = 500; p.hp = 100;
    g.leechHp({ hp: 0 }, 100, g.items.long_bow); assert.equal(p.hp, 100); g.leechHp({ hp: 0 }, 100, g.items.dead_sword); assert.equal(p.hp, 108);
});

test('ケルトハルの槍: 当てるごとに +3%（最大 +30%）。追われている間に 10 秒当てないと、連続が切れて、毎秒 HP が減る', () => {
    const { g, p } = engine('celtchar_spear'), W = g.items.celtchar_spear; p.maxHp = 500; p.hp = 400;
    assert.equal(g.cursedWeaponRate(W), 1); for (let i = 0; i < 5; i++) g.cursedHit(W, { hp: 50 }, 60); near(g.cursedWeaponRate(W), 1.15);
    for (let i = 0; i < 20; i++) g.cursedHit(W, { hp: 50 }, 60); near(g.cursedWeaponRate(W), 1.3);
    for (let i = 0; i < 30; i++) g.updateCurseGear(1); assert.equal(p.hp, 400, '戦いの外では減らない'); assert.equal(g.cursedWeaponRate(W), 1);
    g.monsters = [{ hp: 50, state: 'chase' }]; g.cursedHit(W, { hp: 50 }, 60);
    for (let i = 0; i < 9; i++) g.updateCurseGear(1); assert.equal(p.hp, 400); for (let i = 0; i < 3; i++) g.updateCurseGear(1); assert.equal(p.hp, 385);
});

test('ダインスレイヴ: 与えたダメージの 25% を、5 秒かけて与える。倒したら、経験値などの処理に進む', () => {
    const { g } = engine('dainsleif'), W = g.items.dainsleif, killed = []; g.onEnemyDefeated = (m) => killed.push(m);
    const m = { hp: 900, takeDamage(n) { this.hp -= n; return this.hp <= 0; } }; g.monsters = [m];
    g.cursedHit(W, m, 1000); for (let i = 0; i < 80; i++) g.updateWounds(0.1); near(m.hp, 875, 1); assert.equal(m.wound, null);
    m.hp = 3; g.cursedHit(W, m, 103); for (let i = 0; i < 60; i++) g.updateWounds(0.1); assert.equal(killed.length, 1);
    g.cursedHit(g.items.long_sword, m, 999); assert.ok(!m.wound);
});

test('宝箱: A ランクの品の約 2 割が、呪いの武器・防具。未鑑定の扱いは高いほう。報酬と、ほかのランクには出ない', () => {
    const { g, p } = engine(), is = (id) => cursed.some((c) => c.id === id), N = 3000, count = (...a) => Array.from({ length: N }, () => g.pickChestGear(...a)).filter(is).length;
    near(count('A', Math.random) / N, combat.curse.gearShare, 0.04);
    assert.deepEqual([count('', Math.random), count('S', Math.random), count('A', Math.random, 0, true)], [0, 0, 0]);
    assert.equal(g.unknownGrade('muramasa'), 'high'); p.owned = {}; assert.match(g.takeGear('muramasa'), /【呪い】村正.*クリティカル率/);
});
