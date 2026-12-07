// ミミック（宝箱に化けた敵）の、強さ・見破り・出現。数値はすべて草案（仮）。決まった方針: docs/chest-spec.md の「ミミック」（ユーザー指示 2026-12-08）
import { rollDice } from '/js/game/rules.js';

// 化けた宝箱のランクごと。hp: 体力・経験値の倍、atk: 攻撃・奇襲のダメージの倍、diff: 見破りの難易度（挑戦値 + 3d6 がこれ以上で見破る）。虹色は S ランクの敵の相当
export const MIMIC_RANKS = {
    wood:    { hp: 0.6, atk: 0.7, diff: 20 },
    copper:  { hp: 1.0, atk: 1.0, diff: 35 },
    iron:    { hp: 1.6, atk: 1.3, diff: 50 },
    silver:  { hp: 2.4, atk: 1.7, diff: 65 },
    gold:    { hp: 3.5, atk: 2.2, diff: 80 },
    black:   { hp: 5.0, atk: 2.8, diff: 100 },
    rainbow: { hp: 8.0, atk: 3.5, diff: 120 }
};
export const MIMIC_RESPAWN_RATE = 0.2;   // 宝箱がリポップするとき、ミミックになる確率（草案）
export const MIMIC_BITE = 28;            // 奇襲の基本ダメージ（ランクの atk 倍。元の値）
const SCOUT_JOBS = ['scout', 'scoutmaster'];   // 罠・ミミックを見破れる職業（スカウトと、その上位職）

export const MIMIC_FAIL_RATIO = 1 / 3;   // 「失敗（罠の発動）」の確率は、「わからなかった」の 3 分の 1（ユーザー指示 2026-12-08）。成功しなかったうち、失敗は 1/4・わからなかったは 3/4

/** スカウト系の最大レベル（持っていなければ 0） */
export function scoutLevel(engine) {
    return Math.max(0, ...SCOUT_JOBS.map((id) => engine.player.jobs?.levels?.[id] ?? 0));
}

/** 宝箱を調べる判定（スカウト系の職業だけ。持っていなければ判定できず、null＝そのまま開ける）。結果の種類:
 *  'know' 内容がわかった（ミミックかどうか）／ 'unknown' わからなかった（何も起きない）／ 'fail' 失敗（罠の発動＝ミミックなら奇襲される）
 *  判定: 挑戦値（スカウト系の最大レベル + 器用度）+ 3d6 が、ランクの難易度以上なら 'know'。足りなければ、失敗と「わからなかった」に、1:3 で分かれる。
 *  3d6 が全部 6（18）なら奇跡で必ず 'know'、全部 1 なら不幸で必ず 'fail'（宝箱の解除の判定と同じ） */
export function inspectChest(engine, rank, rng = Math.random) {
    const lv = scoutLevel(engine);
    if (lv <= 0) return null;
    const diff = (MIMIC_RANKS[rank] ?? MIMIC_RANKS.copper).diff;
    const challenge = lv + (engine.effAbilities?.().dex ?? 0);
    const r = rollDice(3, 6, rng);
    const miracle = r.total === 18;
    let kind;
    if (miracle) kind = 'know';
    else if (r.fumble) kind = 'fail';
    else if (challenge + r.total >= diff) kind = 'know';
    else kind = rng() < MIMIC_FAIL_RATIO / (1 + MIMIC_FAIL_RATIO) ? 'fail' : 'unknown';
    return { kind, challenge, roll: r.total, diff, miracle, fumble: r.fumble };
}

/** ランクに合わせた、ミミックの敵データ（体力・攻撃・経験値を倍にする）。敵の仕様書の数値（stats: hp・exp・攻撃のダイス）があれば、そちらを倍にする（Monster は stats を優先して読む） */
export function mimicDef(base, rank) {
    const k = MIMIC_RANKS[rank] ?? MIMIC_RANKS.copper;
    const out = { ...base, maxHp: Math.round(base.maxHp * k.hp), attackPower: Math.round(base.attackPower * k.atk), exp: Math.round((base.exp ?? 80) * k.hp) };
    if (base.stats) {
        const st = { ...base.stats, hp: Math.round(base.stats.hp * k.hp), exp: Math.round((base.stats.exp ?? base.exp ?? 80) * k.hp) };
        const a = base.stats.attack;
        if (a?.dice) {   // 攻撃のダイスは、個数と固定値を倍にする（期待値は、ほぼ atk 倍）
            const dice = { ...a.dice, n: Math.max(1, Math.round(a.dice.n * k.atk)), k: Math.round((a.dice.k ?? 0) * k.atk) };
            st.attack = { ...a, dice, expected: Math.round((dice.n * (dice.m + 1) / 2 + dice.k) * 10) / 10 };
        }
        out.stats = st;
        out.exp = st.exp;
    }
    return out;
}
export const mimicBite = (rank) => Math.round(MIMIC_BITE * (MIMIC_RANKS[rank] ?? MIMIC_RANKS.copper).atk);
