// パブの情報と噂帳（public/js/game/rumor.js。docs/item-spec.md 10 章）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { copyGameModules } from './helpers/game.mjs';

const D = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data', f), 'utf-8'));
const dir = copyGameModules('rumor-');
const { GameEngine } = await import(path.join(dir, 'game.js'));
const { rumorWay } = await import(path.join(dir, 'game/rumor.js'));
const { Npc } = await import(path.join(dir, 'npc.js'));
const R = D('rumors.json'), enemies = D('enemies.json'), deep = D('deepDungeons.json'), npcs = D('npcs.json'), shops = D('shops.json');
const engine = (map = 'town_pub_rs_03', o = {}) => Object.assign(Object.create(GameEngine.prototype), { rumorDefs: R, deepDefs: deep, enemyDefinitions: enemies, shops, currentMapId: map, npcs: [], quest: { current: null, done: [], events: [] }, player: { x: 0, z: 0, gold: 300 }, renderShopMenu() {}, ...o });
const open = (g) => { g.shopMenu = { shopId: 'inn', screen: 'top', index: 0, note: '' }; return g.shopMenu; };
const pick = (g, re) => { const c = g.shopMenuChoices().find((x) => re.test(x.label)); assert.ok(c, String(re)); c.act(); };

test('表: 制覇系の 19 か所が全部あり、場所はマップのつながりどおり。どのボスにも、本当にある技のよけ方がある', () => {
    assert.deepEqual(Object.keys(R.places), Object.keys(deep.final.seal));
    for (const [id, p] of Object.entries(R.places)) {
        const field = D(`maps/${p.map}.json`);
        assert.ok(JSON.stringify(field.links).includes(`"${id}"`), id); assert.equal(p.area, field.name); assert.ok(p.bosses.length, id);
        const text = JSON.stringify(D(`maps/${id}.json`));
        for (const b of p.bosses) { assert.ok(text.includes(`"${b}"`) && enemies[b].boss, b); assert.ok(enemies[b].attacks.some((a) => a.name === R.hints[b][0]), `${b} の ${R.hints[b][0]}`); }
    }
    assert.deepEqual(Object.keys(R.hints).sort(), [...new Set(Object.values(R.places).flatMap((p) => p.bosses))].sort(), '使わないよけ方はない');
    for (const id of ['dark_dragon', 'demon_lord', 'no_life_king', 'pirate_captain']) assert.ok(!R.hints[id], id);
});

test('主人のいるパブは、全部、情報を売る。話す人は、実在する', () => {
    for (const f of fs.readdirSync('public/data/maps')) {
        const id = f.slice(0, -5); if (!/^(city_inn|town_pub|village_pub)_.*rs_|^city_inn_[a-k]$/.test(id) || id.includes('_2f')) continue;
        assert.ok(R.pubs[id], id); const g = engine(id); open(g); assert.ok(g.shopMenuChoices().some((c) => c.label === '情報を買う'), id); assert.equal(g.rumorPlaces(R.pubs[id]).length, 3);
    }
    for (const n of R.talk.npcs) assert.ok(npcs[n], n);
    const g = engine('witch_house'); open(g); assert.ok(!g.shopMenuChoices().some((c) => c.label === '情報を買う'), 'パブの外では売らない');
});

test('方角と枚数: 行は北から、列は西から', () => {
    const w = (to) => { const r = rumorWay('w_05_05', to); return [r.dir, r.steps]; };
    assert.deepEqual(w('w_03_05'), ['北', 2]); assert.deepEqual(w('w_05_08'), ['東', 3]); assert.deepEqual(w('w_07_05'), ['南', 2]); assert.deepEqual(w('w_05_04'), ['西', 1]);
    assert.deepEqual(w('w_07_07'), ['南東', 2]); assert.deepEqual(w('w_04_04'), ['北西', 1]); assert.deepEqual(w('w_05_05'), ['', 0]);
});

test('買う: お金が減り、1 回だけ。足りなければ買えない。最終ダンジョンは売らない', () => {
    const g = engine(), m = open(g), first = g.rumorPlaces(g.rumorHome())[0], price = g.rumorPrice(first.id), re = new RegExp(g.rumorName(first.id));
    pick(g, /情報を買う/); pick(g, re);
    assert.equal(m.screen, 'rumorInfo'); assert.equal(g.player.gold, 300 - price); assert.deepEqual(g.rumors, [first.id]);
    pick(g, /もどる/); assert.ok(g.shopMenuChoices()[0].label.includes('聞いた')); pick(g, re); assert.equal(g.player.gold, 300 - price, '2 度は払わない');
    pick(g, /もどる/); pick(g, /北の雪山の奥/); assert.equal(m.note, R.secret.text); assert.equal(g.rumors.length, 1);
    const poor = engine('town_pub_rs_03', { player: { gold: 10 } }), n = open(poor); pick(poor, /情報を買う/); pick(poor, re);
    assert.equal(n.screen, 'rumor'); assert.ok(n.note.includes('足りません')); assert.equal(poor.player.gold, 10); assert.ok(!poor.hasRumor(first.id));
    assert.deepEqual(['bandit_fort', 'sand_temple', 'dragon_valley'].map((id) => g.rumorPrice(id)), [50, 200, 500]);
});

test('中身: 弱点は敵のデータから出る。噂帳は、買ったものだけ', () => {
    const g = engine();
    assert.equal(g.rumorWeak('lich'), '弱点: 聖　効きにくい: 闇　効かない: 毒'); assert.equal(g.rumorWeak('dragon_emperor'), '弱点: なし');
    assert.ok(g.rumorBook().includes('まだ')); g.rumors = ['ice_cave', 'なくなった場所'];
    const book = g.rumorBook(); assert.ok(book.includes('オークキング') && book.includes('ホワイトドラゴン') && book.includes('ランク S<') && !book.includes('undefined'));
    for (const id of Object.keys(R.places)) assert.ok(!/undefined|NaN/.test(g.rumorHtml(id, true)), id);
});

test('無料の噂: パブの客だけが話す。方角と名前が入り、吹き出しに収まる長さ', () => {
    for (const map of Object.keys(R.pubs)) for (const l of engine(map).rumorTalk({ type: 'drunk_old' }).lines) assert.ok(l.length <= 48 && !/[{}]/.test(l), l);
    const g = engine(); assert.equal(g.rumorTalk({ type: 'innkeeper' }), null); assert.equal(engine('rs_03').rumorTalk({ type: 'drunk_old' }), null);
    g.npcs = [new Npc('drunk_old', 1, 0, { isTexture: true }, npcs.drunk_old)];
    const r = Math.random; Math.random = () => 0; try { assert.ok(g.nearbyNpcSpeech().includes(R.talk.tips[0])); } finally { Math.random = r; }
});

test('保存データの検証: 買った情報の一覧を通し、形の違うものは断る', () => {
    const { data } = createRequire(import.meta.url)(path.join(process.cwd(), 'validates/character.js')), base = { world: { gameTime: 1 } };
    const say = (rumors) => String(data.custom({ world: { ...base.world, ...(rumors === undefined ? {} : { rumors }) } }, {}));
    const plain = say(undefined); assert.equal(say(['ice_cave', 'mine_cave']), plain, '正しい一覧は、あっても結果が変わらない');
    for (const bad of ['ice_cave', [1], ['<b>']]) assert.ok(say(bad).includes('world.rumors'), JSON.stringify(bad));
});
