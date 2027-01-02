// 盗みと守衛（public/js/game/theft.js）のテスト。仕様: docs/enemy-spec.md「守衛」
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const E = D('enemies.json'), combat = D('combat.json'), T = combat.theft, map = (id) => D(`maps/${id}.json`);
const dir = copyGameModules('theft-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const chests = (m) => m.layout.join('').split('').filter((c) => String(m.legend[c] ?? '').startsWith('treasure_chest')).length;

function engine(mapId = 'mansion_chairman_e') {
    const g = Object.create(GameEngine.prototype), pops = [];
    Object.assign(g, { playTravelEvent(ev, done) { g.scene = ev; done(); }, quest: { current: null, done: [] }, rules: { combat }, currentMapId: mapId, currentTileSize: 4, colliders: [], doors: [], npcs: [], monsters: [], sound: {}, gameTime: 1000, rollWeather() {}, addPopup: (t) => pops.push(t), nav: { stack: [], clear() { this.stack = []; } },
        player: { x: 0, z: 0, hp: 50, maxHp: 50, mp: 1, maxMp: 9, stamina: 1, maxStamina: 9, gold: 5000, status: {}, speed: 8.5, runSpeed: 65, accessories: [] } });
    g.loadMap = async (id, o) => { g.went = { id, o }; g.currentMapId = id; };
    g.placeEnemy = (type, r, c, ts, foe) => { const m = { type, foe, x: 0, z: 0, radius: 0.5, active: true, speed: 1.5, checkWallCollision(x, z, L) { return L.some((w) => !w.disabled && x > w.minX - 0.5 && x < w.maxX + 0.5 && z > w.minZ - 0.5 && z < w.maxZ + 0.5); } }; g.monsters.push(m); return m; };
    return { g, p: g.player, pops };
}
const person = (x, z, type = 'maid') => ({ type, x, z, sprite: { visible: true } });
const steal = (g) => { g.updateTheft(0.01); g.theftOpened({}); };

test('人の宝箱は 15 マップの 42 個。牢と建物の前の位置は、どれも歩ける床で、街の扉の行き先と合う', () => {
    assert.equal(Object.keys(T.owned).reduce((n, id) => n + chests(map(id)), 0), 42);
    const objects = D('objects.json'), O = objects.objects ?? objects;
    for (const [id, o] of Object.entries(T.owned)) for (const at of [o.jail, o.out].filter(Boolean)) {
        const m = map(at.map), k = m.legend[m.layout[at.spawn.z][at.spawn.x]];
        assert.ok(k === undefined || !O[k]?.solid, `${id}: ${at.map} (${at.spawn.x},${at.spawn.z}) ${k}`);
    }
});

test('守衛の強さ: SS ランク・HP 2500・攻撃と一撃は、全部の敵でいちばん高い。経験値はない', () => {
    const g = E.royal_guard, others = Object.values(E).filter((e) => e?.stats && e.id !== 'royal_guard'), top = Math.max(...others.map((e) => e.rank));
    assert.equal(g.rank, top - 1); assert.equal(g.stats.hp, 2500); assert.equal(g.stats.exp, 0); assert.equal(g.boss, false);
    assert.ok(others.every((e) => e.stats.attack.expected < g.stats.attack.expected));
    const hit = (e) => Math.max(e.stats.attack.expected, ...(e.attacks ?? []).map((a) => e.stats.attack.expected * (a.mult ?? 1)));
    assert.ok(others.every((e) => hit(e) < hit(g)));
});

test('見つかる: 8 マス以内で、間に壁がない人。囚人・遠い人・壁の向こうの人は、数えない。見られなければ、罪にならない', () => {
    const { g } = engine();
    g.npcs = [person(40, 0), person(4, 0, 'prisoner_thief')]; assert.equal(g.theftWitness(), null);
    steal(g); assert.equal(g.beingChased(), false);
    g.npcs = [person(20, 0)]; assert.ok(g.theftWitness());
    g.colliders = [{ minX: 9, maxX: 11, minZ: -9, maxZ: 9 }]; assert.equal(g.theftWitness(), null);
    g.colliders = []; steal(g); assert.equal(g.beingChased(), true);
});

test('確認: 人の宝箱だけ、開ける前に聞く。敵の落とした箱・ほかの場所の箱は、聞かない', () => {
    const { g } = engine(); let opened = 0; g.openShopMenu = () => { opened++; };
    assert.equal(g.askTheft({}), true); assert.equal(g.askTheft({ theftOk: true }), false); assert.equal(g.askTheft({ enemyDrop: true }), false);
    g.currentMapId = 'witch_house'; assert.equal(g.askTheft({}), false); assert.equal(opened, 1);
});

test('追跡: 少し待って入口から来る。街では追い続け、外のマップへ出ると、逃げ切り。倒しても、終わる', () => {
    const { g, p } = engine(); g.npcs = [person(4, 0)];
    steal(g); g.updateTheft(1); assert.equal(g.monsters.length, 0); g.updateTheft(2); assert.equal(g.monsters.length, 1);
    g.currentMapId = 'town_e'; g.monsters = []; p.x = 100; g.updateTheft(0.1); assert.equal(g.beingChased(), true); g.updateTheft(2); assert.equal(g.monsters.length, 1); assert.equal(g.monsters[0].x, 100);
    g.currentMapId = 'w_10_08'; g.updateTheft(0.1); assert.equal(g.beingChased(), false);
    const b = engine(); b.g.npcs = [person(4, 0)]; steal(b.g); b.g.updateTheft(3); b.g.monsters[0].active = false; b.g.updateTheft(0.1); assert.equal(b.g.beingChased(), false);
});

test('追跡: 見えないときは、歩いた跡をたどって、壁を回り込む', () => {
    const { g, p } = engine(); g.npcs = [person(4, 0)]; steal(g);
    g.colliders = [{ minX: 8, maxX: 10, minZ: -4, maxZ: 30 }];   // 上（z=-6）だけが空いた壁
    for (const [x, z] of [...Array.from({ length: 12 }, (_, i) => [0, -i * 0.7]), ...Array.from({ length: 30 }, (_, i) => [i * 0.7, -7.7]), ...Array.from({ length: 30 }, (_, i) => [20.3, -7.7 + i])]) { p.x = x; p.z = z; g.updateTheft(0.001); }
    g.updateTheft(3); const m = g.monsters[0]; let near = Infinity, jump = 0;
    for (let i = 0; i < 600; i++) { const x = m.x, z = m.z; m.stunTimer = 0; g.updateTheft(0.03); near = Math.min(near, Math.hypot(m.x - p.x, m.z - p.z)); jump = Math.max(jump, Math.hypot(m.x - x, m.z - z)); }
    assert.ok(near < 16, `近づいた距離 ${near}`); assert.ok(jump < 1, `飛び移り ${jump}`);
});

test('守衛の速さ: 歩きより速く、ダッシュ（テスト用の倍率を除く）より遅い', () => {
    const { g, p } = engine(); assert.ok(g.guardSpeed() > p.speed && g.guardSpeed() < p.runSpeed / 5);
});

test('捕まる: 死なずに、罰金（2 割・最低 300G）を取られ、牢か建物の前で目を覚ます。足りなければ、全額と 1 日', async () => {
    for (const [id, gold, left, days] of [['temple_cloister_a', 5000, 4000, 0], ['mansion_chairman_e', 1000, 700, 0], ['castle_courtyard', 100, 0, 1]]) {
        const { g, p } = engine(id); g.npcs = [person(4, 0)]; p.gold = gold; p.hp = 0; steal(g);
        g.playerDie(); await null;
        assert.ok(!p.dying); assert.equal(p.hp, p.maxHp); assert.equal(p.gold, left, id); assert.equal(g.gameTime, 1000 + days * 1440);
        assert.equal(g.beingChased(), false); assert.equal(g.isWanted(g.countryOf(id)), false);
        assert.equal(g.scene?.image, T.owned[id].jail || days ? '/images/events/sd_729.png' : undefined);   // 牢の絵
        const o = T.owned[id]; assert.equal(g.went.id, (o.jail ?? o.out).map); assert.deepEqual(g.nav.stack, o.jail ? [{ mapId: o.out.map, spawn: o.out.spawn }] : []);
    }
    assert.equal(engine().g.caughtByGuard(), false);
});

test('追われている間は、店・セーブ・乗り物の画面を開けない', () => {
    const { g, pops } = engine(); g.npcs = [person(4, 0)]; steal(g); g.openShopMenu('adventurer_guild');
    assert.ok(!g.shopMenu); assert.match(pops.at(-1), /それどころではない/);
});

test('国: 街から外へ出ずに行けるマップは、どれも、その街の国。外のマップは、国なし', () => {
    const { g } = engine(), files = new Set(fs.readdirSync(path.join(process.cwd(), 'public/data/maps')).map((f) => f.replace('.json', '')));
    for (const c of 'abcdefghijk') {
        const seen = new Set([`town_${c}`]); assert.equal(g.countryName(c), map(`town_${c}`).name);
        for (const id of seen) { assert.equal(g.countryOf(id), c, id); for (const l of Object.values(map(id).links ?? {})) if (files.has(l.nextMap) && !l.nextMap.startsWith('w_')) seen.add(l.nextMap); }
    }
    assert.equal(g.countryOf('w_10_08'), null);
    for (const id of Object.keys(T.owned)) assert.ok(T.owned[id].out.map === `town_${g.countryOf(id)}`, id);
});

// 盗んで、外へ逃げ切った所まで
function fled() { const e = engine(); e.g.npcs = [person(4, 0)]; steal(e.g); e.g.currentMapId = 'w_10_08'; e.g.updateTheft(0.1); return e; }

test('手配: 逃げ切ると、その国だけで手配される。入ると守衛が来る。ほかの国では来ない。3 日で消える', () => {
    const { g } = fled();
    assert.deepEqual(g.wantedList(), [{ country: 'e', name: 'ガリレオ連盟', days: 3 }]);
    g.currentMapId = 'town_d'; g.updateTheft(0.1); assert.equal(g.beingChased(), false);
    g.currentMapId = 'guild_adv_e'; g.updateTheft(0.1); assert.equal(g.beingChased(), true); g.updateTheft(5); assert.equal(g.monsters.length, 1);
    g.currentMapId = 'w_10_08'; g.updateTheft(0.1); g.gameTime += 3 * 1440; g.currentMapId = 'town_e'; g.updateTheft(0.1);
    assert.equal(g.beingChased(), false); assert.deepEqual(g.wantedList(), []);
});

test('手配中に捕まると、その国の建物の前か牢で目を覚まし、手配も消える', async () => {
    const { g, p } = fled(); g.currentMapId = 'guild_adv_e'; g.updateTheft(0.1); p.hp = 0; g.playerDie(); await null;
    assert.equal(g.went.id, 'town_e'); assert.equal(p.gold, 4000); assert.deepEqual(g.wantedList(), []);
});

test('罰金: ほかの国の冒険者ギルドで払うと、消える。お金が足りなければ、払えない', () => {
    const { g, p } = fled(), m = {}; p.gold = 299; g.wantedChoices(m)[0].act(); assert.match(m.note, /足りません/); assert.equal(p.gold, 299);
    p.gold = 5000; g.wantedChoices(m)[0].act(); assert.equal(p.gold, 4000); assert.equal(g.wantedChoices(m).length, 0);
});

test('守衛を倒すと、称号「守衛を倒したプレイヤー」がもらえる（1 回だけ）。手配されるが、その国を出るまで、次の守衛は来ない', () => {
    const { g, pops } = engine(); g.npcs = [person(4, 0)]; assert.deepEqual(g.titles(), []);
    for (let i = 0; i < 2; i++) { steal(g); g.updateTheft(3); g.monsters.at(-1).active = false; g.updateTheft(0.1); }
    assert.deepEqual(g.titles(), ['守衛を倒したプレイヤー']); assert.deepEqual(g.quest.events, ['guard_slayer']);
    assert.equal(pops.filter((t) => /称号/.test(t)).length, 1);
    g.currentMapId = 'town_e'; g.updateTheft(0.1); assert.equal(g.beingChased(), false); assert.equal(g.isWanted('e'), true);
    g.currentMapId = 'w_10_08'; g.updateTheft(0.1); g.currentMapId = 'town_e'; g.updateTheft(0.1); assert.equal(g.beingChased(), true);
});

test('手配の保存: 形の合うものだけ戻す', () => {
    const { g } = engine(); g.restoreWanted({ e: 900, z: 1, d: -1, a: 'x' }); assert.deepEqual(g.wanted, { e: 900 }); g.restoreWanted(undefined); assert.deepEqual(g.wanted, {});
});

test('守衛は、入口のそばにプレイヤーがいると、現れてから少し待つ。離れていれば、すぐ動く', () => {
    for (const [x, wait] of [[0, T.ready], [20, 0]]) {
        const { g, p } = engine(); g.npcs = [person(4, 0)]; steal(g); p.x = x; g.updateTheft(3); assert.equal(g.monsters[0].stunTimer ?? 0, wait);
    }
});

test('守衛: 硬質はない（HP 2,500 では、ほとんどの攻撃が 1 になり、倒せない）。スタンと押し返しは効かない', async () => {
    assert.ok(!E.royal_guard.abilities.includes('armorBreak')); assert.equal(E.royal_guard.steadfast, true);
    const { monsterStatusMethods: S } = await import(path.join(dir, 'monster/monsterStatus.js'));
    for (const steadfast of [true, false]) { const m = { steadfast, stunTimer: 0 }; S.stun.call(m, 1); assert.equal(m.stunTimer, steadfast ? 0 : 1); }
});

test('守衛: 属性のある魔法は 7 割。属性を付けた武器と、無属性の魔法には、掛からない', () => {
    const { g } = engine(); g.enemyDefinitions = E; const m = { type: 'royal_guard' };
    assert.equal(g.spellDealt(m, 100, 'fire'), 70); assert.equal(g.spellDealt(m, 100, 'none'), 100); assert.equal(g.foeElementRate(m, 'fire'), 1);
});
