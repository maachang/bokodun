// 最終ダンジョンの主（10・20・30 階）の強化。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー決定 2026-12-25: 主の HP を 3 倍（30 階は 2 倍。2026-12-28）・ゴーレム 2 体に、バリア・反射・防御低下。数値は草案・仮（public/data/deepDungeons.json の bosses）。
//   同じボスが出る、ほかの場所（竜の谷・大聖堂の地下）は、変えない
//   封印（bosses.seal）: 30 階のデーモンロードは、ゴーレム 2 体を倒すまで、結界の中（ユーザー決定 2026-12-31。3 体が、同時に来ないように）
import { deepKeyOf } from '/js/game/deepDungeon.js';
import { makeSeal } from '/js/monster/ward.js';

export const deepBossMethods = {
    // 敵を置くとき（mapLoad.js の placeEnemy）に呼ぶ
    applyDeepBoss(m) {
        const B = m.isBoss && this.deepDefs?.[deepKeyOf(this.deepDefs, this.currentMapId)]?.bosses;
        if (!B) return false;
        m.regenHp = m.maxHp;   // 自動回復の量は、元の HP で決める（HP を増やしても、回復は増やさない）
        m.maxHp = Math.round(m.maxHp * (B.hpByMap?.[this.currentMapId] ?? B.hp)); m.hp = m.maxHp;
        const seal = B.seal?.[this.currentMapId];
        if (seal?.boss === m.type) { m.sealed = { ...seal, t: null }; m.untouchable = true; }
        const s = B.skills?.[m.type];
        if (s?.ward) { m.ward = s.ward; m.wardHook = (mm, state) => this.wardNotice(mm, state); }
        if (s?.inflict) m.profile.inflict = [...(m.profile.inflict ?? []), ...s.inflict];
        return true;
    },

    // 封印の結界: 守護者（until）が残っている間は、動かず、攻撃も受けない。全部倒すと、break 秒で割れて、戦いが始まる
    updateBossSeal(dt) {
        for (const m of this.monsters) {
            const S = m.sealed;
            if (!S || !m.active) continue;
            if (!m.sealMesh) m.sprite.add(m.sealMesh = makeSeal(m));
            S.clock = (S.clock ?? 0) + dt; S.say = (S.say ?? 0) - dt;
            const breaking = S.t != null;
            m.sealMesh.material.opacity = breaking ? 0.2 + 0.4 * Math.abs(Math.sin(S.clock * 14)) : 0.2 + 0.06 * Math.sin(S.clock * 2);
            if (!breaking) {
                if (!this.monsters.some((x) => x.active && x.hp > 0 && S.until.includes(x.type))) {
                    S.t = S.break;
                    this.shakeCamera?.(0.15, 0.4);
                    this.addPopup('封印の結界に、ひびが入った！', '#c4b5fd', undefined, undefined, 1, 1600);
                } else if (S.say <= 0 && Math.hypot(m.x - this.player.x, m.z - this.player.z) < S.near) {
                    S.say = 6;
                    this.addPopup('結界で届かない。先に守護者を倒せ', '#c4b5fd', undefined, undefined, 1, 1600);
                }
            } else if ((S.t -= dt) <= 0) this.breakBossSeal(m);
        }
    },

    breakBossSeal(m) {
        m.sprite.remove(m.sealMesh); m.sealMesh.geometry.dispose();
        for (const o of [m.sealMesh, ...m.sealMesh.children]) o.material.dispose();
        m.sealMesh = m.sealed = null; m.untouchable = false; m.state = 'chase'; m.lostTimer = 0;   // このあとは、見失わない（enemies.json の hunt）
        this.shakeCamera?.(0.25, 0.5); this.sound?.playBigExplosion?.();
        this.particles?.spawnBurst(m.x, (m.floorY ?? 0) + 2, m.z, 0xa855f7, 40, 7);
        this.addPopup(`${m.name}が、目を覚ました！`, '#f0abfc', undefined, undefined, 1, 2600);
    },

    wardNotice(m, state) {
        if (state === 'warn') { this.sound?.playSelfSpell?.('veil'); this.addPopup?.(`${m.name}が、バリアを張ろうとしている！`, '#7dd3fc', m.x, m.z); }
        else if (state !== 'up' && m.lastWarded && m.wardLeft <= 0) this.addPopup?.('バリアを破った！', '#fde68a', m.x, m.z);
    },

    // 攻撃がバリアに吸われたときの表示と、魔法の反射。吸われていたら true（呼んだ側は、ふつうのダメージの表示を出さない）
    wardFeedback(m, damage, magic) {
        if (!m.lastWarded) return false;
        if (m.wardState === 'up') this.addPopup('バリア!', '#7dd3fc', m.x, m.z);   // 破った一撃は、「バリアを破った！」だけを出す
        if (magic) this.reflectMagic(Math.floor(damage * (m.ward?.reflect ?? m.reflectRate ?? 0)), m);   // js/game/enemyDefense.js
        return true;
    }
};
