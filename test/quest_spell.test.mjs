// 魔法職の、依頼の報酬（public/js/game/questSpell.js・quests.json の spellReward）。docs/guild-economy-spec.md 3 章
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const J = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const Q = J('quests.json'), M = J('magic.json').spells, items = J('items.json'), jobs = J('jobs.json').jobs, accs = J('equipment.json').accessories, S = Q.spellReward;
const { GameEngine } = await import(path.join(copyGameModules('qspell-'), 'game.js'));
const engine = (job, o = {}) => Object.assign(Object.create(GameEngine.prototype), { questDefs: Q, items, player: { job, magics: [], accessories: [], gold: 0 }, updateEquipHud() {}, accessoryList: () => accs, accessoryDef: (id) => accs.find((a) => a.id === id), giveChestGear: () => '装備' }, o);
const B = Q.directQuests.direct_kraken_escort, C = Q.forcedQuests.forced_bandit_fort, A = Q.directQuests.direct_archmage;

test('定義: 職業と魔法が実在し、使える。上級の魔法は、上位職だけ', () => {
    for (const [job, t] of Object.entries(S.jobs)) {
        assert.ok(jobs[job], job); assert.deepEqual(Object.keys(t), S.ranks);
        for (const id of Object.values(t).flat()) { assert.ok(items[id]?.kind === 'spell' && M[id] && M[id].usable !== false, id); if (M[id].tier === 'high') assert.equal(jobs[job].tier, 'high', `${job} ${id}`); }
    }
});

test('C の依頼は C の魔法だけ、B は両方から。覚えたら、次は別の魔法 → 持っていない B のアクセサリ → 装備', () => {
    const g = engine('wizard');
    assert.deepEqual(g.questSpellPool(C), S.jobs.wizard.C); assert.deepEqual(g.questSpellPool(B), [...S.jobs.wizard.C, ...S.jobs.wizard.B]);
    for (let i = 0; i < 3; i++) assert.match(g.forcedRewardGear(B), /^魔法「.+」を覚えた$/);
    assert.deepEqual([...g.player.magics].sort(), ['air_cutter', 'flare', 'thunderfall']); assert.equal(g.rewardGearLabel(B), '魔法かアクセサリ 1 つ');
    const n = accs.filter((a) => a.rank === 'B').length;
    for (let i = 0; i < n; i++) g.forcedRewardGear(B);
    assert.equal(new Set(g.player.accessories).size, n); assert.equal(g.player.gold, 0);
    assert.equal(g.forcedRewardGear(B), '装備'); assert.equal(g.rewardGearLabel(B), '装備かアクセサリ 1 つ');
});

test('表にない職業と、A 以上の依頼は、今までどおり', () => {
    for (const j of ['fighter', 'thief', 'spellsword', 'paladin']) { const g = engine(j); assert.equal(g.forcedRewardGear(B), '装備', j); assert.equal(g.rewardGearLabel(B), '装備かアクセサリ 1 つ'); }
    const g = engine('wizard'); assert.equal(g.forcedRewardGear(A), '装備'); assert.deepEqual(g.player.magics, []);
});

test('メテオストライク: 大魔導師の直接依頼 2 件で、攻撃魔法の職業に、今の報酬に足して渡す。店では売らない', () => {
    const L = Object.entries(Q.directQuests).filter(([, d]) => d.reward.bonusSpell); assert.deepEqual(L.map(([id]) => id), ['direct_archmage', 'direct_golden_dragon']);
    for (const [, d] of L) { assert.equal(d.reward.bonusSpell, 'meteor_strike'); assert.match(d.client, /大魔導師/); assert.ok(d.reward.gold > 0 && d.reward.gear); }
    assert.equal(JSON.stringify(J('shops.json')).includes('meteor_strike'), false); assert.notEqual(M.meteor_strike.usable, false);
    const run = (job, magics = []) => {   // 依頼を達成して、受付で報告する
        const g = engine(job, { quest: { current: { id: 'direct_archmage', acceptedAt: 0, progress: 1, met: true }, done: [] }, questCheckExpire: () => false, questTiming: () => null, questContributionOf: () => 0, questChanged() {}, directRest() {}, addItem() {} });
        g.player.magics = [...magics]; g.player.jobs = { primary: job, levels: { [job]: 99 } }; const label = g.bonusSpellLabel(A), r = g.reportQuest(); assert.ok(r.ok, r.message); return [label, r.message, g.player.magics];
    };
    for (const job of S.bonusJobs) {
        const [label, msg, m] = run(job); assert.equal(label, '魔法「メテオストライク」'); assert.match(msg, /20000G.*装備.*魔法「メテオストライク」を覚えた/); assert.deepEqual(m, ['meteor_strike']);
        assert.equal(run(job, ['meteor_strike'])[0], ''); assert.doesNotMatch(run(job, ['meteor_strike'])[1], /メテオ/);
    }
    for (const job of ['fighter', 'priest', 'bishop', 'spellsword']) { const [label, msg, m] = run(job); assert.equal(label, ''); assert.match(msg, /装備/); assert.deepEqual(m, []); }
});
