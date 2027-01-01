/**
 * 主人公のステータス試算レポート（草案データと仕様書の式からの試算。ゲーム内の動作ではない）
 * 武器・防具・敵・魔法の数値を決めるための、基準情報を出す。
 * 使い方: bun scripts/stat_report.js [出力ファイル]   （省略時は標準出力）
 *
 * 前提（試算の約束）:
 *  - 計測値 A〜D は 1〜12.5 の一様乱数: 低=3 / 平均=6.75 / 高=11 のすべて同値で試算する。
 *  - ボーナス値は平均5を、6能力値へ均等に割り振る。
 *  - 攻撃は「持てる最大の重さの武器」の、期待ダメージ（ダイスの全組み合わせの平均）。
 *  - 防御は「持てる最大の重さの防具」の、期待値。回避は 0〜D の乱数の平均（D/2）。
 *  - クリティカル・リトライクリティカルは、仕様書（8.4）のとおり期待値に含める。
 *  - ミス率（器用度）は期待ダメージに含める。魔法は magic.json（重さ・ダイス）と combat.json の magic の式で、威力と消費MPを出す。
 */
const fs = require('fs');
const path = require('path');
const D = f => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'data', f), 'utf8'));
const races = D('races.json').races, jobsAll = D('jobs.json').jobs, C = D('combat.json');
const T = D('damageTable.json').table, EQ = D('equipment.json');

const tb = (w, v) => T[Math.max(1, Math.min(50, Math.floor(w))) - 1][Math.max(1, Math.min(100, Math.floor(v))) - 1];
const dice = (n, m, k) => {
    let d = new Map([[k, 1]]);
    for (let i = 0; i < n; i++) {
        const nd = new Map();
        for (const [s, c] of d) for (let f = 1; f <= m; f++) nd.set(s + f, (nd.get(s + f) || 0) + c);
        d = nd;
    }
    const t = [...d.values()].reduce((a, b) => a + b, 0);
    return [...d].map(([v, c]) => [v, c / t]);
};
const lvBonus = (lv, job) => Math.floor(lv * ((job && job.levelBonusMax) || C.levelBonus.maxBonus) / C.levelBonus.maxLevel);
const ABIL = ['dex', 'agi', 'str', 'vit', 'intel', 'mnd', 'end'];
const abilities = (race, A, B, Cc, Dd) => {
    const base = { dex: A + B, agi: A + Cc, str: B + Dd, vit: B + Cc, intel: Cc + Dd, mnd: A + Dd, end: B + Cc }, co = races[race].coef;
    const o = {};
    for (const k of ABIL) o[k] = Math.max(1, Math.floor((base[k] + 5 / 6) * co[k]));
    return o;
};
const missRate = (a, lv) => Math.max(C.miss.min, C.miss.base - (a.dex + Math.floor(lv / C.miss.dexLevelDivisor))) / 100;
const MG = D('magic.json').spells;
const mj = (job, k, d) => (job && job['magic' + k]) ?? d;
const magicBonus = (lv, job) => Math.floor(lv * mj(job, 'BonusMax', C.magic.bonusMax) / C.levelBonus.maxLevel);
function magicCost(sp, stat, lv, job) {
    const M = stat + lv * mj(job, 'LevelCoef', C.magic.levelCoef), base = Math.round(sp.weight * C.magic.costCoef[sp.costType]);
    const mul = Math.min(C.magic.costCeil, Math.max(mj(job, 'CostFloor', C.magic.costFloor), sp.weight / (M * C.magic.costDivisor)));
    const L = C.magic.levelCost, up = sp.kind === 'attack' ? 1 + ((L.maxByType[sp.costType] ?? L.max) - 1) * Math.max(0, Math.min(1, (lv - L.from) / (L.to - L.from))) : 1;   // 攻撃魔法は、レベルで増える
    return Math.max(1, Math.round(Math.round(base * mul) * up));
}
function magicFail(sp, stat, lv, job) {
    const M = stat + lv * mj(job, 'LevelCoef', C.magic.levelCoef), F = C.magic.fail;
    return Math.max(F.min, Math.min(F.max, Math.round((sp.weight / (M * C.magic.costDivisor) - F.offset) * F.scale * mj(job, 'FailRate', 1))));
}
const magicDmg = (sp, lv, job) => !sp.dice ? 0 : dice(sp.dice.n, sp.dice.m, sp.dice.k).reduce((s, [v, q]) => s + q * tb(sp.weight, v + magicBonus(lv, job)), 0);
const loadMul = r => r <= 1 ? C.stamina.loadMulUnder.base + C.stamina.loadMulUnder.slope * r
    : Math.min(C.stamina.loadMulOver.max, 1 + (r - 1) * C.stamina.loadMulOver.slope);
