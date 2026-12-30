// 敵の防御の能力（enemies.json の abilities）: 硬質（armorBreak）・結界（barrier）・反射（reflect）。GameEngine のメソッド（this は GameEngine）。
//   仕様: docs/enemy-spec.md「特殊能力の値」。数値は草案・仮（public/data/combat.json の enemyDefense）。結界の動きと絵は js/monster/ward.js。
//   最終ダンジョンのゴーレム 2 体は、先に js/game/deepBoss.js が専用のバリア（張っている間だけ反射）を付けるので、結界・反射は上書きしない
const GUARD_TEXT = 'ガード! 正面は硬い';
const GUARD_HINT = { text: '横か背後へ回り込もう', after: 3, ms: 2500 };   // 盾の弱点の案内: 続けて after 回防がれたら、その敵で 1 度だけ出す（文言・数値は仮）

export const enemyDefenseMethods = {
    // 敵を出したとき（combat.js の attachMonsterHooks）に呼ぶ
    applyEnemyDefense(m) {
        const D = this.rules?.combat?.enemyDefense, def = this.enemyDefinitions?.[m.type], ab = def?.abilities ?? [];
        if (!D || !ab.length) return;
        const kind = m.isBoss ? 'boss' : 'normal';
        if (ab.includes('armorBreak')) m.hardLimit = (def.stats?.hp ?? m.maxHp) * D.hard[kind];   // 元の HP で決める（深い階・個体差・主の HP の倍率では、変えない）
        if (m.ward) return;
        if (ab.includes('reflect')) m.reflectRate = D.reflect[kind];
        if (ab.includes('barrier')) { m.ward = D.barrier[kind]; m.wardHook = (mm, state) => this.wardNotice(mm, state); }
    },

    // 攻撃が当たったあとの表示と反射。true なら、呼んだ側は、ふつうのダメージの表示を出さない
    defenseFeedback(m, damage, magic) {
        if (m.lastParried) { this.addPopup('受け流された！', '#38bdf8', m.x, m.z); return true; }   // js/monster/bossParry.js
        if (!magic && this.pierceFeedback?.(m)) return true;   // 守りを打ち抜いた（js/game/bossGear.js）
        if (!magic || m.lastBlocked) this.guardHint(m);
        if (m.lastWarded) return this.wardFeedback(m, damage, magic);
        if (magic && m.reflectRate && m.hp > 0) this.reflectMagic(Math.floor(damage * m.reflectRate), m);
        if (m.lastHard) this.addPopup('硬くて通らない! -1', '#94a3b8', m.x, m.z);
        else if (m.lastBlocked) this.addPopup(GUARD_TEXT, '#94a3b8', m.x, m.z);
        else return false;
        return true;
    },

    // 盾で続けて防がれたら、回り込めば効くことを知らせる（魔法は、防がれたときだけ数える。ふつうの盾は、魔法を防げない）
    guardHint(m) {
        m.guardedHits = m.lastBlocked ? (m.guardedHits ?? 0) + 1 : 0;
        if (m.guardHinted || m.guardedHits < GUARD_HINT.after || m.hp <= 0) return;
        m.guardHinted = true;
        this.addPopup(GUARD_HINT.text, '#fde68a', null, null, 5, GUARD_HINT.ms);   // 打撃の光と重ならないよう、下の段に出す
    },

    // 魔法を跳ね返す（防具では減らない。source を渡さない）
    reflectMagic(back, m) {
        if (back <= 0 || this.player.isInvincible) return;
        const dx = this.player.x - m.x, dz = this.player.z - m.z, d = Math.hypot(dx, dz) || 1;
        this.addPopup(`魔法が跳ね返された！ -${back}`, '#ef4444', null, null, 1);
        this.playerTakeDamage(back, { x: dx / d, y: 0, z: dz / d }, 0.4);
    }
};
