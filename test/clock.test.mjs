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

test('時計: 現実の 1 秒 = ゲーム内の 1 分（1 日 = 24 分）。明け方 4・朝 6・昼 8・夕 18・夜 22 時に切り替わる', async () => {
    const g = await mk(); g.gameTime = 8 * 60;
    for (let i = 0; i < 60; i++) g.updateClock(1);
    assert.equal(Math.round(g.clockHour()), 9, '60 秒で 1 時間');
    const at = (h) => { g.gameTime = h * 60; return g.clockPhase(); };
    assert.deepEqual([3.9, 4, 5.9, 6, 7.9, 8, 17.9, 18, 21.9, 22, 23, 0, 3].map(at), ['night', 'dawn', 'dawn', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night', 'night', 'night']);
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
    assert.deepEqual(['rainL', 'rainH', 'storm', 'snow', 'clear'].map((k) => here(k, 'snow')), ['snow', 'snowH', 'blizzard', 'snow', 'clear']);   // 雪の地域: 雨＝雪・大雨＝大雪・嵐＝吹雪（ユーザー指示 2026-11-30）
    // 北の地域（マップの名前で決まる）: 環境音の名前が雪でなくても、同じ読み替え。それ以外の地域は、雨のまま
    for (const [mapId, north] of [['w_01_05', true], ['w_03_10', true], ['w_04_10', false], ['town_a', true], ['rs_02', true], ['town_d', false], ['w_10_08', false]]) { g.currentMapId = mapId; assert.deepEqual(['rainL', 'rainH', 'storm'].map((k) => here(k, 'field')), north ? ['snow', 'snowH', 'blizzard'] : ['rainL', 'rainH', 'storm'], `${mapId}: ${north ? '北' : '北でない'}`); }
    g.currentMapId = undefined;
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

test('時間帯の見た目: 時刻ごとの補正をなめらかにつなぐ（昼は元のまま・夜は暗く青く・夕方は橙・明け方は桃色）', async () => {
    const dir = copyGameModules('tl-');
    const { lightAt } = await import(path.join(dir, 'game/timeLight.js'));
    const keys = amb.weather.light.keys;
    const L = (h) => lightAt(keys, h), lum = (c) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
    assert.deepEqual(L(12).amb, [1, 1, 1]); assert.equal(L(12).sky.mix, 0); assert.equal(L(12).fog, 1, '昼は、元のまま');
    assert.ok(lum(L(0).amb) < 0.5 && L(0).amb[2] > L(0).amb[0], '夜は暗く、青い'); assert.ok(L(0).fog < 0.8, '夜は、視界が狭い');
    assert.ok(L(19.5).dir[0] > L(19.5).dir[2] * 1.5, '夕方の日差しは、橙'); assert.ok(L(5.5).sky.color[0] > L(5.5).sky.color[2], '明け方の空は、桃色（赤が強い）');
    assert.ok(lum(L(0).amb) < lum(L(5.5).amb) && lum(L(5.5).amb) < lum(L(9).amb), '夜 < 明け方 < 昼');
    // 24 時は 0 時につながる。隣り合う時刻で、急に変わらない（0.05 時間 = 3 ゲーム内分ごと）
    assert.deepEqual(L(24).amb, L(0).amb);
    for (let h = 0; h < 24; h += 0.05) { const a = L(h), b = L(h + 0.05); assert.ok(a.amb.every((v, i) => Math.abs(v - b.amb[i]) < 0.04) && Math.abs(a.sky.mix - b.sky.mix) < 0.03, `急に変わらない ${h.toFixed(2)}`); }
});

test('時間帯の見た目の反映: 外のマップだけ。夜は光・空・霧が変わり、屋内は元の色。マップの元の色は、変えない', async () => {
    const dir = copyGameModules('tl2-');
    const THREE = await import(path.join(dir, 'three.module.js'));
    const { timeLightMethods } = await import(path.join(dir, 'game/timeLight.js'));
    const { clockMethods } = await import(path.join(dir, 'game/clock.js'));
    const { renderSupportMethods } = await import(path.join(dir, 'game/renderSupport.js'));
    const g = Object.assign(Object.create(renderSupportMethods), timeLightMethods, clockMethods, { ambDef: amb,
        ambientLight: new THREE.AmbientLight(0xffffff, 0.8), dirLight: new THREE.DirectionalLight(0xffffff, 0.9), scene: { fog: new THREE.Fog(0x87ceeb, 10, 50), background: new THREE.Color(0x87ceeb) },
        camera: { position: { y: 2 }, far: 100, updateProjectionMatrix() {} } });
    g.envRaw = g.readEnv(); g.envOutdoor = true;
    g.gameTime = 12 * 60; g.applyTimeOfDay();
    assert.equal(g.scene.background.getHex(), 0x87ceeb, '昼は、元の空'); assert.equal(g.scene.fog.far, 50);
    g.gameTime = 0; g.applyTimeOfDay();
    assert.ok(g.scene.background.b < 0.3 && g.scene.background.r < 0.2, '夜の空は、暗い'); assert.ok(g.ambientLight.color.r < 0.5, '夜の環境光は、暗い'); assert.ok(g.scene.fog.far < 40, '夜は、霧が近い');
    assert.equal(g.envRaw.sky.getHex(), 0x87ceeb, '元の色は、変わらない');
    g.envOutdoor = false; g.applyTimeOfDay();
    assert.equal(g.scene.background.getHex(), 0x87ceeb, '屋内は、夜でも元の色'); assert.equal(g.ambientLight.color.getHex(), 0xffffff); assert.equal(g.scene.fog.far, 50);
    // 端の移動の色の切り替え: 元の色どうしを混ぜてから、補正を掛ける（補正が二重にならない）
    g.envOutdoor = true; g.gameTime = 0;
    g.envBlend = { t: 0, dur: 3, from: { ambient: new THREE.Color(0xffffff), dir: new THREE.Color(0xffffff), fogColor: new THREE.Color(0x87ceeb), fogNear: 10, fogFar: 50, sky: new THREE.Color(0x87ceeb) }, to: { ambient: new THREE.Color(0xffffff), dir: new THREE.Color(0xffffff), fogColor: new THREE.Color(0x87ceeb), fogNear: 10, fogFar: 50, sky: new THREE.Color(0x87ceeb) } };
    g.applyEnvBlend(0.5); const blended = g.scene.background.getHex(); g.applyEnvBlend(1); assert.equal(g.scene.background.getHex(), blended, '同じ色どうしなら、補正は二重にならない');
});

test('テストモード: 時間帯を選ぶとその時間帯の時刻で時計が止まる（自動で動く）・天気を選ぶと変わらない（自動で抽選に戻る）', async () => {
    const g = await mk(); g.gameTime = 3 * 24 * 60 + 10 * 60;   // 3 日目の 10 時
    const want = { dawn: 'dawn', morning: 'morning', day: 'day', evening: 'evening', night: 'night', midnight: 'night' };
    for (const [k, phase] of Object.entries(want)) {
        g.setClockPhase(k); assert.equal(g.clockPhase(), phase, k);
        const t = g.gameTime; g.updateClock(600); assert.equal(g.gameTime, t, `${k}: 時計は止まる`);
        assert.equal(Math.floor(g.gameTime / 1440), k === 'night' ? 3 : 3, '日付は変わらない');
    }
    g.setClockPhase(''); const t0 = g.gameTime; g.updateClock(60); assert.equal(g.gameTime, t0 + 60, '自動に戻すと、時計が動く');
    g.setClockPhase('nonexistent'); assert.equal(g.gameTime, t0 + 60, '知らない名前は、何もしない');
    for (const k of ['clear', 'rainL', 'rainH', 'storm', 'snow']) { g.setWeatherManual(k); g.updateClock(100000); assert.equal(g.weather.kind, k, `${k}: 変わらない`); }
    g.setWeatherManual(''); assert.ok(Number.isFinite(g.weather.until), '自動に戻すと、期限がある（抽選）');
    // 画面の選択肢（public/index.html）が、すべての時間帯・天気を持つ
    const html = fs.readFileSync(path.join(process.cwd(), 'public/index.html'), 'utf-8');
    for (const v of ['dawn', 'morning', 'day', 'evening', 'night', 'midnight']) assert.ok(html.includes(`<option value="${v}">`), `時間帯 ${v}`);
    for (const v of ['clear', 'rainL', 'rainH', 'storm', 'snow']) assert.ok(html.includes(`<option value="${v}">`), `天気 ${v}`);
    assert.ok(html.includes('window.game.setClockPhase(this.value)') && html.includes('window.game.setWeatherManual(this.value)'));
});

test('天気の見た目: くもり・暗さ・霧が、天気に合わせてなめらかに入る。天気が変わると、消えてから次が入る。屋内は無し', async () => {
    const dir = copyGameModules('wx-');
    const THREE = await import(path.join(dir, 'three.module.js'));
    const { timeLightMethods } = await import(path.join(dir, 'game/timeLight.js'));
    const { clockMethods } = await import(path.join(dir, 'game/clock.js'));
    const { weatherFxMethods } = await import(path.join(dir, 'game/weatherFx.js'));
    const { renderSupportMethods } = await import(path.join(dir, 'game/renderSupport.js'));
    const children = [];
    const g = Object.assign(Object.create(renderSupportMethods), timeLightMethods, clockMethods, weatherFxMethods, { ambDef: amb,
        ambientLight: new THREE.AmbientLight(0xffffff, 0.8), dirLight: new THREE.DirectionalLight(0xffffff, 0.9), scene: { fog: new THREE.Fog(0x87ceeb, 10, 50), background: new THREE.Color(0x87ceeb), add: (...o) => children.push(...o) },
        camera: { position: new THREE.Vector3(0, 2, 0), far: 100, updateProjectionMatrix() {} }, ambCurrent: 'field' });
    g.envRaw = g.readEnv(); g.envOutdoor = true; g.gameTime = 12 * 60;
    for (const k of ['rainL', 'rainH', 'storm', 'snow', 'snowH', 'blizzard']) assert.ok(amb.weather.visual[k], `見た目の設定 ${k}`);
    // 晴れ: 何も変わらない
    g.setWeather('clear'); for (let i = 0; i < 200; i++) g.updateWeatherFx(0.05); g.applyTimeOfDay();
    assert.equal(g.wxLook(), null); assert.equal(g.scene.fog.far, 50); assert.equal(g.weatherFx.rain.obj.visible, false); assert.equal(g.weatherFx.snow.obj.visible, false);
    // 嵐: 3 秒かけて入る。空はくもり・光は暗く・霧は近く・雨粒が降る
    g.setWeather('storm'); g.updateWeatherFx(0.02); g.updateWeatherFx(1.5); assert.ok(g.wxLook().k > 0.4 && g.wxLook().k < 0.6, '途中');
    for (let i = 0; i < 100; i++) g.updateWeatherFx(0.05); g.applyTimeOfDay();
    assert.equal(g.wxLook().kind, 'storm'); assert.ok(g.scene.fog.far < 30, '霧が近い'); assert.ok(g.ambientLight.color.r < 0.7, '光が暗い'); assert.notEqual(g.scene.background.getHex(), 0x87ceeb, '空がくもる');
    assert.equal(g.weatherFx.rain.obj.visible, true); assert.equal(g.weatherFx.snow.obj.visible, false); assert.ok(g.weatherFx.rain.mat.opacity > 0.3);
    assert.equal(g.envRaw.sky.getHex(), 0x87ceeb, '元の色は、変わらない');
    // 天気が変わる（大雨 → 雪の地域の雪）: いったん消えてから、次が入る
    g.setWeather('snow'); g.ambCurrent = 'snow'; g.updateWeatherFx(1); assert.equal(g.wxLook().kind, 'storm', '消えている途中は、前の天気のまま'); assert.ok(g.wxLook().k < 1);
    for (let i = 0; i < 200; i++) g.updateWeatherFx(0.05); assert.equal(g.wxLook().kind, 'snow'); assert.equal(g.weatherFx.snow.obj.visible, true); assert.equal(g.weatherFx.rain.obj.visible, false);
    // 雷: 外で、天気の見た目があるときだけ光り、すぐ戻る
    g.lightning = 0; g.flashLightning(1); assert.equal(g.lightning, 1); g.updateWeatherFx(0.016); assert.ok(g.ambientLight.intensity > 1.5, '光る'); for (let i = 0; i < 60; i++) g.updateWeatherFx(0.05); assert.ok(Math.abs(g.ambientLight.intensity - 0.8) < 0.05, '戻る');
    g.envOutdoor = false; g.lightning = 0; g.flashLightning(1); assert.equal(g.lightning, 0, '屋内は、光らない');
    g.applyTimeOfDay(); assert.equal(g.scene.fog.far, 50, '屋内は、元の色・霧');
});

test('降る粒: 範囲の外へ出た粒は、反対側へ戻る。雨は線・雪は点。数だけ使う', async () => {
    const dir = copyGameModules('wx2-');
    const { weatherFxMethods } = await import(path.join(dir, 'game/weatherFx.js'));
    const THREE = await import(path.join(dir, 'three.module.js'));
    const g = Object.assign({}, weatherFxMethods, { ambDef: amb, envOutdoor: true, ambCurrent: 'field', weatherHere: () => 'rainH', scene: { add() {} }, camera: { position: new THREE.Vector3(100, 2, 100) }, ambientLight: { intensity: 0 }, dirLight: { intensity: 0 } });
    for (let i = 0; i < 400; i++) g.updateWeatherFx(0.05);
    const r = g.weatherFx.rain, p = r.pos; let out = 0;
    for (let i = 0; i < 900; i++) if (Math.abs(p[i * 3] - 100) > 14 || Math.abs(p[i * 3 + 2] - 100) > 14 || p[i * 3 + 1] < -2.1 || p[i * 3 + 1] > 14.1) out++;
    assert.equal(out, 0, '粒は、プレイヤーの周りの箱の中に収まる');
    assert.equal(r.geo.drawRange.count, 900 * 2, '大雨の数（線は 1 本 2 点）');
    assert.ok(r.obj.isLineSegments && g.weatherFx.snow.obj.isPoints);
});

test('空の太陽・月・星: 東から昇って南を通り西へ沈む。夜は月と星・昼は太陽。くもりで隠れ、屋内は無し', async () => {
    const dir = copyGameModules('sky-');
    const THREE = await import(path.join(dir, 'three.module.js'));
    const { skyFxMethods, arcT, arcDir, moonTexture } = await import(path.join(dir, 'game/skyFx.js'));
    const { timeLightMethods } = await import(path.join(dir, 'game/timeLight.js'));
    const { clockMethods } = await import(path.join(dir, 'game/clock.js'));
    // 弧: 5 時＝東の地平線・12.5 時＝南の一番高い所・20 時＝西の地平線。地平線の下は null
    assert.equal(arcT(4.9, 5, 20), null); assert.equal(arcT(5, 5, 20), 0); assert.ok(Math.abs(arcT(12.5, 5, 20) - 0.5) < 1e-9); assert.equal(arcT(20, 5, 20), 1); assert.equal(arcT(20.1, 5, 20), null);
    assert.ok(Math.abs(arcT(0, 19.5, 5.5) - 0.45) < 1e-9, '月は、日をまたぐ'); assert.equal(arcT(12, 19.5, 5.5), null);
    const east = arcDir(0, 0.75), noon = arcDir(0.5, 0.75), west = arcDir(1, 0.75);
    assert.ok(east.x > 0.99 && Math.abs(east.y) < 0.01, '東（+x）の地平線'); assert.ok(west.x < -0.99, '西（-x）'); assert.ok(noon.y > 0.5 && noon.z > 0, '昼は、高く、南（+z）寄り');
    const g = Object.assign({}, skyFxMethods, timeLightMethods, clockMethods, { ambDef: amb, scene: { add() {} }, camera: { position: new THREE.Vector3(3, 2, 4) }, envOutdoor: true, gameTime: 0 });
    const at = (h, extra = {}) => { g.gameTime = 3 * 1440 + h * 60; Object.assign(g, extra); g.updateSkyFx(0.016); return { sun: g.skyFx.sun.material.opacity, moon: g.skyFx.moon.material.opacity, star: g.skyFx.stars[0].material.opacity }; };
    const day = at(12), night = at(0), dusk = at(19.5);
    assert.ok(day.sun > 0.9 && day.moon === 0 && day.star === 0, '昼: 太陽だけ');
    assert.ok(night.sun === 0 && night.moon > 0.9 && night.star > 0.5, '夜: 月と星');
    assert.ok(dusk.sun > 0.5, '夕方: 太陽が、まだ低く見える'); assert.ok(g.skyFx.sun.material.color.g < 0.8, '低い太陽は、橙');
    assert.deepEqual(g.skyFx.group.position.toArray(), [3, 2, 4], 'プレイヤーの周りに置く');
    // 雲（天気）: くもりが強いと、太陽・月・星が見えなくなる
    g.ambCurrent = 'field'; g.weather = { kind: 'storm', until: Infinity }; g.wxState = { kind: 'storm', cfg: amb.weather.visual.storm, k: 1 };
    g.wxLook = () => ({ cfg: amb.weather.visual.storm, k: 1, kind: 'storm' });
    const storm = at(12); assert.ok(storm.sun < 0.1, '嵐の昼は、太陽が見えない'); assert.ok(at(0).star < 0.1, '嵐の夜は、星が見えない');
    g.wxLook = () => ({ cfg: amb.weather.visual.rainL, k: 1, kind: 'rainL' });
    assert.equal(at(0).star, 0, '弱い雨の夜も、星は出ない（2026-12-05）');
    g.wxLook = () => ({ cfg: amb.weather.visual.snow, k: 1, kind: 'snow' });
    assert.ok(at(0).star > 0.1, '雪の夜は、星がうすく見える（雨だけ消す。変えていない）');
    delete g.wxLook;
    // 屋内は、出さない
    g.envOutdoor = false; at(0); assert.equal(g.skyFx.group.visible, false);
    // 満ち欠け: 日が替わるごとに絵が変わる。8 日で 1 周
    g.envOutdoor = true; const maps = new Set(); for (let d = 0; d < 8; d++) { g.gameTime = d * 1440 + 22 * 60; g.updateSkyFx(0.016); maps.add(g.skyFx.phaseKey); }
    assert.equal(maps.size, 8, '8 段階');
    const lit = (phase) => { const t = moonTexture(phase).image.data; let sum = 0; for (let i = 0; i < t.length; i += 4) sum += t[i + 3] * (t[i] > 100 ? 1 : 0); return sum; };
    assert.ok(lit(0.5) > lit(0.25) * 1.5 && lit(0.25) > lit(0.06) * 1.5, '満月 > 半月 > 三日月（明るい部分の量）');
});

test('時刻と天気の画面表示: パネル clock（画面の上）・屋外は天気つき・屋内は時刻だけ', async () => {
    const { clockMethods } = await import(path.join(copyGameModules('clock3-'), 'game/clock.js'));
    const { PANELS } = await import('../public/js/layout.js');
    assert.ok(PANELS.includes('clock'));
    assert.match(fs.readFileSync('public/index.html', 'utf8'), /id="panel-clock"[\s\S]*?id="clockText"/);
    const g = { ...clockMethods, ambDef: { weather: { startHour: 8, phases: JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather.phases, climates: [], defaultMap: {} } }, weather: { kind: 'rainH', until: 1e9 }, envOutdoor: true, ambCurrent: 'field' };
    g.gameTime = 23 * 60 + 40;
    assert.match(g.clockLabel(), /夜 23:40　.*大雨/);
    g.envOutdoor = false;
    assert.equal(g.clockLabel().includes('大雨'), false);
    g.gameTime = 7 * 60 + 5; assert.match(g.clockLabel(), /朝 07:05/);
});

test('水たまり: 雨は暗い板。雪・吹雪の雪だまりは出さない（ユーザー指示 2026-11-30）。壁・段差の際には出さない。天気が消えると隠れる', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    for (const k of ['rainL', 'rainH', 'storm']) { const g = amb.weather.visual[k].ground; assert.ok(g.prob > 0 && g.size[1] > g.size[0] && g.alpha > 0, k); }
    for (const k of ['snow', 'snowH', 'blizzard']) assert.equal(amb.weather.visual[k].ground, undefined, `${k}: 雪だまりは出さない`);
    assert.equal(amb.weather.visual.rainH.ground.kind, 'rain');
    assert.ok(amb.weather.visual.rainH.ground.prob > amb.weather.visual.rainL.ground.prob, '大雨のほうが多い');
    const { groundFxMethods } = await import(path.join(copyGameModules('groundfx-'), 'game', 'groundFx.js'));
    const scene = { added: [], add(...o) { this.added.push(...o); } };
    const g = { ...groundFxMethods, scene, player: { x: 50, z: 50 }, mapData: { tileSize: 4 }, heightStep: 1, isInsideWall: () => false, heightLevelAt: () => 0 };
    const rain = amb.weather.visual.rainH.ground;
    g.updateGroundFx(0.1, rain, 1, 1);
    const shown = g.groundFx.items.filter((m) => m.visible);
    assert.ok(shown.length > 3, '水たまりが出る'); assert.ok(shown.every((m) => m.material.opacity > 0));
    g.mapData = { tileSize: 4, layout: Array.from({ length: 40 }, () => 'w'.repeat(40)), legend: { w: 'water' } }; g.objectDefinitions = { water: { type: 'liquid_tile' } };
    g.groundFx.timer = 0; g.updateGroundFx(0.1, rain, 1, 1); assert.equal(g.groundFx.items.filter((m) => m.visible).length, 0, '水の上には出ない');
    g.mapData = { tileSize: 4 }; g.objectDefinitions = {};
    g.isInsideWall = () => true; g.groundFx.timer = 0; g.updateGroundFx(0.1, rain, 1, 1);
    assert.equal(g.groundFx.items.filter((m) => m.visible).length, 0, '壁の上には出ない');
    g.updateGroundFx(0.1, null, 0, 1);
    assert.equal(g.groundFx.items.filter((m) => m.visible).length, 0, '天気がなければ隠れる');
});

// 窓のテスト用の小さなマップ: 店（S）が (2,2) に 1 軒。扉のリンクは、店のすぐ下のマス (2,3)
const SHOP_MAP = { id: 'town_d', tileSize: 4, layout: ['.....', '.....', '..S..', '.....', '.....'], legend: { S: 'shop_building' }, links: { '2,3': { nextMap: 'shop', params: { shopId: 'item_shop' } } } };

test('時間による街の変化: 生活の時間帯・街の大きさ・営業時間外・窓・屋台・人', async () => {
    const { lifeMethods } = await import(path.join(copyGameModules('life-'), 'game', 'life.js'));
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const hourOf = { h: 12 };
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => hourOf.h, wxDaylight: () => 1, currentMapId: 'town_d', lifeTown: true, npcs: [], npcsAway: [], nightWindows: [], stallLamps: [], stallCells: [], scene: { add() {}, remove() {} } };
    const at = (h) => { hourOf.h = h; return g.lifePhase(); };
    assert.deepEqual([3, 4, 5.9, 6, 12, 17, 21.9, 22, 23.9, 0, 3.9].map(at), ['midnight', 'dawn', 'dawn', 'day', 'day', 'evening', 'evening', 'night', 'night', 'midnight', 'midnight']);
    assert.equal(g.lifeSize('town_d'), 'city'); assert.equal(g.lifeSize('city_slum'), 'city'); assert.equal(g.lifeSize('rs_05'), 'town'); assert.equal(g.lifeSize('town'), 'town'); assert.equal(g.lifeSize('w_01_01'), 'village');
    // 営業時間外
    const item = { nextMap: 'shop', params: { shopId: 'item_shop' } }, inn = { nextMap: 'city_inn' }, adv = { nextMap: 'guild_adv' };
    hourOf.h = 12; assert.equal(g.shopClosed(item), false);
    hourOf.h = 22; assert.equal(g.shopClosed(item), true, '道具屋は夜は閉まる'); assert.equal(g.shopClosed(inn), false, '宿屋は、いつも開く'); assert.equal(g.shopClosed(adv), false, 'ギルドは、夜も開く');
    // 扉の近くにいる間、案内を出し続ける（近づいた一瞬のポップアップではなく、画面下の帯）
    g.player = { x: 10, z: 10 }; g.doors = [{ x: 11, z: 10, link: item }, { x: 40, z: 10, link: item }];
    hourOf.h = 22; assert.equal(g.closedDoorNotice(), '営業時間外です（8時〜20時）'); g.player.x = 30; assert.equal(g.closedDoorNotice(), null, '離れたら、消える'); g.player.x = 10;
    hourOf.h = 12; assert.equal(g.closedDoorNotice(), null, '営業中は、出ない'); g.doors = [{ x: 11, z: 10, link: inn }]; hourOf.h = 22; assert.equal(g.closedDoorNotice(), null, '宿屋は、いつも開いている');
    hourOf.h = 2; assert.equal(g.shopClosed(adv), true, '深夜は、ギルドも閉まる'); g.lifeTown = false; assert.equal(g.shopClosed(item), false, '街の外では、関係ない'); g.lifeTown = true;
    // 窓: 街は多く・村は灯らない・宿屋は灯る・日中は灯らない
    const THREE = await import(path.join(copyGameModules('life2-'), 'three.module.js'));
    const wins = (inn) => Array.from({ length: 100 }, (_, i) => ({ mat: { color: new THREE.Color() }, base: new THREE.Color('#bcdcf0'), rank: i / 100, inn }));
    const warmCount = (ws) => ws.filter((w) => w.mat.color.r > w.mat.color.b).length;
    g.wxDaylight = () => 0.2;
    for (const [map, hour, lo, hi] of [['town_d', 20, 100, 100], ['rs_05', 20, 100, 100], ['w_01_01', 20, 0, 0], ['town_d', 1, 0, 0]]) {
        g.currentMapId = map; hourOf.h = hour; g.nightWindows = wins(false); g._lifeT = 0; g._lifeKey = null; g.updateLife(1);
        const n = warmCount(g.nightWindows); assert.ok(n >= lo && n <= hi, `${map} ${hour}時: 灯る窓 ${n}`);
    }
    g.currentMapId = 'w_01_01'; hourOf.h = 20; g.nightWindows = wins(true); g._lifeT = 0; g._lifeKey = null; g.updateLife(1); assert.ok(warmCount(g.nightWindows) > 90, '村でも、宿屋・酒場の窓は灯る');
    // 人: 昼は全員・深夜は衛兵だけ・屋台のそばは夜も多い
    g.currentMapId = 'town_d';
    const mkN = () => { g.npcs = []; g.npcsAway = []; for (let i = 0; i < 40; i++) { const n = { x: i, z: 0, sprite: {} }; g.lifeRegisterNpc(n, i === 0 ? 'guard_spear' : 'town_man'); n.lifeRank = i / 40; g.npcs.push(n); } };
    for (const [h, lo, hi] of [[12, 40, 40], [19, 20, 28], [23, 5, 14], [1, 1, 1]]) { mkN(); hourOf.h = h; g._lifeT = 0; g._lifeKey = null; g.updateLife(1); assert.ok(g.npcs.length >= lo && g.npcs.length <= hi, `${h}時: 人 ${g.npcs.length}`); }
    assert.ok(g.npcs[0].lifeGuard && g.npcs.length === 1, '深夜は、衛兵だけ残る');
    hourOf.h = 12; g._lifeT = 0; g._lifeKey = null; g.updateLife(1); assert.equal(g.npcs.length, 40, '朝になれば、戻る');
});

test('街灯・酒場の夜: 街灯は街・町だけ（村は無し）・酒場の客は夜に増える・扉の前にも人が立つ', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather.life;
    assert.ok(amb.lamps.spacing.city > 0 && amb.lamps.spacing.town > amb.lamps.spacing.city && amb.lamps.spacing.village === 0, '街灯の間隔: 街 < 町・村は無し');
    assert.ok(amb.lamps.glow.night > amb.lamps.glow.midnight && amb.lamps.glow.day === 0, '街灯: 昼は消え・夜が最も明るい');
    const tv = amb.tavern, re = new RegExp(tv.match);
    for (const id of ['town_pub', 'city_inn', 'city_inn_a', 'city_inn_k']) assert.ok(re.test(id), id);
    assert.equal(re.test('city_inn_2f'), false, '2 階は、対象外'); assert.equal(re.test('city_inn_2f_a'), false);
    assert.ok(tv.customers.night > tv.customers.day && tv.extra.night > tv.extra.evening && tv.extra.evening > tv.extra.midnight && tv.extra.day === 0 && tv.outside.night > tv.outside.midnight, '酒場: 夜に増える');
    const { lifeMethods } = await import(path.join(copyGameModules('life3-'), 'game', 'life.js'));
    const mapOf = (id) => JSON.parse(fs.readFileSync(`public/data/maps/${id}.json`, 'utf8'));
    const g = { ...lifeMethods, ambDef: { weather: { life: amb } }, isInsideWall: () => false };
    // 酒場の中: 夜に増える客（出入口から離れた所に）
    const pub = mapOf('town_pub'); g.lifeTown = false; g.lifeTavern = true;
    const inside = g.lifeExtraNpcs(pub, 4); assert.ok(inside.length >= 3 && inside.every((e) => e.lifeExtra.group === 'extra'), `酒場の中の客 ${inside.length}`);
    assert.deepEqual(inside.map((e) => e.lifeExtra.idx), inside.map((_, i) => i), '番号は、0 から順');
    // 街の外: 酒場・宿屋の扉の前
    g.lifeTavern = false; g.lifeTown = true;
    const out = g.lifeExtraNpcs(mapOf('town_d'), 4); assert.ok(out.length >= 2 && out.every((e) => e.lifeExtra.group === 'outside'), `扉の前の人 ${out.length}`);
    const door = mapOf('town_d').links['13,4'].back; assert.ok(out.every((e) => Math.abs(e.x - door.x) <= 2 && Math.abs(e.z - door.z) <= 2), '扉の前に立つ');
});

test('天気で街の人が減る: 嵐はほとんどいない・雪はあまり減らない・衛兵は残る・晴れに戻れば戻る', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const wc = amb.weather.life.weatherCrowd;
    assert.ok(wc.clear === 1 && wc.storm === 0 && wc.rainH === 0 && wc.blizzard === 0 && wc.rainL < 1 && wc.rainL > 0 && wc.snow > wc.rainL, '大雨・嵐・吹雪は 0 人・小雨は減る・雪はあまり減らない');
    const { lifeMethods } = await import(path.join(copyGameModules('life4-'), 'game', 'life.js'));
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => 12, wxDaylight: () => 1, currentMapId: 'town_d', ambCurrent: 'town', lifeTown: true, npcs: [], npcsAway: [], nightWindows: [], stallLamps: [], stallCells: [], streetLamps: [], scene: { add() {}, remove() {} }, weather: { kind: 'clear' }, weatherHere(t) { return this.weather.kind; } };
    for (let i = 0; i < 40; i++) { const n = { x: i, z: 0, sprite: {} }; g.lifeRegisterNpc(n, i === 0 ? 'guard_spear' : 'town_man'); n.lifeRank = i / 40; g.npcs.push(n); }
    const run = (kind) => { g.weather.kind = kind; g._lifeT = 0; g.updateLife(1); return g.npcs.length; };
    assert.equal(run('clear'), 40);
    const rain = run('rainH'), storm = run('storm'), snow = run('snow');
    assert.ok(snow > 33 && snow < 40, `雪 ${snow}`); assert.equal(rain, 1, '大雨は、衛兵だけ'); assert.equal(storm, 1, '嵐は、衛兵だけ'); assert.equal(run('blizzard'), 1, '吹雪は、衛兵だけ');
    assert.ok(g.npcs.every((n) => n.lifeGuard), '残るのは衛兵');
    assert.equal(run('clear'), 40, '晴れに戻れば、戻る');
    // 猫: 雨・嵐・吹雪では出てこない（雪・晴れは出る）
    const cat = { x: 99, z: 0, sprite: {} }; g.lifeRegisterNpc(cat, 'cat_walk'); cat.lifeRank = 0; g.npcs.push(cat); assert.ok(cat.lifeAnimal);
    for (const [k, out] of [['clear', false], ['snow', false], ['rainL', true], ['rainH', true], ['storm', true], ['blizzard', true]]) { run(k); assert.equal(g.npcs.includes(cat), !out, `猫 ${k}`); }
    // 寒い地域（A 国・雪の地域の町）では、晴れでも猫はいない
    for (const [id, cold] of [['town_a', true], ['rs_02', true], ['rs_26', true], ['rs_18', true], ['town_d', false], ['rs_05', false]]) {
        g.mapData = { id }; const c2 = { x: 97, z: 0, sprite: {} }; g.lifeRegisterNpc(c2, 'black_cat_walk'); c2.lifeRank = 0; g.npcs.push(c2); g._lifeKey = null; run('clear');
        assert.equal(g.npcs.includes(c2), !cold, `${id} の猫`); g.npcs = g.npcs.filter((n) => n !== c2); g.npcsAway = g.npcsAway.filter((n) => n !== c2);
    }
    g.mapData = undefined;
    const noble = { x: 98, z: 0, sprite: {} }; g.lifeRegisterNpc(noble, 'cat_noble_man'); assert.equal(noble.lifeAnimal, false, '猫の獣人の貴族は、動物ではない');
});

