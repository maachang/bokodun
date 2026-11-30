// 環境音（public/js/audio/audioAmbience.js・public/js/game/ambience.js・public/data/ambience.json）のテスト。
// 音の良し悪しは、耳で確認する。ここでは、データが正しいこと・全マップに環境音が付くこと・全種類が例外なく鳴ること・ON/OFF と音量を確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ambienceSounds } from '../public/js/audio/audioAmbience.js';
import { copyGameModules } from './helpers/game.mjs';

const read = (f) => JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf-8'));
const amb = read('public/data/ambience.json');
const KINDS = ['chirp', 'rustle', 'gull', 'drip', 'bell', 'crackle', 'clink', 'hammer', 'murmur', 'creak', 'gust', 'cricket', 'owl', 'howl', 'drop', 'thunder'];

test('環境音のデータ: 音の種類・間隔・大きさが正しく、規則の行き先がある', () => {
    for (const [name, t] of Object.entries(amb.tracks)) {
        assert.ok(t.name, `${name}: 名前`);
        for (const b of t.beds ?? []) {
            assert.ok(['lowpass', 'highpass', 'bandpass'].includes(b.filter), `${name}: フィルタ`);
            assert.ok(b.freq > 20 && b.freq < 12000 && b.gain > 0 && b.gain <= 0.15, `${name}: bed の高さ・大きさ`);
            for (const l of [b.lfo, b.lfo2]) if (l) assert.ok(l.rate > 0 && l.rate < 3 && (l.depth ?? 0) <= 1, `${name}: lfo`);
        }
        for (const e of t.events ?? []) {
            assert.ok(KINDS.includes(e.kind), `${name}: 音の種類 ${e.kind}`);
            assert.ok(e.every[0] > 0 && e.every[0] <= e.every[1], `${name}: 間隔`);
            assert.ok(e.gain > 0 && e.gain <= (e.kind === 'thunder' ? 0.25 : 0.1), `${name}: 大きさ`);
        }
    }
    for (const r of amb.rules) assert.ok(amb.tracks[r.track], `規則の行き先 ${r.track}`);
    assert.ok(amb.tracks[amb.default.open] && amb.tracks[amb.default.indoor]);
});

test('全マップに、環境音が付く（行き先は、必ずデータにある）。場面の例が合っている', async () => {
    const { ambienceMethods } = await import(path.join(copyGameModules('amb-'), 'game/ambience.js'));
    const g = Object.assign(Object.create(ambienceMethods), { ambDef: amb });
    const dir = path.join(process.cwd(), 'public/data/maps'), by = {};
    for (const f of fs.readdirSync(dir)) {
        const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8'));
        const tr = g.ambienceForMap(m.id, m.type, m.name);
        assert.ok(amb.tracks[tr], `${m.id}: 環境音 ${tr}`);
        (by[tr] ??= []).push(m.id);
    }
    const cases = [['rs_01', 'open', 'アルマダ村', 'town'], ['rs_15', 'open', 'トレヴ港町', 'port'], ['town_a', 'open', '', 'town'], ['guild_smith', 'indoor', '', 'smithy'], ['guild_adv', 'indoor', '', 'tavern'], ['city_inn', 'indoor', '', 'tavern'], ['shop', 'open', '', 'shop'],
        ['temple', 'indoor', '', 'temple'], ['temple_crypt', 'indoor', '', 'cave'], ['castle', 'open', '', 'castle'], ['castle_prison', 'indoor', '', 'cave'], ['castle_courtyard', 'open', '', 'field'], ['cave', 'indoor', '', 'cave'], ['mansion_2f', 'indoor', '', 'castle'], ['tenshu_k_2f', 'indoor', '', 'castle'], ['shrine_k', 'indoor', '', 'temple'],
        ['w_06_10', 'open', '砂地 (7-11)', 'desert'], ['w_13_11', 'open', '海岸 (14-12)', 'forest'], ['w_11_08', 'open', '海岸 (12-9)', 'forest'], ['w_01_08', 'open', '海岸 (2-9)', 'snow'], ['w_05_17', 'open', '海岸 (6-18)', 'snow'], ['w_05_03', 'open', '海岸 (6-4)', 'forest'], ['w_09_17', 'open', '海岸 (10-18)', 'mountain'], ['w_11_15', 'open', '海岸 (12-16)', 'mountain'], ['w_12_05', 'open', '海岸 (13-6)', 'forest'], ['w_08_01', 'open', '海岸 (9-2)', 'coast'], ['w_02_08', 'open', '北の雪山 (3-9)', 'snow'], ['w_05_05', 'open', '大森林 (6-6)', 'forest'], ['w_09_16', 'open', '岩山 (10-17)', 'mountain'], ['w_12_03', 'open', '草原 (13-4)', 'coast'], ['w_04_05', 'open', '草原 (5-6)', 'field'], ['nowhere', 'indoor', '', 'room']];
    for (const [id, type, name, want] of cases) assert.equal(g.ambienceForMap(id, type, name), want, `${id}: ${want}`);
    assert.equal(Object.keys(by).length >= 12, true);
});

