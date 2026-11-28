// 話し声の効果音（public/js/audio/audioTalk.js）と、街の人が話し始めたときの連動（interact.js）のテスト。
// 音の良し悪しは、耳で確認する。ここでは、文字ごとに鳴ること・句読点の間・同じ音が続かないこと・止まること・人ごとに声が違うことを確かめる
import test from 'node:test';
import assert from 'node:assert/strict';
import { talkSounds } from '../public/js/audio/audioTalk.js';
import path from 'node:path';
import fs from 'node:fs';
import { copyGameModules } from './helpers/game.mjs';

function fakeCtx() {
    const log = { osc: [], stopped: 0 };
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (x = {}) => ({ connect() {}, ...x });
    return { log, currentTime: 1, destination: {},
        createOscillator: () => { const o = node({ type: '', freq: 0, frequency: { setValueAtTime(f, t) { o.freq = f; o.t = t; } }, start() {}, stop(at) { if (at === undefined) log.stopped++; } }); log.osc.push(o); return o; },
        createGain: () => node({ gain: param() }) };
}
const engine = () => { const s = Object.create(talkSounds); s.ctx = fakeCtx(); return s; };

test('話し声: 文字ごとに 1 つ鳴る（空白・句読点・かぎ括弧は数えない）。同じ音が続かない', () => {
    const s = engine(); s.playTalk('よく来た、旅の人。 ここは「静か」じゃ！', '村長');
    const chars = [...'よく来た旅の人ここは静かじゃ'].length;
    assert.equal(s.ctx.log.osc.length, chars);
    for (let i = 1; i < s.ctx.log.osc.length; i++) assert.notEqual(s.ctx.log.osc[i].freq, s.ctx.log.osc[i - 1].freq, `${i} 番目は、前と違う高さ`);
    for (const o of s.ctx.log.osc) assert.equal(o.type, 'square');
});

test('話し声: 句読点の所で、間が空く（時刻が離れる）', () => {
    const s = engine(); s.playTalk('ああ、いい', 'x');
    const t = s.ctx.log.osc.map((o) => o.t);
    assert.ok(t[2] - t[1] > t[1] - t[0] + 0.1, '「、」のあとは、間が空く');
});

test('話し声: 長いセリフは、途中で切る。止めると、残りの音が止まる。前の話し声は、新しい話し声で止まる', () => {
    const s = engine(); s.playTalk('あ'.repeat(500), 'x');
    assert.ok(s.ctx.log.osc.length < 80, '無限に鳴らさない');
    const n = s.ctx.log.osc.length;
    s.stopTalk(); assert.equal(s.ctx.log.stopped, n); assert.equal(s._talk, null);
    s.playTalk('いう', 'x'); const m = s.ctx.log.stopped; s.playTalk('えお', 'y'); assert.equal(s.ctx.log.stopped, m + 2, '新しい話し声の前に、前の話し声を止める');
});

test('話し声: 人ごとに基準の声が違い、同じ人は、いつも同じ。音が使えない（ctx なし）・空のセリフでは、何もしない', () => {
    const s = engine();
    assert.equal(s.talkBaseFreq('村長'), s.talkBaseFreq('村長'));
    const set = new Set(['村長', '商人', '兵士', '少女', '旅人', '神官', '鍛冶屋', '老人'].map((n) => s.talkBaseFreq(n)));
    assert.ok(set.size >= 3, '声は、何種類かに分かれる');
    const t = Object.create(talkSounds); t.ctx = null; t.playTalk('こんにちは', 'x'); t.stopTalk();
    const u = engine(); u.playTalk('', 'x'); assert.equal(u.ctx.log.osc.length, 0);
});

