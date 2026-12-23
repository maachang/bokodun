// 宝箱の装置（鍵・罠・毒針・爆発・警報）と解除（public/js/game/chestLock.js。docs/chest-spec.md 2〜5 章・9 章）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('lock-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const L = await import(path.join(dir, 'game', 'chestLock.js'));

function game({ scout = 0, dex = 14, intel = 14, magics = [] } = {}) {
    const g = Object.create(GameEngine.prototype), log = [];
    g.player = { x: 0, z: 0, hp: 500, maxHp: 500, mp: 99, maxMp: 99, level: 10, status: {}, inventory: {}, magics, gold: 0, jobs: { levels: scout ? { scout } : {} }, knockback: { copy() { return { multiplyScalar() {} }; } } };
    g.items = buildItems(D('items.json'), D('equipment.json'), D('magic.json'));
    g.sound = new Proxy({}, { get: () => () => {} });
    g.particles = { spawnBurst() {} };
    g.spellEffects = null; g.monsters = []; g.colliders = []; g.keys = {};
    g.addPopup = (t) => log.push(t);
    g.effAbilities = () => ({ dex, intel, mnd: 10 });
    g.spellCost = () => 8;
    g.isStatusImmune = () => false;
    g.flashDamageScreen = () => {}; g.updateUI = () => {}; g.renderShopMenu = () => {};
    g.openShopMenu = (shopId, extra) => { g.shopMenu = { ...extra, shopId, screen: 'top', index: 0, note: '' }; };
    g.closeShopMenu = () => { g.shopMenu = null; };
    g.playerDie = () => { g.player.dying = true; };
    const chest = { x: 0, z: 0, floorY: 0, rank: 'iron', isOpen: false, group: { visible: true }, lootTable: [{ type: 'gold', min: 100, max: 100 }] };
    g.chests = [chest];
    return { g, chest, log };
}
const pick = (g, re) => { const c = g.shopMenuChoices().find((x) => re.test(x.label)); assert.ok(c, `${re} がある: ${g.shopMenuChoices().map((x) => x.label)}`); return c.act(); };
const seq = (...v) => () => (v.length > 1 ? v.shift() : v[0]);
const SIX = 0.99, ONE = 0;

test('装置の数と種類: 種類は重ならない。爆発は鉄以上だけ。漆黒と虹色は必ず付く', () => {
    for (const rank of Object.keys(L.CHEST_LOCKS)) {
        assert.equal(L.CHEST_LOCKS[rank].count.reduce((a, b) => a + b), 100, rank);
        for (let i = 0; i < 400; i++) {
            const t = L.rollDevices(rank).map((d) => d.type);
            assert.equal(new Set(t).size, t.length);
            if (rank === 'wood' || rank === 'copper') assert.ok(!t.includes('bomb'));
            if (rank === 'black' || rank === 'rainbow') assert.ok(t.length >= 1);
        }
    }
});

test('判定: 奇跡（全部 6）は必ず成功、不幸（全部 1）は必ず失敗。スカウトも魔法も同じ', () => {
    assert.deepEqual(L.scoutTry(0, 999, () => SIX), { ok: true, miracle: true, fumble: false });
    assert.deepEqual(L.scoutTry(999, 0, () => ONE), { ok: false, miracle: false, fumble: true });
    assert.equal(L.magicTry('rainbow', 0, () => SIX).ok, true);
    assert.equal(L.magicTry('wood', 99, () => ONE).ok, false);
    assert.equal(L.scoutChance(0, 999), 0);
    assert.equal(L.scoutChance(999, 0), 100);
    assert.ok(L.scoutChance(90, 80) > L.magicChance('gold', 30), 'スカウトのレベルが高ければ、魔法より確実');
    assert.ok(L.scoutChance(20, 50) < L.magicChance('iron', 14), 'レベルが低ければ、魔法のほうが楽');
});

test('装置がなければ、そのまま開く。あれば、時間の止まらない選ぶ画面が出る', () => {
    const a = game(); a.chest.devices = [];
    a.g.tryOpenChest(a.chest);
    assert.ok(a.chest.isOpen); assert.equal(a.g.player.gold, 100);
    const b = game(); b.chest.devices = [{ type: 'lock' }];
    b.g.tryOpenChest(b.chest);
    assert.equal(b.chest.isOpen, false); assert.equal(b.g.shopMenu.live, true);
});

test('鍵: 手段がなければ開かない。鍵アイテムは、手を動かし終わったら 1 本減って開く', () => {
    const { g, chest } = game(); chest.devices = [{ type: 'lock' }];
    g.tryOpenChest(chest);
    pick(g, /^無理に開ける/); assert.equal(chest.isOpen, false);
    pick(g, /^鍵を使う/); assert.equal(g.shopMenu.work, undefined, '鍵を持っていない');
    g.player.inventory.key = 2;
    pick(g, /^鍵を使う/);
    g.updateChestMenu(0.5); assert.equal(chest.isOpen, false); assert.equal(g.itemCount('key'), 2);
    g.updateChestMenu(0.6); assert.equal(chest.isOpen, true); assert.equal(g.itemCount('key'), 1);
    assert.equal(g.shopMenu, null);
});

test('敵の攻撃を受けると、手が止まる。鍵は減らない', () => {
    const { g, chest } = game(); chest.devices = [{ type: 'lock' }]; g.player.inventory.key = 1;
    g.reduceByDefense = (n) => n; g.onPlayerHitBy = () => {};
    g.tryOpenChest(chest); pick(g, /^鍵を使う/);
    g.playerTakeDamage(1, {}, 1, { name: '敵' });
    g.updateChestMenu(5);
    assert.equal(g.shopMenu, null); assert.equal(chest.isOpen, false); assert.equal(g.itemCount('key'), 1);
});

