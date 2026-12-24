// 依頼（受注イベント。public/js/game/quest.js・public/data/quests.json）。ユーザー指示 2026-11-30:
//   冒険者ギルドの掲示板で受け、ギルドの受付に達成を報告する。同時に 1 つだけ・達成した依頼は、もう受けられない
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const quests = readJson('public/data/quests.json');
const items = readJson('public/data/items.json');

test('依頼の定義: 掲示板に出すギルドがあり、目標・報酬が正しい（見本 1 件）', () => {
    const maps = fs.readdirSync('public/data/maps');
    for (const [id, q] of Object.entries(quests.quests)) {
        assert.ok(q.name && q.detail && q.objective.label, `${id}: 名前・詳細・目標の文章`);
        for (const b of q.boards) assert.ok(b === '*' || maps.includes(`${b}.json`), `${id}: 掲示板のギルド ${b}`);
        assert.ok(['collect', 'defeat', 'visit'].includes(q.objective.type), `${id}: 目標の種類`);
        if (q.objective.type === 'collect') assert.ok((items.items ?? items)[q.objective.item] || readJson('public/data/materials.json').materials[q.objective.item], `${id}: 集める道具・素材が、定義にある`);
        for (const e of q.eventDrops ?? []) assert.ok(readJson('public/data/enemies.json')[e.enemy] && readJson('public/data/materials.json').materials[e.item] && e.rate > 0 && e.rate <= 1, `${id}: イベントドロップ ${e.enemy}`);
        assert.ok(Number.isInteger(q.objective.count ?? 1) && (q.objective.count ?? 1) >= 1);
        for (const i of Object.keys(q.reward.items ?? {})) assert.ok((items.items ?? items)[i], `${id}: 報酬の道具 ${i}`);
    }
    // 盗賊の町は屋外用の quest_board_out（quest_board で始まる名前）
    // 実際に遊べる所に出る: 掲示板のマップに quest_board があり、ランクが定義にあり、倒す敵・集める素材の入手先（敵の落とす・イベントドロップ・採取）がある
    const ranks = new Set(quests.guildRank.ranks.map((r) => r.id)), enemies = readJson('public/data/enemies.json');
    for (const [id, q] of Object.entries(quests.quests)) {
        assert.ok(ranks.has(q.rank ?? 'G'), `${id}: ランク`);
        assert.ok(q.boards.some((b) => b !== '*' && Object.values(readJson(`public/data/maps/${b}.json`).legend).some((n) => n.startsWith('quest_board'))), `${id}: 実際の掲示板に出る`);
        if (q.objective.type === 'defeat') assert.ok(enemies[q.objective.enemy], `${id}: 倒す敵`);
        if (q.objective.type === 'visit') assert.ok((readJson(`public/data/maps/${q.objective.map}.json`).npcs ?? []).some((n) => n.id === q.objective.npc), `${id}: 会う相手が、そのマップにいる`);
    }
    // 掲示板（quest_board）は、冒険者ギルドにある。掲示板の店の定義がある
    assert.equal(readJson('public/data/shops.json').quest_board.board, true);
    assert.ok(Object.values(readJson('public/data/maps/guild_adv.json').legend).includes('quest_board'));
});

async function engine(defs = { ...quests, quests: { herb_gathering: quests.quests.herb_gathering } }) {   // 既定は、見本の「薬草集め」だけ（ほかの依頼を足しても、この仕組みのテストは変わらない）
    const dir = copyGameModules('quest-');
    const { questMethods } = await import(path.join(dir, 'game', 'quest.js'));
    const { guildRankMethods } = await import(path.join(dir, 'game', 'guildRank.js'));   // 依頼のランク制限（questRankCheck）
    const inv = { herb: 0 };
    const g = { ...guildRankMethods, ...questMethods, questDefs: defs, currentMapId: 'guild_adv', mapData: { name: '冒険者ギルド', tileSize: 4, layout: [], legend: {} }, gameMinutes: () => 1440 + 14 * 60 + 5,
        player: { gold: 10, x: 0, z: 0 }, items: { herb: { name: '薬草' }, potion: { name: 'ポーション' } }, closed: 0, changed: 0,
        itemCount: (id) => inv[id] ?? 0, addItem: (id, n = 1) => { inv[id] = (inv[id] ?? 0) + n; }, removeItem: (id, n = 1) => { inv[id] = Math.max(0, (inv[id] ?? 0) - n); },
        gainExp(e) { g.exp = (g.exp ?? 0) + e; }, closeShopMenu() { g.closed++; }, ui: { questChanged() { g.changed++; } }, inv };
    return g;
}