test('建物の出入り: 入ると雨・雪・水たまりはすぐ消え、出るとすぐ降っている（ゆっくり出入りしない）。外で天気が変わるときは、ゆっくり', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const THREE = await import(path.join(copyGameModules('wxio-'), 'three.module.js'));
    const { weatherFxMethods } = await import(path.join(copyGameModules('wxio2-'), 'game', 'weatherFx.js'));
    const g = { ...weatherFxMethods, ambDef: amb, envOutdoor: true, ambCurrent: 'field', weatherHere: () => 'rainH', scene: { add() {} }, camera: { position: { x: 0, y: 1, z: 0 } }, ambientLight: { intensity: 1 }, dirLight: { intensity: 1 }, updateGroundFx() {}, wxDaylight: () => 1 };
    g.updateWeatherFx(0.016); assert.ok(g.wxState.k < 0.1, '外で降り始めるときは、ゆっくり');
    for (let i = 0; i < 400; i++) g.updateWeatherFx(0.016);
    assert.equal(g.wxState.k, 1); assert.ok(g.weatherFx.rain.obj.visible);
    g.envOutdoor = false; g.updateWeatherFx(0.016);
    assert.equal(g.wxState.k, 0, '建物に入ると、すぐ降らない'); assert.equal(g.weatherFx.rain.obj.visible, false); assert.equal(g.wxLook(), null);
    for (let i = 0; i < 5; i++) g.updateWeatherFx(0.016); assert.equal(g.wxState.k, 0, '中にいる間は、降らない');
    g.envOutdoor = true; g.updateWeatherFx(0.016);
    assert.equal(g.wxState.k, 1, '建物から出ると、すぐ降っている'); assert.ok(g.weatherFx.rain.obj.visible);
});

