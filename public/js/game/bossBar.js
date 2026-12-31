// ボスの HP バー（ゲーム画面の上。js/playUi.js の setBosses が描く）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   出す条件は、ボスの曲と同じ（bgm.json の bossRange マス以内。一度出したら、少し遠ざかる 1.3 倍まで続ける。境目で、出たり消えたりしないように）。
//   ボスが複数いるときは、全員を、近い順に縦に並べる（ユーザー決定 2026-11-30）。倒した（HP 0）・遠ざかった・マップが替わったら、消える。
const BOSS_BAR_INTERVAL = 0.15;   // 何秒ごとに、出すボスを選び直すか

export const bossBarMethods = {
    // 今、バーを出すボス（近い順）。this._bossShown は、今バーが出ているボス（遠ざかる側の余裕に使う）
    bossBarChoose() {
        const base = this.bgmDef?.bossRange ?? 30, p = this.player;
        const shown = this._bossShown ?? new Set(), now = new Set(), list = [];
        for (const m of this.monsters ?? []) {
            if (!m.active || !m.isBoss || m.sealed || !(m.hp > 0)) continue;
            const d = Math.hypot(m.x - p.x, m.z - p.z);
            if (d < base * (shown.has(m) ? 1.3 : 1)) { now.add(m); list.push({ m, d }); }
        }
        this._bossShown = now;
        return list.sort((a, b) => a.d - b.d).map((e) => e.m);
    },

    // 毎フレーム呼ぶ。BOSS_BAR_INTERVAL ごとに、出すボスを選び直して、名前・HP が変わっていたら、画面（this.ui）へ渡す
    updateBossBar(dt) {
        this._bossBarT = (this._bossBarT ?? 0) - dt;
        if (this._bossBarT > 0) return;
        this._bossBarT = BOSS_BAR_INTERVAL;
        const list = this.krakenBar?.() ?? this.bossBarChoose().map((m) => {
            const note = this.doomText?.(m);   // 死の宣告の残り（js/game/bossDoom.js）
            return { name: m.name, hp: Math.max(0, Math.ceil(m.hp)), maxHp: m.maxHp, ...(note ? { note } : {}) };
        });
        const sig = list.map((b) => `${b.name}:${b.hp}/${b.maxHp}${b.note ?? ''}`).join('|');
        if (sig === this._bossBarSig) return;
        this._bossBarSig = sig;
        this.ui?.setBosses?.(list);
    }
};