test('鍵アイテムは罠には使えない。無理に開けると、残った装置がすべて作動する', () => {
    const { g, chest } = game(); chest.devices = [{ type: 'trap' }, { type: 'needle' }, { type: 'bomb' }]; g.player.inventory.key = 1;
    g.tryOpenChest(chest);
    assert.ok(!g.shopMenuChoices().some((c) => /^鍵を使う/.test(c.label)));
    const rnd = Math.random; Math.random = () => 0.9;
    try { pick(g, /^無理に開ける/); } finally { Math.random = rnd; }
    const t = L.CHEST_LOCKS.iron;
    assert.equal(g.player.hp, 500 - t.trap - t.bomb); assert.ok(g.player.status.poison.t > 0);
    assert.ok(chest.isOpen); assert.equal(g.player.gold, 100);
});

test('作動して中身がなくなると、空で開く（お金は入らない）', () => {
    const { g, chest } = game(); chest.devices = [{ type: 'trap' }];
    g.triggerDevice(chest, chest.devices[0], 0, () => 0);
    assert.ok(chest.isOpen && chest.lost); assert.equal(g.player.gold, 0);
});

test('スカウト: レベルが足りないと選べない。失敗した鍵は、同じ方法では開かないが、鍵アイテムなら開く', () => {
    const low = game({ scout: 4 }); low.chest.devices = [{ type: 'lock' }];
    low.g.tryOpenChest(low.chest); pick(low.g, /スカウト Lv5 から/); assert.equal(low.g.shopMenu.work, undefined);
    const hard = game({ scout: 29 }); hard.chest.rank = 'silver'; hard.chest.devices = [{ type: 'lock' }];
    hard.g.tryOpenChest(hard.chest); pick(hard.g, /スカウト Lv30 から/);

    const { g, chest } = game({ scout: 10 }); chest.devices = [{ type: 'lock' }]; g.player.inventory.key = 1;
    g.tryOpenChest(chest); pick(g, /^鍵を開ける/);
    g.chestWorkDone(g.shopMenu, seq(0.3, 0.3, 0.3, 0.99));   // 3d6 = 6 → 失敗、中身は残る
    assert.equal(chest.isOpen, false); pick(g, /失敗した/); assert.equal(g.shopMenu.work, null);
    pick(g, /^鍵を使う/); g.updateChestMenu(2); assert.ok(chest.isOpen); assert.equal(g.player.gold, 100);
});

test('魔法: アンロックは鍵、トラップは罠だけ。MP を使う。沈黙中は使えない', () => {
    const { g, chest } = game({ magics: ['unlock', 'trap'] }); chest.devices = [{ type: 'lock' }, { type: 'trap' }];
    g.tryOpenChest(chest);
    g.player.status = { silence: { t: 5 } }; pick(g, /^アンロック/); assert.equal(g.shopMenu.work, undefined);
    g.player.status = {}; pick(g, /^アンロック/); g.chestWorkDone(g.shopMenu, () => SIX);
    assert.equal(g.player.mp, 91); assert.deepEqual(chest.devices.map((d) => d.type), ['trap']); assert.equal(chest.isOpen, false);
    assert.ok(!g.shopMenuChoices().some((c) => /^アンロック/.test(c.label)));
    pick(g, /^トラップ/); g.chestWorkDone(g.shopMenu, () => SIX);
    assert.equal(g.player.mp, 83); assert.ok(chest.isOpen); assert.equal(g.player.hp, 500);
});

test('警報: 近くの敵が追ってくる（遠い敵・ボス・固定砲台は除く）', () => {
    const { g, chest } = game();
    const e = (x, o = {}) => ({ x, z: 0, active: true, state: 'unaware', ...o });
    g.monsters = [e(10), e(100), e(5, { isBoss: true }), e(5, { profile: { turret: true } })];
    assert.equal(g.chestAlarm(chest), 1);
    assert.deepEqual(g.monsters.map((m) => m.state), ['chase', 'unaware', 'unaware', 'unaware']);
});

test('ミミック: 装置があるように見える。手を出すと襲われる（鍵は減らない）。見破っていれば、すぐ戦う', () => {
    const { g, chest } = game(); chest.isMimic = true; chest.devices = [{ type: 'lock' }]; g.player.inventory.key = 1;
    let opened = 0; g.openChest = () => { opened++; };
    g.tryOpenChest(chest); assert.equal(opened, 0); assert.ok(g.shopMenu);
    pick(g, /^鍵を使う/); assert.equal(opened, 1); assert.equal(g.itemCount('key'), 1);
    chest.inspected = true; g.tryOpenChest(chest); assert.equal(opened, 2);
});

test('調べる: わかれば装置の名前が出る。わからない間は、鍵だけ見える。失敗すると、罠が作動する', () => {
    const { g, chest } = game(); chest.devices = [{ type: 'lock' }, { type: 'needle' }];
    assert.equal(g.chestInspectText(chest), '調べた：鍵・毒針がある');
    assert.match(g.chestInfo({ chest }), /鍵・何かの仕掛け/);
    chest.inspected = true; assert.match(g.chestInfo({ chest }), /鍵・毒針/);
    assert.equal(g.chestInspectFail(chest), true); assert.ok(g.player.status.poison.t > 0);
    chest.isOpen = false; chest.lost = false;
    assert.equal(g.chestInspectFail(chest), false, '鍵だけなら、何も起きない');
});

test('魔法ギルドで、アンロックとトラップを売る。値段は magic.json と同じ', () => {
    const goods = D('shops.json').magic_guild.goods, spells = D('magic.json').spells;
    for (const id of ['unlock', 'trap']) assert.equal(goods.find((x) => x.spellId === id)?.price, spells[id].price);
});
