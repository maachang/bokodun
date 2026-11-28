// 話し声の効果音（街の人・店主などが話しているとき）。SoundFX のメソッド（public/js/audio.js が組み込む）。音声ファイルなし。
// 「ゼルダの伝説 リンクの冒険」の会話のように、文字が出るあいだ、1 文字ごとに、短い電子音（ピッ）を、一定の間隔で鳴らす。
// 音の高さは、文字ごとに少しずつ変わる（同じ音が続かない）。人ごとに基準の高さが違い（名前から決める）、誰が話しているかで声が違う。
// 句読点や空白の所では、少し間が空く。話し終わる（または別の人が話し始める）と、残りの音は止める。（草案・仮。間隔・音の高さ・音量）
//   talkTimeline(text) / talkRevealCount(timeline, elapsed) : 文字ごとの時刻表と、何文字目まで出すか（会話表示 hud.js が、文字を 1 文字ずつ出すときにも使う。音と文字が、合う）
//   playTalk(text, who)  : text の文字数ぶんの音を鳴らし始める（前の話し声は止める）。who は、名前（声の高さを決める）
//   stopTalk()           : 話し声を止める

const CHAR_SEC = 0.075;     // 1 文字の間隔（秒）
const PAUSE_SEC = 0.16;     // 句読点（、。！？…）で、追加で空ける間（秒）
const MAX_SEC = 4.0;        // 長いセリフでも、これ以上は鳴らさない
const BASES = [262, 294, 330, 349, 392, 440];   // 人ごとの基準の高さ（Hz）
const STEPS = [0, 2, 4, 7, 9, 12];              // 基準からの音の選び方（半音。ペンタトニック）

// 文字ごとの時刻表（音と、文字の表示で、同じ時刻を使う）。各文字が、話し始めから何秒後に出るか。voiced: その文字で、音（ピッ）を鳴らすか
//   空白は、時間を使わない。「、。！？…」は、その文字のあとに、少し間が空く。かぎ括弧は、時間を使わない。長いセリフでも、音は MAX_SEC 秒までで、文字は、最後まで同じ速さで出る
export function talkTimeline(text) {
    const out = [];
    let t = 0;
    for (const ch of String(text ?? '')) {
        const voiced = !/[\s、。！？!?…「」]/.test(ch);
        out.push({ ch, t, voiced: voiced && t <= MAX_SEC });
        if (voiced) t += CHAR_SEC;
        else if (/[、。！？!?…]/.test(ch)) t += PAUSE_SEC;
    }
    return out;
}

// セリフを出し終わるまでの秒数（最後の文字が出る時刻＋1 文字ぶん）。話している間、村人を立ち止まらせるのに使う
export function talkDuration(text) {
    const tl = talkTimeline(text);
    return tl.length ? tl[tl.length - 1].t + CHAR_SEC : 0;
}

// 話し始めて elapsed 秒のとき、何文字目まで表示するか（文字数）。時刻が来た文字は、すべて表示する
export function talkRevealCount(timeline, elapsed) {
    let n = 0;
    while (n < timeline.length && timeline[n].t <= elapsed) n++;
    return n;
}

export const talkSounds = {
    // 名前から、基準の高さを決める（同じ人は、いつも同じ声）
    talkBaseFreq(who = '') {
        let h = 0;
        for (const ch of String(who)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
        return BASES[h % BASES.length];
    },

    playTalk(text, who = '') {
        this.stopTalk();
        if (!this.ctx || !text) return;
        const c = this.ctx, base = this.talkBaseFreq(who), blips = [], t0 = c.currentTime + 0.03;
        let last = -1;
        for (const { t, voiced } of talkTimeline(text)) {
            if (!voiced) continue;
            let k; do { k = Math.floor(Math.random() * STEPS.length); } while (k === last);   // 同じ音が続かない
            last = k;
            const at = t0 + t, o = c.createOscillator(), g = c.createGain();
            o.type = 'square'; o.frequency.setValueAtTime(base * Math.pow(2, STEPS[k] / 12), at);
            g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.045, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.055);
            o.connect(g); g.connect(c.destination);
            o.start(at); o.stop(at + 0.06);
            blips.push(o);
        }
        this._talk = blips;
    },

    stopTalk() {
        for (const o of this._talk ?? []) { try { o.stop(); } catch { /* すでに止まっている・まだ始まっていない音 */ } }
        this._talk = null;
    }
};
