// 効果が決まった魔法（キュアー系・エンチャント・プロテクション・スピーディー・フライ。2026-11-26 草案）の効果のテスト
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const playerDef = D('player.json'), equipment = D('equipment.json');
const defs = { combat: D('combat.json'), table: D('damageTable.json').table, jobs: D('jobs.json').jobs, races: D('races.json').races };

async function engine() {
    const dir = copyGameModules('sup-');
    const { GameEngine } = await import(path.join(dir, 'game.js'));
    const g = Object.create(GameEngine.prototype);
    const popups = [];
    g.player = { hp: 10, mp: 99, stamina: 1, exp: 0, level: 10, status: {}, isInvincible: false, gold: 0, stock: [...playerDef.stock], selMelee: playerDef.selMelee, selFocus: playerDef.selFocus, selMagic: playerDef.selMagic };
    g.weaponClasses = D('weaponClasses.json');
    g.items = buildItems(D('items.json'), equipment, D('magic.json'));
    g.sound = { playHurt() {}, playLevelClear() {}, playHeal() {} };
    g.particles = { spawnBurst() {} };
    g.spellEffects = null;
    g.addPopup = (m) => popups.push(m);
    g.updateEquipHud = () => g.recomputeStats(false);
    g.setRules(defs.combat, defs.table, defs.jobs, defs.races);
    g.setGearDefs(equipment);
    g.applyCharacterDef({ ...playerDef });
    g.recomputeStats(true);
    g.player.hp = 10;
    return { g, popups };
}

test('魔法が、ゲームで使える（usable）', async () => {
    const { g } = await engine();
    for (const id of ['cure', 'recovery', 'cure_poison', 'enchant', 'protection', 'speedy', 'fly']) assert.equal(g.items[id]?.kind, 'spell', `${id} が使える`);
    for (const id of ['unlock', 'trap']) {
        assert.equal(g.items[id]?.kind, 'spell', `${id} が使える`);
        assert.equal(g.isStockable(g.items[id]), false, `${id} は、宝箱の画面から使うので、ストックには入れない`);
    }
});

test('キュアー・リカバリー: HP を回復する', async () => {
    const { g } = await engine();
    g.player.hp = 1;
    g.castSelfSpell(g.items.cure, 5);
    assert.equal(g.player.hp, 6);
    g.castSelfSpell(g.items.recovery, 100);
    assert.equal(g.player.hp, g.player.maxHp, '最大 HP を超えない');
});

test('キュアーポイズン: 毒を治す。毒でないときは、MP を使わずに断る', async () => {
    const { g } = await engine();
    const sp = g.items.cure_poison;
    assert.equal(g.selfSpellUseless(sp), '毒にかかっていません');
    g.player.status = { poison: { t: 10, dps: 1 } };
    assert.equal(g.selfSpellUseless(sp), null);
    g.castSelfSpell(sp, 0);
    assert.equal(g.player.status.poison, undefined);
});

test('エンチャント: 武器の攻撃が 1.25 倍になる（時間がある間だけ。魔法の威力は上がらない）', async () => {
    const { g } = await engine();
    const dagger = { id: 'dagger', weightRange: [1, 8], dice: { n: 1, m: 6, k: 2 }, blunt: false, twoHanded: false };
    const seq = () => { let i = 0; const v = [0.99, 0.5, 0.3, 0.7]; return () => v[i++ % v.length]; };
    const orig = Math.random;
    try {
        Math.random = seq(); const base = g.rollWeaponAttack(dagger, { noMiss: true, noCrit: true }).damage;
        g.castSelfSpell(g.items.enchant, 0);
        assert.equal(g.player.buffs.attackRate.rate, 1.25);
        assert.equal(g.player.buffs.attackRate.t, 60);
        Math.random = seq(); const up = g.rollWeaponAttack(dagger, { noMiss: true, noCrit: true }).damage;
        assert.equal(up, Math.floor(base * 1.25));
        const bolt = g.items.magic_bolt;   // 攻撃魔法は、エンチャントで強くならない
        Math.random = seq(); const spellUp = g.rollSpellPower(bolt);
        g.player.buffs.attackRate.t = 0;
        Math.random = seq(); assert.equal(g.rollSpellPower(bolt), spellUp, '魔法の威力は、エンチャントの有無で変わらない');
        g.player.buffs.attackRate.t = 0;   // 切れたら、元に戻る
        Math.random = seq(); assert.equal(g.rollWeaponAttack(dagger, { noMiss: true, noCrit: true }).damage, base);
    } finally { Math.random = orig; }
});

test('プロテクション: 被弾の防御値が、1.25 倍になる（受けるダメージが減る）', async () => {
    const { g } = await engine();
    g.gearParts = () => [{ id: 'x', kind: 'armor', dice: { n: 2, m: 6, k: 5 }, weight: 30 }];   // 防御が十分ある鎧
    const orig = Math.random;
    try {
        Math.random = () => 0.5; const before = g.reduceByDefense(30);
        g.castSelfSpell(g.items.protection, 0);
        assert.equal(g.player.buffs.defenseRate.rate, 1.25);
        Math.random = () => 0.5; const after = g.reduceByDefense(30);
        assert.ok(after < before, `防御アップで、受けるダメージは減る（${before} → ${after}）`);
    } finally { Math.random = orig; }
});

