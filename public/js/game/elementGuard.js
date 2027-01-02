// 受ける攻撃の属性と、アクセサリで減らす計算（守り石 guardElement・属性の無効 nullElement）。GameEngine のメソッド（this は GameEngine）
//   仕様: docs/item-spec.md 8-2d。属性の攻撃は「物理の分」と「属性の分」に分かれ、減るのは属性の分だけ（無効でも、物理の分は受ける）。割合は仮
const SHARE = { breath: 0.8, body: 0.5 };   // 属性の分の割合: ブレス・魔法・属性の弾・火炎放射 / 体を使う技（炎の突進など）
const SHOT_ELEMENTS = {   // 敵の弾の種類 → 属性（ないものは無属性）
    fire_bolt: 'fire', breath_fire: 'fire', breath_ice: 'ice', breath_venom: 'poison', breath_holy: 'holy', breath_dark: 'dark', poison_breath: 'poison', poison_dust: 'poison'
};
const POOL_ELEMENTS = { swamp: 'dark', fire: 'fire', poison: 'poison', acid: 'poison' };   // ボスが床に残すもの（js/game/bossPools.js の kind）
export const STATUS_ELEMENTS = { burn: 'fire', poison: 'poison', venom: 'poison' };   // 属性の無効でかからず、守り石で継続ダメージが減る状態異常

// ボスの専用の攻撃（enemies.json の attacks）の属性 { el, share }。無属性なら null
//   hitElement: 見た目の印（element・breath）がない技の、ダメージの属性
export function attackHit(a) {
    const el = a.hitElement ?? a.breath ?? a.element;
    return el ? { el, share: a.kind === 'charge' ? SHARE.body : SHARE.breath } : null;
}
// 敵の弾（投げた物は element、ふつうの弾は種類で決まる）の属性
export function shotHit(p) {
    const el = p.element ?? SHOT_ELEMENTS[p.type];
    return el ? { el, share: SHARE.breath } : null;
}
export const poolElement = (kind) => POOL_ELEMENTS[kind] ?? null;
export const flameHit = { el: 'fire', share: SHARE.breath };   // 火炎放射の罠

export const elementGuardMethods = {
    // その属性のダメージを減らす割合（0〜1。無効は 1）
    elementCut(el) {
        const has = (type) => this.accEffectsOf(type).filter((e) => e.elements.includes(el));
        return has('nullElement').length ? 1 : Math.max(0, ...has('guardElement').map((e) => e.reducePct / 100));
    },

    // 属性の無効で、かからない状態異常か（炎 → 火傷、毒 → 毒・猛毒）
    nullsStatus(type) { const el = STATUS_ELEMENTS[type]; return !!el && this.elementCut(el) >= 1; },

    // 1 発のダメージ（防具で減らしたあと）から、属性の分を減らす。最低 1
    reduceByElement(amount, hit) {
        const cut = hit ? this.elementCut(hit.el) : 0;
        return cut > 0 ? Math.max(1, Math.round(amount * (1 - hit.share * cut))) : amount;
    },

    // 床・沼・火傷・毒の継続ダメージ（すべて属性の分）。1 回が小さいので、減らした端数を次の回へ持ち越す。無効なら 0
    elementTick(el, dmg) {
        const cut = el ? this.elementCut(el) : 0;
        if (cut <= 0) return dmg;
        if (cut >= 1) return 0;
        const rest = (this.elementRest ??= {}), sum = dmg * (1 - cut) + (rest[el] ?? 0), out = Math.floor(sum + 1e-9);
        rest[el] = sum - out;
        return out;
    }
};
