// 非戦闘職の効果: 鍛冶・薬師・医術師（public/js/game/supportJobs.js・combat.json の supportJobs。docs/character-spec.md「非戦闘職」）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { copyGameModules } from './helpers/game.mjs';
import { buildItems } from '../public/js/game/itemDefs.js';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), jobs = D('jobs.json').jobs, items = buildItems(D('items.json'), D('equipment.json'), D('magic.json'), D('materials.json')), player = D('player.json');
const { GameEngine } = await import(path.join(copyGameModules('medicine-'), 'game.js'));
function mk(levels = {}) {
    const g = Object.assign(Object.create(GameEngine.prototype), { items, weaponClasses: D('weaponClasses.json'), addPopup() {}, updateEquipHud() {}, updateUI() {}, sound: {}, particles: { spawnBurst() {} } });
    g.player = { hp: 1, mp: 1, stamina: 1, buffs: {}, status: {}, stock: Array(9).fill(null), selMelee: null, selFocus: null, selMagic: null };
    g.setRules(combat, D('damageTable.json').table, jobs, D('races.json').races); g.setGearDefs(D('equipment.json'));
    g.applyCharacterDef({ ...player, jobs: { primary: 'fighter', levels: { fighter: 1, ...levels }, expStock: 1e9 } }); g.recomputeStats(true);
    g.player.status = {}; return g;
}
const withRandom = (v, fn) => { const o = Math.random; Math.random = () => v; try { return fn(); } finally { Math.random = o; } };

test('鍛冶: 10 レベルごとに、強化の成功率 +2 ポイント。上限 95%。名匠のレベルでもよい', () => {
    const id = 'long_sword', rate = (levels, plus) => { const g = mk(levels); g.player.owned = { ...g.player.owned, [id]: 20 }; g.player.plus = { [id]: plus }; return Math.round(g.smithPlan(id).rate * 100); };
    const row = (levels) => [0, 1, 2].map((p) => rate(levels, p));
    assert.deepEqual(row({}), [90, 60, 30]); assert.deepEqual(row({ smith: 9 }), [90, 60, 30]); assert.deepEqual(row({ smith: 10 }), [92, 62, 32]);
    assert.deepEqual(row({ smith: 30 }), [95, 66, 36]); assert.deepEqual(row({ smith: 99 }), [95, 78, 48]); assert.deepEqual(row({ smith: 20, mastersmith: 50 }), [95, 70, 40]);
    const g = mk({ smith: 30 }); g.player.owned = { [id]: 20 }; g.player.plus = { [id]: 2 };
    assert.match(g.smithInfo({ screen: 'smith', smithId: id }), /36%<\/b>（鍛冶 \+6）/);
    g.player.gold = 1e7; for (const m of g.smithPlan(id).materials) g.addItem(m.id, m.need);
    assert.equal(g.smithEquipment(id, () => 0.35).success, true, '実際の判定にも効く');
});

test('薬師 Lv10: 道具で治した直後の 10 秒間、同じ状態異常にかかる確率が半分。毒と猛毒は同じ扱い。ほかの状態異常・時間切れ・低いレベルでは、効かない', () => {
    const cured = (lv) => { const g = mk({ apothecary: lv }); g.addItem('antidote', 1); g.applyPlayerStatus('poison', { t: 5 }); assert.ok(g.useItem('antidote').ok); return g; };
    const g = cured(10);
    withRandom(0.6, () => { assert.equal(g.applyPlayerStatus('poison'), false); assert.equal(g.applyPlayerStatus('venom'), false); assert.equal(g.applyPlayerStatus('burn'), true); });
    assert.equal(withRandom(0.4, () => g.applyPlayerStatus('poison')), true);
    const h = cured(10); h.updatePlayerStatus(9.9); assert.equal(withRandom(0.6, () => h.applyPlayerStatus('poison')), false); h.updatePlayerStatus(0.2); assert.equal(withRandom(0.6, () => h.applyPlayerStatus('poison')), true);
    assert.equal(withRandom(0.6, () => cured(9).applyPlayerStatus('poison')), true);
});

test('薬師 Lv30: 自動使用の間隔が 0.5 秒', () => {
    const cd = (lv) => { const g = mk({ apothecary: lv }); g.addItem('herb', 2); g.setAutoUse('herb', true); g.player.hp = 1; g.updateAutoUse(0.1); return g.player.autoUseCd; };
    assert.deepEqual([cd(29), cd(30)], [1, 0.5]);
});

test('医術師 Lv10: 状態異常の時間が 3 割短い', () => {
    const t = (lv) => { const g = mk({ physician: lv }); g.applyPlayerStatus('venom', { t: 12, dps: 6 }); return Math.round(g.player.status.venom.t * 10) / 10; };
    assert.deepEqual([t(9), t(10)], [12, 8.4]);
});

