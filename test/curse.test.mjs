// 呪いのアクセサリ（public/js/game/curse.js）のテスト。仕様: docs/item-spec.md 8-4
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const playerDef = D('player.json'), equipment = D('equipment.json'), shops = D('shops.json'), combat = D('combat.json');
const dir = copyGameModules('curse-');
const { GameEngine } = await import(path.join(dir, 'game.js'));

function engine(id = null) {
    const g = Object.create(GameEngine.prototype), popups = [];
    g.player = { hp: 1, mp: 1, stamina: 1, exp: 0, level: 1, status: {}, isInvincible: false, gold: 0, stock: [...playerDef.stock], selMelee: playerDef.selMelee, selFocus: playerDef.selFocus, selMagic: playerDef.selMagic };
    Object.assign(g, { weaponClasses: D('weaponClasses.json'), items: buildItems(D('items.json'), equipment, D('magic.json')), sound: {}, particles: { spawnBurst() {} }, addPopup: (m) => popups.push(m), updateUI() {} });
    g.updateEquipHud = () => g.recomputeStats(false);
    g.setRules(combat, D('damageTable.json').table, D('jobs.json').jobs, D('races.json').races);
    g.setGearDefs(equipment); g.staminaDef = combat.stamina;
    g.applyCharacterDef({ ...playerDef });
    g.recomputeStats(true);
    const base = { maxHp: g.player.maxHp, speed: g.player.speed };
    g.player.gold = 0;
    g.giveAllAccessories();
    if (id) assert.equal(g.equipAccessory(id), true);
    return { g, p: g.player, popups, base };
}

test('呪い: 着けると、外すことも替えることもできない。ふつうの石は、自由に着け外しできる', () => {
    const { g, p, popups } = engine('ruby');
    assert.equal(g.equipAccessory(null), true);
    assert.equal(g.equipAccessory('hematite'), true);
    assert.equal(g.equipAccessory(null), false); assert.equal(g.equipAccessory('ruby'), false);
    assert.equal(p.equip.accessory, 'hematite'); assert.match(popups.at(-1), /外せません/);
});

test('解呪: 神殿で代金を払うと外れ、石は残る。お金が足りなければ外れない。神殿の外では、ビショップ Lv20 だけが無料で外せる', () => {
    for (const a of equipment.accessories.filter((x) => x.cursed)) {
        const { g, p } = engine(a.id), fee = combat.curse.fee[a.rank];
        assert.ok(fee > 0, a.id);
        p.gold = fee - 1; assert.equal(g.liftCurse(true).ok, false); assert.equal(p.equip.accessory, a.id); assert.equal(p.gold, fee - 1);
        p.gold = fee + 5; assert.equal(g.liftCurse().ok, false); assert.equal(p.gold, fee + 5);
        assert.equal(g.liftCurse(true).ok, true); assert.equal(p.equip.accessory, null); assert.equal(p.gold, 5); assert.ok(g.hasAccessory(a.id));
        g.equipAccessory(a.id);
        p.jobs.levels.bishop = 19; assert.equal(g.liftCurse().ok, false);
        p.jobs.levels.bishop = 20; assert.equal(g.liftCurse().ok, true); assert.equal(p.gold, 5);
    }
    assert.equal(engine('ruby').g.liftCurse(true).ok, false);
});

test('解呪は、神殿 3 種の店だけに出る', () => {
    const { g } = engine('pyrite');
    const has = Object.keys(shops).filter((id) => shops[id]?.liftCurse);
    assert.deepEqual(has, ['temple', 'temple_town', 'temple_village']);
    assert.match(g.curseChoices({}, shops.temple)[0].label, /パイライト.*10,000G/);
    assert.deepEqual(g.curseChoices({}, shops.item_shop), []);
});

test('効果: 最大HP・速さ・スタミナ・消費MP・呪文の威力・経験値・HP の回復', () => {
    const plain = engine();
    const he = engine('hematite'); assert.equal(he.p.maxHp, Math.floor(he.base.maxHp * 0.75)); assert.equal(he.g.accRate('weaponPower'), 1.25);
    const am = engine('ammolite'); assert.ok(Math.abs(am.p.speed / am.base.speed - 1.25) < 0.01);
    assert.ok(Math.abs(am.g.staminaCost('attack', 10) / plain.g.staminaCost('attack', 10) - 1.5) < 1e-9);
    const fl = engine('fluorite'); assert.equal(fl.g.accSpellPower(100), 125); assert.equal(fl.g.accSpellCost(10), 15);
    assert.equal(engine('pyrite').g.expGain(100), 70); assert.equal(plain.g.expGain(100), 100);
    const op = engine('black_opal'); op.p.maxHp = 1000; op.p.hp = 1; op.g.castSelfSpell({ type: 'heal', color: '#ffffff' }, 100); assert.equal(op.p.hp, 51);
    op.g.rollHealAmount = () => 40; assert.equal(op.g.rollHealHp({}), 20);
});

test('ブラックオパール: 与えたダメージの 5% を回復。端数は持ち越し、倒したときは残りの HP の分だけ。満タン・0 ダメージでは増えない', () => {
    const { g, p } = engine('black_opal'); p.maxHp = 100; p.hp = 50;
    g.leechHp({ hp: 95 }, 100); assert.equal(p.hp, 50); g.leechHp({ hp: 95 }, 100); assert.equal(p.hp, 51);
    g.leechHp({ hp: -500 }, 40); assert.equal(p.hp, 55); g.leechHp({ hp: 40 }, 40); assert.equal(p.hp, 55);
    p.hp = 100; g.leechHp({ hp: 0 }, 100); assert.equal(p.hp, 100);
    const n = engine('ruby'); n.p.maxHp = 100; n.p.hp = 50; n.g.leechHp({ hp: 0 }, 100); assert.equal(n.p.hp, 50);
});

test('宝箱からは出る。依頼の報酬（giveChestGear）には出ない', () => {
    const { g, p } = engine(), N = 600, cursed = (id) => !!g.accessoryDef(id)?.cursed;
    for (const [grade, n] of [['A', 2], ['S', 3], ['SS', 1]]) {
        const ids = (no) => new Set(Array.from({ length: N }, (_, i) => g.pickChestGear(grade, () => i / N, 0, no)));
        assert.equal([...ids(false)].filter(cursed).length, n, grade); assert.equal([...ids(true)].some(cursed), false, grade);
    }
    for (let i = 0; i < N; i++) { p.accessories = []; g.giveChestGear('S', () => i / N); assert.equal(p.accessories.some(cursed), false); }
    p.accessories = []; assert.match(g.takeGear('blue_diamond'), /^【呪い】ブルーダイヤモンド（.*受けるダメージ ×1\.4/);
});

test('パイライト: 素材の落ちる率も 1.5 倍（ボスの素材の数は、そのまま）', () => {
    for (const [id, hit] of [['pyrite', true], ['ruby', false]]) {
        const { g } = engine(id); g.spawnDrop = () => {}; g.rollEventDrop = () => {};
        g.materialDefs = { rate: [0.4], drops: { a: { material: 'x' }, b: { material: 'x', count: [2, 2] } } }; g.enemyDefinitions = { a: { rank: 1 }, b: { rank: 1 } };
        assert.equal(!!g.rollEnemyDrop({ type: 'a' }, () => 0.5), hit, id); assert.equal(g.rollEnemyDrop({ type: 'b' }, () => 0.5).materials.x, 2);
    }
});