const expTo = (b, lv) => { let s = 0; for (let n = 1; n < lv; n++) s += Math.round(b * Math.pow(n, 1.5)); return s; };

// 1回の攻撃の期待ダメージ（クリティカル・リトライ込み）
function expected(dmgNormal, p, retry) {
    const R = n => n === 0 ? 0 : p * (C.critDamageMultiplier * dmgNormal + R(n - 1)) + (1 - p) * dmgNormal;
    return (1 - p) * dmgNormal + p * (C.critDamageMultiplier * dmgNormal + R(retry));
}
const MELEE = EQ.weapons.filter(w => !/bow|wand/.test(w.id));
function bestWeapon(a, lv, job, onlyLight) {
    let best = null;
    for (const w of MELEE) {
        if (onlyLight && (w.blunt || w.weight[0] > a.str * C.lightWeaponMaxRatio)) continue;
        const lim = Math.min(50, a.str * (w.blunt ? C.equipWeightMultiplier.blunt : 1));
        if (w.weight[0] > lim) continue;
        const wt = Math.min(lim, w.weight[1], onlyLight ? a.str * C.lightWeaponMaxRatio : 50);
        const light = wt <= a.str * C.lightWeaponMaxRatio;
        if (onlyLight && !light) continue;
        let p = w.blunt ? C.critRate.blunt : (job.thiefFamily ? (light ? C.critRate.thiefFamily : C.critRate.normal * C.critRate.heavyThiefPenaltyFactor) : C.critRate.normal);
        const dn = dice(w.dice.n, w.dice.m, w.dice.k).reduce((s, [v, q]) => s + q * tb(wt, v + lvBonus(lv, job)), 0);
        const e = expected(dn, p / 100, job.retryCrit || 0) * (1 - missRate(a, lv));
        if (!best || e > best.e) best = { id: w.id, name: w.name, wt: Math.floor(wt), dn, p, e };
    }
    return best;
}
function gear(a, kind, job, out) {
    // kind: 'light' = 回避ありの軽装（heavy でない防具のみ）、'heavy' = 持てる最大の防具（回避なし）
    const parts = [['armors', C.defense.coef.armor], ['helms', C.defense.coef.helm], ['shields', C.defense.coef.shield]];
    let def = 0;
    if (out) out.weight = 0;
    for (const [key, coef] of parts) {
        let b = 0;
        for (const g of EQ[key]) {
            if (kind === 'light' && g.heavy) continue;
            if (g.weight[0] > a.str) continue;
            const wt = Math.min(a.str, g.weight[1]);
            const v = dice(g.dice.n, g.dice.m, g.dice.k).reduce((s, [x, q]) => s + q * tb(wt, x), 0);
            if (v > b && out) out.w = wt;
            b = Math.max(b, v);
        }
        if (out) out.weight += out.w || 0, out.w = 0;
        def += coef * b;
    }
    return def * ((job && job.defenseRate) || 1);
}
function build(raceId, roll, lv, jobId) {
    const r = races[raceId], job = jobsAll[jobId], a = abilities(raceId, roll, roll, roll, roll);
    const hp = Math.round((a.str + a.vit) * r.hpRate) + Math.round(lv * (job.hpPerLevel ?? C.hpMp.hpPerLevel));
    const mp = Math.round((a.intel + a.mnd) * r.mpRate) + lv * (job.mpPerLevel ?? C.hpMp.mpPerLevel);
    const w = bestWeapon(a, lv, job), w2 = bestWeapon(a, lv, job, true), dodgeD = a.agi * (job.dodgeAgiCoef ?? C.dodge.agiCoef) + lv * C.dodge.levelCoef;
    const dl = gear(a, 'light', job), dh = gear(a, 'heavy', job), vr = a.vit / C.vitReductionDivisor;
    const kit = {}, dhk = gear(a, 'heavy', job, kit);
    const stamina = Math.round((a.str + a.end) * C.stamina.baseCoef) + lv * C.stamina.perLevel, limit = a.str * C.load.strCoef + lv * C.load.levelCoef;
    const loadWt = kit.weight + (w ? w.wt : 0), ratio = loadWt / limit;
    const slow = Math.max(C.load.minSpeedRatio, 1 - Math.max(0, ratio - 1) * 100 * C.load.overSlowPer / 100);
    const m = loadMul(ratio), endDiv = 1 + a.end * C.stamina.enduranceDivisor;
    const dashCost = C.stamina.dashCost * m / endDiv;
    const atkCost = (w ? w.wt : 0) * C.stamina.attackCoef * m / endDiv;
    const regen = (a.end * C.stamina.regenEnd + lv * C.stamina.regenLevel) / (ratio > 1 ? m : 1);
    const taken = (atk, def, dodge) => Math.max(1, atk - def - vr - dodge);
    return { atkCost, stamina, limit, loadWt, ratio, slow, dashCost, regen, a, hp, mp, w, w2, dodgeD, dl, dh, vr, light: atk => taken(atk, dl, dodgeD / 2), heavy: atk => taken(atk, dh, job.heavyDodge ? dodgeD / 2 : 0) };
}
const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
const out = [];
const P = s => out.push(s);