test('依頼（集める）: 受ける→持ち物の数が進み具合→足りなければ報告できない→報告で、道具を渡し、報酬をもらう。達成済みは、もう出ない', async () => {
    const g = await engine();
    assert.deepEqual(g.questAvailable('guild_adv'), ['herb_gathering']);
    assert.deepEqual(g.questAvailable('guild_adv_f'), [], '掲示板に出ていないギルドには、出ない');
    assert.equal(g.questView(), null);
    assert.equal(g.reportQuest().ok, false, '受けていないと、報告できない');
    assert.equal(g.acceptQuest('herb_gathering').ok, true);
    assert.equal(g.acceptQuest('herb_gathering').ok, false, '同時に受けられるのは 1 つだけ');
    const v = g.questView();
    assert.deepEqual([v.name, v.progress, v.complete, v.place, v.at], ['薬草集め', '0 / 5', false, '冒険者ギルド', 'ゲーム内 2 日目 14:05']);
    g.inv.herb = 3; assert.equal(g.questView().progress, '3 / 5');
    assert.equal(g.reportQuest().ok, false); assert.equal(g.inv.herb, 3, '足りないときは、道具を渡さない');
    g.inv.herb = 7; assert.equal(g.questView().complete, true); assert.equal(g.questView().progress, '5 / 5', '必要な数までに丸める');
    const r = g.reportQuest();
    assert.equal(r.ok, true); assert.match(r.message, /200G/);
    assert.equal(g.inv.herb, 2, '必要な数（5）だけ渡す'); assert.equal(g.player.gold, 210);
    assert.equal(g.questView(), null); assert.deepEqual(g.questState().done, ['herb_gathering']);
    assert.deepEqual(g.questAvailable('guild_adv'), [], '達成した依頼は、もう受けられない');
    assert.equal(g.acceptQuest('herb_gathering').ok, false);
    assert.ok(g.changed >= 2, '受ける・報告で、画面へ知らせる');
});

test('依頼（倒す・会いに行く）: 受けたあとに倒した数・会った人だけを数える。報酬の道具も渡す', async () => {
    const defs = { quests: {
        slimes: { name: 'スライム退治', boards: ['*'], objective: { type: 'defeat', enemy: 'slime', count: 2, label: 'スライムを 2 体倒す' }, reward: { gold: 50, items: { potion: 2 } } },
        meet: { name: '長老に会う', boards: ['guild_adv'], objective: { type: 'visit', npc: 'elder', map: 'village', label: '長老に会う' }, reward: { gold: 5 } } } };
    const g = await engine(defs);
    g.onEnemyDefeated({ type: 'slime', exp: 3 });
    assert.equal(g.exp, 3, '経験値は、依頼がなくても入る'); assert.equal(g.questState().current, null);
    g.acceptQuest('slimes');
    g.onEnemyDefeated({ type: 'goblin', exp: 1 }); assert.equal(g.questView().progress, '0 / 2', '別の敵は、数えない');
    g.onEnemyDefeated({ type: 'slime', exp: 1 }); g.onEnemyDefeated({ type: 'slime', exp: 1 }); g.onEnemyDefeated({ type: 'slime', exp: 1 });
    assert.equal(g.questView().progress, '2 / 2', '必要な数を超えては、数えない');
    assert.match(g.reportQuest().message, /50G.*ポーション 2 個/); assert.equal(g.inv.potion, 2);
    g.acceptQuest('meet');
    g.currentMapId = 'town_d'; g.questOnMeet({ type: 'elder' }); assert.equal(g.questView().progress, '0 / 1', '別のマップでは、数えない');
    g.currentMapId = 'village'; g.questOnMeet({ type: 'villager' }); assert.equal(g.questView().progress, '0 / 1', '別の人は、数えない');
    g.questOnMeet({ type: 'elder' }); assert.equal(g.questView().complete, true);
    assert.equal(g.reportQuest().ok, true);
});