test('街の人が話し始めたとき、1 度だけ鳴らす。同じセリフの間は鳴らし直さない。離れたら止める。別の人に近づけば、その人の声', async () => {
    const { interactMethods } = await import(path.join(copyGameModules('talk-'), 'game/interact.js'));
    const calls = [];
    const holds = [];
    const mk = (name, line, near) => { const o = { name, currentLine: line, shopId: null, speechFor() { return near.v ? `${name}「${o.currentLine}」` : null; }, hold: (sec) => holds.push(['hold', name, sec]), release: () => holds.push(['release', name]) }; return o; };
    const near = { v: true }, a = mk('村長', 'こんにちは', near);
    const g = Object.assign(Object.create(interactMethods), { npcs: [a], player: {}, sound: { playTalk: (t, w) => calls.push(['play', t, w]), stopTalk: () => calls.push(['stop']) } });
    g.nearbyNpcSpeech(); g.nearbyNpcSpeech(); g.nearbyNpcSpeech();
    assert.deepEqual(calls, [['play', 'こんにちは', '村長']], '近づいた最初の 1 回だけ');
    near.v = false; g.nearbyNpcSpeech(); g.nearbyNpcSpeech();
    assert.deepEqual(calls.at(-1), ['stop']); assert.equal(calls.filter((c) => c[0] === 'stop').length, 1, '止めるのも 1 回');
    near.v = true; a.currentLine = 'さようなら'; g.nearbyNpcSpeech();
    assert.deepEqual(calls.at(-1), ['play', 'さようなら', '村長'], 'セリフが変われば、また鳴る');
    // 話している間は、立ち止まる（セリフが出ている間の秒数）。離れる・別の人に話しかけたら、また動ける
    const { talkDuration } = await import('../public/js/audio/audioTalk.js');
    assert.deepEqual(holds[0], ['hold', '村長', talkDuration('村長「こんにちは」')], '話し始めで、セリフが出ている間だけ、立ち止まらせる');
    assert.ok(holds[0][2] > 0.5 && holds[0][2] < 4, `秒数: ${holds[0][2]}`);
    assert.equal(holds.filter((h) => h[0] === 'hold').length, 2, '同じセリフの間は、立ち止まらせ直さない（話し始めと、セリフが変わったときの 2 回）');
    const rel = holds.findIndex((h) => h[0] === 'release'); assert.ok(rel > 0 && holds[rel][1] === '村長', '離れたら、動ける');
    assert.equal(talkDuration(''), 0);
    g.sound = undefined; assert.doesNotThrow(() => g.nearbyNpcSpeech());
});

test('会話表示: 文字は、話し声の音と同じ時刻表で、1 文字ずつ出る（句読点で間が空く）。時刻が来た文字は、すべて出る', async () => {
    const { talkTimeline, talkRevealCount } = await import('../public/js/audio/audioTalk.js');
    const tl = talkTimeline('村長「ああ、いい。」');
    assert.deepEqual(tl.map((x) => x.ch).join(''), '村長「ああ、いい。」', '文字は、すべて時刻表にある');
    assert.equal(talkRevealCount(tl, 0) >= 1, true, '最初の文字は、すぐ出る');
    assert.ok(talkRevealCount(tl, 0.01) < tl.length, '全部は、まだ出ない');
    assert.equal(talkRevealCount(tl, 100), tl.length, '時間が経てば、全部出る');
    const idx = (c, from = 0) => tl.findIndex((x, i) => i >= from && x.ch === c);
    const after = tl[idx('、') + 1].t - tl[idx('、')].t, plain = tl[idx('あ') + 1].t - tl[idx('あ')].t;
    assert.ok(after > plain + 0.05, '「、」のあとは、間が空く');
    // 音と文字が合う: 音を鳴らす文字の時刻は、時刻表と同じ
    const s = Object.create(talkSounds); s.ctx = fakeCtx(); s.playTalk('村長「ああ、いい。」', 'x');
    assert.equal(s.ctx.log.osc.length, tl.filter((x) => x.voiced).length, '音の数 = 音を鳴らす文字の数');
    const times = s.ctx.log.osc.map((o) => +(o.t - s.ctx.log.osc[0].t).toFixed(3)), want = tl.filter((x) => x.voiced).map((x) => +(x.t - tl.find((y) => y.voiced).t).toFixed(3));
    assert.deepEqual(times, want, '音の時刻 = 文字の時刻');
});

test('会話表示: 村人のセリフは 1 文字ずつ出る。看板は一度に出る。話し始めで作り直し、離れると隠す。店主の案内は、出し終わってから', async () => {
    const dir = copyGameModules('type-');
    const { hudMethods } = await import(path.join(dir, 'game/hud.js'));
    let now = 0; const realNow = performance.now; performance.now = () => now;
    const mkEl = () => ({ style: {}, children: [], _t: '', set innerText(v) { this._t = v; this.children = []; }, get innerText() { return this._t + this.children.map((c) => c.innerText).join(''); }, appendChild(c) { this.children.push(c); } });
    const banner = mkEl();
    globalThis.document = { getElementById: () => banner, createElement: () => mkEl() };
    try {
        const g = Object.create(hudMethods);
        g.updateSignpostBanner('立て札の文', '📜', false); assert.equal(banner.innerText, '📜 立て札の文'); assert.equal(banner.style.display, 'block');
        const visible = () => banner._t;
        now = 1000; g.updateSignpostBanner('村長「こんにちは」\n【Eキー】取引メニューを表示', '💬', true);
        assert.ok(visible().startsWith('💬 村'), '話し始め: 最初の文字から'); assert.ok(visible().length < '💬 村長「こんにちは」'.length, 'まだ全部は出ない');
        const part = visible(); now += 150; g.updateSignpostBanner('村長「こんにちは」\n【Eキー】取引メニューを表示', '💬', true); assert.ok(visible().length > part.length, '時間が経つと、増える');
        assert.ok(!banner.innerText.includes('【Eキー】') || banner.children.length >= 1, '案内は、隠れた場所として、確保される');
        assert.ok(!visible().includes('【Eキー】'), '案内は、まだ出ない');
        now += 10000; g.updateSignpostBanner('村長「こんにちは」\n【Eキー】取引メニューを表示', '💬', true);
        assert.equal(visible(), '💬 村長「こんにちは」', '出し終わった'); assert.ok(banner.innerText.includes('【Eキー】取引メニューを表示'), '出し終わったら、案内が出る');
        g.updateSignpostBanner(null); assert.equal(banner.style.display, 'none');
        now += 5; g.updateSignpostBanner('商人「やあ」', '💬', true); assert.ok(visible().length < '💬 商人「やあ」'.length, '近づき直すと、また 1 文字目から');
    } finally { performance.now = realNow; delete globalThis.document; }
});