test('酒場・宿屋の中の夜: 昼はそのまま・夕方から夜は暗く暖色・深夜が最も暗い。壁灯・暖炉の光の輪は、夜に強い', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather.life.tavernLight;
    const { lightAt } = await import(path.join(copyGameModules('tvl-'), 'game', 'timeLight.js'));
    const at = (h) => lightAt(amb.keys, h).amb;
    assert.deepEqual(at(12), [1, 1, 1], '昼は、今のまま');
    const ev = at(20), mid = at(1);
    for (const c of [ev, mid]) assert.ok(c[0] > c[1] && c[1] > c[2] && c[0] < 1, '暖色で、暗い');
    assert.ok(mid[1] < ev[1], '深夜が、最も暗い');
    assert.ok(amb.glow.night > amb.glow.day && amb.glow.evening > amb.glow.day, '光の輪は、夜に強い');
    assert.ok(new RegExp(amb.match).test('wall_sconce_wood') && new RegExp(amb.match).test('hearth') && !new RegExp(amb.match).test('table'));
});

test('マップを作った直後: 1 秒待たずに、今の時間帯の人数・天気に合わせる（入った・出たとき、一瞬だけ多くの人が見えない）', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const { lifeMethods } = await import(path.join(copyGameModules('life5-'), 'game', 'life.js'));
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => 1, wxDaylight: () => 0.2, currentMapId: 'town_d', lifeTown: true, npcs: [], npcsAway: [], nightWindows: [], stallLamps: [], stallCells: [], streetLamps: [], scene: { add() {}, remove() {} }, weatherHere: () => 'clear', ambienceChoose: () => 'town' };
    for (let i = 0; i < 40; i++) { const n = { x: i, z: 0, sprite: {} }; g.lifeRegisterNpc(n, i === 0 ? 'guard_spear' : 'town_man'); n.lifeRank = i / 40; g.npcs.push(n); }
    g.lifeApplyNow();
    assert.equal(g.npcs.length, 1, '深夜は、最初のフレームから、衛兵だけ'); assert.equal(g._lifeTrack, undefined);
    // 酒場: 深夜の客の数も、すぐ
    const t2 = { ...g, lifeTown: false, lifeTavern: true, npcs: [], npcsAway: [], indoorGlows: [], _lifeKey: null, _lifeT: 0 };
    for (let i = 0; i < 12; i++) { const n = { x: i, z: 0, sprite: {} }; t2.lifeRegisterNpc(n, i < 3 ? 'innkeeper' : 'adv_mage'); n.lifeRank = i / 12; t2.npcs.push(n); }
    t2.applyTimeOfDay = () => {}; t2.lifeApplyNow(); assert.ok(t2.npcs.length >= 3 && t2.npcs.length < 12, `酒場の深夜 ${t2.npcs.length}`);
});

