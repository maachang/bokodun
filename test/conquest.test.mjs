// 制覇の印と、最終ダンジョンの入口の封印（public/js/game/conquest.js。docs/places-ledger-spec.md 12 章）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const { GameEngine } = await import(path.join(copyGameModules('conquest-'), 'game.js'));
const defs = D('deepDungeons.json'), enemies = D('enemies.json'), SEAL = defs.final.seal;
function engine(o = {}) {
    const g = Object.create(GameEngine.prototype), log = [];
    return Object.assign(g, { log, deepDefs: defs, quest: { current: null, done: [] }, monsters: [], doors: [], currentMapId: 'ice_cave', player: { x: 0, z: 0 }, conquestSay: (ms, s) => log.push(s), gainExp() {}, rollEnemyDrop() {}, rollEnemyChest() {} }, o);
}
const boss = (o) => ({ isBoss: true, active: true, hp: 0, ...o });

test('印の要る場所は、最終ダンジョン以外の、ボスのいるダンジョン全部（19 か所）と同じ', () => {
    const withBoss = fs.readdirSync('public/data/maps').filter((f) => !/^(w_|final_)/.test(f)).filter((f) => {
        const m = D(`maps/${f}`);
        return Object.entries(m.enemies ?? {}).some(([ch, id]) => enemies[id]?.boss && m.layout.some((r) => r.includes(ch)));
    }).map((f) => f.replace('.json', '')).filter((id) => id !== 'volcano_cave_b2');   // 火山の洞窟の続き（ダークドラゴン）。印は、1 階のレッドドラゴンだけで付く
    assert.deepEqual(Object.keys(SEAL).sort(), withBoss.sort());
    assert.equal(withBoss.length, 19);
});

test('ボスを全部倒すと、印が 1 つ付く。残っている間・ボス以外・対象外の場所・2 回目では付かない', () => {
    const a = boss(), b = boss({ hp: 50 }), g = engine({ monsters: [a, b] });
    g.onEnemyDefeated(a); assert.equal(g.conquestView().have, 0, 'もう 1 体いる');
    b.hp = 0; g.onEnemyDefeated({ isBoss: false, hp: 0 }); assert.equal(g.conquestView().have, 0);
    g.onEnemyDefeated(b); assert.deepEqual(g.quest.events, ['clear_ice_cave']); assert.equal(g.conquestView().have, 1);
    assert.match(g.log.at(-1), /氷結の洞.*1 \/ 19/);
    g.onEnemyDefeated(b); assert.equal(g.quest.events.length, 1);
    const f = engine({ currentMapId: 'final_10' }); f.onEnemyDefeated(boss()); assert.equal(f.quest.events, undefined);
});

test('最終ダンジョンの扉: 印がそろうまで開かない。案内と受付に、数と残りの場所が出る。そろうと開く', () => {
    const link = Object.values(D('maps/w_02_09.json').links).find((l) => l.nextMap === 'final_00');
    assert.equal(link.seal, true);
    const door = { x: 0, z: 0, link }, ids = Object.keys(SEAL), g = engine({ doors: [door], quest: { current: null, done: [], events: ['witch', ...ids.slice(1).map((i) => `clear_${i}`)] } });
    assert.equal(g.gateBarred(door), true); assert.match(g.gateNotice(), /18 \/ 19/); assert.ok(g.conquestNote().includes(SEAL[ids[0]]));
    g.currentMapId = ids[0]; g.onEnemyDefeated(boss());
    assert.equal(g.gateBarred(door), false); assert.equal(g.gateNotice(), null); assert.match(g.log.at(-1), /封印が解けた/);
    assert.equal(g.gateBarred({ link: { nextMap: 'cave' } }), false, 'ふつうの扉は、閉めない');
});

test('黒竜討伐の証: 火山の洞窟の地下 2 階でダークドラゴンを倒すと、1 回だけ付く。制覇の印の数・最終ダンジョンの条件は変わらない', () => {
    const k = boss({ type: 'dark_dragon' }), g = engine({ currentMapId: 'volcano_cave_b2', monsters: [k] });
    assert.doesNotMatch(g.conquestNote(), /黒竜/, '倒すまでは出ない');
    g.onEnemyDefeated(k); assert.deepEqual(g.quest.events, ['feat_dark_dragon']); assert.match(g.log.at(-1), /黒き竜を討ち取った/); assert.match(g.conquestNote(), /0 \/ 19.*黒竜討伐の証/);
    g.onEnemyDefeated(k); assert.equal(g.quest.events.length, 1); assert.equal(g.log.length, 1);
    const o = engine({ currentMapId: 'dragon_valley', monsters: [k, boss({ hp: 9 })] }); o.onEnemyDefeated(k); assert.equal(o.quest.events, undefined, 'ほかの場所では付かない');
    for (const [id, f] of Object.entries(defs.final.feats)) assert.ok(Object.values(D(`maps/${f.map}.json`).enemies).includes(id), id);
});

test('金竜・竜帝討伐の証: 竜の谷で倒すと、1 体ごとに付く。制覇の印は、3 体を全部倒したときだけで、知らせは証のあとに出る', () => {
    const e = boss({ type: 'earth_dragon', hp: 9 }), k = boss({ type: 'golden_dragon', hp: 9 }), m = boss({ type: 'dragon_emperor', hp: 9 }), says = [];
    const g = engine({ currentMapId: 'dragon_valley', monsters: [e, k, m], conquestSay: (ms, s) => says.push([ms, s]) }), kill = (o) => { o.hp = 0; g.onEnemyDefeated(o); };
    kill(k); assert.deepEqual(g.quest.events, ['feat_golden_dragon']); assert.match(g.conquestNote(), /0 \/ 19.*金竜討伐の証/); assert.doesNotMatch(g.conquestNote(), /竜帝/);
    kill(e); assert.equal(g.quest.events.length, 1, 'アースドラゴンの証はない');
    kill(m); assert.deepEqual(g.quest.events, ['feat_golden_dragon', 'feat_dragon_emperor', 'clear_dragon_valley']);
    const [a, b] = says.slice(-2); assert.match(a[1], /竜帝討伐の証/); assert.match(b[1], /竜の谷.*1 \/ 19/); assert.ok(b[0] >= a[0] + 800, '知らせが重ならない');
});

test('印は、保存データの決まり（ID の形・項目）に合う', async () => {
    const src = fs.readFileSync('validates/character.js', 'utf-8'), pat = new RegExp(src.match(/KEY_PATTERN = \/(.+)\/;/)[1]);
    for (const id of Object.keys(SEAL)) assert.match(`clear_${id}`, pat);
    for (const id of Object.keys(defs.final.feats)) assert.match(`feat_${id}`, pat);
});
