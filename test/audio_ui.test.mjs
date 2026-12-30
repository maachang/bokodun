// 場面の効果音（public/js/audio/audioUi.js）と、新しい足音の種類・足音の規則・各場面への組み込みのテスト。
// 音の良し悪しは、耳で確認する。ここでは、全種類が例外なく鳴ること・足音の規則・組み込み（買う・乗船・死亡・扉・メニュー・キャラクター作成）を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { uiSounds, MiniSound } from '../public/js/audio/audioUi.js';
import { copyGameModules, gameSource } from './helpers/game.mjs';

const read = (f) => fs.readFileSync(path.join(process.cwd(), f), 'utf-8');

function fakeCtx() {
    const log = { starts: 0 };
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (x = {}) => ({ connect() {}, ...x });
    return { log, currentTime: 1, sampleRate: 8000, destination: {},
        createOscillator: () => node({ frequency: param(), type: '', start() { log.starts++; }, stop() {} }),
        createGain: () => node({ gain: param() }),
        createBiquadFilter: () => node({ frequency: param(), Q: param(), type: '' }),
        createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
        createBufferSource: () => node({ start() { log.starts++; }, stop() {} }) };
}

test('場面の効果音: 全種類が、例外なく鳴る。音が使えない（ctx なし）ときは、何もしない', () => {
    const names = Object.keys(uiSounds).filter((k) => k.startsWith('play'));
    assert.ok(names.length >= 14, `${names.length} 種類`);
    for (const n of names) {
        const s = Object.create(uiSounds); s.ctx = fakeCtx();
        s[n](); assert.ok(s.ctx.log.starts >= 1, `${n}: 音が鳴る`);
        const t = Object.create(uiSounds); t.ctx = null; assert.doesNotThrow(() => t[n](), `${n}: ctx なし`);
    }
    const s = Object.create(uiSounds); s.ctx = fakeCtx();
    s.playStairs('up'); const up = s.ctx.log.starts; s.playStairs('down'); assert.equal(s.ctx.log.starts, up * 2, '階段は、上りも下りも、同じ数の足音');
    assert.ok(typeof MiniSound === 'function' && typeof MiniSound.prototype.playCharCreated === 'function', 'MiniSound にも、音の部品がある');
});

test('足音の種類: 木の床・畳・雪・大理石も鳴る', async () => {
    const SoundFX = (await import(path.join(copyGameModules('step-'), 'audio.js'))).SoundFX;
    for (const floor of ['wood', 'tatami', 'snow', 'marble']) {
        const s = new SoundFX(); s.ctx = fakeCtx(); s.ctx.createBufferSource = () => ({ connect() {}, start() { s.ctx.log.starts++; }, stop() {} });
        s.playFootstep(floor); assert.ok(s.ctx.log.starts >= 1, `${floor}`);
    }
});

test('足音の規則: 場所ごとの床。外は無音（規則なし）のまま。マップ自体の指定（石）は、規則がなければ残る', async () => {
    const { ambienceMethods } = await import(path.join(copyGameModules('stepr-'), 'game/ambience.js'));
    const amb = JSON.parse(read('public/data/ambience.json'));
    const g = Object.assign(Object.create(ambienceMethods), { ambDef: amb });
    const at = (id, type, name = '') => { g.currentMapId = id; g.bgmMapType = type; g.bgmMapName = name; return g.footstepForMap(); };
    for (const [id, type, want] of [['city_inn', 'indoor', 'wood'], ['village_pub_2f', 'indoor', 'wood'], ['guild_adv', 'indoor', 'wood'], ['mansion_2f', 'indoor', 'wood'], ['mansion_duke_i_vault', 'indoor', 'stone'], ['mansion_cellar', 'indoor', 'stone'],
        ['temple', 'indoor', 'marble'], ['castle_2f', 'indoor', 'marble'], ['castle_chapel', 'indoor', 'marble'], ['tenshu_k_2f', 'indoor', 'tatami'], ['city_inn_k', 'indoor', 'tatami'], ['guild_adv_k', 'indoor', 'tatami'], ['shop_k', 'open', 'tatami'], ['castle_a_yard', 'open', 'snow'],
        ['w_05_05', 'open', null], ['town', 'open', null], ['rs_01', 'open', null], ['dungeon', 'indoor', null], ['cave', 'indoor', null], ['castle_prison', 'indoor', null]]) assert.equal(at(id, type), want, `${id}: ${want}`);
    for (const r of amb.footsteps.rules) assert.ok(['stone', 'cave', 'grass', 'sand', 'swamp', 'water', 'wood', 'tatami', 'snow', 'marble'].includes(r.track), `足音の種類 ${r.track}`);
});

