// エンディング（public/js/game/ending.js。docs/places-ledger-spec.md 12.3）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const { GameEngine } = await import(path.join(copyGameModules('ending-'), 'game.js'));
const def = D('ending.json');
function engine(o = {}) {
    const g = Object.create(GameEngine.prototype), shown = [];
    return Object.assign(g, { shown, deepDefs: D('deepDungeons.json'), endingDef: def, quest: { current: null, done: [] }, monsters: [], currentMapId: 'final_30', characterName: '<b>テスト</b>', keys: { forward: true }, player: { hp: 10, level: 42 }, ui: { ending: (p, f) => shown.push([p, f]) }, sound: { playBgm: (t) => { g.track = t; } }, gameMinutes: () => 3000, addPopup() {}, conquestSay() { throw new Error('最下層では、印の表示を出さない'); }, gainExp() {}, rollEnemyDrop() {}, rollEnemyChest() {} }, o);
}
const boss = (hp) => ({ isBoss: true, active: true, hp });
const wait = async (g, sec) => { for (let i = 0; i < sec * 10; i++) g.updateEnding(0.1); await null; await null; };

test('地下 30 階のボスを全部倒すと、数秒後に流れる。残っている間は流れない。見終わると英雄になり、もう流れない', async () => {
    const [a, b, c] = [boss(0), boss(0), boss(9)], g = engine({ monsters: [a, b, c] });
    g.onEnemyDefeated(a); g.onEnemyDefeated(b); await wait(g, 9); assert.equal(g.shown.length, 0);
    c.hp = 0; g.onEnemyDefeated(c); await wait(g, 3); assert.equal(g.shown.length, 0, '倒した直後は、待つ');
    await wait(g, 3); assert.equal(g.shown.length, 1); assert.equal(g.track, def.track); assert.equal(g.keys.forward, false);
    assert.equal(g.isHero(), false, '最後まで見るまでは、まだ');
    g.shown[0][1](); assert.equal(g.isHero(), true); assert.deepEqual(g.quest.events, ['clear_final_30', 'ending']);
    g.onEnemyDefeated(c); await wait(g, 20); assert.equal(g.shown.length, 1);
    assert.equal(g.conquestView().have, 0, '19 か所の印の数には、入れない');
});

test('倒れている間は流れず、復活したあとに流れる。途中でやめて読み直しても、流れる', async () => {
    const g = engine({ quest: { current: null, done: [], events: ['clear_final_30'] }, currentMapId: 'guild_adv_d' });
    g.player.dying = true; await wait(g, 20); assert.equal(g.shown.length, 0);
    g.player.dying = false; await wait(g, 6); assert.equal(g.shown.length, 1);
});

test('文章: 埋め込みは、すべて値に置き換わる。曲と絵がある', async () => {
    const g = engine(); await g.showEnding();
    const text = JSON.stringify(g.shown[0][0]);
    assert.ok(!/\{\w+\}/.test(text), text); assert.ok(text.includes('<b>テスト</b>') && text.includes('42') && text.includes('3 日'));
    assert.ok(D('bgm.json').tracks[def.track]);
    for (const p of def.pages) if (p.image) assert.ok(fs.existsSync(path.join('public', p.image)));
});