P('# 主人公ステータス試算レポート（草案データ・仕様書の式からの試算）\n');
P('前提: 計測値は低=3 / 平均=6.75 / 高=11 のすべて同値、ボーナス平均5を均等割り。期待ダメージはミス率込み。\n');

P('## 1. 種族 × 計測値（Lv99・ファイター）\n');
P('| 種族 | 計測 | 器/敏/筋/生/知/精/持 | HP | MP | 剣類の期待dmg(武器) | 軽装防御 | 重装防御 | 回避D |');
P('|---|---|---|---|---|---|---|---|---|');
for (const rid of Object.keys(races)) for (const [lab, roll] of [['低', 3], ['平均', 6.75], ['高', 11]]) {
    const s = build(rid, roll, 99, 'fighter');
    P(`| ${races[rid].name} | ${lab} | ${ABIL.map(k => s.a[k]).join('/')} | ${s.hp} | ${f1(s.mp)} | ${s.w ? f1(s.w.e) + '（' + s.w.name + ' 重' + s.w.wt + '）' : '装備不可'} | ${f1(s.dl)} | ${f1(s.dh)} | ${f1(s.dodgeD)} |`);
}

P('\n## 2. 戦闘職（基本職・上位職）× レベル（人間・平均）\n');
P('第一職業のレベルで戦闘能力が決まる（仕様書 6章）。上位職の初期レベル・HPの引き継ぎは未決のため、「第一職業が Lv◯」として並べる。\n');
P('期待dmg/回 はクリティカル・リトライ込み。「最強」は鈍器を含めて最も期待dmgが高い武器、「軽い武器」は重さが筋力の半分以下の非鈍器の最強（シーフ系はこの条件のときだけクリティカル率20%＋リトライが効く）。\n');
P('| 職業 | 階層 | Lv | HP | MP | 最強武器（重さ）クリ率% | 期待dmg/回 | 軽い武器の最強（重さ）クリ率% | 期待dmg/回 | リトライ | Lv→累計経験値 |');
P('|---|---|---|---|---|---|---|---|---|---|---|');
const combat = Object.entries(jobsAll).filter(([, j]) => j.type === 'combat');
for (const [jid, j] of combat) for (const lv of [1, 20, 50, 99]) {
    const s = build('human', 6.75, lv, jid);
    P(`| ${j.name} | ${j.tier === 'base' ? '基本' : '上位'} | ${lv} | ${s.hp} | ${f1(s.mp)} | ${s.w ? s.w.name + '（' + s.w.wt + '）' + s.w.p + '%' : '-'} | ${s.w ? f1(s.w.e) : '-'} | ${s.w2 ? s.w2.name + '（' + s.w2.wt + '）' + s.w2.p + '%' : '-'} | ${s.w2 ? f1(s.w2.e) : '-'} | ${j.retryCrit || 0} | ${expTo(j.expBase, lv).toLocaleString()} |`);
}

