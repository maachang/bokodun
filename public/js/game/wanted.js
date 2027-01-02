// 国ごとの手配と、守衛を倒した称号。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）
//   守衛（js/game/theft.js）から逃げ切る・倒すと、その国で手配される。手配中に、その国の街・建物へ入ると、守衛が来る。
//   捕まる・冒険者ギルドで罰金を払う・3 日たつと、消える。this.wanted = { 国: 手配された時刻（ゲーム内の分） }（保存する: world.wanted）
//   仕様: docs/enemy-spec.md「守衛」（数値は仮。combat.json の theft.wanted）
import { MIN_PER_DAY } from '/js/game/clock.js';

const SLAYER = 'guard_slayer', SLAYER_TITLE = '守衛を倒したプレイヤー';   // 称号の印は、依頼の events（保存する）

export const wantedMethods = {
    wantedDef() { return this.rules?.combat?.theft?.wanted ?? null; },

    // このマップの国（a〜k）。外のマップ・ダンジョンなどは null。ID の _a_ などの 1 文字か、表（文字のない城・神殿など）で決める
    countryOf(map = this.currentMapId) {
        const D = this.wantedDef();
        if (!D || !map || map.startsWith('w_')) return null;
        const c = map.match(/_([a-k])(?=_|$)/)?.[1];
        return D.maps[map] ?? c ?? null;
    },
    countryName(c) { return this.wantedDef().names[c] ?? c; },

    // いま手配されている国の一覧。日がたったものは、消す
    wantedList() {
        const D = this.wantedDef();
        if (!D || !this.wanted) return [];
        const now = this.gameMinutes();
        for (const [c, t] of Object.entries(this.wanted)) if (now >= t + D.days * MIN_PER_DAY) delete this.wanted[c];
        return Object.entries(this.wanted).map(([country, t]) => ({ country, name: this.countryName(country), days: Math.ceil((t + D.days * MIN_PER_DAY - now) / MIN_PER_DAY) }));
    },
    isWanted(c) { return !!c && this.wantedList().some((w) => w.country === c); },
    wantedText() { return this.wantedList().map((w) => `${w.name}（あと ${w.days} 日）`).join('・'); },

    setWanted(c) { if (c) (this.wanted ??= {})[c] = Math.floor(this.gameMinutes()); },
    clearWanted(c) { if (this.wanted) delete this.wanted[c]; },

    // 保存データから戻す（国の記号と、時刻の形が合うものだけ）
    restoreWanted(saved) {
        const names = this.wantedDef()?.names ?? {};
        this.wanted = Object.fromEntries(Object.entries(saved && typeof saved === 'object' ? saved : {}).filter(([c, t]) => names[c] && Number.isInteger(t) && t >= 0));
        this.guardQuiet = null;
    },

    // マップに入ったとき（theft.js の updateTheft から）: 手配中の国なら、守衛が追い始める。守衛を倒したあとは、その国を出るまで来ない
    wantedEnter(map) {
        const c = this.countryOf(map);
        if (this.guardQuiet && this.guardQuiet !== c) this.guardQuiet = null;
        if (this.guardChase || this.guardQuiet || !this.isWanted(c)) return;
        this.guardChase = { from: map, country: c, wait: this.wantedDef().delay, guard: null };
        this.addPopup(`${this.countryName(c)}で、手配されている！ 守衛が来るぞ`, '#f87171', undefined, undefined, undefined, 3000);
    },

    // 守衛を倒した: 称号（1 回だけ）と、その国の手配
    guardBeaten(C) {
        this.guardQuiet = C.country; this.setWanted(C.country);
        const st = this.questState(), first = !this.isGuardSlayer();
        if (first) st.events = [...(st.events ?? []), SLAYER];
        this.addPopup(first ? `「${SLAYER_TITLE}」の称号を得た！` : '守衛を倒した！ 今のうちに逃げよう', first ? '#fbbf24' : '#4ade80', undefined, undefined, undefined, 4000);
    },
    isGuardSlayer() { return (this.questState().events ?? []).includes(SLAYER); },
    // 持っている称号（名前の枠と、ステータスの画面に出す）
    titles() { return [...(this.isHero?.() ? ['英雄'] : []), ...(this.isGuardSlayer() ? [SLAYER_TITLE] : [])]; },

    // 捕まったときの行き先（牢・建物の前）。盗んだ建物か、手配で捕まったときは、その国の最初の建物
    caughtPlace(C) { const O = this.theftDef().owned; return O[C.from] ?? Object.entries(O).find(([m]) => this.countryOf(m) === C.country)?.[1]; },

    // 冒険者ギルドの受付: 手配を、罰金で消す（どの国のギルドでも払える）
    wantedChoices(m) {
        return this.wantedList().map((w) => {
            const { want } = this.theftFine();
            return { label: `罰金を払う（${w.name}の手配・${want}G）`, act: () => {
                const p = this.player;
                if ((p.gold ?? 0) < want) { m.note = `お金が足りません。罰金は ${want}G です。`; return; }
                p.gold -= want; this.clearWanted(w.country); m.index = 0;
                m.note = `${w.name}の手配を、取り消しました。（罰金 ${want}G）`;
            } };
        });
    }
};