function fakeCtx() {
    const log = { osc: 0, noise: 0, started: 0 };
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} });
    const node = (x = {}) => ({ connect() {}, disconnect() {}, ...x });
    return { log, currentTime: 0, sampleRate: 8000, destination: {},
        createOscillator: () => node({ frequency: param(), type: '', start() { log.osc++; }, stop() {} }),
        createGain: () => node({ gain: param() }),
        createBiquadFilter: () => node({ frequency: param(), Q: param(), type: '' }),
        createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }),
        createBufferSource: () => node({ buffer: null, loop: false, start() { log.noise++; }, stop() {} }) };
}
const engine = () => { const s = Object.create(ambienceSounds); s.ctx = fakeCtx(); s.setAmbienceTracks(amb); return s; };

test('全種類の環境音が、例外なく鳴る（流れる音が始まり、ときどき鳴る音が、時間が進むと鳴る）。切り替えは、古い音を止める', () => {
    const s = engine();
    for (const name of Object.keys(amb.tracks)) {
        s.playAmbience(name);
        const st = s._amb; assert.equal(st.name, name);
        const before = s.ctx.log.osc + s.ctx.log.noise;
        for (let i = 0; i < 400; i++) { s.ctx.currentTime += 0.25; s._ambTick(st); }   // 100 秒ぶん
        const t = amb.tracks[name];
        if (t.events.length) assert.ok(s.ctx.log.noise + s.ctx.log.osc > before + 3, `${name}: 時間が進むと、ときどき鳴る音が鳴る`);
    }
    const prev = s._amb; s.playAmbience('field'); assert.notEqual(s._amb, prev);
    const same = s._amb; s.playAmbience('field'); assert.equal(s._amb, same, '同じなら、作り直さない');
    s.stopAmbience(); assert.equal(s._amb, null);
});

test('音が使えるようになる前は、覚えておく（ctx なし）。データにない環境音は、鳴らさない。音量は 0〜1。ON / OFF', () => {
    const s = engine(); s.ctx = null; s.playAmbience('town'); assert.equal(s._ambWant, 'town'); assert.equal(s._amb, undefined);
    const t = engine(); t.playAmbience('no_such'); assert.equal(t._amb, undefined);
    const u = engine(); u.playAmbience('coast');
    u.setAmbVolume(3); assert.equal(u.ambVolume, 1); u.setAmbVolume(-1); assert.equal(u.ambVolume, 0);
    assert.equal(u.ambEnabled, true, '既定は ON');
    u.setAmbEnabled(false); assert.equal(u._amb, null); u.playAmbience('cave'); assert.equal(u._amb, null, 'OFF の間は鳴らさない');
    assert.equal(u._ambWant, 'cave'); u.setAmbEnabled(true); assert.equal(u._amb.name, 'cave', 'ON に戻すと、いまの場面の音が鳴る');
});

test('ときどき鳴る音: 間隔のあいだは鳴らさず、間隔が来ると鳴る', () => {
    const s = engine(); s.playAmbience('tavern');
    const st = s._amb, before = s.ctx.log.osc + s.ctx.log.noise;
    for (const ev of st.events) ev.next = 1000;   // しばらく先
    s._ambTick(st); assert.equal(s.ctx.log.osc + s.ctx.log.noise, before, 'まだ鳴らない');
    for (const ev of st.events) ev.next = 0;      // 今
    s._ambTick(st); assert.ok(s.ctx.log.osc + s.ctx.log.noise > before, '鳴る');
});

test('風と波は、作りが違う: 風は、高めの共鳴する帯域・周期の違う 2 つの揺れ・突風。波は、低域の雑音の、ゆっくりした大きな膨らみ', () => {
    for (const name of ['field', 'desert', 'snow', 'mountain']) {
        const t = amb.tracks[name], main = t.beds[0];
        assert.equal(main.filter, 'bandpass', `${name}: 風は、帯域をはさむ`); assert.ok(main.q >= 1.2, `${name}: 共鳴がある（Q）`); assert.ok(main.freq >= 400, `${name}: 波（低域）より高い`);
        assert.ok(main.lfo && main.lfo2 && main.lfo.rate !== main.lfo2.rate && Math.abs(main.lfo.rate / main.lfo2.rate - Math.round(main.lfo.rate / main.lfo2.rate)) > 0.1, `${name}: 周期の違う 2 つの揺れ（整数倍でない）`);
        assert.ok(main.lfo.freqDepth > 0, `${name}: 音の高さが動く`);
        assert.ok(t.events.some((e) => e.kind === 'gust'), `${name}: 突風がある`);
    }
    const wave = amb.tracks.coast.beds[0];
    assert.equal(wave.filter, 'lowpass'); assert.ok(wave.lfo.depth >= 0.8 && wave.lfo.rate <= 0.15, '波: 低域・大きく・ゆっくり膨らむ');
});

