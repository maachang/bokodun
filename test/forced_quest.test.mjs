// 強制依頼（public/js/game/forcedQuest.js・quests.json の forcedQuests）。docs/guild-economy-spec.md 3 章
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const Q = readJson('public/data/quests.json');
const dir = copyGameModules('forced-');
const { questMethods } = await import(path.join(dir, 'game', 'quest.js'));
const { guildRankMethods } = await import(path.join(dir, 'game', 'guildRank.js'));
const { forcedQuestMethods } = await import(path.join(dir, 'game', 'forcedQuest.js'));
const { guildMethods } = await import(path.join(dir, 'game', 'guild.js'));

function engine(rank = 'C') {
    const inv = {};
    const g = { ...guildMethods, ...guildRankMethods, ...questMethods, ...forcedQuestMethods, questDefs: Q, now: 1000, currentMapId: 'guild_adv_d', mapData: { name: 'ギルド' }, gameMinutes: () => g.now,
        advRank: rank, advContribution: Q.guildRank.ranks.find((r) => r.id === rank).contribution + 500, player: { gold: 0, jobs: { levels: {} } }, rules: { jobs: {} }, items: {}, popups: [],
        itemCount: (id) => inv[id] ?? 0, addItem: (id, n = 1) => { inv[id] = (inv[id] ?? 0) + n; }, removeItem: (id, n = 1) => { inv[id] -= n; }, gainExp() {}, addPopup(t) { g.popups.push(t); }, giveChestGear: (gr) => `装備${gr}`, inv };
    return g;
}
const meet = (g) => { const m = g.questDef(g.quest.current.id).meet; g.currentMapId = m.map; g.questOnMeet({ type: m.npc }); };

test('定義: 依頼主がそのマップの中（屋内）にいる・ボスがマップにいる・ランクは C 以上・調達の素材は落とす敵がいる', () => {
    const ids = Object.keys(Q.forcedQuests), en = readJson('public/data/enemies.json'), mat = readJson('public/data/materials.json'), items = readJson('public/data/items.json');
    const texts = fs.readdirSync('public/data/maps').filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(`public/data/maps/${f}`, 'utf-8'));
    const placed = (e) => texts.some((t) => t.includes(`"${e}"`));
    for (const id of ids) {
        const q = Q.forcedQuests[id], o = q.objective, map = readJson(`public/data/maps/${q.meet.map}.json`);
        assert.ok(!Q.quests[id], `${id}: 通常の依頼と ID が重ならない`);
        assert.ok(['C', 'B', 'A', 'S'].includes(q.rank), id);
        assert.equal(map.environment?.hasCeiling, true, `${id}: 貴族・王には、屋根のある中で会う`);
        assert.ok(map.npcs.some((n) => n.id === q.meet.npc), `${id}: 依頼主がいる`);
        assert.ok(q.meet.talk && q.meet.label);
        if (o.type === 'defeat') assert.ok(en[o.enemy] && placed(o.enemy), `${id}: 倒す敵がいる`);
        else if (o.type === 'escort') assert.ok(readJson('public/data/shops.json')[o.shop].routes.length, `${id}: 護衛の船が出る渡し場`);   // 中身は test/ship_escort.test.mjs
        else assert.ok(mat.materials[o.item] && Object.entries(mat.drops).some(([e, d]) => d.rare === o.item && placed(e)), `${id}: 素材が手に入る`);
        for (const i of Object.keys(q.reward.items)) assert.ok((items.items ?? items)[i], `${id}: 報酬 ${i}`);
    }
    for (const r of ['C', 'B', 'A', 'S']) assert.ok(ids.some((id) => Q.forcedQuests[id].rank === r), `${r} の依頼がある`);
});

