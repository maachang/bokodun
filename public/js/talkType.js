// 会話ダイアログの文字送り（1 文字ずつ表示＋話し声の音）。画面の要素と音を受け取って動かす小さな部品（playUi.js の talk が使う）。
// 文字の出る時刻は、話し声の音と同じ時刻表（audioTalk.js の talkTimeline）。出し終わるまで、選択肢（choicesEl）は隠す。
//   start(textEl, choicesEl, text, who) : 文字送りを始める（前のものは止める）。音（sound.playTalk）も鳴らす
//   finish()                            : 一気に全部出す（Enter・Space・クリックで飛ばす）。文字送り中だったときだけ true
//   stop()                              : 止める（ダイアログを閉じたとき。出ていない文字は、そのまま）
//   tick(now)                           : 文字を進める（now はミリ秒。タイマーが呼ぶ。テストでは、直接呼ぶ）
import { talkTimeline, talkRevealCount } from '/js/audio/audioTalk.js';

export class TalkTyper {
    // getSound: 音（playTalk・stopTalk を持つ）を返す関数。auto: false なら、タイマーを使わない（テスト用）
    constructor(getSound = () => null, { auto = true } = {}) {
        this.getSound = getSound; this.auto = auto; this.cur = null; this.timer = null;
    }

    get typing() { return this.cur !== null; }

    start(textEl, choicesEl, text, who = '', now = performance.now()) {
        this.stop();
        const chars = [...String(text ?? '')];
        textEl.textContent = '';
        if (choicesEl) choicesEl.style.visibility = 'hidden';
        this.cur = { textEl, choicesEl, chars, tl: talkTimeline(text), t0: now, shown: -1 };
        this.getSound()?.playTalk?.(text, who);
        this.tick(now);
        if (this.cur && this.auto) this.timer = setInterval(() => this.tick(performance.now()), 30);
    }

    tick(now) {
        const c = this.cur;
        if (!c) return;
        const n = talkRevealCount(c.tl, (now - c.t0) / 1000);
        if (n !== c.shown) { c.shown = n; c.textEl.textContent = c.chars.slice(0, n).join(''); }
        if (n >= c.chars.length) this.end(false);
    }

    finish() {
        if (!this.cur) return false;
        this.end(true);
        return true;
    }

    stop() {
        if (this.cur) this.getSound()?.stopTalk?.();
        this.cur = null;
        clearInterval(this.timer); this.timer = null;
    }

    // 出し終わった（または飛ばした）: 全部の文字と、選択肢を出し、音を止める
    end(skipped) {
        const c = this.cur;
        this.cur = null;
        clearInterval(this.timer); this.timer = null;
        c.textEl.textContent = c.chars.join('');
        if (c.choicesEl) c.choicesEl.style.visibility = 'visible';
        if (skipped) this.getSound()?.stopTalk?.();
    }
}
