// 死の宣告（デュラハン。enemies.json の attacks の kind: 'doom'）。GameEngine のメソッド（this は GameEngine）
//   a.t 秒の間に、宣告したボスの最大 HP の a.cut 倍を削ると、解けて、ボスがひるむ（a.failRest 秒・受けるダメージ a.failVulnerable 倍）。
//   解けないまま 0 になると、プレイヤーは最大 HP の a.dmg 倍を失う（防具では減らない）。ボスが倒れる・マップが替わると、消える。
//   残りの秒数と、あと何ダメージかは、ボスの HP バーに出す（js/game/bossBar.js）。数値は仮（docs/enemy-spec.md）
const CALL_AT = [5, 3, 2, 1];   // 画面の中央にも、残りを出す秒

export const bossDoomMethods = {
    startDoom(owner, a) {
        this.bossDoom = { owner, a, t: a.t, from: owner.hp, need: Math.round(owner.maxHp * a.cut), called: a.t };
        this.sound.playBigExplosion?.();
        this.addPopup(`死の宣告！ ${a.t} 秒のうちに、デュラハンを斬れ！`.replace('デュラハン', owner.name), '#7dd3fc', owner.x, owner.z, undefined, 2500);
    },

    // あと何ダメージで解けるか
    doomLeft(d = this.bossDoom) { return Math.max(0, Math.ceil(d.need - (d.from - d.owner.hp))); },

    // ボスの HP バーに出す文字（宣告中のボスだけ）
    doomText(m) { const d = this.bossDoom; return d?.owner === m ? `死の宣告 ${Math.ceil(d.t)} 秒　あと ${this.doomLeft(d)} ダメージで解ける` : ''; },

    updateBossDoom(dt) {
        const d = this.bossDoom, p = this.player;
        if (!d) return;
        if (!d.owner.active || p.dying || p.hp <= 0) { this.bossDoom = null; return; }
        if (this.doomLeft(d) <= 0) {   // 解けた: 攻撃の途中なら、その攻撃と隙が終わってから、ひるむ
            this.bossDoom = null;
            if (d.owner.bossAtk) d.owner.bossAtk.stagger = { sec: d.a.failRest, vulnerable: d.a.failVulnerable, text: '死の宣告が解けた！ 今だ！' };
            this.addPopup('死の宣告を打ち消した！', '#fde68a');
            return;
        }
        d.t -= dt;
        const n = Math.ceil(d.t);
        if (n < d.called) { d.called = n; if (CALL_AT.includes(n)) this.addPopup(`死の宣告 ${n}`, '#7dd3fc'); }
        if (d.t > 0) return;
        this.bossDoom = null;
        const dmg = Math.max(1, Math.round(p.maxHp * d.a.dmg));
        p.hp = Math.max(0, p.hp - dmg);
        this.shakeCamera(0.25, 0.4);
        this.sound.playHurt?.();
        this.particles.spawnBurst(p.x, (p.floorY ?? 0) + 1, p.z, 0x38bdf8, 24, 4);
        this.addPopup(`死の宣告! -${dmg}`, '#ef4444');
        if (p.hp <= 0) this.playerDie('死の宣告で力尽きた…');
    }
};
