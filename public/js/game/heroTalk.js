// エンディングのあとの、街の人の反応。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   英雄（isHero。js/game/ending.js）になると、近づいたときのセリフに、英雄用のセリフが混ざる（public/data/heroTalk.json。文章・割合は草案・仮）。
//   依頼の相手・魔女のイベントなどの決まったセリフ（forcedBrief・storyBrief）は、これより優先する（js/game/interact.js の nearbyNpcSpeech）。
export const heroTalkMethods = {
    // 表を読む（英雄になってから 1 回だけ。読めなければ、ふだんのセリフのまま）
    async loadHeroTalk() {
        if (this.heroTalkLoading) return;
        this.heroTalkLoading = true;
        try {
            const res = await fetch('/data/heroTalk.json');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            this.heroTalkDef = await res.json();
        } catch (e) { console.warn('英雄のセリフを読めません:', e?.message); }
    },

    heroFill(text) { return text.replace(/\{name\}/g, () => this.characterName || '冒険者'); },

    // この人の英雄用のセリフ（{ lines, rate }）。英雄でない・反応しない人・まだ読めていないときは null
    heroTalk(npc) {
        if (!this.isHero()) return null;
        const def = this.heroTalkDef;
        if (!def) { this.loadHeroTalk(); return null; }
        const cache = (this.heroTalkCache ??= new Map()), key = `${npc.type}|${this.characterName}`;   // 毎フレーム、全員分を呼ぶので、覚えておく
        if (!cache.has(key)) {
            const lines = def.groups.find((g) => g.npcs.includes(npc.type))?.lines;
            cache.set(key, lines ? { lines: lines.map((l) => this.heroFill(l)), rate: def.rate } : null);
        }
        return cache.get(key);
    },

    // ギルドの受付の見出し（key: guild・merchantGuild）。英雄でなければ null
    heroGreet(key) {
        const text = this.isHero() && this.heroTalkDef?.[key];
        return text ? this.heroFill(text) : null;
    }
};