test('屋台: 夕方まで売り子・客がいて提灯が点く。夜（22 時）から売り子は帰り、提灯も消える', () => {
    const st = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather.life.stall;
    assert.equal(st.crowd.day, 1); assert.equal(st.crowd.evening, 1);
    assert.equal(st.crowd.night, 0, '夜は、売り子・客がいない'); assert.equal(st.crowd.midnight, 0);
    assert.ok(st.lamp.evening > 0 && st.lamp.night === 0 && st.lamp.midnight === 0, '提灯は、夕方だけ');
});

test('店の窓: 営業中は、夕方から暖色に灯る・営業時間外は灯らず暗い（昼は、どちらも普通の色）', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const { lifeMethods } = await import(path.join(copyGameModules('life6-'), 'game', 'life.js'));
    const THREE = await import(path.join(copyGameModules('life7-'), 'three.module.js'));
    const hourOf = { h: 12 };
    const item = { nextMap: 'shop', params: { shopId: 'item_shop' } };   // 8〜20 時
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => hourOf.h, wxDaylight: () => (hourOf.h >= 18 ? 0.7 : 1), currentMapId: 'town_d', lifeTown: true, mapData: SHOP_MAP, npcs: [], npcsAway: [], stallLamps: [], streetLamps: [], scene: { add() {}, remove() {} } };
    const mkW = (x, shop, rank = 0.99) => ({ mat: { color: new THREE.Color() }, base: new THREE.Color('#d0e8f0'), rank, inn: false, shop, x, z: 10, link: null });
    g.nightWindows = [mkW(10, true), mkW(10, false), mkW(70, true)];   // 店の建物の窓・ただの家（店の建物の窓でも shop でない）・建物のないマスの窓
    g.lifeLinkWindows();
    assert.deepEqual(g.nightWindows[0].link, SHOP_MAP.links['2,3'], '店の建物の窓は、店の扉（営業時間）に結びつく'); assert.equal(g.nightWindows[1].link, null, 'shop でない窓は、結びつけない'); assert.equal(g.nightWindows[2].link, null, '建物のないマスの窓は、結びつけない');
    const warm = (w) => w.mat.color.r > w.mat.color.b * 1.2;
    const run = (h) => { hourOf.h = h; g._lifeT = 0; g._lifeKey = null; g.updateLife(1); };
    run(12); assert.ok(!warm(g.nightWindows[0]), '昼は、普通の色');
    run(19); assert.ok(warm(g.nightWindows[0]), '夕方、営業中の店の窓は、灯る'); assert.ok(warm(g.nightWindows[1]), '街のふつうの家は、夕方は必ず灯る（ランダムに消さない）');
    run(21); assert.ok(!warm(g.nightWindows[0]), '営業時間外（20 時を過ぎた）は、灯らない');
    assert.ok(g.nightWindows[0].mat.color.g < new THREE.Color('#d0e8f0').g * 0.7, '営業時間外の窓は、暗い');
});

