// 断れる直接依頼（public/js/game/directQuest.js・quests.json の directQuests）。docs/guild-economy-spec.md 3 章
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const J = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const Q = J('public/data/quests.json'), shops = J('public/data/shops.json');
const { GameEngine } = await import(path.join(copyGameModules('direct-'), 'game.js'));
const need = (r) => Q.guildRank.ranks.find((x) => x.id === r).contribution;
function engine(rank = 'C', o = {}) {
    const inv = {}, g = Object.create(GameEngine.prototype);
    return Object.assign(g, { questDefs: Q, shops, now: 1000, currentMapId: 'guild_adv_d', mapData: { name: 'ギルド' }, gameMinutes: () => g.now, inv, items: {}, popups: [],
        advRank: rank, advContribution: need(rank) + 500, player: { gold: 0, jobs: { levels: {} } }, rules: { jobs: {} },
        quest: { current: null, done: Object.keys(Q.forcedQuests) }, itemCount: (id) => inv[id] ?? 0, addItem: (id, n = 1) => { inv[id] = (inv[id] ?? 0) + n; }, removeItem: (id, n = 1) => { inv[id] -= n; },
        gainExp() {}, rollEnemyDrop() {}, rollEnemyChest() {}, conquestOnKill() {}, addPopup(t) { g.popups.push(t); }, giveChestGear: (r) => `装備${r}` }, o);
}
const visit = (g) => ({ screen: 'top', index: 0, note: '', ...g.guildVisit('adventurer_guild') });
const pick = (g, m, label) => g.guildChoices(m).find((c) => c.label === label).act();
const goto = (g, w) => { g.currentMapId = w.map; g.questOnMeet({ type: w.npc }); };

test('定義: 依頼主・届け先が屋内にいる・目標を達成できる・ID が重ならない・C〜S がある・報酬は通常の依頼より多く、強制依頼より少ない', () => {
    const en = J('public/data/enemies.json'), mat = J('public/data/materials.json'), items = J('public/data/items.json');
    const texts = fs.readdirSync('public/data/maps').filter((f) => f.endsWith('.json')).map((f) => fs.readFileSync(`public/data/maps/${f}`, 'utf-8'));
    const placed = (e) => texts.some((t) => t.includes(`"${e}"`)), gold = (set, r) => Object.values(set).filter((q) => q.rank === r).map((q) => q.reward.gold);
    const inside = (w) => { const m = J(`public/data/maps/${w.map}.json`); return (m.environment.hasCeiling || m.environment.indoor) && m.npcs.some((n) => n.id === w.npc); };
    for (const [id, q] of Object.entries(Q.directQuests)) {
        const o = q.objective;
        assert.ok(!Q.quests[id] && !Q.forcedQuests[id], id); assert.ok(inside(q.meet) && q.meet.talk && q.meet.label, id);
        if (o.type === 'visit') assert.ok(inside(o) && o.talk, id);
        else if (o.type === 'defeat') assert.ok(en[o.enemy] && placed(o.enemy), id);
        else if (o.type === 'escort') assert.ok(J('public/data/shops.json')[o.shop]?.routes.length && o.foe === 'kraken', id);
        else assert.ok(mat.materials[o.item] && Object.entries(mat.drops).some(([e, d]) => d.rare === o.item && placed(e)), id);
        for (const i of Object.keys(q.reward.items)) assert.ok((items.items ?? items)[i], `${id}: 報酬 ${i}`);
    }
    for (const r of ['C', 'B', 'A', 'S']) {
        assert.ok(gold(Q.directQuests, r).length, r);
        assert.ok(Math.min(...gold(Q.directQuests, r)) > Math.max(...gold(Q.quests, r)), `${r}: 通常より多い`);
        assert.ok(Math.max(...gold(Q.directQuests, r)) < Math.min(...gold(Q.forcedQuests, r)), `${r}: 強制より少ない`);
    }
});

test('来る条件: C 以上・ほかの依頼がないとき・冒険者ギルドだけ。強制依頼が先。掲示板には出ない', () => {
    assert.equal(engine('D').guildVisit('adventurer_guild'), null); assert.equal(engine('S').guildVisit('merchant_guild'), null);
    const busy = engine('C'); busy.acceptQuest('herb_gathering'); assert.equal(busy.guildVisit('adventurer_guild'), null);
    const f = engine('C', { quest: { current: null, done: [] } }); assert.match(visit(f).note, /強制依頼/); assert.ok(f.isForcedQuest(f.quest.current.id));
    const c = engine('C'), m = visit(c); assert.equal(m.screen, 'direct'); assert.equal(c.questDef(m.qid).rank, 'C'); assert.equal(c.quest.current, null, '選ぶまでは、受けない');
    assert.equal(c.guildChoices(m)[m.index].label, 'あとで考える', 'E の連打で引き受けない');
    assert.ok(c.guildTitle(m).includes(c.questDef(m.qid).name)); assert.ok(c.guildInfo(m).includes(c.questDef(m.qid).client));
    assert.equal(engine('S').questDef(visit(engine('S')).qid).rank, 'S');
    assert.ok(!engine('S').questAvailable('guild_adv_d').some((id) => Q.directQuests[id]));
});

