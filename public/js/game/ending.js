// エンディング（最終ダンジョンの制覇）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー決定 2026-12-02: 最終試練を制覇するとエンディング（英雄になる）。そのあとも、ゲームは続く。文章・見せ方は草案・仮（public/data/ending.json）。
//   印は this.quest.events（保存する）: clear_<最下層のマップ ID> ＝ 制覇した・ending ＝ エンディングを最後まで見た（英雄）。
//   見終わったら、同じ場所で続きを遊べる（宝箱を開けられるように、街へは送らない）。
export const endingMethods = {
    async loadEndingDef() { return (this.endingDef ??= await (await fetch('/data/ending.json')).json()); },
    isHero() { return (this.questState().events ?? []).includes('ending'); },

    // 制覇したのに、まだ見ていなければ、少し待ってから流す（倒した直後に力尽きた・途中でやめたときも、次に遊べるときに流れる）
    updateEnding(dt) {
        const D = this.deepDefs?.final, ev = this.quest?.events;
        if (!D || !ev?.includes(`clear_${D.fixed[D.floors].map}`) || ev.includes('ending') || this.endingLoading || !this.ui?.ending || this.player.dying || !(this.player.hp > 0)) { this.endingWait = 0; return; }
        this.endingWait = (this.endingWait ?? 0) + dt;
        if (this.endingWait >= (this.endingDef?.wait ?? 5)) this.showEnding();
    },

    // 流す（ギルドの受付から、もう一度見るときも）
    async showEnding() {
        if (this.endingLoading) return;
        this.endingLoading = true;
        try {
            const def = await this.loadEndingDef();
            const v = { name: this.characterName || '冒険者', level: this.player.level ?? 1, days: Math.floor((this.gameMinutes?.() ?? 0) / 1440) + 1, seals: this.conquestView().have };
            const fill = (s) => s.replace(/\{(\w+)\}/g, (all, k) => v[k] ?? all);
            const pages = def.pages.map((p) => ({ ...p, lines: (p.lines ?? []).map(fill), big: p.big && fill(p.big), stats: p.stats?.map((r) => r.map(fill)) }));
            this.keys = Object.fromEntries(Object.keys(this.keys ?? {}).map((k) => [k, false]));   // 押したままのキーで、終わったあとに歩き出さない
            this.bgmCurrent = def.track; this.sound?.playBgm?.(def.track);   // 終わると、updateBgm が、その場所の曲へ戻す
            this.ui.ending(pages, () => this.endingDone());
        } catch (e) { console.warn('エンディングを読めません:', e?.message); this.endingWait = -30; }
        this.endingLoading = false;
    },

    endingDone() {
        if (this.isHero()) return;
        const st = this.questState();
        st.events = [...(st.events ?? []), 'ending'];
        this.addPopup?.('「英雄」の称号を得た！　ギルドで、セーブを忘れずに', '#fbbf24');
    }
};