test('壁の絵の窓（店・宿屋の壁）: 外に向いた面ごとに、灯りの重ね板（黒＝消灯）を足す。営業中・夜は暖色を足す', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const { lifeMethods } = await import(path.join(copyGameModules('life8-'), 'game', 'life.js'));
    const THREE = await import(path.join(copyGameModules('life9-'), 'three.module.js'));
    const hourOf = { h: 19 };
    const lay = ['.....', '.....', '..S..', '.....'];   // 真ん中に店 1 軒（4 方向とも空き）
    const env = { wallH: 4, charAt: (c, r) => lay[r]?.[c], defOf: (ch) => (ch === 'S' ? { type: 'block' } : { type: 'floor' }), nameOf: (ch) => (ch === 'S' ? 'shop_building' : '') };
    const item = { nextMap: 'shop', params: { shopId: 'item_shop' } };
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => hourOf.h, wxDaylight: () => 0.5, currentMapId: 'town_d', lifeTown: true, mapData: SHOP_MAP, heightStep: 1, nightWindows: [], npcs: [], npcsAway: [], stallLamps: [], streetLamps: [], scene: { add() {}, remove() {} } };
    g.lifeRegisterPaintedWindows({ c: 2, r: 2, objDef: { texture: 'shopWall' }, tileSize: 4, visEnv: env, wx: 10, wz: 10 });
    assert.equal(g.nightWindows.length, 4, '4 方向に 1 つずつ'); assert.ok(g.nightWindows.every((w) => w.overlay && w.shop));
    g.lifeRegisterPaintedWindows({ c: 2, r: 2, objDef: { texture: 'innWall' }, tileSize: 4, visEnv: { ...env, nameOf: () => 'inn_building' }, wx: 10, wz: 10 }); assert.equal(g.nightWindows.length, 12, '宿屋の壁は、窓が 2 つ');
    g.lifeRegisterPaintedWindows({ c: 2, r: 2, objDef: { texture: 'brick' }, tileSize: 4, visEnv: { ...env, nameOf: () => 'brick_house' }, wx: 10, wz: 10 }); assert.equal(g.nightWindows.length, 12, '絵の窓のない壁は、足さない');
    g.nightWindows = g.nightWindows.slice(0, 4); g.lifeLinkWindows();
    const lit = (w) => w.mat.color.r > 0.01;
    const run = (h) => { hourOf.h = h; g._lifeT = 0; g._lifeKey = null; g.updateLife(1); };
    run(12); assert.ok(g.nightWindows.every((w) => !lit(w)), '昼は、足さない');
    run(19); assert.ok(g.nightWindows.every(lit), '夕方・営業中は、暖色を足す');
    run(21); assert.ok(g.nightWindows.every((w) => !lit(w)), '営業時間外は、足さない（絵の窓は、暗いまま）');
});

test('窓の見直し: 王城の中庭は街・屋内の窓は夜に暗い（外の時間で決まる）・障子は夜に暖かく光る・村の酒場の窓は灯る', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const { lifeMethods } = await import(path.join(copyGameModules('life10-'), 'game', 'life.js'));
    const THREE = await import(path.join(copyGameModules('life11-'), 'three.module.js'));
    const hourOf = { h: 12 };
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => hourOf.h, currentMapId: 'castle_k', lifeTown: false, lifeTavern: false, mapData: { tileSize: 4 }, npcs: [], npcsAway: [], doors: [], stallLamps: [], streetLamps: [], scene: { add() {}, remove() {} } };
    assert.equal(g.lifeSize('castle_courtyard'), 'city', '王城の中庭は、街'); assert.equal(g.lifeSize('village'), 'village');
    const w = (extra) => ({ mat: { color: new THREE.Color() }, base: new THREE.Color('#bcdcf0'), rank: 0.5, inn: false, shop: false, x: 10, z: 10, link: null, ...extra });
    g.nightWindows = [w({ indoor: true }), w({ overlay: true, always: true, base: new THREE.Color(0) })];
    const run = (h) => { hourOf.h = h; g._lifeT = 0; g.updateLife(1); };
    run(12); const dayG = g.nightWindows[0].mat.color.g; assert.ok(dayG > 0.5, '昼は、屋内の窓から、明るい外が見える'); assert.equal(g.nightWindows[1].mat.color.r, 0, '昼は、障子は光らない');
    run(1); assert.ok(g.nightWindows[0].mat.color.g < dayG * 0.15, '夜は、屋内の窓の外は、暗い'); assert.ok(g.nightWindows[1].mat.color.r > 0.05, '夜は、障子が暖かく光る');
    // 村: 酒場の扉の近くの窓は、酒場の窓として灯る
    const VMAP = { id: 'village', tileSize: 4, layout: ['.....', '.....', '..H.H', '.....', '.....'], legend: { H: 'wooden_house' }, links: { '2,3': { nextMap: 'village_pub' } } };
    const v = { ...g, currentMapId: 'village', lifeTown: true, mapData: VMAP };
    v.nightWindows = [w({ x: 10 }), w({ x: 18 })]; v.lifeLinkWindows();   // 酒場の扉のある家（列 2）と、ほかの家（列 4）
    assert.equal(v.nightWindows[0].inn, true, '酒場の近く'); assert.equal(v.nightWindows[1].inn, false, '遠い家');
    hourOf.h = 21; v._lifeT = 0; v._lifeKey = null; v.wxDaylight = () => 0.2; v.updateLife(1);
    assert.ok(v.nightWindows[0].mat.color.r > v.nightWindows[0].mat.color.b, '村の酒場の窓は、灯る'); assert.ok(!(v.nightWindows[1].mat.color.r > v.nightWindows[1].mat.color.b), '村のほかの家は、灯らない');
});

