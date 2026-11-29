// ゲーム内の時間と天気（public/js/game/clock.js・ambience.json の weather・audioAmbience.js の重ねる層）のテスト。
// 数値（1 日 24 分・朝 4〜8 昼 8〜18 夕 18〜22 夜 22〜4・天気の重み）は草案・仮（ユーザー決定: 1 日 24 分）。ここでは、仕組みを確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ambienceSounds } from '../public/js/audio/audioAmbience.js';
import { copyGameModules } from './helpers/game.mjs';

const amb = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data/ambience.json'), 'utf-8'));
async function mk(over = {}) {
    const dir = copyGameModules('clock-');
    const { clockMethods } = await import(path.join(dir, 'game/clock.js'));
    return Object.assign(Object.create(clockMethods), { ambDef: amb, bgmMapType: 'open', ...over });
}

test('時計: 現実の 1 秒 = ゲーム内の 1 分（1 日 = 24 分）。朝 4・昼 8・夕 18・夜 22 時に切り替わる', async () => {
    const g = await mk(); g.gameTime = 8 * 60;
    for (let i = 0; i < 60; i++) g.updateClock(1);
    assert.equal(Math.round(g.clockHour()), 9, '60 秒で 1 時間');
    const at = (h) => { g.gameTime = h * 60; return g.clockPhase(); };
    assert.deepEqual([3.9, 4, 7.9, 8, 17.9, 18, 21.9, 22, 23, 0, 3].map(at), ['night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night', 'night', 'night']);
    const m = await mk(); assert.equal(m.gameMinutes(), 8 * 60, '最初は、朝 8 時');
    g.gameTime = 23 * 60 + 59.5; g.updateClock(1); assert.ok(g.clockHour() < 1, '24 時を超えたら、翌日の 0 時台');
});

test('宿に泊まる: 夕・夜なら、朝 6 時まで進む。昼・朝は、そのまま。天気は決め直す', async () => {
    const g = await mk();
    g.gameTime = 20 * 60; g.clockAfterInnStay(); assert.equal(g.clockHour(), 6); assert.equal(g.gameTime, 30 * 60, '翌日の 6 時');
    g.gameTime = 2 * 60; g.clockAfterInnStay(); assert.equal(g.clockHour(), 6); assert.equal(g.gameTime, 6 * 60, '同じ日の 6 時');
    g.gameTime = 12 * 60; g.clockAfterInnStay(); assert.equal(g.gameTime, 12 * 60, '昼は進まない');
    assert.ok(g.weather, '天気がある');
});

test('天気の抽選: 重みどおりに選ばれ、期限（6〜18 ゲーム内時間）が来たら決め直す', async () => {
    const g = await mk(); g.gameTime = 0;
    g.rollWeather(() => 0); assert.equal(g.weather.kind, 'clear'); assert.equal(g.weather.until, 6 * 60);
    g.rollWeather(() => 0.999); assert.equal(g.weather.kind, 'snow'); assert.equal(g.weather.until, 6 * 60 + 0.999 * 12 * 60);
    const seen = new Set(); for (let i = 0; i < 400; i++) { g.rollWeather(); seen.add(g.weather.kind); }
    assert.deepEqual([...seen].sort(), Object.keys(amb.weather.kinds).sort());
    g.setWeather('storm', 1); const first = g.weather; g.updateClock(30); assert.equal(g.weather, first, '期限の前は、そのまま');
    g.updateClock(40); assert.notEqual(g.weather, first, '期限が来たら、決め直す');
});

test('地域ごとの読み替え: 雪の地域は雨が雪・嵐が吹雪／砂漠はいつも晴れ／それ以外は、雪が降らない', async () => {
    const g = await mk();
    const here = (kind, track) => { g.setWeather(kind); return g.weatherHere(track); };
    assert.deepEqual(['rainL', 'rainH', 'storm', 'snow', 'clear'].map((k) => here(k, 'snow')), ['snow', 'snow', 'blizzard', 'snow', 'clear']);
    assert.deepEqual(['rainL', 'rainH', 'storm', 'snow'].map((k) => here(k, 'desert')), ['clear', 'clear', 'clear', 'clear']);
    assert.deepEqual(['rainL', 'rainH', 'storm', 'snow'].map((k) => here(k, 'field')), ['rainL', 'rainH', 'storm', 'clear']);
});

