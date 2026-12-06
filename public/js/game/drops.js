// 敵のドロップ（素材・お金）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   定義: public/data/materials.json（scripts/gen_materials.py が出力。数値・名前は草案・仮。2026-12-06）。
//   通常の敵: 敵のランクごとの確率で素材 1 個。ボス: 必ず素材 2〜3 個＋極上素材 1 個。人間系の敵: 素材の代わりにお金。
//   宝箱（良い素材・武器など）と、人間系の武器・防具のドロップは、未実装。
export const dropMethods = {
    // 倒した敵 m（m.type: 敵 ID）のドロップを決めて、持ち物・所持金に入れる。入れたものを { materials: {id: 個数}, gold } で返す（なければ null）
    rollEnemyDrop(m, rnd = Math.random) {
        const D = this.materialDefs, d = D?.drops?.[m.type];
        if (!d) return null;
        const got = { materials: {}, gold: 0 }, pick = ([lo, hi]) => lo + Math.floor(rnd() * (hi - lo + 1));
        if (d.gold) got.gold = pick(d.gold);
        else if (d.count) {
            got.materials[d.material] = pick(d.count);
            if (d.rare) got.materials[d.rare] = 1;
        } else {
            const rank = this.enemyDefinitions?.[m.type]?.rank ?? 1;
            if (rnd() < (D.rate?.[rank - 1] ?? 0.5)) got.materials[d.material] = 1;
        }
        const names = [];
        for (const [id, n] of Object.entries(got.materials)) { this.addItem(id, n); names.push(`${this.items?.[id]?.name ?? id}${n > 1 ? ` ×${n}` : ''}`); }
        if (got.gold) { this.player.gold = (this.player.gold ?? 0) + got.gold; names.push(`${got.gold}G`); }
        if (!names.length) return null;
        this.addPopup?.(`入手: ${names.join('・')}`, '#fde68a');
        return got;
    }
};