test('医術師 Lv20: 自動で HP を回復する目安を 30・50・70% から選べる。保存して、読み込める', () => {
    const g = mk({ physician: 20 }); assert.equal(mk({ physician: 19 }).autoHpChoices(), null);
    g.addItem('herb', 3); g.setAutoUse('herb', true); g.player.hp = Math.floor(g.player.maxHp * 0.45);
    g.updateAutoUse(0.1); assert.equal(g.itemCount('herb'), 3, '選ぶ前は 30%');
    g.cycleAutoHp(); assert.equal(g.player.autoHp, 50); g.updateAutoUse(0.1); assert.equal(g.itemCount('herb'), 2);
    g.cycleAutoHp(); assert.equal(g.player.autoHp, 70); g.cycleAutoHp(); assert.equal(g.player.autoHp, 30);
    const low = mk({}); low.addItem('herb', 1); low.setAutoUse('herb', true); low.player.autoHp = 70; low.player.hp = Math.floor(low.player.maxHp * 0.45); low.updateAutoUse(0.1); assert.equal(low.itemCount('herb'), 1, 'レベルが足りなければ 30%');
    const schema = createRequire(import.meta.url)(path.join(process.cwd(), 'validates/character.js')), check = (autoHp) => schema.data.custom({ autoHp }, { status: 'creating' });
    assert.equal(check(50), true); assert.notEqual(check('50'), true); assert.notEqual(check(0), true);
});

test('医術師 Lv30: 治す道具のどれでも、状態異常をすべて治せる（防御低下を除く）。自動使用も、ほかの治す道具で治す', () => {
    const all = () => Object.fromEntries(['poison', 'venom', 'paralysis', 'burn', 'slow', 'silence', 'curse', 'armorDown'].map((k) => [k, { t: 5 }]));
    for (const id of ['antidote', 'venom_cure', 'paralysis_cure']) { const g = mk({ physician: 30 }); g.addItem(id, 2); g.player.status = all(); assert.ok(g.useItem(id).ok); assert.deepEqual(Object.keys(g.player.status), ['armorDown']); assert.equal(g.useItem(id).ok, false); assert.equal(g.itemCount(id), 1, '治すものがなければ、減らない'); }
    const low = mk({ physician: 29 }); low.addItem('antidote', 1); low.player.status = all(); low.useItem('antidote'); assert.ok(low.player.status.burn);
    const auto = (lv) => { const g = mk({ physician: lv }); g.addItem('antidote', 1); g.setAutoUse('antidote', true); g.player.status = { paralysis: { t: 3 } }; g.updateAutoUse(0.1); return !!g.player.status.paralysis; };
    assert.deepEqual([auto(29), auto(30)], [true, false]);
});

test('医術師 Lv50: 蘇生の薬で戻る HP が 1.5 倍', () => {
    const hp = (lv) => { const g = mk({ physician: lv }); g.healItemRate = () => 1; g.player.maxHp = 9999; g.addItem('revive_potion', 1); g.setAutoUse('revive_potion', true); g.player.hp = 0; withRandom(0.5, () => assert.ok(g.tryAutoRevive('力尽きた…'))); return g.player.hp; };
    assert.equal(hp(50), Math.floor(hp(49) * 1.5));
});

test('訓練所: 鍛冶・薬師・医術師の、新しい効果を知らせる', () => {
    const up = (id, lv) => mk({ [id]: lv - 1 }).levelUpJob(id).message;
    assert.match(up('smith', 30), /6 ポイント/); assert.match(up('smith', 31), /になりました$/); assert.match(up('apothecary', 10), /かかりにくく/); assert.match(up('physician', 30), /全部の状態異常/);
});

test('医術師 Lv70: 歩いている間だけ、5 秒ごとに最大 HP の 1%。半分まで。戦い・ダッシュ・毒・立ち止まりでは、回復しない', () => {
    const walk = (lv, sec, o = {}) => {
        const g = mk({ physician: lv }), p = g.player; p.maxHp = 200; p.hp = o.hp ?? 20; p.x = p.z = 0; p.status = o.status ?? {};
        g.keys = { forward: true, sprint: !!o.sprint }; g.monsters = o.monsters ?? []; if (o.chased) g.guardChase = {};
        for (let i = 0; i < Math.round(sec * 60); i++) { if (!o.stuck) p.x += 7 / 60; g.updatePlayerStatus(1 / 60); }
        return p.hp;
    };
    assert.equal(walk(69, 30), 20); assert.equal(walk(70, 4.5), 20); assert.equal(walk(70, 50.5), 40);
    assert.equal(walk(70, 30, { hp: 99 }), 100, '半分まで'); assert.equal(walk(70, 30, { hp: 150 }), 150, '半分より多いときは、減りもしない');
    for (const o of [{ stuck: true }, { sprint: true }, { chased: true }, { monsters: [{ active: true, state: 'chase' }] }, { status: { burn: { t: 99 } } }]) assert.equal(walk(70, 30, o), 20, JSON.stringify(o));
    assert.equal(walk(70, 5.5, { monsters: [{ active: true, state: 'unaware' }, { active: false, state: 'chase' }] }), 22, '気づいていない敵・倒した敵は、関係ない');
    const gar = (x) => [{ active: true, state: 'chase', alwaysAware: true, x, z: 0 }]; assert.equal(walk(70, 5.5, { monsters: gar(500) }), 22, '遠いガーゴイルは、数えない'); assert.equal(walk(70, 5.5, { monsters: gar(20) }), 20);
    assert.match(mk({ physician: 69 }).levelUpJob('physician').message, /歩いている間/);
});