P('\n## 3. 被ダメージ（人間・平均・Lv別）: 敵の攻撃力ごとの、1発のダメージと耐えられる回数\n');
P('軽装 = 回避あり（heavy でない防具のみ）、重装 = 持てる最大の防具（回避なし）。敵の攻撃力ごとに「ダメージ(耐えられる回数)」。\n');
const ATK = [10, 20, 40, 80, 150];
P('| Lv | 装備 | 防御 | HP | ' + ATK.map(x => '攻撃' + x).join(' | ') + ' |');
P('|---|---|---|---|' + ATK.map(() => '---').join('|') + '|');
for (const lv of [1, 20, 50, 99]) {
    const s = build('human', 6.75, lv, 'fighter');
    for (const [lab, fn, df] of [['軽装', s.light, s.dl], ['重装', s.heavy, s.dh]])
        P(`| ${lv} | ${lab} | ${f1(df)} | ${s.hp} | ` + ATK.map(x => `${f1(fn(x))}（${Math.floor(s.hp / fn(x))}回）`).join(' | ') + ' |');
}

P('\n## 3b. 上位職の追い付き（人間・平均）: 上位職は Lv1 から始まる。基本職 Lv99 を超えるレベル\n');
const bs = build('human', 6.75, 99, 'fighter');
P(`基準: ファイター Lv99 = HP ${bs.hp}、剣の期待dmg ${f1(bs.w.e)}\n`);
P('| 上位職 | Lv1 HP | Lv20 HP | Lv50 HP | Lv99 HP | Lv99 MP | Lv99 期待dmg | HPが基準を超えるLv | dmgが基準を超えるLv |');
P('|---|---|---|---|---|---|---|---|---|');
for (const [jid, j] of combat.filter(([, j]) => j.tier === 'high')) {
    const at = (fn) => { for (let l = 1; l <= 99; l++) if (fn(build('human', 6.75, l, jid), l)) return l; return '-'; };
    const s99 = build('human', 6.75, 99, jid);
    P(`| ${j.name} | ${build('human', 6.75, 1, jid).hp} | ${build('human', 6.75, 20, jid).hp} | ${build('human', 6.75, 50, jid).hp} | ${s99.hp} | ${f1(s99.mp)} | ${f1(s99.w.e)} | ${at(s => s.hp >= bs.hp)} | ${at(s => s.w.e >= bs.w.e)} |`);
}

P('\n## 3c. 移動速度・ミス率・魔法（人間・平均。魔法は 期待ダメージ（回復量）/消費MP/失敗率%）\n');
P('| 職業 | Lv | ミス率% | 歩く | ダッシュ | ' + Object.values(MG).map(m => m.name).join(' | ') + ' |');
P('|---|---|---|---|---|' + Object.keys(MG).map(() => '---').join('|') + '|');
for (const [jid, j] of combat.filter(([k]) => ['fighter', 'sorcerer', 'spellsword', 'wizard'].includes(k))) for (const lv of [1, 50, 99]) {
    const s = build('human', 6.75, lv, jid), wk = C.moveSpeed.base + s.a.agi * C.moveSpeed.agiCoef;
    P(`| ${j.name} | ${lv} | ${f1(missRate(s.a, lv) * 100)} | ${f1(wk)} | ${f1(wk * C.moveSpeed.runRatio)} | ` +
        Object.values(MG).map(m => `${f1(magicDmg(m, lv, j))}/${magicCost(m, m.kind === 'heal' ? s.a.mnd : s.a.intel, lv, j)}/${magicFail(m, m.kind === 'heal' ? s.a.mnd : s.a.intel, lv, j)}`).join(' | ') + ' |');
}