test('会話ダイアログの文字送り: 1 文字ずつ出し、出し終わるまで選択肢を隠す。飛ばすと全部出る。止めると音も止まる', async () => {
    const { TalkTyper } = await import(path.join(copyGameModules('typer-'), 'talkType.js'));
    const calls = [], sound = { playTalk: (t, w) => calls.push(['play', t, w]), stopTalk: () => calls.push(['stop']) };
    const el = () => ({ textContent: '', style: {} });
    const ty = new TalkTyper(() => sound, { auto: false });
    const text = el(), ch = el();
    ty.start(text, ch, 'いらっしゃいませ。ご用件は？', '冒険者ギルド', 1000);
    assert.deepEqual(calls, [['play', 'いらっしゃいませ。ご用件は？', '冒険者ギルド']], '始まりで、話し声の音を鳴らす');
    assert.equal(ty.typing, true); assert.equal(ch.style.visibility, 'hidden', '選択肢は、隠す'); assert.equal(text.textContent, 'い', '最初の 1 文字');
    ty.tick(1000 + 300); assert.ok(text.textContent.length > 1 && text.textContent.length < 14, '時間が経つと、増える');
    const mid = text.textContent; ty.tick(1000 + 310); assert.ok(text.textContent.startsWith(mid), '前の文字は、消えない');
    assert.equal(ty.finish(), true, '文字送り中は、飛ばせる'); assert.equal(text.textContent, 'いらっしゃいませ。ご用件は？'); assert.equal(ch.style.visibility, 'visible', '選択肢が出る');
    assert.deepEqual(calls.at(-1), ['stop'], '飛ばしたら、音も止まる'); assert.equal(ty.typing, false); assert.equal(ty.finish(), false, '文字送りが終わったあとは、飛ばす動きはない（選択肢の操作に任せる）');
    // 自然に出し終わる: 十分な時間が経てば、全部出て、選択肢が出る
    const t2 = el(), c2 = el(); calls.length = 0;
    ty.start(t2, c2, 'やあ', '商人', 5000); ty.tick(5000 + 10000);
    assert.equal(t2.textContent, 'やあ'); assert.equal(c2.style.visibility, 'visible'); assert.equal(ty.typing, false);
    // 途中で止める（ダイアログを閉じた）: 音を止める。選択肢の指定がなくても動く
    const t3 = el(); calls.length = 0; ty.start(t3, null, 'こんにちは、旅の人', '村長', 0); ty.stop();
    assert.deepEqual(calls.at(-1), ['stop']); assert.equal(ty.typing, false);
    assert.doesNotThrow(() => new TalkTyper(() => null, { auto: false }).start(el(), el(), '音なし', 'x', 0));
});

test('会話ダイアログの組み込み: playUi.js の talk が文字送りを使い、Enter・Space・クリックで飛ばせ、閉じると止まる', () => {
    const ui = fs.readFileSync(path.join(process.cwd(), 'public/js/playUi.js'), 'utf-8');
    assert.match(ui, /import \{ TalkTyper \} from '\/js\/talkType\.js'/);
    assert.match(ui, /typer\.start\(E\.talk\.querySelector\('\.line'\)/);
    assert.match(ui, /S\.closeTalk = \(\) => \{ typer\.stop\(\);/);
    assert.match(ui, /e\.key === 'Enter' \|\| e\.key === ' '\) && S\.talkSkip\?\.\(\)/);
    assert.match(ui, /on\(E\.talk, 'click', e => \{ if \(!e\.target\.closest\('\[data-ch\]'\)\) typer\.finish\(\)/);
});