test('窓の漏れ検査: 窓に見える建物・壁の物は、すべて weather.life.windowKinds に宣言がある（宣言のない窓は、夜の灯りの制御から漏れる）', () => {
    const o = JSON.parse(fs.readFileSync('public/data/objects.json', 'utf8'));
    const kinds = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather.life.windowKinds;
    const PAINTED_TEX = new Set(['shopWall', 'innWall', 'shoji', 'brickWindow']);
    const used = new Set();
    for (const f of fs.readdirSync('public/data/maps')) for (const n of Object.values(JSON.parse(fs.readFileSync(`public/data/maps/${f}`, 'utf8')).legend ?? {})) used.add(n);
    const missing = [];
    for (const n of used) {
        const v = o[n]; if (!v || typeof v !== 'object') continue;
        const why = [];
        if ((v.faceParts ?? []).some((p) => p.basic)) why.push('窓ガラスの部品');
        if ((v.parts ?? []).some((p) => p.basic) && /window/.test(n)) why.push('壁の窓');
        if ([v.texture, v.wallTexture, v.frameTexture].some((t) => PAINTED_TEX.has(t))) why.push('絵の窓のテクスチャ');
        if (/window|glass/.test(n)) why.push('名前');
        if (why.length && !kinds[n]) missing.push(`${n}（${why.join('・')}）`);
    }
    assert.deepEqual(missing, [], '窓の宣言がない建物・物（weather.life.windowKinds に足す。窓でなければ kind: none と理由）');
    for (const [n, d] of Object.entries(kinds)) { assert.ok(o[n], `宣言した ${n} が、objects.json にない`); assert.ok(['parts', 'painted', 'indoor', 'image', 'none', 'todo'].includes(d.kind), `${n}: kind`); }
    // 窓として制御する建物（parts・painted・indoor）には、灯り方（lit）がある
    for (const [n, d] of Object.entries(kinds)) if (['parts', 'painted', 'indoor', 'image'].includes(d.kind)) assert.ok(['house', 'shop', 'guild', 'temple', 'inn', 'always', 'outside'].includes(d.lit), `${n}: lit`);
});

test('窓の漏れ検査（建物のグループ）: 店・ギルド・神殿の建物は、営業時間のある扉（か酒場の扉）に結びつく。結びつかないものは、理由つきの例外だけ', async () => {
    const { buildingGroups, groupLinks, isPubLink } = await import(path.join(copyGameModules('wg-'), 'game', 'windowGroups.js'));
    const life = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather.life;
    const hoursOf = (l) => life.hours.find((h) => new RegExp(h.match).test(`${l.nextMap ?? ''}|${l.params?.shopId ?? ''}`)) ?? null;
    // 結びつかなくてよい建物（理由）。窓は、ふつうの家の規則（街・町の夕方〜夜は灯り、深夜は消える）で動く
    const EXCEPT = {
        'w_12_09:mideast_shop': '町の外の、中東風の街並みの遠景（入口のない、広い建物の列）', 'w_12_11:mideast_shop': '同じ（遠景）',
        'w_13_10:mideast_shop': '港の夜町（rs_33）の外観の街並み。入口は町の門で、営業時間のある扉ではない',
        'rs_06:temple_building': '道沿いの村の神殿。入口なしの、飾りの建物', 'rs_08:temple_building': '同じ', 'rs_19:temple_building': '同じ', 'rs_20:temple_building': '同じ', 'rs_21:temple_building': '同じ', 'rs_22:temple_building': '同じ',
        'town_k1:edo_shop': '渡し場の建物（営業時間なし）', 'town_e:shop_building': '渡し場の建物（営業時間なし）',
        'city_slum:shop_building': '盗賊ギルド（営業時間なし）'
    };
    const problems = [], used = new Set();
    for (const f of fs.readdirSync('public/data/maps')) {
        const d = JSON.parse(fs.readFileSync(`public/data/maps/${f}`, 'utf8'));
        if (d.type !== 'open') continue;
        const { groups } = buildingGroups(d, life.windowKinds);
        if (!groups.length) continue;
        const gl = groupLinks(groups, d.links, hoursOf, isPubLink);
        groups.forEach((g, i) => {
            const lit = life.windowKinds[g.name].lit;
            if (!['shop', 'guild', 'temple'].includes(lit) || gl[i].link || gl[i].pub) return;
            const key = `${d.id}:${g.name}`;
            if (EXCEPT[key]) used.add(key); else problems.push(`${key}（${g.tiles.length}マス）@${g.tiles[0]}`);
        });
        // 営業時間のある扉・酒場の扉に、窓の建物が隣り合っているか
        for (const [k, l] of Object.entries(d.links ?? {})) {
            if (!l.nextMap || !(hoursOf(l) || isPubLink(l))) continue;
            const [lc, lr] = k.split(',').map(Number);
            if (!groups.some((g) => g.tiles.some(([c, r]) => Math.max(Math.abs(c - lc), Math.abs(r - lr)) <= 1))) problems.push(`${d.id}: 扉 ${k} → ${l.nextMap} に、窓の建物が隣り合っていない`);
        }
    }
    assert.deepEqual(problems, [], '結びつかない建物・扉（windowKinds に宣言するか、例外に理由を書く）');
    assert.deepEqual(Object.keys(EXCEPT).filter((k) => !used.has(k)), [], '使われていない例外（地図が直ったので、消す）');
});

test('神殿の窓（ステンドグラス・レンガ壁の窓）: 昼は今のまま・夜は、外が暗いので暗くなる（絵は、見える程度に残す）', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const kinds = amb.weather.life.windowKinds;
    assert.ok(Object.entries(kinds).filter(([n]) => n.startsWith('stained_glass_')).every(([, d]) => d.kind === 'image' && d.lit === 'outside'), 'ステンドグラス 8 種は、image');
    assert.deepEqual(kinds.temple_brick_window, { kind: 'painted', lit: 'outside', texture: 'brickWindow' });
    assert.equal(Object.values(kinds).filter((d) => d.kind === 'todo').length, 0, '未対応は、なくなった');
    const { lifeMethods } = await import(path.join(copyGameModules('life12-'), 'game', 'life.js'));
    const THREE = await import(path.join(copyGameModules('life13-'), 'three.module.js'));
    const hourOf = { h: 12 };
    const g = { ...lifeMethods, ambDef: amb, clockHour: () => hourOf.h, currentMapId: 'temple', lifeTown: false, mapData: { tileSize: 4 }, npcs: [], npcsAway: [], doors: [], stallLamps: [], streetLamps: [], scene: { add() {}, remove() {} }, nightWindows: [], windowInst: [] };
    const imgMat = { color: new THREE.Color(0xffffff) };
    g.lifeRegisterImageGlass('stained_glass_plain', imgMat); g.lifeRegisterImageGlass('brick_house', { color: new THREE.Color(0xffffff) });
    assert.equal(g.nightWindows.length, 1, 'ステンドグラスだけ登録する（宣言のない物は、対象外）');
    const run = (h) => { hourOf.h = h; g._lifeT = 0; g.updateLife(1); return imgMat.color.g; };
    const day = run(12), night = run(1), nightAlpha = g._dimAlpha, evening = run(19);
    assert.ok(day > 0.99, '昼は、今のまま'); assert.ok(night < 0.4 && night > 0.2, `夜は、暗いが、絵が見える（${night}）`); assert.ok(evening < day && evening > night, '夕方は、その間');
    assert.ok(nightAlpha > 0.6, '夜は、レンガ壁の窓を暗くする板が濃い');
});

test('テストモードの時間帯・天気の選択は、リロードのたびに初期値（自動）に戻る', () => {
    const html = fs.readFileSync('public/index.html', 'utf8');
    for (const title of ['時間帯（選ぶと、その時刻で時計が止まる）', '天気（選ぶと、その天気のまま変わらない）']) assert.ok(html.includes(`<select class="sel-scene" autocomplete="off" title="${title}"`), `${title}: ブラウザの復元をさせない`);
    assert.match(fs.readFileSync('public/js/game.js', 'utf8'), /querySelectorAll\('select\.sel-scene'\)\) s\.selectedIndex = 0/, '起動時に、選択を初期値へ');
    assert.match(html, /<select class="sel-scene" autocomplete="off" title="時間帯[\s\S]*?<option value="">/, '先頭の選択肢が、自動');
});

test('デバッグで浮いている間（Shift+U）は、時間帯・天気の補正をかけても、霧は出ない。戻したら、霧が戻る', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const THREE = await import(path.join(copyGameModules('dbgfog-'), 'three.module.js'));
    const { timeLightMethods } = await import(path.join(copyGameModules('dbgfog2-'), 'game', 'timeLight.js'));
    const { updatePlayerMethods } = await import(path.join(copyGameModules('dbgfog3-'), 'game', 'updatePlayer.js'));
    const raw = { ambient: new THREE.Color(0x888888), dir: new THREE.Color(0xffffff), fogColor: new THREE.Color(0x99aabb), fogNear: 22, fogFar: 80, sky: new THREE.Color(0x99aabb) };
    const g = { ...timeLightMethods, ...updatePlayerMethods, ambDef: amb, envRaw: raw, envOutdoor: true, clockHour: () => 12, wxLook: () => null, fitCameraFar() {}, scene: { fog: new THREE.Fog(0x99aabb, 22, 80), background: new THREE.Color() }, ambientLight: new THREE.Light(0x888888), dirLight: new THREE.Light(0xffffff), player: { debugLift: 0 }, keys: {} };
    g.applyTimeOfDay(); assert.ok(g.scene.fog.far < 200, '地上は、霧がある');
    g.player.debugLift = 30; g.applyTimeOfDay(); assert.equal(g.scene.fog.far, 4000, '浮いている間は、時間帯の補正をかけても、霧は出ない');
    g.updateDebugCamera(0.016); g.applyTimeOfDay(); assert.equal(g.scene.fog.far, 4000);
    g.player.debugLift = 0; g.updateDebugCamera(0.016); assert.ok(g.scene.fog.far < 200, '戻したら、霧が戻る');
});