test('来る条件: C 以上・ほかの依頼がないとき。D 以下には来ない。今のランク以下の、高いものから。掲示板には出ない', () => {
    assert.equal(engine('D').offerForcedQuest(), '');
    const busy = engine('C'); busy.quest = { current: { id: 'herb_gathering', acceptedAt: 1000, progress: 0 }, done: [] };
    assert.equal(busy.offerForcedQuest(), ''); assert.equal(busy.quest.current.id, 'herb_gathering');
    const c = engine('C'); assert.match(c.offerForcedQuest(), /強制依頼/); assert.equal(c.questDef(c.quest.current.id).rank, 'C');
    const s = engine('S'); s.offerForcedQuest(); assert.equal(s.questDef(s.quest.current.id).rank, 'S');
    for (const b of ['guild_adv_d', 'guild_adv']) assert.ok(!engine('S').questAvailable(b).some((id) => Q.forcedQuests[id]));
});

test('流れ（討伐）: 話を聞く前は数えない・報告できない → 話を聞く → 倒す → 報告。達成後は、間が空く', () => {
    const g = engine('C'); g.offerForcedQuest();
    const id = g.quest.current.id, def = g.questDef(id), boss = { type: def.objective.enemy, exp: 0 };
    assert.equal(g.questView().forced, true); assert.equal(g.questView().progress, '話を聞く前');
    g.onEnemyDefeated(boss); assert.equal(g.quest.current.progress, 0);
    assert.match(g.reportQuest().message, /話を聞いていません/);
    g.currentMapId = 'town_d'; g.questOnMeet({ type: def.meet.npc }); assert.ok(!g.quest.current.met, '別のマップの同じ種類の人では、進まない');
    meet(g); assert.equal(g.quest.current.met, true); assert.equal(g.forcedBrief({ type: def.meet.npc }), def.meet.talk);
    assert.equal(g.forcedBrief({ type: 'butler' }), null);
    g.onEnemyDefeated(boss); assert.equal(g.questView().complete, true);
    const r = g.reportQuest(); assert.equal(r.ok, true); assert.match(r.message, /装備/); assert.equal(g.player.gold, def.reward.gold);
    assert.deepEqual(g.quest.done, [id]);
    assert.equal(g.offerForcedQuest(), '', 'すぐには、次が来ない');
    g.now += Q.forced.intervalDays * 1440; assert.match(g.offerForcedQuest(), /強制依頼/); assert.notEqual(g.quest.current.id, id);
});

test('調達: 話を聞くまでは、持っていても達成にならない。報告で素材を渡す', () => {
    const g = engine('B'); g.quest = { current: null, done: ['forced_vampire_lord'] }; g.offerForcedQuest();
    assert.equal(g.quest.current.id, 'forced_chimera_mane'); g.inv.chimera_mane_rare = 1;
    assert.equal(g.questView().complete, false); meet(g); assert.equal(g.questView().complete, true);
    assert.equal(g.reportQuest().ok, true); assert.equal(g.inv.chimera_mane_rare, 0);
});

test('キャンセルできない（受付のメニューにも出ない）。キャンセル期限を超えると、ランクが 2 つ下がり、貢献度も、そのランクの必要数になる', () => {
    const g = engine('B'); g.offerForcedQuest();
    assert.equal(g.cancelQuest().ok, false); assert.ok(g.quest.current);
    const labels = (x) => x.guildChoices({ screen: 'top' }).map((c) => c.label);
    assert.ok(!labels(g).includes('依頼をキャンセルする'));
    const t = g.questTiming(g.quest.current, g.questDef(g.quest.current.id));
    g.now = t.hard; assert.equal(g.questCheckExpire(), false, '期限ちょうどまでは、続く');
    g.now = t.hard + 1; assert.equal(g.questCheckExpire(), true);
    assert.equal(g.quest.current, null); assert.equal(g.advRank, 'D'); assert.equal(g.advContribution, Q.guildRank.ranks.find((r) => r.id === 'D').contribution);
    assert.match(g.popups.at(-1), /失敗/); assert.deepEqual(g.quest.done, [], '失敗した依頼は、また来る');
});