test('場面への組み込み: 買う（道具・装備・魔法）＝硬貨・乗船・死亡 4 か所・扉が閉まる・店とメニューの決定音・キャラクター作成', () => {
    const src = gameSource();
    for (const [what, re] of [['道具を買う', /this\.sound\?\.playCoin\?\.\(\);\s*\n\s*return \{ ok: true, message: `\$\{it\.name\}を買いました/], ['装備を買う', /this\.sound\?\.playCoin\?\.\(\);\s*\n\s*return \{ ok: true, message: `\$\{e\.def\.name\}/], ['魔法を買う', /playCoin\?\.\(\); \}\s*\n\s*return r\.ok/],
        ['乗船', /playShipBoard/], ['扉が閉まる', /playDoorClose/], ['店のカーソル', /playUiMove/], ['店の決定', /playUiSelect/], ['店の戻る', /playUiCancel/]]) assert.match(src, re, what);
    assert.equal((src.match(/playPlayerDeath/g) ?? []).length, 1, '死亡の音: playerDie（js/game/guild.js）の 1 か所');
    assert.equal((src.match(/this\.playerDie\(/g) ?? []).length, 6, '死に方は、崖・毒と火傷・攻撃・奈落・黒い沼（リッチ）・死の宣告（デュラハン）の 6 か所が、playerDie を通る');
    const ui = read('public/js/playUi.js');
    for (const n of ['playMenuOpen', 'playMenuClose', 'playUiSelect'])   // 死亡の音は、game.playerDie（js/game/guild.js）が鳴らす
         assert.match(ui, new RegExp(n), `メニュー画面: ${n}`);
    const create = read('public/create.html');
    for (const n of ['MiniSound', 'playStatStop', 'playCharCreated']) assert.match(create, new RegExp(n), `キャラクター作成: ${n}`);
    assert.match(create, /playCharCreated[\s\S]{0,200}setTimeout[\s\S]{0,120}location\.replace\('\/'\)/, '誕生の音のあとで、ゲームへ移る（音が途切れない）');
});

test('効果音の出口（残響とステレオ）: 残響が使える環境では、共通の出口を使い回し、pan で左右に振る。使えない環境・音が使えないときは、そのまま', async () => {
    const { fxSounds } = await import('../public/js/audio/audioFx.js');
    const made = { conv: 0, pan: 0 };
    const param = () => ({ value: 0 });
    const node = (x = {}) => ({ connect() {}, ...x });
    const ctx = { sampleRate: 8000, destination: { dest: true }, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }), createGain: () => node({ gain: param() }),
        createConvolver: () => { made.conv++; return node({ buffer: null }); }, createStereoPanner: () => { made.pan++; return node({ pan: param() }); } };
    const s = Object.create(fxSounds); s.ctx = ctx;
    const a = s.sfxOut(), b = s.sfxOut(); assert.equal(a, b, '出口は、使い回す'); assert.equal(made.conv, 1, '残響は、1 つだけ作る');
    const p = s.sfxOut(0.5); assert.notEqual(p, a, 'pan があれば、左右に振る部品を通す'); assert.equal(p.pan.value, 0.5); assert.equal(s.sfxOut(5).pan.value, 1, 'pan は -1〜1 に収める');
    const plain = Object.create(fxSounds); plain.ctx = { destination: { dest: true } }; assert.equal(plain.sfxOut().dest, true, '残響が使えない環境: そのまま');
    const none = Object.create(fxSounds); none.ctx = null; assert.equal(none.sfxOut(), null, '音が使えない: null');
});

test('効果音の部品は、出口（sfxOut）がなくても動く。戦闘・魔法・罠・魔法効果の音は、出口へつなぐ（UI と話し声は、乾いたまま）', () => {
    for (const f of ['audioPlayer', 'audioMagic', 'audioTraps', 'audioSpellFx']) {
        const src = read(`public/js/audio/${f}.js`);
        assert.ok(!/[^?]\s(this\.ctx|c)\.destination/.test(src.replace(/\?\? (this\.ctx|c)\.destination/g, '')), `${f}: destination へ直接つなぐ所がない`);
        assert.match(src, /sfxOut/, f);
    }
    for (const f of ['audioUi', 'audioTalk']) assert.ok(!/sfxOut/.test(read(`public/js/audio/${f}.js`)), `${f}: 乾いたまま`);
});