P('\n## 3d. 積載・スタミナ（人間・平均。重装＝持てる最大の防具＋最強の武器）\n');
P('| 種族 | 職業 | Lv | 持久力 | 最大スタミナ | 積載の限界 | 重量合計 | 重量比 | 速度の割合 | ダッシュ消費/秒 | ダッシュ可能秒 | 攻撃1回 | 連続攻撃回数 | 回復/秒 | 全回復秒 |');
P('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const rid of ['human', 'dwarf', 'elf', 'fairy']) for (const lv of [1, 50, 99]) {
    const s = build(rid, 6.75, lv, 'fighter');
    P(`| ${races[rid].name} | ファイター | ${lv} | ${s.a.end} | ${s.stamina} | ${f1(s.limit)} | ${s.loadWt} | ${f1(s.ratio)} | ${f1(s.slow * 100)}% | ${f1(s.dashCost)} | ${f1(s.stamina / s.dashCost)} | ${f1(s.atkCost)} | ${Math.floor(s.stamina / s.atkCost)} | ${f1(s.regen)} | ${f1(s.stamina / s.regen)} |`);
}

P('\n## 3e. 重量比ごとのスタミナ（人間・平均・ファイター。1戦闘 = 攻撃10回＋ダッシュ5秒 の消費が最大スタミナの何%か）\n');
P('| Lv | 重量比 | 重量 | 最大スタミナ | ダッシュ可能秒 | 連続攻撃回数 | 1戦闘の消費% | 回復/秒 | 全回復秒 | 速度 |');
P('|---|---|---|---|---|---|---|---|---|---|');
for (const lv of [1, 20, 50]) for (const r of [0.6, 0.8, 1.0, 1.3, 1.6]) {
    const s = build('human', 6.75, lv, 'fighter'), m = loadMul(r), ed = 1 + s.a.end * C.stamina.enduranceDivisor;
    const dc = C.stamina.dashCost * m / ed, ac = s.w.wt * C.stamina.attackCoef * m / ed;
    const rg = (s.a.end * C.stamina.regenEnd + lv * C.stamina.regenLevel) / (r > 1 ? m : 1);
    P(`| ${lv} | ${r} | ${f1(s.limit * r)} | ${s.stamina} | ${f1(s.stamina / dc)} | ${Math.floor(s.stamina / ac)} | ${f1((ac * 10 + dc * 5) / s.stamina * 100)}% | ${f1(rg)} | ${f1(s.stamina / rg)} | ${f1(Math.max(C.load.minSpeedRatio, 1 - Math.max(0, r - 1) * C.load.overSlowPer) * 100)}% |`);
}

P('\n## 4. 上位職の差（仕様書で定義されている範囲）\n');
P('| 職業 | 取得条件 | expBase | クリ率（軽い武器） | リトライ | Lv99の累計経験値 |');
P('|---|---|---|---|---|---|');
for (const [jid, j] of combat)
    P(`| ${j.name} | ${j.requires.length ? j.requires.map(q => jobsAll[q.job].name + 'Lv' + q.level).join('＋') : '-'} | ${j.expBase} | ${j.thiefFamily ? C.critRate.thiefFamily : C.critRate.normal} | ${j.retryCrit || 0} | ${expTo(j.expBase, 99).toLocaleString()} |`);

