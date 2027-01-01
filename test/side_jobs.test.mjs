// メイン以外の戦闘職の底上げと、職業ごとの HP・MP の伸び（docs/character-spec.md 5 章。combat.json の sideJobs・jobs.json の hpPerLevel・mpPerLevel）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const combat = D('combat.json'), jobs = D('jobs.json').jobs, player = D('player.json');
const dir = copyGameModules('sidejobs-'), { GameEngine } = await import(path.join(dir, 'game.js')), R = await import(path.join(dir, 'game/rules.js'));
const defs = { combat, jobs, races: D('races.json').races };
const add = (levels, primary) => { const s = R.sideBoost(defs, levels, primary); return [s.hp.add, s.hp.job, s.mp.add, s.mp.job, s.stamina.add, s.stamina.job]; };
function mk(primary, levels) {
    const g = Object.assign(Object.create(GameEngine.prototype), { items: D('items.json'), weaponClasses: D('weaponClasses.json'), addPopup() {}, updateEquipHud() {}, updateUI() {} });
    g.player = { hp: 1, mp: 1, stamina: 1, buffs: {}, status: {}, stock: Array(9).fill(null), selMelee: null, selFocus: null, selMagic: null };
    g.setRules(combat, D('damageTable.json').table, jobs, defs.races); g.setGearDefs(D('equipment.json'));
    g.applyCharacterDef({ ...player, jobs: { primary, levels: { ...levels } } });
    g.recomputeStats(true);
    return g;
}
const max = (g) => [g.player.maxHp, Math.round(g.player.maxMp * 100) / 100, g.player.maxStamina];

test('底上げ: メイン以外がなければ 0。転職した直後に、前の職業の半分が残る', () => {
    assert.deepEqual(add({ fighter: 99 }, 'fighter'), [0, null, 0, null, 0, null]);
    assert.deepEqual(add({ fighter: 20, knight: 1 }, 'knight'), [12, 'fighter', 4, 'fighter', 10, 'fighter']);
});

test('底上げ: 合計ではなく、いちばん高い 1 つだけ。項目ごとに、ちがう職業が選ばれる。非戦闘職と、知らない職業は入れない', () => {
    assert.deepEqual(add({ knight: 1, fighter: 50, sorcerer: 50, priest: 50 }, 'knight').slice(0, 4), [30, 'fighter', 18, 'sorcerer']);
    assert.deepEqual(add({ fighter: 1, sage: 99, apothecary: 99, no_such: 99 }, 'fighter'), [0, null, 0, null, 0, null]);
});

test('職業ごとの伸び: HP は ファイター ＞ シーフ ＝ プリースト ＞ ソーサラー。上位職も同じ順で、複合職は両方の間。MP は魔法系が高い', () => {
    const h = (j) => jobs[j].hpPerLevel, m = (j) => jobs[j].mpPerLevel, mid = (x, a, b) => assert.ok(h(x) >= Math.min(h(a), h(b)) && h(x) <= Math.max(h(a), h(b)), x);
    assert.ok(h('fighter') > h('thief') && h('thief') === h('priest') && h('priest') > h('sorcerer'));
    assert.ok(h('knight') > h('assassin') && h('assassin') === h('bishop') && h('bishop') > h('wizard'));
    mid('spellsword', 'knight', 'wizard'); mid('paladin', 'knight', 'bishop'); mid('ninja', 'knight', 'assassin'); mid('mystic', 'wizard', 'bishop');
    assert.ok(m('sorcerer') > m('priest') && m('priest') > m('thief') && m('thief') > m('fighter'));
    for (const [id, j] of Object.entries(jobs)) if (j.type === 'combat') for (let lv = 1; lv <= 99; lv++) assert.ok(Number.isInteger(R.maxHpMp(defs, 'human', player.abilities, lv, j).hp), `${id} Lv${lv} の HP は整数`);
});

test('ゲーム: 最大 HP・MP・スタミナに足される。ほかの職業を上げる・覚える・メインを変えると、その場で変わる。攻撃・防御などは変えない', () => {
    const solo = mk('knight', { knight: 1 }), g = mk('knight', { knight: 1, fighter: 20 }), [h, m, s] = max(solo);
    assert.deepEqual(max(g), [h + 12, m + 4, s + 10]); assert.equal(g.player.level, 1); assert.equal(g.player.speed, solo.player.speed);
    g.player.jobs.expStock = 1e9; g.levelUpJob('fighter'); g.levelUpJob('fighter'); assert.deepEqual(max(g), [h + 13, m + 4, s + 11]);
    const hp = g.player.maxHp; assert.ok(g.setPrimaryJob('fighter').ok); assert.equal(g.player.maxHp, mk('fighter', { fighter: 22, knight: 1 }).player.maxHp); assert.ok(g.player.maxHp > hp);
});

test('画面の文: どの職業から、いくつ増えたか。なければ空', () => {
    assert.equal(mk('fighter', { fighter: 30 }).sideBoostText(), '');
    assert.equal(mk('knight', { knight: 1, fighter: 20, sorcerer: 20 }).sideBoostText(), 'HP +12（ファイター）・MP +7（ソーサラー）・スタミナ +10（ファイター）');
});