test('断る: 罰はなく、間が空いたあと、別の依頼が来る。あとで考える: すぐ、また同じ依頼が出る', () => {
    const g = engine('C'), m = visit(g), id = m.qid, pt = g.advContribution;
    pick(g, m, 'あとで考える'); assert.equal(m.screen, 'top'); const n = visit(g); assert.equal(n.qid, id);
    pick(g, n, '断る'); assert.equal(g.advContribution, pt); assert.equal(g.advRank, 'C'); assert.equal(g.quest.current, null);
    assert.equal(g.guildVisit('adventurer_guild'), null, 'すぐには来ない');
    g.now += Q.direct.restDays * 1440; assert.notEqual(visit(g).qid, id);
    g.quest.done.push(...Object.keys(Q.directQuests).filter((x) => x !== id)); assert.equal(visit(g).qid, id, 'ほかになければ、断ったものが、また来る');
});

test('断り続けると、来られる依頼が全部 1 回ずつ来て、そのあと、前に断った順に、また来る', () => {
    for (const rank of ['C', 'B', 'A', 'S']) {
        const g = engine(rank, { quest: { current: null, done: Object.keys(Q.forcedQuests), events: ['clear_volcano_cave', 'feat_golden_dragon'] } }), seen = [], order = 'CBAS';
        const all = Object.keys(Q.directQuests).filter((i) => order.indexOf(Q.directQuests[i].rank) <= order.indexOf(rank));
        for (let i = 0; i < all.length * 2; i++) { const m = visit(g); seen.push(m.qid); pick(g, m, '断る'); g.now += Q.direct.restDays * 1440; }
        assert.deepEqual([...seen.slice(0, all.length)].sort(), [...all].sort(), rank); assert.deepEqual(seen.slice(all.length), seen.slice(0, all.length), rank);
    }
});

test('流れ（討伐）: 引き受ける → 話を聞く前は進まない → 話を聞く → 倒す → 報告。次まで間が空く', () => {
    const g = engine('C'); g.quest.done.push('direct_lion_letter');
    const m = visit(g); pick(g, m, '引き受ける');
    const id = g.quest.current.id, def = g.questDef(id), boss = { type: def.objective.enemy, exp: 0 };
    assert.ok(m.note.includes(def.meet.label)); assert.equal(g.questView().direct, true); assert.equal(g.questView().color, Q.direct.color); assert.match(g.guildInfo(m), /直接依頼/);
    g.onEnemyDefeated(boss); assert.equal(g.quest.current.progress, 0); assert.match(g.reportQuest().message, /話を聞いていません/);
    goto(g, def.meet); assert.equal(g.quest.current.met, true); assert.equal(g.forcedBrief({ type: def.meet.npc }), def.meet.talk);
    g.onEnemyDefeated(boss); assert.equal(g.reportQuest().ok, true); assert.equal(g.player.gold, def.reward.gold);
    assert.equal(g.guildVisit('adventurer_guild'), null); assert.equal(g.quest.forcedNext, undefined, '強制依頼の間隔には、影響しない');
});

test('流れ（使者）: 話を聞く前に届け先へ行っても進まない。届け先は、親書の話をする', () => {
    const g = engine('C'); g.acceptQuest('direct_lion_letter'); const def = g.questDef('direct_lion_letter');
    goto(g, def.objective); assert.equal(g.quest.current.progress, 0); assert.equal(g.storyBrief({ type: def.objective.npc }), null, 'まだ、親書を持っていない');
    goto(g, def.meet); goto(g, def.objective); assert.equal(g.storyBrief({ type: def.objective.npc }), def.objective.talk); assert.equal(g.reportQuest().ok, true);
});

test('キャンセルできる（ランクは、2 つ下がらない）。期限切れは、通常の依頼と同じ', () => {
    const g = engine('B', { advContribution: 9000 }); pick(g, visit(g), '引き受ける'); const id = g.quest.current.id;
    assert.ok(g.guildChoices({ screen: 'top' }).some((c) => c.label === '依頼をキャンセルする'));
    assert.equal(g.cancelQuest().ok, true); assert.equal(g.advRank, 'B'); assert.deepEqual(g.quest.directSkip, [id]);
    g.acceptQuest(id); g.now = g.questTiming(g.quest.current, g.questDef(id)).hard + 1;
    assert.equal(g.questCheckExpire(), true); assert.equal(g.advRank, 'B'); assert.equal(g.quest.current, null); assert.equal(g.guildVisit('adventurer_guild'), null);
});