test('波は、マップ名ではなく、周りの水面の割合で決まる: 水面が続く地図の境目で、波と森・草原の音が、切り替わらない', async () => {
    const { ambienceMethods } = await import(path.join(copyGameModules('ambw-'), 'game/ambience.js'));
    // 20 行×40 列のマップ。左 10 列が海（'2'）、右 30 列が陸（'1'）。ids 形式。水面を数える範囲は、プレイヤーの周り 10 マス
    const layout = Array.from({ length: 20 }, () => [...Array(10).fill(2), ...Array(30).fill(1)]);
    const mkMap = (name) => ({ name, type: 'open', tileSize: 4, layoutFormat: 'ids', layout, legend: { 1: 'grass', 2: 'sea', 3: 'lava', 4: 'river_rapids', 5: 'water_shallow' } });
    const game = (id, name, px) => { const g = Object.assign(Object.create(ambienceMethods), { ambDef: amb, currentMapId: id, bgmMapType: 'open', bgmMapName: name, currentMapData: mkMap(name), player: { x: px * 4 + 2, z: 40 } }); return g; };
    // 水面の割合
    const g0 = game('w_11_09', '南国 (12-10)', 2); assert.ok(g0.localWaterRatio() > 0.7, `海の真ん中: ${g0.localWaterRatio()}`);
    const g1 = game('w_11_09', '南国 (12-10)', 35); assert.equal(g1.localWaterRatio(), 0, '陸の奥: 水面なし');
    const g2 = game('w_11_09', '南国 (12-10)', 10); assert.ok(g2.localWaterRatio() > 0.3 && g2.localWaterRatio() < 0.7, `波打ち際: ${g2.localWaterRatio()}`);
    // 溶岩・急流は、水面に数えない
    const lav = game('w_11_09', '草原', 5); lav.currentMapData = { ...mkMap('草原'), layout: Array.from({ length: 20 }, () => Array(20).fill(3)) }; assert.equal(lav.localWaterRatio(), 0, '溶岩');
    const riv = game('w_11_09', '草原', 5); riv.currentMapData = { ...mkMap('草原'), layout: Array.from({ length: 20 }, () => Array(20).fill(4)) }; assert.equal(riv.localWaterRatio(), 0, '急流');
    // 選ぶ環境音: 水際は、マップ名が南国（森）でも海岸でも草原でも、波。水辺でなければ、「海岸」の名前でも、野原の音
    for (const name of ['南国 (12-10)', '海岸 (13-5)', '草原 (5-5)', '大森林 (6-6)']) assert.equal(game('w_x', name, 3).ambienceChoose(), 'coast', `${name}: 海の上は、波（地図の境目をまたいでも、同じ）`);
    assert.equal(game('w_x', '南国 (12-10)', 35).ambienceChoose(), 'forest', '南国の陸の奥は、森の音');
    assert.equal(game('w_x', '海岸 (13-5)', 35).ambienceChoose(), 'field', '「海岸」の名前でも、水辺でなければ、野原の音');
    assert.equal(game('w_x', '大森林 (6-6)', 35).ambienceChoose(), 'forest');
    // 町・城・洞窟は、そのまま（水面があっても、波にしない）
    assert.equal(game('town_a', '', 3).ambienceChoose(), 'town'); assert.equal(game('rs_01', 'アルマダ村', 3).ambienceChoose(), 'town');
    // 境目をずらす（行ったり来たりしない）: 波になったら、12% 未満になるまで、波のまま
    const h = game('w_x', '草原 (5-5)', 35); assert.equal(h.ambienceChoose(), 'field');
    h.player.x = 8 * 4 + 2; assert.equal(h.ambienceChoose(), 'coast', '25% 以上で、波');
    h.player.x = 16 * 4 + 2; const mid = h.localWaterRatio(); assert.ok(mid > 0.12 && mid < 0.25, `中間: ${mid}`); assert.equal(h.ambienceChoose(), 'coast', '中間では、波のまま');
    h.player.x = 19 * 4 + 2; assert.equal(h.ambienceChoose(), 'field', '12% 未満で、野原の音に戻る');
    h.player.x = 16 * 4 + 2; assert.equal(h.ambienceChoose(), 'field', '中間では、野原のまま（入るのは 25% から）');
    // マップを移ったら、積算表を作り直す
    const m = game('w_a', '草原 (5-5)', 3); m.localWaterRatio(); const a = m._waterGrid; m.currentMapId = 'w_b'; m.localWaterRatio(); assert.notEqual(m._waterGrid, a);
});

test('湿地帯（カナロア大湖の北西）: 環境音は湿った森（forest）・水が多くても、波にならない', async () => {
    const amb = JSON.parse(fs.readFileSync('public/data/ambience.json', 'utf8'));
    const { ambienceMethods } = await import(path.join(copyGameModules('swamp-'), 'game', 'ambience.js'));
    const g = { ...ambienceMethods, ambDef: amb, currentMapId: 'w_06_14', bgmMapType: 'open', bgmMapName: '湿地帯 (7-15)', localWaterRatio: () => 0.6 };
    assert.equal(g.ambienceForMap('w_06_14', 'open', '湿地帯 (7-15)'), 'forest');
    assert.equal(g.ambienceChoose(), 'forest', '水が 6 割でも、波にならない');
    g.bgmMapName = '草原 (7-15)'; g.ambCoast = false; assert.equal(g.ambienceChoose(), 'coast', 'ふつうの草原は、水が多いと波');
});