test('スピーディー: 重ね掛けはせず、かけ直すと時間が戻る', async () => {
    const { g } = await engine();
    g.castSelfSpell(g.items.speedy, 0);
    assert.equal(g.player.buffs.moveSpeedRate.rate, 1.3);
    g.player.buffs.moveSpeedRate.t = 3;
    g.castSelfSpell(g.items.speedy, 0);
    assert.equal(g.player.buffs.moveSpeedRate.t, 30);
    assert.equal(g.player.buffs.moveSpeedRate.rate, 1.3, '倍率は重ならない');
});

test('フライ: 浮遊する。基本 30 秒に、レベル × 0.5 秒と、知力が 10 を超えた分 × 1 秒を足す。切れたら降りる', async () => {
    const { g } = await engine();
    assert.equal(g.isFloating(), false);
    g.player.level = 10;
    g.castSelfSpell(g.items.fly, 0);
    const intel = g.effAbilities().intel;
    assert.equal(g.player.buffs.fly.t, 35 + Math.max(0, intel - 10), `知力 ${intel}`);
    g.player.buffs = {}; g.player.abilities = { ...g.player.abilities, intel: 30 }; g.castSelfSpell(g.items.fly, 0);
    assert.ok(g.player.buffs.fly.t >= 35 + 10, '知力が高いほど長い');
    g.player.buffs = {}; g.castSelfSpell(g.items.fly, 0);
    assert.equal(g.isFloating(), true);
    g.player.buffs.fly.t = 0;
    assert.equal(g.isFloating(), false);
});

test('ライト・たいまつ: 暗さで悪くなった視界を戻す。暗いマップは明かりなしで霧が近く、明かりで元に戻る（数値は草案・仮。2026-12-05）', async () => {
    const { g } = await engine();
    assert.equal(g.items.light?.kind, 'spell', 'ライトが使える');
    g.castSelfSpell(g.items.light, 0);
    assert.equal(g.player.buffs.light.t, 120);
    assert.equal(g.items.torch.effect.type, 'light');
    g.player.buffs = {};
    g.updateUI = () => {};   // 画面（DOM）は、テストでは使わない
    g.addItem('torch', 1);
    assert.equal(g.useItem('torch').ok, true);
    assert.equal(g.player.buffs.light.t, 90);
    // 視界の補正（timeLight.js）: 暗いマップ（environment.darkness）の霧
    const { timeLightMethods } = await import(path.join(copyGameModules('light-'), 'game', 'timeLight.js'));
    const fog = { near: 0, far: 0, color: { copy() {}, lerp() {}, multiplyScalar() {} } };
    const t = { ...timeLightMethods, scene: { fog, background: { isColor: true, copy() {}, lerp() {}, multiplyScalar() {} } }, ambientLight: { color: { copy() {}, multiply() {}, multiplyScalar() {} } }, dirLight: { color: { copy() {}, multiply() {}, multiplyScalar() {} } },
        envRaw: { ambient: 0, dir: 0, fogColor: 0, fogNear: 4, fogFar: 60, sky: 0 }, envDark: { near: 2, far: 14 }, envOutdoor: false, player: { buffs: {} }, fitCameraFar() {} };
    t.applyTimeOfDay();
    assert.deepEqual([fog.near, fog.far], [2, 14], '明かりなし: 暗い');
    t.player.buffs = { light: { t: 10, restore: 0.8, minFar: 32 } };
    t.applyTimeOfDay();
    assert.ok(fog.far > 14 && fog.far <= 60, `明かり: 遠くまで見える（${fog.far}）`);
    assert.equal(fog.far, 14 + (60 - 14) * 0.8);
    t.player.buffs = { light: { t: 0 } };
    t.applyTimeOfDay();
    assert.equal(fog.far, 14, '時間が切れると、暗い');
});

test('攻撃以外の魔法の説明文: 魔法ごとに正しく、undefined が出ない', async () => {
    const { g } = await engine();
    const list = Object.values(g.items).filter((i) => i.kind === 'spell' && i.magicKind !== 'attack');
    assert.ok(list.length >= 16);
    for (const it of list) {
        const text = g.selfSpellText(it, '1d6');
        assert.ok(text && !/undefined|NaN/.test(text), `${it.id}: ${text}`);
        assert.equal(/スタミナ消費/.test(text), it.id === 'energy_veil', `${it.id}: ${text}`);
        assert.equal(/HP回復/.test(text), ['heal', 'high_heal', 'cure', 'recovery', 'petit_heal'].includes(it.id), `${it.id}: ${text}`);
    }
    const fly = g.items.fly, sec = g.supportSeconds(fly);
    g.castSelfSpell(fly, 0);
    assert.equal(g.player.buffs.fly.t, sec, '説明の秒数と、実際の秒数が同じ');
});