test('屋内の印（environment.indoor）: 外の扱い（open・天井なし）でも、屋内のマップは、雨・時間帯の光の対象外', () => {
    for (const id of ['village_chief_house', 'village_chief_house_2f', 'village_buttery', 'village_pantry', 'castle_k']) {
        const m = JSON.parse(fs.readFileSync(`public/data/maps/${id}.json`, 'utf8'));
        assert.equal((m.environment ?? m).indoor ?? m.indoor, true, `${id}: indoor`);
    }
    const src = fs.readFileSync('public/js/game/mapLoad.js', 'utf8');
    assert.match(src, /this\.envOutdoor = mapData\.type === 'open' && !env\.hasCeiling && !env\.indoor/);
});

test('大雪: 雪より強く・吹雪より弱い（見た目・人の数・音）', () => {
    const w = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8')).weather, v = w.visual;
    assert.ok(v.snowH.snow.count > v.snow.snow.count && v.snowH.snow.count < v.blizzard.snow.count, '粒の数: 雪 < 大雪 < 吹雪');
    assert.ok(v.snowH.fog < v.snow.fog && v.snowH.fog > v.blizzard.fog, '霧: 吹雪 < 大雪 < 雪');
    assert.ok(w.life.weatherCrowd.snowH < w.life.weatherCrowd.snow && w.life.weatherCrowd.snowH > w.life.weatherCrowd.blizzard, '人: 吹雪 < 大雪 < 雪');
    assert.equal(w.overlays.open.snowH, 'snowfall'); assert.equal(w.overlays.indoor.snowH, undefined, '屋内は、雪の音なし');
});

test('地域ごとの天気（自動）: 砂漠は雨なし・森・山・海岸は多い・北は雪・同じ時間と地域なら、いつも同じ天気・テストモードの手動は、全地域で選んだ天気', async () => {
    const { clockMethods } = await import(path.join(copyGameModules('regw-'), 'game', 'clock.js'));
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const g = { ...clockMethods, ambDef: amb, weather: { auto: true, until: Infinity }, currentMapId: '' };
    const stat = (track, mapId = '') => {
        g.currentMapId = mapId; const c = {};
        for (let slot = 0; slot < 3000; slot++) { g.gameTime = slot * 8 * 60 + 5; const w = g.weatherHere(track); c[w] = (c[w] ?? 0) + 1; }
        return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v / 3000]));
    };
    const field = stat('field', 'w_10_08'), desert = stat('desert', 'w_05_10'), forest = stat('forest', 'w_07_03'), mountain = stat('mountain', 'w_04_12'), coast = stat('coast', 'w_12_03'), north = stat('snow', 'w_02_06');
    const rain = (s) => (s.rainL ?? 0) + (s.rainH ?? 0) + (s.storm ?? 0);
    assert.deepEqual(Object.keys(desert), ['clear'], '砂漠は、いつも晴れ（雨も雪も降らない）');
    assert.ok(rain(forest) > rain(field) + 0.1, `森は、ふつうより、雨が多い（${rain(forest).toFixed(2)} > ${rain(field).toFixed(2)}）`);
    assert.ok((mountain.storm ?? 0) > (field.storm ?? 0) * 2, `山は、雷雨（嵐）が、ふつうの 2 倍以上（${mountain.storm} / ${field.storm}）`);
    assert.ok((coast.storm ?? 0) > (field.storm ?? 0) * 1.5, '海岸は、嵐が多い');
    assert.ok(Math.abs((field.clear ?? 0) - 0.64) < 0.04 && Math.abs((forest.clear ?? 0) - 0.35) < 0.04, '割合は、設定どおり（ふつう 64%・森 35%）');
    assert.ok(!north.rainL && !north.rainH && !north.storm, '北は、雨が降らない（雪・大雪・吹雪になる）'); assert.ok(north.snowH > 0.1 && north.blizzard > 0.05, '大雪と吹雪が出る');
    assert.ok(Math.abs((north.snow ?? 0) - (0.24 + 0.08)) < 0.04, '北の雪＝小雨 24% ＋ 雪 8%');
    // 同じ時間・同じ地域なら、いつも同じ。地域が違えば、違う天気になりうる
    g.currentMapId = 'w_10_08'; g.gameTime = 1234; const a = g.weatherHere('field'); assert.equal(g.weatherHere('field'), a);
    let differ = 0; for (let slot = 0; slot < 400; slot++) { g.gameTime = slot * 480 + 1; g.currentMapId = 'w_10_08'; const x = g.weatherHere('field'); g.currentMapId = 'w_07_03'; if (g.weatherHere('forest') !== x) differ++; } assert.ok(differ > 50, `地域が違えば、天気も違う（${differ}/400）`);
    // 手動（テストモード）: 全地域で、選んだ天気。砂漠は、雨が降らない決定のまま、晴れに読み替える
    g.weather = { kind: 'rainH', until: Infinity }; g.currentMapId = 'w_07_03'; assert.equal(g.weatherHere('forest'), 'rainH'); g.currentMapId = 'w_05_10'; assert.equal(g.weatherHere('desert'), 'clear', '砂漠は、手動でも晴れ');
});

test('街・町・村・宿場・港町の天気は、外のマップの延長（ユーザー指示 2026-11-30）: 外が森なら、中も同じ天気・外のマップがなければ、これまでどおり', async () => {
    const dir = copyGameModules('wxouter-');
    const { clockMethods } = await import(path.join(dir, 'game', 'clock.js'));
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const g = { ...clockMethods, ambDef: amb, weather: { auto: true, until: Infinity }, currentMapId: 'rs_05', weatherOuter: null };
    let diff = 0, rainy = 0;
    for (let slot = 0; slot < 600; slot++) {
        g.gameTime = slot * 8 * 60 + 5;
        g.weatherOuter = null; const own = g.weatherHere('village');
        g.weatherOuter = { id: 'w_05_03', track: 'forest' }; const inForest = g.weatherHere('village');
        g.currentMapId = 'w_05_03'; g.weatherOuter = null; const outer = g.weatherHere('forest'); g.currentMapId = 'rs_05';
        assert.equal(inForest, outer, `外が森（${slot}）: 中も、外と同じ天気`);
        if (own !== inForest) diff++;
        if (inForest !== 'clear') rainy++;
    }
    assert.ok(diff > 50, '延長しないと、中は別の天気になる（これまでの不具合）');
    assert.ok(rainy > 100, '森は雨が多い');
    // 外のマップへ出る門の links があるマップだけ、外を探す（mapLoad.js の resolveWeatherOuter）
    const { mapLoadMethods } = await import(path.join(dir, 'game', 'mapLoad.js'));
    const m = { ...mapLoadMethods, currentMapId: 'rs_05', mapCache: { w_05_03: { type: 'open', name: '大森林 (6-4)' } }, ambienceForMap: (id, type, name) => (/大森林/.test(name) ? 'forest' : 'field') };
    await m.resolveWeatherOuter({ type: 'open', environment: {}, links: { '1,2': { nextMap: 'w_05_03' } } });
    assert.deepEqual(m.weatherOuter, { id: 'w_05_03', track: 'forest', gate: null }, '村は、外の大森林を探す（外のマップに入口がなければ、位置は null）');
    m.mapCache.w_05_03 = { type: 'open', name: '大森林 (6-4)', links: { '9,39': { nextMap: 'rs_05' }, '10,39': { nextMap: 'rs_05' }, '1,1': { nextMap: 'other' } } };
    await m.resolveWeatherOuter({ type: 'open', environment: {}, links: { '1,2': { nextMap: 'w_05_03' } } });
    assert.deepEqual(m.weatherOuter.gate, { x: 10, z: 39.5 }, '入口（その街への links）の位置の平均');
    await m.resolveWeatherOuter({ type: 'open', environment: {}, links: { '1,2': { nextMap: 'w_05_03', spawn: { x: 9, z: 41 } }, '2,2': { nextMap: 'w_05_03', spawn: { x: 10, z: 41 } } } });
    assert.deepEqual(m.weatherOuter.gate, { x: 10, z: 41.5 }, '出口の spawn（外へ出たときの位置）があれば、そちらを使う');
    await m.resolveWeatherOuter({ type: 'open', environment: { hasCeiling: true }, links: { '1,2': { nextMap: 'w_05_03' } } });
    assert.equal(m.weatherOuter, null, '屋根のある所は、延長しない');
    await m.resolveWeatherOuter({ type: 'open', environment: { indoor: true }, links: { '1,2': { nextMap: 'w_05_03' } } });
    assert.equal(m.weatherOuter, null, '屋内の印がある所は、延長しない');
    await m.resolveWeatherOuter({ type: 'open', environment: {}, links: { '1,2': { nextMap: 'shop' } } });
    assert.equal(m.weatherOuter, null, '外のマップへの links がなければ、延長しない');
    m.currentMapId = 'w_05_03';
    await m.resolveWeatherOuter({ type: 'open', environment: {}, links: { '1,2': { nextMap: 'w_05_04' } } });
    assert.equal(m.weatherOuter, null, '外のマップ自身は、延長しない');
});

