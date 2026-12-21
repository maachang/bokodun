// 冒険者ギルドのランクと貢献度（public/js/game/guildRank.js。数値は草案・仮。2026-12-05）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const questDefs = readJson('public/data/quests.json'), jobs = readJson('public/data/jobs.json').jobs;

async function engine() {
    const { guildRankMethods } = await import(path.join(copyGameModules('rank-'), 'game', 'guildRank.js'));
    return { ...guildRankMethods, questDefs, rules: { jobs }, player: { jobs: { levels: { fighter: 1 } } } };
}

test('ランクの定義: G〜S の 8 段階。必要なレベル・貢献度は、段階が上がるほど増える。依頼のランク別の貢献度がある', () => {
    const d = questDefs.guildRank;
    assert.deepEqual(d.ranks.map((r) => r.id), ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S']);
    for (let i = 1; i < d.ranks.length; i++) assert.ok(d.ranks[i].level > d.ranks[i - 1].level && d.ranks[i].contribution > d.ranks[i - 1].contribution);
    for (const r of d.ranks) assert.ok(d.questContribution[r.id] > 0, `${r.id}: 依頼の貢献度`);
});

test('貢献度とレベルが足りると、昇格できる（受付で手続き。自動では上がらない）。戦闘職のいちばん高いレベルを使う', async () => {
    const g = await engine();
    assert.equal(g.advRankId(), 'G');
    assert.equal(g.promoteAdv().ok, false);
    g.addAdvContribution(60);
    assert.equal(g.advRankId(), 'G', '貢献度が増えても、自動では上がらない');
    assert.match(g.promoteAdv().message, /レベル 10 以上（いま 1）/, 'レベルが足りない');
    g.player.jobs.levels = { fighter: 3, sorcerer: 12, merchant: 50 };   // 商人（非戦闘職）は数えない
    assert.equal(g.advHighestLevel(), 12);
    assert.match(g.rankMenuLabel(), /Fランクに昇格する/);
    assert.equal(g.promoteAdv().ok, true);
    assert.equal(g.advRankId(), 'F');
    assert.match(g.rankNote(), /Eランク.*レベル 20.*貢献度 150/);
});

test('貢献度が減って、今のランクの条件を下回ると、ランクも下がる。0 未満にはならない', async () => {
    const g = await engine();
    g.player.jobs.levels = { fighter: 99 };
    g.addAdvContribution(160); g.promoteAdv(); g.promoteAdv();
    assert.equal(g.advRankId(), 'E');
    assert.equal(g.addAdvContribution(-5), null, '155 ≧ E の条件 150: 下がらない');
    assert.equal(g.addAdvContribution(-20), 'Fランク', '135 < E の条件 150: F に下がる（下がった先の名前を返す）');
    assert.equal(g.advRankId(), 'F');
    assert.equal(g.addAdvContribution(-500), 'Gランク（見習い）');
    assert.equal(g.advContribution, 0);
});

test('依頼のランクで、貢献度が決まる（依頼の contribution があれば、それ）', async () => {
    const g = await engine();
    assert.equal(g.questContributionOf({ rank: 'G' }), 5);
    assert.equal(g.questContributionOf({ rank: 'D' }), 30);
    assert.equal(g.questContributionOf({}), 5, 'ランク省略は G');
    assert.equal(g.questContributionOf({ rank: 'D', contribution: 7 }), 7);
    assert.equal(questDefs.quests.herb_gathering.rank, 'G');
});

test('商人ランク: 商人系のレベルと商人の貢献度で昇格。冒険者のランクとは別。特典（割引・売値の上乗せ）は商人のランク', async () => {
    const g = await engine();
    g.player.jobs.levels = { fighter: 50, merchant: 12 };
    assert.equal(g.guildHighestLevel('merchant'), 12);
    g.addGuildContribution('merchant', 60);
    assert.equal(g.promoteGuild('merchant').ok, true);
    assert.equal(g.guildRankId('merchant'), 'F');
    assert.equal(g.advRankId(), 'G', '冒険者のランクは変わらない');
    const perk = g.guildPerk('merchant');
    assert.ok(perk > 0);
    assert.equal(g.shopPrice(100), Math.round(100 * (1 - perk / 100)));
    assert.equal(g.sellBonus(100), Math.floor(100 * (1 + perk / 100)));
    assert.equal(g.innDiscount(100), 100, '宿代は冒険者のランク（G は 0%）');
});

test('依頼の期限: 期限内・期限後・キャンセル期限超過。キャンセルは貢献度が減る', async () => {
    const g = await engine();
    const def = { id: 'q', name: 'テスト', rank: 'G' };
    let now = 0;
    const st = { current: { id: 'q', acceptedAt: 0 }, done: [] };
    Object.assign(g, { gameMinutes: () => now, questState: () => st, questDef: () => def, questChanged() {} });
    const { questMethods } = await import(path.join(copyGameModules('rank-q-'), 'game', 'quest.js'));
    for (const k of ['questTiming', 'questGuildKind', 'questCheckExpire', 'cancelQuest']) g[k] = questMethods[k];
    const days = questDefs.guildRank.questDays.G;
    assert.equal(g.questTiming(st.current, def).soft, days * 1440);
    g.addGuildContribution('adv', 20);
    now = days * 1440 * 3;   // キャンセル期限（期限の 2 倍）を超えた
    assert.equal(g.questCheckExpire(), true);
    assert.equal(st.current, null);
    assert.ok(g.advContribution < 20, '期限切れで貢献度が減る');
    st.current = { id: 'q', acceptedAt: 0 }; now = 0;
    const before = g.advContribution;
    assert.equal(g.cancelQuest().ok, true);
    assert.ok(g.advContribution <= before);
});

test('依頼の貢献度に、今の冒険者ランクの倍率が掛かる（高ランクほど増える。草案・仮 2026-12-21）', async () => {
    const g = await engine();
    const def = { rank: 'G' };   // 依頼のランク G の基準値（5）
    assert.equal(g.questContributionOf(def), 5, 'Gランクのときは ×1');
    g.advRank = 'A'; g.guildRankId = () => 'A';
    assert.equal(g.questContributionOf(def), 5 * questDefs.guildRank.rankMultiplier.A, 'Aランクのときは倍率が掛かる');
    for (const r of questDefs.guildRank.ranks) assert.ok(questDefs.guildRank.rankMultiplier[r.id] >= 1, `${r.id}: 倍率は 1 以上`);
});
