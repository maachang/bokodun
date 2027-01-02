// 冒険者ギルド（セーブ）と、死亡・復活。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ギルドの受付（Eキー）に『セーブする』がある（ユーザー指示 2026-11-30）。セーブしたギルドのマップ ID を、保存データの guild.lastId に残す（this.guildLastId）。
//   死んだときは、墓の画面（js/playUi.js の die）→ 最後にセーブしたギルドで復活（HP・MP・スタミナを全回復。経験値・所持金・持ち物・開けた宝箱は、そのまま。自動保存はしない）。
//   一度もギルドでセーブしていないときは、最初の街（グリーン王国）の冒険者ギルド（ユーザー決定 2026-11-30。冒険者の作成の時点で、保存されているため）。

export const START_GUILD_ID = 'guild_adv_d';   // グリーン王国の冒険者ギルド（共通の guild_adv は、出口がサンプルの街 city のため使わない。ユーザー決定 2026-12-05）

export const guildMethods = {
    // ギルドの受付のメニュー（shops.json の guild: true）。m: this.shopMenu
    guildChoices(m) {
        if (['store', 'storeQty', 'take', 'takeQty'].includes(m.screen)) return this.guildStorageChoices(m);   // 預かり（js/game/guildStorage.js）
        if (m.screen === 'sell' || m.screen === 'sellQty') return this.sellChoices(m, this.shops?.[m.shopId]);   // 素材を売る（js/game/sell.js）
        if (m.screen === 'direct') return this.directChoices(m);   // 名指しの依頼が来た（js/game/directQuest.js）
        this.questCheckExpire?.();   // キャンセル期限を過ぎた依頼は、ここでも取り消す
        return [
            ...(this.wantedChoices?.(m) ?? []),   // 手配の罰金（js/game/wanted.js）
            { label: 'セーブする', act: async () => {
                if (m.busy) return;
                m.busy = true; m.note = 'セーブしています…'; this.renderShopMenu?.();
                const r = await this.saveAtGuild();
                m.busy = false; m.note = r.ok ? 'セーブしました。（死んだときは、このギルドで目を覚まします）' : `セーブできませんでした。（${r.message}）`;
                this.renderShopMenu?.();
            } },
            { label: this.questState().current ? '依頼の達成を報告する' : '依頼の達成を報告する（受けている依頼はありません）', act: () => { m.note = this.reportQuest().message; } },
            { label: this.rankMenuLabel(), act: () => { const v = this.advRankView(); m.note = v?.ok ? this.promoteAdv().message : this.rankNote(); } },
            ...(this.questState().current && !this.isForcedQuest?.(this.questState().current.id) ? [{ label: '依頼をキャンセルする', act: () => { m.note = this.cancelQuest().message; } }] : []),
            { label: '制覇の印を確認する', act: () => { m.note = this.conquestNote(); } },
            ...(this.isHero?.() ? [{ label: '英雄の物語を、もう一度見る', act: () => { this.closeShopMenu(); this.showEnding(); } }] : []),
            { label: '預ける', act: () => { m.screen = 'store'; m.index = 0; m.note = ''; } },
            { label: '引き出す', act: () => { m.screen = 'take'; m.index = 0; m.note = ''; } },
            { label: '素材を売る', act: () => { m.screen = 'sell'; m.index = 0; m.note = ''; } },
            { label: 'やめる', act: () => this.closeShopMenu() }
        ];
    },

    // 商人ギルドの受付のメニュー（shops.json の merchantGuild: true）。ランク・依頼の報告・キャンセル
    merchantGuildChoices(m) {
        if (m.screen === 'sell' || m.screen === 'sellQty') return this.sellChoices(m, this.shops?.[m.shopId]);
        this.questCheckExpire?.();
        return [
            { label: this.questState().current ? '依頼の達成を報告する' : '依頼の達成を報告する（受けている依頼はありません）', act: () => { m.note = this.reportQuest().message; } },
            { label: this.rankMenuLabel('merchant'), act: () => { const v = this.guildRankView('merchant'); m.note = v?.ok ? this.promoteGuild('merchant').message : this.rankNote('merchant'); } },
            ...(this.questState().current && !this.isForcedQuest?.(this.questState().current.id) ? [{ label: '依頼をキャンセルする', act: () => { m.note = this.cancelQuest().message; } }] : []),
            { label: '素材を売る', act: () => { m.screen = 'sell'; m.index = 0; m.note = ''; } },
            { label: 'やめる', act: () => this.closeShopMenu() }
        ];
    },

    // ここ（今いるギルド）でセーブする。失敗したら、最後にセーブしたギルドは、前のまま
    async saveAtGuild() {
        const prev = this.guildLastId;
        this.guildLastId = this.currentMapId;
        const r = await this.saveCharacter();
        if (!r.ok) this.guildLastId = prev;
        return r;
    },

    // 死んだときの復活先（最後にセーブしたギルド。なければ、最初の街のギルド）
    guildRespawnId() { return this.guildLastId || START_GUILD_ID; },

    // ゲームの開始（ログイン後）: 最後にセーブしたギルドから始める（なければ、最初の街のギルド）。HP・MP は、セーブ時点のまま。
    //   ギルドのマップが読めないときは、外の最初のマップ（world.json の start）から始める（loadMap は、マップが読めなくても例外を投げないので、currentMapData で確かめる）
    async enterFirstMap() {
        const outer = this.currentMapId, id = this.guildRespawnId();
        try { await this.loadMap(id); }
        catch (e) { console.warn('ギルドから始められません:', id, e?.message); this.currentMapData = null; }
        if (!this.currentMapData) await this.loadMap(outer);
    },

    // 死ぬ（HP が 0 になったときに、すべての死に方から呼ぶ。二重に呼ばれても、1 回だけ）。墓の画面を出して、ゲームを止める（this.ui = js/playUi.js）
    playerDie(cause = '力尽きた…') {
        const p = this.player;
        if (p.dying) return;
        if (this.caughtByGuard?.()) return;   // 守衛に追われている間は、死なずに、捕まる（js/game/theft.js）
        if (this.tryAutoRevive?.(cause)) return;   // 蘇生の薬の自動使用が ON なら、死なずに復帰する（js/game/autoUse.js）
        p.dying = true; p.hp = 0; p.status = {};
        if (this.shopMenu?.live) this.closeShopMenu();   // 宝箱の装置の画面（時間が進む）を開いたまま倒れたとき
        this.sound?.playPlayerDeath?.();
        if (this.ui?.die) { this.ui.die(`冒険者は ${cause}`); return; }
        this.addPopup?.(`GAME OVER! ${cause}`, '#ef4444');   // 画面（ui）がないとき（テストなど）は、表示だけ
    },

    // 帰還の石: 最後にセーブしたギルドへ戻る（マップを読み込み直す。HP・MP・持ち物はそのまま）
    async returnToGuild(id = this.guildRespawnId()) {
        const p = this.player;
        p.fallDepth = 0; p.fallVelocityY = 0; p.pitch = 0;
        try { await this.loadMap(id); }
        catch (e) { console.warn('ギルドへ戻れません:', id, e?.message); }
    },

    // 墓の画面のあと: 最後にセーブしたギルドで復活する（マップを読み込み直すが、保存データは読み直さない）
    async reviveAtGuild() {
        const p = this.player;
        p.hp = p.maxHp; p.mp = p.maxMp; p.stamina = p.maxStamina; p.staminaExhausted = false;
        p.status = {}; p.fallDepth = 0; p.fallVelocityY = 0; p.pitch = 0; p.dying = false;
        const id = this.guildRespawnId();
        try { await this.loadMap(id); }
        catch (e) { console.warn('ギルドへ戻れません（今のマップを読み込み直します）:', id, e?.message); await this.loadMap(this.currentMapId); }
    }
};
