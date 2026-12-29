// 冒険者ギルドの受付（セーブ）と、死亡・復活（public/js/game/guild.js）。ユーザー指示 2026-11-30
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const shops = readJson('public/data/shops.json');

test('ギルドの受付: 国ごとの冒険者ギルドの受付（カウンターの奥の 2 人）だけが、ギルドのメニュー（セーブ）の対象', () => {
    assert.equal(shops.adventurer_guild.guild, true);
    for (const id of ['guild_adv', 'guild_adv_a', 'guild_adv_b', 'guild_adv_c', 'guild_adv_d', 'guild_adv_e', 'guild_adv_f', 'guild_adv_g', 'guild_adv_h', 'guild_adv_i', 'guild_adv_j', 'guild_adv_k']) {
        const m = readJson(`public/data/maps/${id}.json`);
        const clerks = m.npcs.filter((n) => n.behindCounter);
        assert.equal(clerks.length, 2, `${id}: 受付は 2 人`);
        for (const n of m.npcs) assert.equal(n.shopId, n.behindCounter ? 'adventurer_guild' : undefined, `${id}: ${n.id}`);
    }
    // ほかのマップに、ギルドのメニューの店主はいない
    const withGuild = fs.readdirSync('public/data/maps').filter((f) => readJson(`public/data/maps/${f}`).npcs?.some((n) => n.shopId === 'adventurer_guild'));
    assert.deepEqual(withGuild.sort(), ['guild_adv.json', 'guild_adv_a.json', 'guild_adv_b.json', 'guild_adv_c.json', 'guild_adv_d.json', 'guild_adv_e.json', 'guild_adv_f.json', 'guild_adv_g.json', 'guild_adv_h.json', 'guild_adv_i.json', 'guild_adv_j.json', 'guild_adv_k.json']);
});

async function engine() {
    const { guildMethods } = await import(path.join(copyGameModules('guild-'), 'game', 'guild.js'));
    const { guildRankMethods } = await import(path.join(copyGameModules('guild-'), 'game', 'guildRank.js'));
    const g = { ...guildMethods, ...guildRankMethods, questDefs: readJson('public/data/quests.json'), rules: { jobs: readJson('public/data/jobs.json').jobs }, currentMapId: 'guild_adv_f', loaded: [], popups: [], sound: { playPlayerDeath() { g.sounds = (g.sounds ?? 0) + 1; } },
        player: { hp: 5, maxHp: 35, mp: 3, maxMp: 20, stamina: 0, maxStamina: 100, staminaExhausted: true, status: { poison: 1 }, fallDepth: 9, fallVelocityY: 3, pitch: 0.4 },
        questState: () => ({ current: null, done: [] }), loadMap: async (id) => { g.loaded.push(id); g.currentMapId = id; }, closeShopMenu() {}, renderShopMenu() {}, addPopup: (t) => g.popups.push(t) };
    return g;
}

test('ギルドでセーブ: 今いるギルドを、最後にセーブしたギルドとして残す。失敗したら、前のまま', async () => {
    const g = await engine();
    g.saveCharacter = async () => ({ ok: true });
    assert.equal((await g.saveAtGuild()).ok, true);
    assert.equal(g.guildLastId, 'guild_adv_f');
    g.currentMapId = 'guild_adv_k'; g.saveCharacter = async () => ({ ok: false, message: 'だめ' });
    assert.equal((await g.saveAtGuild()).ok, false);
    assert.equal(g.guildLastId, 'guild_adv_f', '失敗したときは、前のギルドのまま');
    // メニュー: セーブする・預かり・素材を売る・やめる。セーブ中の二重の押下は、無視する
    const m = { note: '' };
    const ch = g.guildChoices(m);
    assert.deepEqual(ch.map((c) => c.label.replace('（準備中）', '').replace(/（受けている依頼はありません）/, '').replace(/^冒険者ランク.*/, 'ランク')), ['セーブする', '依頼の達成を報告する', 'ランク', '制覇の印を確認する', '預ける', '引き出す', '素材を売る', 'やめる']);
    g.saveCharacter = async () => { g.saves = (g.saves ?? 0) + 1; return { ok: true }; };
    g.currentMapId = 'guild_adv'; const p1 = ch[0].act(); const p2 = ch[0].act(); await Promise.all([p1, p2]);
    assert.equal(g.saves, 1, '二重に押しても、セーブは 1 回');
    assert.match(m.note, /セーブしました/);
});