test('報告先: reportAt のある依頼は、その町の掲示板でだけ報告できる（ギルドの受付では断る）。ない依頼は、受付だけ', async () => {
    const g = await engine();
    g.questDefs.quests.thief = { name: '盗賊の依頼', boards: ['rs_30'], reportAt: 'rs_30', reportLabel: '宿場の掲示板', objective: { type: 'collect', item: 'herb', count: 1, label: '薬草 1' }, reward: { gold: 7 } };
    g.currentMapId = 'rs_30'; assert.equal(g.questReportHere(), false, '受けていなければ、出ない');
    g.acceptQuest('thief'); g.inv.herb = 1;
    assert.equal(g.questReportHere(), true);
    const m = { screen: 'top', index: 0, note: '' };
    assert.deepEqual(g.questBoardChoices(m).map((c) => c.label), ['依頼の達成を報告する', 'やめる']);
    assert.equal(g.reportQuest().ok, false, '受付では、報告できない'); assert.match(g.reportQuest().message, /宿場の掲示板/);
    g.currentMapId = 'rs_31'; assert.equal(g.questReportHere(), false, '別の町の掲示板では、出ない');
    g.currentMapId = 'rs_30'; assert.equal(g.reportQuest('rs_30').ok, true); assert.equal(g.player.gold, 17);
    g.acceptQuest('herb_gathering'); g.inv.herb = 5; assert.equal(g.reportQuest('rs_30').ok, false, 'reportAt のない依頼は、掲示板では報告できない');
});

test('掲示板: 近くにあるときだけ。一覧→内容→受ける。受けている間は、一覧に出ない', async () => {
    const g = await engine();
    g.mapData = { tileSize: 4, layout: ['....', '.Q..', '....'], legend: { Q: 'quest_board' } };
    g.player.x = 4 * 3 + 2; g.player.z = 2; assert.equal(g.nearQuestBoard(), false, '離れていれば、出ない');
    g.player.x = 4 * 1 + 2; g.player.z = 4 * 2 + 2; assert.equal(g.nearQuestBoard(), true, '隣のマスなら、出る');
    const m = { screen: 'top', index: 0, note: '' };
    assert.match(g.questBoardInfo(m), /受ける依頼を選んで/);
    let ch = g.questBoardChoices(m);
    assert.deepEqual(ch.map((c) => c.label), ['[G] 薬草集め（報酬 200G）', 'やめる']);
    ch[0].act(); assert.equal(m.screen, 'detail'); assert.match(g.questBoardInfo(m), /薬草を 5 つ集める[\s\S]*200G/); assert.equal(g.questBoardTitle(m), '依頼の内容');
    ch = g.questBoardChoices(m); ch[0].act();
    assert.equal(m.screen, 'top'); assert.match(m.note, /受けました/); assert.equal(g.questView().id, 'herb_gathering');
    assert.deepEqual(g.questBoardChoices(m).map((c) => c.label), ['やめる'], '受けている間は、一覧に出ない');
    assert.match(g.questBoardInfo(m), /受けている依頼: 薬草集め/);
});

test('ランク制限（草案 2026-12-13）: 上のランクの依頼は受けられない。同じ・下のランクは受けられる。詳細に必要ランクが出る', async () => {
    const g = await engine({ ...quests, quests: { herb_gathering: quests.quests.herb_gathering, ogre: { ...quests.quests.herb_gathering, name: '鬼退治', rank: 'C' } } });
    assert.equal(g.advRankId(), 'G');
    assert.equal(g.questRankCheck(g.questDef('herb_gathering')).ok, true, 'G の依頼は、G で受けられる');
    const r = g.acceptQuest('ogre');
    assert.equal(r.ok, false); assert.match(r.message, /Cランク以上でないと/); assert.equal(g.questView(), null, '受けていない');
    const m = { screen: 'detail', qid: 'ogre', index: 0, note: '' };
    assert.match(g.questBoardInfo(m), /必要ランク: Cランク（足りません）/);
    g.advRank = 'C';
    assert.equal(g.advRankId(), 'C');
    assert.equal(g.acceptQuest('ogre').ok, true, 'C になれば受けられる');
});

test('倒したときの処理: 敵にダメージを与える所は、突進も含めて、すべて共通の処理（onEnemyDefeated）を呼ぶ。経験値だけを入れる所はない', () => {
    // 突進だけが経験値しか入れず、ドロップ・宝箱・討伐依頼の数えが動かなかった（2026-12-25 に修正）
    const read = (f) => fs.readFileSync(path.join(process.cwd(), 'public/js/game', f), 'utf-8');
    for (const [f, n] of [['combat.js', 4], ['movement.js', 1]]) {
        const src = read(f);
        assert.equal(src.match(/\.takeDamage\(/g).length, n, `${f}: 敵にダメージを与える所の数`);
        assert.equal(src.match(/if \(isDead\) this\.onEnemyDefeated\(/g).length, n, `${f}: 倒したときの処理の数`);
        assert.ok(!/gainExp\((m|monster)\.exp\)/.test(src), `${f}: 経験値だけを入れている`);
    }
});