P('\n## 4b. 敵102体の全体確認（人間・平均・ファイター。プレイヤーのLv = 敵の想定Lv）\n');
P('敵の攻撃は enemies.json の stats.attack（重さと nDm+k、敵のレベル加算つき）の期待値。被ダメージは、軽装（回避あり）と重装（回避なし）の両方。目標: 通常の敵は、プレイヤーが約5回の攻撃で倒せる／敵の1発が最大HPの約12%。ボスは、倒すまでの回数が HP倍率 × 約5回。\n');
const ENEMIES = D('enemies.json'), RK = D('enemyRanks.json');
const enemyDmg = e => { const a = e.stats.attack, b = lvBonus(e.stats.level); return dice(a.dice.n, a.dice.m, a.dice.k).reduce((t, [v, q]) => t + q * tb(a.weight, v + b), 0); };
const rows = Object.entries(ENEMIES).map(([id, e]) => {
    const s = build('human', 6.75, e.stats.level, 'fighter'), dm = enemyDmg(e);
    const kill = e.stats.hp / s.w.e, tl = s.light(dm), th = s.heavy(dm);
    const target = e.boss ? 5 * (e.stats.hpMul || 1) : 5;
    return { id, e, kill, killRatio: kill / target, dm, tl, th, pl: tl / s.hp * 100, ph: th / s.hp * 100, hp: s.hp };
}).sort((x, y) => x.e.rank - y.e.rank || x.id.localeCompare(y.id));
P('| ランク | 敵 | 系統 | ボス | 敵HP | 倒す回数 | 敵の攻撃（重さ nDm+k） | 攻撃の期待値 | 軽装の被dmg | 軽装 %HP | 重装の被dmg | 重装 %HP |');
P('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
    const a = r.e.stats.attack;
    P(`| R${r.e.rank} | ${r.e.name} | ${RK.families[r.e.family].name} | ${r.e.boss ? '★×' + r.e.stats.hpMul : ''} | ${r.e.stats.hp} | ${f1(r.kill)} | ${a.weight} ${a.dice.n}d${a.dice.m}+${a.dice.k} | ${f1(r.dm)} | ${f1(r.tl)} | ${f1(r.pl)}% | ${f1(r.th)} | ${f1(r.ph)}% |`);
}
P('\n### ランクごとのまとめ（通常の敵のみ）\n');
P('| ランク | 想定Lv | 体数 | 倒す回数（最小〜最大） | 軽装 %HP（最小〜最大） | 重装 %HP（最小〜最大） |');
P('|---|---|---|---|---|---|');
for (let rk = 1; rk <= 10; rk++) {
    const g = rows.filter(r => r.e.rank === rk && !r.e.boss);
    if (!g.length) { P(`| R${rk} | ${RK.ranks[rk].level} | 0 | - | - | - |`); continue; }
    const mm = (f) => `${f1(Math.min(...g.map(f)))}〜${f1(Math.max(...g.map(f)))}`;
    P(`| R${rk} | ${RK.ranks[rk].level} | ${g.length} | ${mm(r => r.kill)} | ${mm(r => r.pl)}% | ${mm(r => r.ph)}% |`);
}
P('\n### 外れ値（目安の範囲外）\n');
P('範囲: 通常の敵は、倒す回数 3〜8、軽装の被ダメージ 6〜20%HP。ボスは、倒す回数が目標（5 × HP倍率）の 0.6〜1.6 倍、軽装の被ダメージ 6〜20%HP。\n');
const odd = rows.filter(r => r.killRatio < (r.e.boss ? 0.6 : 0.6) || r.killRatio > (r.e.boss ? 1.6 : 1.6) || r.pl < 6 || r.pl > 20);
P('| 敵 | ランク | 倒す回数 | 目標 | 軽装 %HP | 理由 |');
P('|---|---|---|---|---|---|');
for (const r of odd) {
    const tgt = r.e.boss ? 5 * (r.e.stats.hpMul || 1) : 5, why = [];
    if (r.killRatio < 0.6) why.push('倒すのが早すぎる'); if (r.killRatio > 1.6) why.push('倒すのに時間がかかりすぎ');
    if (r.pl < 6) why.push('被ダメージが小さい'); if (r.pl > 20) why.push('被ダメージが大きい');
    P(`| ${r.e.name} | R${r.e.rank} | ${f1(r.kill)} | ${tgt} | ${f1(r.pl)}% | ${why.join('、')} |`);
}
if (!odd.length) P('| （なし） | | | | | |');

P('\n## 5. このレポートから見える、決める必要がある点\n');
P('- 上位職: HP+2/MP+1（魔法系は1.5）/Lv、攻撃補正の最大+25、職ごとの特性（ナイト=重装でも回避有効、ニンジャ=回避係数0.7、パラディン=防御×1.1）。数値は仮置き。');
P('- 上位職は Lv1 から始まる（基本職のレベルは残る）。魔法系の上位職は、魔法の威力プラス値と消費MP軽減が大きい（3c）。');
P('- 魔法ギルドの価格・追加の魔法は未決。魔法の威力と消費MPは 3c を参照。');

const text = out.join('\n') + '\n';
if (process.argv[2]) fs.writeFileSync(process.argv[2], text); else process.stdout.write(text);
