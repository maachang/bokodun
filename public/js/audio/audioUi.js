// 場面の効果音（メニュー・買い物・宿・扉・階段・乗船・死亡・キャラクター作成）。SoundFX のメソッド（public/js/audio.js が組み込む）。音声ファイルなし。Web Audio のコード（草案・仮。音の高さ・長さ・大きさ）。
// three.js を読まない MiniSound も用意した（キャラクター作成ページ create.html は、ゲーム本体を読まないため、これだけで鳴らす）。
//   playUiSelect / playUiCancel / playUiMove / playMenuOpen / playMenuClose : メニューの決定・戻る・カーソル・開く・閉じる
//   playCoin / playSell     : 買う（硬貨が重なる）・売る（硬貨を受け取る）
//   playInnJingle           : 宿に泊まる（やさしい上がり調子の短い曲）
//   playDoorClose           : 扉が閉まる（鈍い音と、かんぬきの小さな音）
//   playStairs(dir)         : 階段を上る（up）・下りる（down）の足音の連なり
//   playShipBoard           : 乗船（汽笛と出港の鐘）
//   playPlayerDeath         : プレイヤーの死亡（下がっていく音と、重い音）
//   playCharCreated         : 新しい冒険者の誕生（明るい上がり調子と、きらめき）
//   playStatStop            : キャラクター作成で、計測値を止める「ピッ」

const MIDI = (m) => 440 * Math.pow(2, (m - 69) / 12);