test('重ねる音の選び方: 天気が先・なければ夜・洞窟は無し・屋内は雨の音だけ', async () => {
    const g = await mk();
    const pick = (track, { kind = 'clear', hour = 12, type = 'open' } = {}) => { g.setWeather(kind); g.gameTime = hour * 60; g.bgmMapType = type; return g.ambienceOverlayChoose(track); };
    assert.equal(pick('field'), null, '昼の晴れは、重ねない');
    assert.equal(pick('field', { kind: 'rainL' }), 'rain_weak'); assert.equal(pick('field', { kind: 'rainH' }), 'rain_strong'); assert.equal(pick('forest', { kind: 'storm' }), 'storm');
    assert.equal(pick('snow', { kind: 'rainH' }), 'snowfall'); assert.equal(pick('snow', { kind: 'storm' }), 'blizzard'); assert.equal(pick('desert', { kind: 'storm' }), null);
    assert.equal(pick('field', { hour: 23 }), 'night_open'); assert.equal(pick('forest', { hour: 2 }), 'night_forest'); assert.equal(pick('town', { hour: 23 }), 'night_open');
    assert.equal(pick('coast', { hour: 23 }), null, '海岸の夜は、波だけ'); assert.equal(pick('field', { hour: 19 }), null, '夕は、まだ夜の音ではない');
    assert.equal(pick('field', { kind: 'rainL', hour: 23 }), 'rain_weak', '夜でも、雨が先');
    assert.equal(pick('cave', { kind: 'storm', hour: 23 }), null, '洞窟・地下は、天気も夜もない');
    assert.equal(pick('castle', { kind: 'rainH', type: 'indoor' }), 'rain_indoor'); assert.equal(pick('temple', { kind: 'storm', type: 'indoor' }), 'storm_indoor');
    assert.equal(pick('castle', { hour: 23, type: 'indoor' }), null, '屋内の夜は、重ねない'); assert.equal(pick('tavern', { kind: 'snow', type: 'indoor' }), null);
    assert.equal(pick('field', { kind: 'rainH', type: 'indoor' }), null, '屋内の一覧にない音は、重ねない');
});

test('重ねる層（音）: 基本の音と同時に鳴る。基本が変わっても、重なりは続く。null で消える。夜は、小鳥が鳴かない', () => {
    const s = Object.create(ambienceSounds);
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
    const node = (x = {}) => ({ connect() {}, disconnect() {}, ...x });
    const log = { osc: 0 };
    s.ctx = { currentTime: 0, sampleRate: 8000, destination: {}, createOscillator: () => node({ frequency: param(), start() { log.osc++; }, stop() {} }), createGain: () => node({ gain: param() }), createBiquadFilter: () => node({ frequency: param(), Q: param() }), createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }), createBufferSource: () => node({ start() {}, stop() {} }) };
    s.setAmbienceTracks(amb);
    s.playAmbience('field'); s.playAmbienceOverlay('rain_strong');
    assert.equal(s._amb.name, 'field'); assert.equal(s._ambOv.name, 'rain_strong');
    s.playAmbience('forest'); assert.equal(s._ambOv.name, 'rain_strong', '基本を替えても、重なりは続く');
    s.playAmbienceOverlay('storm'); assert.equal(s._ambOv.name, 'storm'); assert.equal(s._amb.name, 'forest');
    s.playAmbienceOverlay(null); assert.equal(s._ambOv, null); assert.equal(s._ambOvWant, null); assert.ok(s._amb);
    s.setAmbEnabled(false); assert.equal(s._amb, null); s.playAmbienceOverlay('rain_weak'); assert.equal(s._ambOv ?? null, null, 'OFF の間は、鳴らさない');
    s.setAmbEnabled(true); assert.equal(s._ambOv.name, 'rain_weak', 'ON に戻すと、覚えていた重なりも鳴る');
    // 夜は、基本の音の小鳥（chirp）が鳴らない
    s.playAmbience('field'); s.ambNight = true; const st = s._amb; const calls = []; s._ambEvent = (a, kind) => calls.push(kind);
    for (let i = 0; i < 800; i++) { s.ctx.currentTime += 0.25; s._ambTick(st); }
    assert.equal(calls.includes('chirp'), false, '夜は、小鳥なし'); assert.ok(calls.includes('gust'), 'ほかの音は鳴る');
    s.ambNight = false; for (let i = 0; i < 800; i++) { s.ctx.currentTime += 0.25; s._ambTick(st); }
    assert.ok(calls.includes('chirp'), '昼は、小鳥が鳴る');
});

test('環境音の更新: 基本の音のほかに、天気・夜の音を重ね、条件が変わると切り替える／夜の印を音に渡す', async () => {
    const dir = copyGameModules('clock2-');
    const { clockMethods } = await import(path.join(dir, 'game/clock.js'));
    const { ambienceMethods } = await import(path.join(dir, 'game/ambience.js'));
    const calls = [];
    const g = Object.assign(Object.create(ambienceMethods), clockMethods, { ambDef: amb, bgmMapType: 'open', currentMapId: 'field_1', bgmMapName: '草原', ambienceChoose: () => 'field',
        sound: { playAmbience: (n) => calls.push(['base', n]), playAmbienceOverlay: (n) => calls.push(['over', n]) } });
    g.gameTime = 12 * 60; g.setWeather('rainH');
    g.updateAmbience(1); assert.deepEqual(calls, [['base', 'field'], ['over', 'rain_strong']]);
    g.updateAmbience(0.1); assert.equal(calls.length, 2, '0.5 秒ごとにしか選び直さない・同じなら、鳴らし直さない');
    g.setWeather('clear'); g.gameTime = 23 * 60; g.updateAmbience(1);
    assert.deepEqual(calls.at(-1), ['over', 'night_open']); assert.equal(g.sound.ambNight, true);
    g.gameTime = 12 * 60; g.updateAmbience(1); assert.deepEqual(calls.at(-1), ['over', null]); assert.equal(g.sound.ambNight, false);
});
