// 非戦闘職の効果（セージ・商人・レンジャー・鍛冶・薬師・医術師）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/character-spec.md「非戦闘職」。数値は combat.json の supportJobs（仮）。全部の非戦闘職が、同時に、そのまま効く（第一職業・サブに選ばなくてよい。ユーザー決定 2026-12-01）
//   ほかの非戦闘職: スカウト（mimic.js・chestLock.js・deepTraps.js）・薬師と医術師の、回復量と猛毒（inventory.js）
import { monsterAttackRate } from '/js/game/gear.js';

const ABILITY_TEXT = { elemental: '属性の魔法が効かない' };
const ALWAYS_NEAR = 24;   // つねに気づいている敵（ガーゴイルなど）は、この距離（ガーゴイルの射程）の中にいるときだけ「気づかれている」と数える
const step = (table, lv) => (table ?? []).reduce((v, [need, x]) => (lv >= need ? x : v), 0);   // 表 [[レベル, 値], …] のうち、届いているいちばん上の値

export const supportJobMethods = {
    supportDef(kind) { return this.rules?.combat?.supportJobs?.[kind] ?? null; },

    // その系統（基本職と、その上位職）の、いちばん高いレベル。覚えていなければ 0
    supportLevel(kind) {
        const ids = kind === 'merchant' ? this.rankDefs?.()?.merchantJobs : this.supportDef(kind)?.jobs;
        return Math.max(0, ...(ids ?? []).map((id) => this.player?.jobs?.levels?.[id] ?? 0));
    },

    // ---- セージ: 敵のことが分かる（ボスの名前と HP は、だれでも分かる）----
    knowsFoe(what) {
        const D = this.supportDef('sage');
        return !D || this.supportLevel('sage') >= D[what];
    },
    foeName(m) { return m.isBoss || this.knowsFoe('name') ? m.name || 'モンスター' : '？？？'; },

    // 特殊な守り（なければ ''）
    foeGuardText(m) {
        const immune = [...(m.profile?.immune ?? [])].map((k) => ABILITY_TEXT[k]).filter(Boolean);
        return [m.hardLimit && '弱い攻撃が通らない', m.ward && '結界を張る', m.reflectRate && '魔法を跳ね返す', m.profile?.guard && '正面は盾で防ぐ', this.resistsMundane?.(m) && 'ふつうの武器が効かない', ...immune, this.foeWeakText?.(m)].filter(Boolean).join('・');
    },

    // 左の「敵の情報」カードに出す文。{ name, hp, attack, guard }（分からないものは ''）
    foeCardText(card) {
        const m = card.monster, stats = this.knowsFoe('stats');
        return { name: m ? this.foeName(m) : card.name, hp: stats ? `${card.hp}/${card.maxHp}` : '', attack: stats && m?.attackPower ? `攻撃 ${Math.round(m.attackPower * monsterAttackRate(this, m))}` : '', guard: m && this.knowsFoe('guard') ? this.foeGuardText(m) : '', loot: m ? this.foeLootText?.(m) ?? '' : '' };
    },

    // ---- レンジャー ----
    rangerSense() { return step(this.supportDef('ranger')?.sense, this.supportLevel('ranger')); },   // 敵がミニマップに出る半径（マス。なければ 0）
    updateStealth() {   // 敵に気づかれる距離の倍率（js/monster/monsterSenses.js が見る）
        const s = this.supportDef('ranger')?.stealth;
        this.player.noticeRate = s && this.supportLevel('ranger') >= s.level ? s.rate : 1;
    },

    // ---- 商人（商人ギルドのランクの割合に足す。%）----
    merchantPerk(kind) { return step(this.supportDef('merchant')?.[kind], this.supportLevel('merchant')); },

    // ---- 鍛冶: 強化の成功率の上乗せ（js/game/smith.js）。0.06 なら 6 ポイント ----
    smithRate(base) {
        const D = this.supportDef('smith');
        return D ? Math.max(base, Math.min(D.max, base + Math.floor(this.supportLevel('smith') / D.every) * D.add)) : base;
    },

    // ---- 薬師・医術師。そのレベルに届いていれば、効果の定義（なければ null）----
    medicine(kind, what) {
        const e = this.supportDef(kind)?.[what];
        return e && this.supportLevel(kind) >= e.level ? e : null;
    },

    // 道具で治した直後の耐性（毒と猛毒は、同じものとして数える）
    guardAfterCure(types) {
        const g = this.medicine('apothecary', 'cureGuard');
        if (g) for (const k of types) (this.player.cureGuard ??= {})[k === 'venom' ? 'poison' : k] = g.t;
    },
    resistsByCure(type) {
        const g = this.medicine('apothecary', 'cureGuard');
        return !!g && this.player.cureGuard?.[type === 'venom' ? 'poison' : type] > 0 && Math.random() >= g.rate;
    },
    tickCureGuard(dt) {
        const c = this.player.cureGuard;
        for (const k of Object.keys(c ?? {})) if ((c[k] -= dt) <= 0) delete c[k];
    },

    // 医術師 Lv30: 状態異常を治す道具なら、どれでも、全部治す。治した種類の一覧（何もなければ []）。まだ使えないなら null
    cureEverything() {
        const e = this.medicine('physician', 'cureAll');
        if (!e) return null;
        const st = this.player.status ?? {}, hit = e.types.filter((k) => st[k]?.t > 0);
        for (const k of hit) delete st[k];
        return hit;
    },

    // 医術師 Lv70: 歩いている間、少しずつ HP が回復する（最大 HP の半分まで）。数えるのは、実際に歩いて進んだ時間だけ
    tickWalkRegen(dt) {
        const e = this.medicine('physician', 'regen');
        if (!e) return;
        const p = this.player, last = this.regenAt, limit = Math.floor(p.maxHp * e.max), st = p.status ?? {};
        this.regenAt = { x: p.x, z: p.z };
        const k = this.keys ?? {}, walking = (k.forward || k.backward || k.left || k.right) && !k.sprint && last && Math.hypot(p.x - last.x, p.z - last.z) > dt;   // 壁に押し付けて進めない間は、数えない
        if (!walking || p.hp <= 0 || p.hp >= limit || ['poison', 'venom', 'burn'].some((s) => st[s]?.t > 0)) return;
        if (this.beingChased?.() || (this.monsters ?? []).some((m) => m.active !== false && m.state === 'chase' && (!m.alwaysAware || Math.hypot(m.x - p.x, m.z - p.z) <= ALWAYS_NEAR))) return;
        this.regenTime = (this.regenTime ?? 0) + dt;
        if (this.regenTime < e.every) return;
        this.regenTime -= e.every;
        p.hp = Math.min(limit, p.hp + Math.max(1, Math.round(p.maxHp * e.rate)));
    },

    // 自動で HP を回復する目安（%）。選べないうちは null
    autoHpChoices() { return this.medicine('physician', 'autoHp')?.choices ?? null; },
    cycleAutoHp() {
        const c = this.autoHpChoices();
        if (c) this.player.autoHp = c[(c.indexOf(this.player.autoHp ?? c[0]) + 1) % c.length];
    },

    // レベルが上がって、新しく分かる・使えるようになったこと（訓練所の文に足す。なければ ''）
    supportNews(id, lv) {
        const sage = this.supportDef('sage'), ranger = this.supportDef('ranger'), merchant = this.supportDef('merchant');
        if (!sage || !ranger || !merchant) return '';
        const at = (kind) => (kind === 'merchant' ? this.rankDefs?.()?.merchantJobs : this.supportDef(kind).jobs)?.includes(id) && this.supportLevel(kind) === lv;
        const hit = (table) => (table.find(([need]) => need === lv) ?? [])[1], out = [];
        if (at('sage')) out.push(lv === sage.name && '敵の名前が分かるようになった', lv === sage.stats && '敵の HP と攻撃力が分かるようになった', lv === sage.guard && '敵の特殊な守りが分かるようになった');
        if (at('ranger')) out.push(hit(ranger.sense) && `${hit(ranger.sense)} マス以内の敵が、ミニマップに出るようになった`, lv === ranger.stealth.level && '敵に気づかれにくくなった');
        if (at('merchant')) out.push(hit(merchant.sell) && `売値が ${hit(merchant.sell)}% 上がるようになった`, hit(merchant.buy) && `道具屋の買値が ${hit(merchant.buy)}% 下がるようになった`, ...(this.merchantShopNews?.(lv) ?? []));
        out.push(...this.medicineNews(id, lv));
        return out.filter(Boolean).join('。');
    },
    medicineNews(id, lv) {
        const D = { smith: this.supportDef('smith'), a: this.supportDef('apothecary'), p: this.supportDef('physician') }, S = D.smith;
        if (!S || !D.a || !D.p) return [];
        if (S.jobs.includes(id)) return [this.supportLevel('smith') === lv && lv % S.every === 0 && `強化の成功率が、${Math.round(lv / S.every * S.add * 100)} ポイント上がるようになった（上限 ${S.max * 100}%）`];
        if (id === 'apothecary') return [lv === D.a.cureGuard.level && `道具で治した直後の ${D.a.cureGuard.t} 秒間、同じ状態異常にかかりにくくなった`, lv === D.a.autoQuick.level && '道具の自動使用の間隔が短くなった'];
        if (id === 'physician') return [lv === D.p.ailmentShort.level && '状態異常の時間が短くなった', lv === D.p.autoHp.level && '自動で HP を回復する目安を、道具の画面で選べるようになった', lv === D.p.cureAll.level && '状態異常を治す道具で、全部の状態異常を治せるようになった', lv === D.p.revive.level && '蘇生の薬で戻る HP が増えた', lv === D.p.regen?.level && '歩いている間、HP が少しずつ回復するようになった'];
        return [];
    }
};