export const uiSounds = {
    // 小さな部品: 1 音（type・開始の高さ f0 → 終わりの高さ f1・始まりの時刻 at[秒後]・長さ dur・大きさ gain・attack）
    _uiTone({ type = 'sine', f0, f1 = f0, at = 0, dur = 0.15, gain = 0.1, attack = 0.005, lp = 0 }) {
        if (!this.ctx) return;
        const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
        o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(attack, dur * 0.4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); f.connect(g); } else o.connect(g);
        g.connect(c.destination); o.start(t); o.stop(t + dur + 0.03);
    },

    // 小さな部品: ノイズの 1 つぶ
    _uiNoise({ filter = 'bandpass', freq = 1000, q = 1, at = 0, dur = 0.05, gain = 0.08 }) {
        if (!this.ctx) return;
        const c = this.ctx, t = c.currentTime + at, n = Math.max(1, Math.floor(c.sampleRate * dur));
        const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = b; f.type = filter; f.frequency.value = freq; f.Q.value = q;
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
    },

    // ---- メニュー
    playUiSelect() { this._uiTone({ type: 'triangle', f0: 880, dur: 0.06, gain: 0.07 }); this._uiTone({ type: 'triangle', f0: 1320, at: 0.05, dur: 0.09, gain: 0.07 }); },
    playUiCancel() { this._uiTone({ type: 'triangle', f0: 660, f1: 440, dur: 0.1, gain: 0.07 }); },
    playUiMove() { this._uiTone({ type: 'square', f0: 1200, dur: 0.025, gain: 0.025 }); },
    playMenuOpen() { this._uiTone({ type: 'triangle', f0: 523, dur: 0.07, gain: 0.07 }); this._uiTone({ type: 'triangle', f0: 784, at: 0.06, dur: 0.1, gain: 0.07 }); },
    playMenuClose() { this._uiTone({ type: 'triangle', f0: 784, dur: 0.06, gain: 0.06 }); this._uiTone({ type: 'triangle', f0: 523, at: 0.05, dur: 0.1, gain: 0.06 }); },

    // ---- 買い物
    playCoin() {   // 硬貨が、3 枚ほど重なって、触れ合う
        for (let i = 0; i < 3; i++) { const f = 2600 + i * 380 + Math.random() * 200; this._uiTone({ f0: f, at: i * 0.055, dur: 0.16, gain: 0.07 }); this._uiTone({ f0: f * 1.34, at: i * 0.055, dur: 0.1, gain: 0.04 }); }
    },
    playSell() {   // 硬貨を受け取る: 1 枚、少し低く、そのあと軽く 1 枚
        this._uiTone({ f0: 2300, dur: 0.18, gain: 0.07 }); this._uiTone({ f0: 3100, at: 0.09, dur: 0.14, gain: 0.06 });
    },

    // ---- 宿
    playInnJingle() {   // やさしい上がり調子（C → E → G → C → E）。鐘のような音
        [60, 64, 67, 72, 76].forEach((m, i) => { this._uiTone({ type: 'sine', f0: MIDI(m), at: i * 0.2, dur: i === 4 ? 1.6 : 0.6, gain: 0.09 }); this._uiTone({ type: 'sine', f0: MIDI(m) * 2.76, at: i * 0.2, dur: 0.3, gain: 0.02 }); });
    },

    // ---- 扉・階段
    playDoorClose() {
        this._uiTone({ type: 'sine', f0: 110, f1: 50, dur: 0.16, gain: 0.2 });
        this._uiNoise({ filter: 'lowpass', freq: 500, dur: 0.1, gain: 0.1 });
        this._uiNoise({ filter: 'highpass', freq: 2200, at: 0.12, dur: 0.03, gain: 0.05 });   // かんぬきの小さな音
    },
    playStairs(dir = 'up') {   // 足音が 5 つ、少しずつ、高く（上り）・低く（下り）なる
        for (let i = 0; i < 5; i++) {
            const k = dir === 'down' ? 4 - i : i;
            this._uiNoise({ filter: 'bandpass', freq: 900 + k * 120, q: 1.5, at: i * 0.11, dur: 0.07, gain: 0.09 });
            this._uiTone({ type: 'triangle', f0: 200 + k * 20, dur: 0.06, at: i * 0.11, gain: 0.05 });
        }
    },

    // ---- 乗船
    playShipBoard() {   // 低い汽笛（長く）と、出港の鐘
        this._uiTone({ type: 'sawtooth', f0: 110, f1: 104, dur: 1.4, gain: 0.07, attack: 0.15, lp: 600 });
        this._uiTone({ type: 'sawtooth', f0: 165, f1: 156, dur: 1.4, gain: 0.05, attack: 0.15, lp: 700 });
        for (let i = 0; i < 3; i++) for (const [m, lv, d] of [[1, 1, 0.9], [2.76, 0.4, 0.5]]) this._uiTone({ f0: 880 * m, at: 1.5 + i * 0.35, dur: d, gain: 0.07 * lv });
    },

    // ---- 馬車に乗る
    playCarriage() {   // 鈴が 1 回、ひづめの音（4 拍子）が、だんだん遠ざかる
        for (const [m, lv] of [[1, 1], [2.4, 0.4]]) this._uiTone({ f0: 1400 * m, dur: 0.5, gain: 0.05 * lv });
        for (let i = 0; i < 14; i++) {
            const at = 0.35 + Math.floor(i / 2) * 0.34 + (i % 2) * 0.13, fade = 1 - i / 18;
            this._uiNoise({ filter: 'bandpass', freq: i % 2 ? 900 : 700, q: 3, at, dur: 0.05, gain: 0.14 * fade });
            this._uiTone({ type: 'triangle', f0: i % 2 ? 300 : 240, f1: 150, at, dur: 0.06, gain: 0.08 * fade });
        }
    },

    // ---- 死亡
    playPlayerDeath() {   // 下がっていく 4 音（短調）と、重い打音、長い余韻
        [67, 63, 60, 55].forEach((m, i) => this._uiTone({ type: 'triangle', f0: MIDI(m), f1: MIDI(m) * 0.97, at: i * 0.32, dur: i === 3 ? 1.8 : 0.5, gain: 0.12, attack: 0.02 }));
        this._uiTone({ type: 'sine', f0: 110, f1: 38, at: 1.2, dur: 0.7, gain: 0.25 });
        this._uiNoise({ filter: 'lowpass', freq: 300, at: 1.2, dur: 0.4, gain: 0.12 });
    },

    // ---- キャラクター作成
    playCharCreated() {   // 明るい上がり調子（C・E・G・C・E・G・C）と、きらめき
        [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => { this._uiTone({ type: 'triangle', f0: MIDI(m), at: i * 0.09, dur: i === 6 ? 0.9 : 0.25, gain: 0.1 }); });
        for (let i = 0; i < 6; i++) this._uiTone({ f0: 3000 + i * 500, at: 0.5 + i * 0.07, dur: 0.18, gain: 0.04 });
    },
    playStatStop() { this._uiTone({ type: 'square', f0: 988, dur: 0.05, gain: 0.05 }); this._uiTone({ type: 'square', f0: 1319, at: 0.05, dur: 0.07, gain: 0.05 }); }
};

// ゲーム本体を読まないページ（キャラクター作成など）用の、最小の音の入れ物。init() は、ユーザーの操作（クリック）の中で呼ぶ
export class MiniSound {
    constructor() { this.ctx = null; }
    init() {
        if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) this.ctx = new AC(); }
        if (this.ctx?.state === 'suspended') this.ctx.resume?.();
    }
}
Object.assign(MiniSound.prototype, uiSounds);