test('ダークドラゴンの依頼: 火山の洞窟の制覇の印が付くまで来ない。付くと、帝王の依頼として来て、達成できる', () => {
    const id = 'direct_dark_dragon', rest = Object.keys(Q.directQuests).filter((x) => x !== id), at = (rank, events) => engine(rank, { quest: { current: null, done: [...Object.keys(Q.forcedQuests), ...rest], events } });
    assert.equal(at('S').guildVisit('adventurer_guild'), null); assert.equal(at('S', ['clear_ice_cave']).guildVisit('adventurer_guild'), null); assert.equal(at('A', ['clear_volcano_cave']).guildVisit('adventurer_guild'), null, 'S だけ');
    const g = at('S', ['clear_volcano_cave']), m = visit(g); assert.equal(m.qid, id); pick(g, m, '引き受ける');
    goto(g, g.questDef(id).meet); g.onEnemyDefeated({ type: 'dark_dragon', exp: 0 }); assert.equal(g.reportQuest().ok, true); assert.equal(g.player.gold, 70000);
    assert.equal(Q.directQuests[id].needEvent, 'clear_volcano_cave'); assert.ok(J('public/data/deepDungeons.json').final.seal.volcano_cave);
});

test('竜の谷の 2 件: ゴールデンドラゴンは S ランクで来る。ドラゴンエンペラーは、ゴールデンドラゴンを倒した証が付いてから来る', () => {
    const G = 'direct_golden_dragon', E = 'direct_dragon_emperor', rest = Object.keys(Q.directQuests).filter((x) => x !== G && x !== E);
    const at = (rank, done, events) => engine(rank, { currentMapId: 'x', deepDefs: J('public/data/deepDungeons.json'), conquestSay() {}, conquestOnKill: GameEngine.prototype.conquestOnKill, quest: { current: null, done: [...Object.keys(Q.forcedQuests), ...rest, ...done], events } });
    assert.equal(at('A', [], ['feat_golden_dragon']).guildVisit('adventurer_guild'), null, 'S だけ');
    assert.equal(at('S', [G], ['clear_volcano_cave']).guildVisit('adventurer_guild'), null, '証がなければ来ない');
    const g = at('S', [], []);
    for (const [id, enemy] of [[G, 'golden_dragon'], [E, 'dragon_emperor']]) {
        g.now += Q.direct.restDays * 1440; const m = visit(g), gold = g.player.gold; assert.equal(m.qid, id); pick(g, m, '引き受ける');
        goto(g, g.questDef(id).meet); g.currentMapId = 'dragon_valley'; g.onEnemyDefeated({ type: enemy, exp: 0 });
        assert.equal(g.reportQuest().ok, true); assert.equal(g.player.gold - gold, Q.directQuests[id].reward.gold); assert.ok(g.quest.events.includes(`feat_${enemy}`));
    }
});

test('アースドラゴンの依頼: S ランクで、ほかの条件なしに来る。女王に会ってから倒すと達成。討伐の証は付かない', () => {
    const id = 'direct_earth_dragon', rest = Object.keys(Q.directQuests).filter((x) => x !== id);
    const at = (rank) => engine(rank, { currentMapId: 'x', deepDefs: J('public/data/deepDungeons.json'), conquestSay() {}, conquestOnKill: GameEngine.prototype.conquestOnKill, quest: { current: null, done: [...Object.keys(Q.forcedQuests), ...rest], events: [] } });
    assert.equal(at('A').guildVisit('adventurer_guild'), null, 'S だけ');
    const g = at('S'), m = visit(g); assert.equal(m.qid, id); pick(g, m, '引き受ける');
    goto(g, g.questDef(id).meet); g.currentMapId = 'dragon_valley'; g.onEnemyDefeated({ type: 'golden_dragon', exp: 0 }); assert.equal(g.reportQuest().ok, false, '別の竜では、達成にならない');
    g.onEnemyDefeated({ type: 'earth_dragon', exp: 0 }); assert.equal(g.reportQuest().ok, true); assert.equal(g.player.gold, 55000); assert.ok(!g.quest.events.includes('feat_earth_dragon'));
    const E = J('public/data/enemies.json').earth_dragon, rush = E.attacks.find((a) => a.kind === 'charge'); assert.ok(rush.wallRest > 0 && rush.wallVulnerable > 1, '女王の助言（壁にぶつかると動けない）が、実際の攻撃と合う');
    assert.ok(Object.values(J('public/data/maps/dragon_valley.json').enemies).includes('earth_dragon'));
});

test('報酬の装備: 直接依頼も強制依頼も、それぞれの売値の下限を付けて選ぶ', () => {
    const got = [], g = engine('B', { giveChestGear: (r, rnd, min) => { got.push([r, min]); return ''; } });
    g.forcedRewardGear(g.questDef('direct_kraken_escort')); g.forcedRewardGear(g.questDef('forced_bandit_fort'));
    assert.deepEqual(got, [['', Q.direct.gearMinSell], ['', Q.forced.gearMinSell]]); assert.ok(Q.direct.gearMinSell > 0 && Q.forced.gearMinSell > 0);
});
