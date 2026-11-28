// 効果音の出口（戦闘・魔法・罠・魔法効果の音が、ここへつながる）。SoundFX のメソッド（public/js/audio.js が組み込む）。
// 乾いた音のまま鳴らさず、短い残響（ホールの響き）をわずかに混ぜて、音に奥行きを出す。pan を指定すると、左右に振れる（足音を、左右交互に）。
//   sfxOut(pan)  : 音の出力先（接続先）を返す。pan は -1（左）〜 1（右）。音が使えなければ null。残響が使えない環境（古いブラウザ・テスト）では、そのまま ctx.destination
//   各音の部品は、`gain.connect(this.sfxOut?.() ?? this.ctx.destination)` と書く（sfxOut がなくても動く）

const SEND = 0.16;      // 残響に送る量（乾いた音に対する割合）
const TAIL_SEC = 1.1;   // 残響の長さ（秒）

export const fxSounds = {
    sfxOut(pan = 0) {
        const c = this.ctx;
        if (!c) return null;
        if (!c.createConvolver) return c.destination;
        if (!this._sfx || this._sfx.ctx !== c) {
            const n = Math.floor(c.sampleRate * TAIL_SEC), buf = c.createBuffer(2, n, c.sampleRate);
            for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
            const bus = c.createGain(), conv = c.createConvolver(), send = c.createGain();
            conv.buffer = buf; send.gain.value = SEND;
            bus.connect(c.destination); bus.connect(send); send.connect(conv); conv.connect(c.destination);
            this._sfx = { ctx: c, bus };
        }
        if (!pan || !c.createStereoPanner) return this._sfx.bus;
        const p = c.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        p.connect(this._sfx.bus);
        return p;
    }
};