test('死亡: 1 回だけ墓の画面を出す。復活は、最後にセーブしたギルド（なければ最初の街のギルド）・全回復・状態異常なし', async () => {
    const g = await engine();
    const shown = []; g.ui = { die: (msg) => shown.push(msg) };
    g.playerDie('毒で力尽きた…'); g.playerDie('力尽きた…');
    assert.deepEqual(shown, ['冒険者は 毒で力尽きた…'], '二重に呼ばれても、墓の画面は 1 回');
    assert.equal(g.sounds, 1); assert.equal(g.player.hp, 0); assert.deepEqual(g.player.status, {});
    assert.equal(g.guildRespawnId(), 'guild_adv_d', '一度もセーブしていない: 最初の街（グリーン王国）の冒険者ギルド（専用。出口は town_d）');
    assert.equal(readJson('public/data/maps/guild_adv_d.json').nextMap, 'town_d', '復活先のギルドの出口は、グリーン王国の街');
    await g.reviveAtGuild();
    assert.deepEqual(g.loaded, ['guild_adv_d']);
    assert.deepEqual([g.player.hp, g.player.mp, g.player.stamina, g.player.staminaExhausted, g.player.fallDepth, g.player.fallVelocityY, g.player.pitch, g.player.dying], [35, 20, 100, false, 0, 0, 0, false]);
    g.guildLastId = 'guild_adv_g'; g.playerDie(); await g.reviveAtGuild();
    assert.equal(g.loaded.at(-1), 'guild_adv_g', '最後にセーブしたギルドで復活');
    // 復活先のマップが読めなかったら、今のマップを読み込み直す（止まらない）
    g.guildLastId = 'no_such'; g.playerDie();
    g.loadMap = async (id) => { g.loaded.push(id); if (id === 'no_such') throw new Error('ない'); };
    g.currentMapId = 'w_05_05'; const warn = console.warn; console.warn = () => {};
    try { await g.reviveAtGuild(); } finally { console.warn = warn; }
    assert.deepEqual(g.loaded.slice(-2), ['no_such', 'w_05_05']);
    // 画面（ui）がないときは、表示だけ
    const g2 = await engine(); g2.playerDie('崖から落ちて力尽きた…'); assert.match(g2.popups[0], /GAME OVER/);
});

test('ゲームの開始: 最後にセーブしたギルドから始める。未セーブは最初の街のギルド、読めないときは外の最初のマップ', async () => {
    const start = async (lastId, load) => {
        const g = await engine(); g.loaded = []; g.guildLastId = lastId; g.currentMapId = 'w_10_08'; g.currentMapData = null;
        g.player.hp = 7; g.player.mp = 3;
        g.loadMap = async (id) => { g.loaded.push(id); g.currentMapId = id; await load?.(id, g); if (id !== 'no_such') g.currentMapData = { id }; };
        const warn = console.warn; console.warn = () => {};
        try { await g.enterFirstMap(); } finally { console.warn = warn; }
        return g;
    };
    const saved = await start('guild_adv_g');
    assert.deepEqual(saved.loaded, ['guild_adv_g']);
    assert.deepEqual([saved.player.hp, saved.player.mp], [7, 3], 'HP・MP は、セーブ時点のまま（復活と違い、全回復しない）');
    assert.deepEqual((await start(null)).loaded, ['guild_adv_d'], '一度もセーブしていない: 最初の街のギルド');
    assert.deepEqual((await start('no_such')).loaded, ['no_such', 'w_10_08'], '読めない（例外なし）: 外の最初のマップ');
    const broken = await start('guild_adv_g', (id, g) => { if (id === 'guild_adv_g') { g.currentMapData = { id }; throw new Error('途中で失敗'); } });
    assert.deepEqual(broken.loaded, ['guild_adv_g', 'w_10_08'], '読み込みの途中で失敗: 外の最初のマップ');
    assert.match(fs.readFileSync(path.join(process.cwd(), 'public/js/game.js'), 'utf-8'), /await this\.enterFirstMap\(\);/, '起動処理が、enterFirstMap を使う');
});

test('保存データ: 最後にセーブしたギルドを guild.lastId に残し、読み込みで戻す。サーバーの検証も通る', async () => {
    const { GameEngine } = await import(path.join(copyGameModules('guildsave-'), 'game.js'));
    const g = Object.create(GameEngine.prototype);
    g.player = { hp: 1, mp: 1, gold: 0, abilities: {}, jobs: { primary: 'fighter', sub: null, levels: { fighter: 1 }, expStock: 0 }, inventory: {}, owned: {}, accessories: [], plus: {}, magics: [], equip: {}, stock: [] };
    g.buildStockSave = () => []; g.gameMinutes = () => 10;
    g.guildLastId = 'guild_adv_k';
    assert.equal(g.buildSaveData().guild.lastId, 'guild_adv_k');
    g.guildLastId = undefined;
    assert.equal(g.buildSaveData().guild.lastId, null, 'セーブ前は null');
    // サーバーの検証（validates/character.js）を通ることは、test/save_game.test.mjs が、保存データ全体で確かめる（guild も含む）
});
