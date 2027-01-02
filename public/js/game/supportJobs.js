// 非戦闘職の効果（セージ・商人・レンジャー）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/character-spec.md「非戦闘職」。数値は combat.json の supportJobs（仮）。全部の非戦闘職が、同時に、そのまま効く（第一職業・サブに選ばなくてよい。ユーザー決定 2026-12-01）
//   ほかの非戦闘職: スカウト（mimic.js・chestLock.js・deepTraps.js）・薬師と医術師（inventory.js）
import { monsterAttackRate } from '/js/game/gear.js';

const ABILITY_TEXT = { elemental: '属性の魔法が効かない' };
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
        return [m.hardLimit && '弱い攻撃が通らない', m.ward && '結界を張る', m.reflectRate && '魔法を跳ね返す', m.profile?.guard && '正面は盾で防ぐ', ...immune].filter(Boolean).join('・');
    },

    // 左の「敵の情報」カードに出す文。{ name, hp, attack, guard }（分からないものは ''）
    foeCardText(card) {
        const m = card.monster, stats = this.knowsFoe('stats');
        return { name: m ? this.foeName(m) : card.name, hp: stats ? `${card.hp}/${card.maxHp}` : '', attack: stats && m?.attackPower ? `攻撃 ${Math.round(m.attackPower * monsterAttackRate(this, m))}` : '', guard: m && this.knowsFoe('guard') ? this.foeGuardText(m) : '' };
    },

    // ---- レンジャー ----
    rangerSense() { return step(this.supportDef('ranger')?.sense, this.supportLevel('ranger')); },   // 敵がミニマップに出る半径（マス。なければ 0）
    updateStealth() {   // 敵に気づかれる距離の倍率（js/monster/monsterSenses.js が見る）
        const s = this.supportDef('ranger')?.stealth;
        this.player.noticeRate = s && this.supportLevel('ranger') >= s.level ? s.rate : 1;
    },

    // ---- 商人（商人ギルドのランクの割合に足す。%）----
    merchantPerk(kind) { return step(this.supportDef('merchant')?.[kind], this.supportLevel('merchant')); },

    // レベルが上がって、新しく分かる・使えるようになったこと（訓練所の文に足す。なければ ''）
    supportNews(id, lv) {
        const sage = this.supportDef('sage'), ranger = this.supportDef('ranger'), merchant = this.supportDef('merchant');
        if (!sage || !ranger || !merchant) return '';
        const at = (kind) => (kind === 'merchant' ? this.rankDefs?.()?.merchantJobs : this.supportDef(kind).jobs)?.includes(id) && this.supportLevel(kind) === lv;
        const hit = (table) => (table.find(([need]) => need === lv) ?? [])[1], out = [];
        if (at('sage')) out.push(lv === sage.name && '敵の名前が分かるようになった', lv === sage.stats && '敵の HP と攻撃力が分かるようになった', lv === sage.guard && '敵の特殊な守りが分かるようになった');
        if (at('ranger')) out.push(hit(ranger.sense) && `${hit(ranger.sense)} マス以内の敵が、ミニマップに出るようになった`, lv === ranger.stealth.level && '敵に気づかれにくくなった');
        if (at('merchant')) out.push(hit(merchant.sell) && `売値が ${hit(merchant.sell)}% 上がるようになった`, hit(merchant.buy) && `道具屋の買値が ${hit(merchant.buy)}% 下がるようになった`);
        return out.filter(Boolean).join('。');
    }
};