test('ボスの HP バー: ボスの曲と同じ範囲（30 マス・一度出したら 1.3 倍まで）に出し、複数は近い順に全員・倒したら消える（ユーザー決定 2026-11-30）', async () => {
    const { bossBarMethods } = await import(path.join(copyGameModules('bossbar-'), 'game', 'bossBar.js'));
    const mk = (name, x, o = {}) => ({ name, x, z: 0, hp: 100, maxHp: 100, active: true, isBoss: true, ...o });
    const calls = [];
    const g = { ...bossBarMethods, bgmDef: { bossRange: 30 }, player: { x: 0, z: 0 }, monsters: [], ui: { setBosses: (l) => calls.push(l) } };
    const tick = () => { g._bossBarT = 0; g.updateBossBar(0.016); };
    const far = mk('遠い', 35), near = mk('近い', 10), mid = mk('中くらい', 20), notBoss = mk('雑魚', 5, { isBoss: false }), dead = mk('倒れた', 8, { hp: 0 });
    g.monsters = [far, mid, near, notBoss, dead];
    tick();
    assert.deepEqual(calls.at(-1).map((b) => b.name), ['近い', '中くらい'], '30 マス以内のボスだけ・近い順・雑魚と倒れたものは出さない');
    assert.deepEqual(calls.at(-1)[0], { name: '近い', hp: 100, maxHp: 100 });
    const n = calls.length; tick(); assert.equal(calls.length, n, '変わっていなければ、画面へ渡し直さない');
    near.hp = 40.2; tick(); assert.equal(calls.at(-1)[0].hp, 41, 'HP の変化は、すぐ反映（小数は切り上げ）');
    far.x = 25; tick(); assert.deepEqual(calls.at(-1).map((b) => b.name), ['近い', '中くらい', '遠い'], '近づいたら足される');
    far.x = 35; tick(); assert.deepEqual(calls.at(-1).map((b) => b.name), ['近い', '中くらい', '遠い'], '一度出たら、1.3 倍（39 マス）までは続く');
    far.x = 40; tick(); assert.deepEqual(calls.at(-1).map((b) => b.name), ['近い', '中くらい'], '39 マスを超えたら消える');
    near.hp = 0; mid.active = false; tick(); assert.deepEqual(calls.at(-1), [], '倒した・動かなくなったら消える');
    g.monsters = []; far.x = 50; g._bossShown = new Set(); tick();   // マップが替わって、いなくなっても、空のままで落ちない
    assert.deepEqual(calls.at(-1), []);
});

test('雨雲（ユーザー指示 2026-12-03）: 外のマップ・街は、島の上を流れる雲の下かどうかで決まる。境目で急に変わらない・街と外は連動・砂漠は降らない・雲は流れる', async () => {
    const dir = copyGameModules('wxcloud-');
    const { clockMethods } = await import(path.join(dir, 'game', 'clock.js'));
    const { cloudLevel } = await import(path.join(dir, 'game', 'weatherClouds.js'));
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const layout = Array.from({ length: 64 }, () => '.'.repeat(64));
    const mk = (id, over = {}) => ({ ...clockMethods, ambDef: amb, weather: { auto: true, until: Infinity }, envOutdoor: true, bgmMapType: 'open', currentMapId: id,
        currentMapData: { tileSize: 4, layout }, player: { x: 128, z: 128 }, weatherOuter: null, ambienceForMap: () => 'field', ...over });
    // ① 同じ時刻なら、いつも同じ（乱数だが、決まっている）・割合は、草案どおり（晴れが 5 割台〜7 割台）
    const c = amb.weather.clouds; let clear = 0, n = 0; const seen = new Set();
    for (let t = 0; t < 7 * 1440; t += 97) for (let k = 0; k < 30; k++) { const lv = cloudLevel(k * 41 % 1280, k * 67 % 960, t, c, 1); assert.equal(lv, cloudLevel(k * 41 % 1280, k * 67 % 960, t, c, 1)); seen.add(lv); n++; if (!lv) clear++; }
    assert.ok(clear / n > 0.5 && clear / n < 0.8, `晴れの割合 ${clear / n}`); assert.equal(seen.size, 4, '晴れ・小雨・大雨・嵐が出る');
    // ② 砂漠（bias 0）は降らない・森（bias 大）は降りやすい
    let desertRain = 0, forestRain = 0, plainRain = 0;
    for (let t = 0; t < 5 * 1440; t += 53) for (let k = 0; k < 20; k++) {
        const x = k * 61 % 1280, y = k * 43 % 960;
        if (cloudLevel(x, y, t, c, 0) > 0) desertRain++; if (cloudLevel(x, y, t, c, 1.8) > 0) forestRain++; if (cloudLevel(x, y, t, c, 1) > 0) plainRain++;
    }
    assert.equal(desertRain, 0); assert.ok(forestRain > plainRain);
    // ③ 境目で急に変わらない: マップの端の 0.5 マス内と外（隣のマップの端）は、ほとんど同じ天気（雲は、島の座標で決まる）
    let jumps = 0, samples = 0;
    for (let t = 0; t < 3 * 1440; t += 31) for (let k = 0; k < 20; k++) { const y = k * 37 % 960, x = 64 * (1 + k % 18); samples++; if (cloudLevel(x - 0.5, y, t, c) !== cloudLevel(x + 0.5, y, t, c)) jumps++; }
    assert.ok(jumps / samples < 0.01, `境目の急な変化 ${jumps}/${samples}`);
    // ④ 街（weatherOuter）は、外のマップの真ん中の雲。外のマップ中の位置は、島の座標になる
    const g = mk('w_05_03'); assert.deepEqual(g.weatherWorldPos(), { x: 3 * 64 + 32, y: 5 * 64 + 32 });
    const town = mk('rs_05', { weatherOuter: { id: 'w_05_03', track: 'field' } }); assert.deepEqual(town.weatherWorldPos(), { x: 3 * 64 + 32, y: 5 * 64 + 32 });
    const gated = mk('town_a', { weatherOuter: { id: 'w_02_13', track: 'snow', gate: { x: 10, z: 39.5 } }, currentMapData: { tileSize: 4, layout: Array.from({ length: 30 }, () => '.'.repeat(40)) } });   // 街の中の地図は、外のマップより小さい（座標は、外のマップの大きさで決める） assert.deepEqual(gated.weatherWorldPos(), { x: 13 * 64 + 10, y: 2 * 64 + 39.5 }, '入口の位置の雲');
    assert.equal(mk('guild_adv').weatherWorldPos(), null, '屋内などは、位置なし（これまでの抽選）');
    // ⑤ 雲は流れる: 同じ場所の天気が、時間とともに変わる。手動（テストモード）の天気は、そのまま
    const seenW = new Set(); for (let t = 0; t < 3 * 1440; t += 60) { const m = mk('w_05_03'); m.gameTime = t; seenW.add(m.weatherHere('field')); }
    assert.ok(seenW.size >= 3, [...seenW].join());
    const man = mk('w_05_03', { weather: { kind: 'storm', until: Infinity } }); assert.equal(man.weatherHere('field'), 'storm');
});

test('南北の時間割（ユーザー指示 2026-12-03）: 北の端は朝・昼が 1 時間遅く、夕・夜が 1 時間早い。南の端は今のまま。間は緯度に比例', async () => {
    const dir = copyGameModules('wxlat-');
    const { clockMethods, clockWarp } = await import(path.join(dir, 'game', 'clock.js'));
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    assert.equal(amb.weather.latShiftHours, 1);
    // 引き直しの関数: 北（f = 1）は、5 時に朝・9 時に昼・17 時に夕・21 時に夜になり、翌朝は 5 時。f = 0 はそのまま
    assert.equal(clockWarp(13, 0), 13);
    assert.equal(clockWarp(5, 1), 4); assert.equal(clockWarp(9, 1), 8); assert.equal(clockWarp(17, 1), 18); assert.equal(clockWarp(21, 1), 22);
    assert.ok(Math.abs(clockWarp(5 - 1e-6, 1) - 4) < 1e-3, '朝の始まりで、時刻が飛ばない（連続）'); assert.ok(clockWarp(4.5, 1) > 3 && clockWarp(4.5, 1) < 4, '北の 4 時台は、基準の 4 時より前（夜）');
    // 場所ごと: 1 行目（北）・15 行目（南）・8 行目（真ん中）
    const layout = Array.from({ length: 64 }, () => '.'.repeat(64)), grid = Array.from({ length: 15 }, () => []);
    const at = (row, hour) => { const g = { ...clockMethods, ambDef: amb, world: { mapSize: 64, grid }, currentMapId: `w_${String(row).padStart(2, '0')}_05`, currentMapData: { tileSize: 4, layout }, player: { x: 128, z: 128 }, weatherOuter: null, bgmMapType: 'open' }; g.gameTime = hour * 60; return g.clockPhase(); };
    assert.equal(at(14, 4.5), 'dawn', '南（15 行目）は、4 時台が明け方（今のまま）'); assert.equal(at(14, 21.5), 'evening', '南は、21 時台は夕');
    assert.equal(at(0, 4.5), 'night', '北（1 行目）は、4 時台は、まだ夜'); assert.equal(at(0, 8.5), 'morning', '北は、8 時台は、まだ朝'); assert.equal(at(0, 17.5), 'evening', '北は、17 時台はもう夕'); assert.equal(at(0, 21.5), 'night', '北は、21 時台はもう夜');
    // 北から南へ、境目が、なめらかに動く（夕の始まりが、17.x → 18）
    const ev = (row) => { for (let m = 16 * 60; m < 19 * 60; m += 5) if (at(row, m / 60) === 'evening') return m / 60; };
    const starts = [0, 4, 8, 12, 14].map(ev); for (let i = 1; i < starts.length; i++) assert.ok(starts[i] >= starts[i - 1], `南へ行くほど遅い: ${starts}`);
    assert.ok(starts[0] < 17.2 && starts[4] > 17.9, String(starts));
    // 島の座標のない場所（屋内）は、直前の値のまま・最初は 0（今のまま）
    const inn = { ...clockMethods, ambDef: amb, currentMapId: 'guild_adv', weatherOuter: null }; inn.gameTime = 4.5 * 60; assert.equal(inn.clockPhase(), 'dawn');
});
