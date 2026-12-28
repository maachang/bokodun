// 最終ダンジョンの主（10・20・30 階）の強化。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー決定 2026-12-25: 主の HP を 3 倍（30 階は 2 倍。2026-12-28）・ゴーレム 2 体に、バリア・反射・防御低下。数値は草案・仮（public/data/deepDungeons.json の bosses）。
//   同じボスが出る、ほかの場所（竜の谷・大聖堂の地下）は、変えない
import { deepKeyOf } from '/js/game/deepDungeon.js';

export const deepBossMethods = {
    // 敵を置くとき（mapLoad.js の placeEnemy）に呼ぶ
    applyDeepBoss(m) {
        const B = m.isBoss && this.deepDefs?.[deepKeyOf(this.deepDefs, this.currentMapId)]?.bosses;
        if (!B) return false;
        m.regenHp = m.maxHp;   // 自動回復の量は、元の HP で決める（HP を増やしても、回復は増やさない）
        m.maxHp = Math.round(m.maxHp * (B.hpByMap?.[this.currentMapId] ?? B.hp)); m.hp = m.maxHp;
        const s = B.skills?.[m.type];
        if (s?.ward) { m.ward = s.ward; m.wardHook = (mm, state) => this.wardNotice(mm, state); }
        if (s?.inflict) m.profile.inflict = [...(m.profile.inflict ?? []), ...s.inflict];
        return true;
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
