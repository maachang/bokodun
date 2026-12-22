// 敵の個体差（弱い個体・強い個体・レア）。敵が出現するたびに振り直す（草案・仮 2026-12-21。docs/enemy-behavior-spec.md 5 章）。
//   定義: public/data/combat.json の enemyVariants（割合 p・経験値 exp・HP hp・攻撃 atk・お金 gold・速さ speed・名前の目印 tag）。
//   ボス・中ボスは対象外（常に普通）。召喚の手下・ミミック・NPC から戦いになる敵は、ここを通さない（マップに置いた敵だけ）。

// 個体を 1 つ選ぶ。rnd() は 0 以上 1 未満。p の合計が 1 未満の余りは「普通」（定義にない＝倍率はすべて 1）
export function rollVariant(table, rnd = Math.random) {
    let r = rnd();
    for (const v of table ?? []) { if (r < v.p) return v; r -= v.p; }
    return null;
}

export const enemyVariantMethods = {
    // 敵 m に、個体差をかける（ボスは何もしない）。かけた個体の定義を返す（普通・対象外は null）
    applyEnemyVariant(m, rnd = Math.random) {
        if (m.isBoss) return null;
        const v = rollVariant(this.rules?.combat?.enemyVariants, rnd);
        if (!v) return null;
        m.variant = v.id;
        m.exp = Math.max(1, Math.round(m.exp * (v.exp ?? 1)));
        if (v.hp) { m.maxHp = Math.max(1, Math.round(m.maxHp * v.hp)); m.hp = m.maxHp; }
        if (v.atk) m.atkScale = v.atk;
        if (v.gold) m.goldScale = v.gold;
        if (v.flee) m.fleeing = true;   // プレイヤーから逃げ続ける（js/monster/monsterStages.js の逃走。盗んだ敵と同じ動き）
        if (v.speed) { m.speed *= v.speed; m.baseSpeed = m.speed; }
        if (v.size) {   // 見た目: 絵を大きくする（baseScale も合わせる。ぷるぷる等の動きが元の大きさに戻さないため）
            m.baseScaleX = (m.baseScaleX ?? 1) * v.size; m.baseScaleY = (m.baseScaleY ?? 1) * v.size;
            m.sprite?.scale.set(m.baseScaleX, m.baseScaleY, 1);
        }
        if (v.tint) m.tint = v.tint;   // 見た目: 色味（Monster.update が毎フレームの色に掛ける）
        if (v.sparkle) m.sparkle = v.sparkle;   // 見た目: きらめき（js/monster/rareSparkle.js）
        if (v.tag) m.name = `${v.tag}${m.name}`;
        return v;
    }
};
