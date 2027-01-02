// 冒険者の能力値から、最大 HP・最大 MP・移動速度・スタミナを決める。GameEngine のメソッド（this は GameEngine）。
//   元になるのは、player の race（種族）・abilities（能力値）・jobs（第一職業とそのレベル。jobs.js）。式は rules.js（仕様: character-spec 2〜8 章）。
//   冒険者の作成画面ができるまでは、初期値は public/data/player.json（人間・平均・ファイター Lv1）。
import * as R from '/js/game/rules.js';
import { TEST_RUN_SPEED_SCALE } from '/js/game/constants.js';

export const characterMethods = {
    // 定義（combat・damageTable・jobs・races）を、式に渡す形にまとめる（読み込み後に 1 回）
    setRules(combat, table, jobs, races, maxLevel = 99) {
        this.rules = { combat, table, jobs, races, maxLevel };
    },

    // 初期の冒険者（player.json の race・abilities・job・level）を反映する
    applyCharacterDef(def) {
        const p = this.player;
        p.race = def.race;
        p.abilities = { ...def.abilities };
        p.jobs = { primary: def.jobs.primary, sub: def.jobs.sub ?? null, levels: { ...def.jobs.levels }, expStock: def.jobs.expStock ?? 0 };   // 職業（第一・サブ・レベル・経験値のストック）
        this.syncJob();   // 戦闘の式が見る player.job・player.level
        p.equip = { armor: null, helm: null, shield: null, accessory: null, ...def.equip };   // 防具（鎧・兜・盾）とアクセサリ
        p.owned = { ...(def.owned ?? {}) };   // 持っている武器・防具: ID → 購入時に決めた重さ（gear.js）
        p.unknown = [];   // 未鑑定の品（js/game/unidentified.js）
        p.accessories = [...(def.accessories ?? [])];   // 持っているアクセサリの ID（accessory.js）
        this.startGearDefs = def.startGear;   // 第一職業ごとの最初の装備（js/game/jobGear.js）
        p.gold = def.gold ?? 0;   // 最初の所持金（player.json。保存データに所持金があれば、そちらが優先）
        p.inventory = { ...(def.inventory ?? {}) };   // 所持品（道具）: ID → 個数（inventory.js）
        p.magics = [...(def.magics ?? [])];   // 覚えている魔法（呪文の ID）。ストックに入れられるのは、覚えた呪文だけ
    },

    // 最大 HP・MP・移動速度・最大スタミナを、能力値・職業・レベルから決め直す。fill が true なら、HP・MP・スタミナを満タンにする（そうでなければ、最大値を超えないように丸める）
    recomputeStats(fill = false) {
        const p = this.player, d = this.rules;
        if (!d || !p.abilities) return;
        const job = d.jobs[p.job];
        const ab = this.effAbilities();   // アクセサリの補正込みの能力値（accessory.js）
        const hm = R.maxHpMp(d, p.race, ab, p.level, job);
        const sp = R.moveSpeed(d, ab.agi);
        const side = R.sideBoost(d, p.jobs?.levels, p.job);   // メイン以外の戦闘職の底上げ
        p.maxHp = this.accMaxHp(hm.hp + side.hp.add);
        p.maxMp = this.accMaxMp(hm.mp + side.mp.add);
        p.maxStamina = R.staminaStats(d, ab, p.level, 0, this.loadRatio()).max + side.stamina.add;
        this.updateStealth?.();   // レンジャー（js/game/supportJobs.js）
        const slow = R.loadSlowRatio(d, this.loadRatio());   // 積載の限界を超えると、歩く速さ・ダッシュが下がる
        p.speed = sp.walk * slow * this.accSpeedRate();
        p.runSpeed = sp.run * slow * this.accSpeedRate() * TEST_RUN_SPEED_SCALE;   // テスト用の倍率を掛けてある
        if (fill) { p.hp = p.maxHp; p.mp = p.maxMp; p.stamina = p.maxStamina; }
        else { p.hp = Math.min(p.hp, p.maxHp); p.mp = Math.min(p.mp, p.maxMp); p.stamina = Math.min(p.stamina, p.maxStamina); }
    },

    // MP の自然回復（毎フレーム。量は、レベルで決まる。game.js の update から）
    regenMp(dt) {
        const p = this.player;
        if (this.rules && p.mp < p.maxMp) p.mp = Math.min(p.maxMp, p.mp + R.mpRegen(this.rules, p.level) * dt);
    },

    // ---- 武器・魔法（式は rules.js）----

    // 武器の重さ。持っている武器は、購入時に選んだ重さ。持っていないもの（素手など）は、購入で選べる範囲（weightRange）のうち、筋力で持てる最大（鈍器は 1.5 倍）
    weaponWeight(item) {
        const own = this.player.owned?.[item.id];
        if (own !== undefined) return own;
        const [lo, hi] = item.weightRange ?? [1, 1];
        const limit = R.equipWeightLimit(this.rules, this.player.abilities.str, item.blunt);
        return Math.max(lo, Math.min(hi, Math.floor(limit)));
    },

    // 筋力で持てるか。持っている武器は、選んだ重さで判定する。持っていないものは、最小の重さが、持てる上限以下か
    canCarry(item) {
        if (!this.rules || !item?.weightRange) return true;
        const limit = R.equipWeightLimit(this.rules, this.player.abilities.str, item.blunt);
        const own = this.player.owned?.[item.id];
        return (own !== undefined ? own : item.weightRange[0]) <= limit;
    },

    // 攻撃 1 回の結果。{ kind, damage }。呪いの間は、ダメージが下がる（curse の scale）
    // 武器・防具の +値（0〜plusMax）。player.plus: 装備 ID → +値。鍛冶屋の強化（js/game/smith.js）で付く
    weaponPlus(id) { return this.player.plus?.[id] ?? 0; },
    // 画面に出す名前。武器・防具は +値があれば「ロングソード+2」
    itemLabel(it) { const n = this.weaponPlus(it.id); return n > 0 ? `${it.name}+${n}` : it.name; },
    givePlus(id, n) {
        const max = this.rules.combat.plusMax ?? 3;
        this.player.plus = { ...(this.player.plus ?? {}), [id]: Math.max(0, Math.min(max, n | 0)) };
    },

    // 画面に出すクリティカル率（%）と、シーフ系の「軽い武器」の条件。その武器を、その重さで持ったときの積載で計算する（ミス・1 ゾロは含めない）。杖など、クリティカルを使わないものは null
    //   { rate, light: 軽い武器か（シーフ系の刃物だけ。ほかは null）, limit: 軽い武器になる重さの上限 }
    weaponCritInfo(item, weight = this.weaponWeight(item)) {
        const d = this.rules, p = this.player, attack = this.weaponClasses?.[item?.weaponClass]?.attack;
        if (!d || !p.abilities || !item?.dice || (attack !== 'melee' && attack !== 'shoot')) return null;
        const job = d.jobs[p.job], str = this.effAbilities().str, limit = str * d.combat.lightWeaponMaxRatio;
        const load = attack === 'melee' ? (this.gearParts().reduce((s, g) => s + g.weight, 0) + weight) / R.loadLimit(d, str, p.level) : this.loadRatio();
        const ja = this.jobAttack(item, weight);
        const rate = Math.min(d.combat.critCap ?? 100, R.critRate(d, job, ja.critBlunt ? { ...item, blunt: true } : item, weight, str, load, p.level, this.weaponPlus(item.id)));
        return { rate: Math.round(rate), light: job?.thiefFamily && !item.blunt ? weight <= limit : null, limit: Math.floor(limit * 10) / 10 };
    },
    weaponCritText(item, weight) {
        const c = this.weaponCritInfo(item, weight);
        const note = this.jobWeaponNote(item, weight);   // 職業の装備の条件
        if (!c) return note;
        return `クリティカル ${c.rate}%` + (c.light === null ? '' : c.light ? '　軽い（シーフ系の得意）' : `　重い（${c.limit} 以下で得意）`) + (note ? `　${note}` : '');
    },

    rollWeaponAttack(weapon, opt = {}) {
        const p = this.player, d = this.rules, ab = this.effAbilities(), ja = this.jobAttack(weapon);   // ja: 職業の装備の条件（js/game/jobGear.js）
        const r = R.resolveAttack(d, { weapon, critBlunt: ja.critBlunt, weight: this.weaponWeight(weapon), lv: p.level, job: d.jobs[p.job], str: ab.str, dex: ab.dex, loadRatio: this.loadRatio(), plus: this.weaponPlus(weapon.id) }, opt);   // lv は ctx に入っている
        if (ja.rate < 1 && r.kind !== 'miss') r.damage = Math.max(1, Math.floor(r.damage * ja.rate));
        const jr = d.jobs[p.job]?.attackRate;   // 上位職の上乗せ（ナイト系・ニンジャの攻撃。弓にも効く）
        if (jr && r.kind !== 'miss') r.damage = Math.round(r.damage * jr);
        const c = p.status?.curse;
        if (c?.t > 0) r.damage = Math.floor(r.damage * (c.scale ?? 0.7));
        const up = p.buffs?.attackRate;   // エンチャント: 武器の攻撃が強くなる（武器だけ）
        if (up?.t > 0) r.damage = Math.floor(r.damage * up.rate);
        const dark = (this.accRate?.('weaponPower') ?? 1) * (this.cursedWeaponRate?.(weapon) ?? 1);   // 呪いのアクセサリ・防具（js/game/curse.js）と、呪いの武器（js/game/curseGear.js）
        if (dark !== 1 && r.kind !== 'miss') r.damage = Math.round(r.damage * dark);
        return r;
    },

    // 魔法の消費 MP・失敗率・威力。魔法力の元は、攻撃魔法は知力、回復・補助魔法は精神力（補助は、仕様に定めがないので、回復と同じ）
    spellStat(spell) {
        const ab = this.effAbilities();
        return spell.magicKind === 'attack' ? ab.intel : ab.mnd;
    },
    spellCost(spell) {
        const p = this.player;
        const job = this.rules.jobs[p.job], cost = R.magicCost(this.rules, spell, this.spellStat(spell), p.level, job);
        return this.accSpellCost(job?.spellCostRate ? Math.max(1, Math.round(cost * job.spellCostRate)) : cost);   // spellCostRate: 上位職の上乗せ（全部の魔法）
    },
    spellFailRate(spell) {
        const p = this.player;
        return R.magicFailRate(this.rules, spell, this.spellStat(spell), p.level, this.rules.jobs[p.job]);
    },
    // 威力（攻撃魔法は、杖のダイスの結果を足す。回復魔法は、足さない）
    rollSpellPower(spell) {
        const p = this.player, focus = spell.magicKind === 'attack' ? this.getFocusItem() : null;
        const rod = focus?.dice ? R.rollDice(focus.dice.n, focus.dice.m).total : 0;
        const job = this.rules.jobs[p.job], rate = (spell.magicKind === 'attack' ? job?.spellRate : job?.healRate) ?? 1;   // 上位職の上乗せ（攻撃魔法・回復魔法）
        return this.accSpellPower(Math.round(R.rollMagicPower(this.rules, spell, p.level, job, rod) * rate));   // エンチャントは、武器だけ（魔法の威力は上げない。ユーザー決定 2026-11-26）
    },

    // 回復魔法が、使う意味のない状態（満タン）なら、その理由。使えるなら null
    selfSpellUseless(spell) {
        const p = this.player;
        if (spell.type === 'utility') return '宝箱の前で、Eキーの画面から使います';   // アンロック・トラップ（js/game/chestLock.js）
        if (spell.effect?.type === 'search') return this.searchUseless(spell.effect);   // サーチ: もっと広い効果が続いている間は、使わない
        if (spell.type !== 'heal') return null;
        if (spell.target === 'status') return (p.status?.poison?.t > 0 || p.status?.venom?.t > 0) ? null : '毒にかかっていません';   // キュアーポイズン
        if (spell.target === 'stamina') return (p.stamina >= p.maxStamina && !p.staminaExhausted) ? 'スタミナは満タンです' : null;
        return p.hp >= p.maxHp ? 'HPは満タンです' : null;
    },

    // 補助魔法の、効果の秒数
    supportSeconds(spell) {
        const p = this.player, e = spell.effect, pa = e.perAbility;   // 能力でも伸びる（フライ: 知力が 10 を超えた分 × 1 秒。2026-12-09 草案・仮。アクセサリ込みの能力値）
        return Math.round(e.duration + (e.perLevel ?? 0) * p.level + (pa ? Math.max(0, (this.effAbilities()[pa.key] ?? 0) - pa.base) * pa.per : 0));   // フライは、基本 30 秒に、レベルと能力で伸びる（草案）
    },

    // 攻撃以外の魔法の、効果の説明文（ストックの画面用）。dice: 回復のダイスの表記
    selfSpellText(spell, dice) {
        const e = spell.effect;
        switch (e?.type) {
            case 'staminaCostRate': return `${this.supportSeconds(spell)}秒間 スタミナ消費 ×${e.rate}`;
            case 'attackRate': return `${this.supportSeconds(spell)}秒間 武器のダメージ ×${e.rate}・ゴーストにも効く`;
            case 'defenseRate': return `${this.supportSeconds(spell)}秒間 防御 ×${e.rate}`;
            case 'moveSpeedRate': return `${this.supportSeconds(spell)}秒間 移動の速さ ×${e.rate}`;
            case 'fly': return `${this.supportSeconds(spell)}秒間 空中に浮く`;
            case 'light': return `${this.supportSeconds(spell)}秒間 暗い所を明るくする`;
            case 'search': return `${this.supportSeconds(spell)}秒間 周り${this.searchRadius(e)}マスを探す`;
            case 'cureStatus': return '毒と猛毒を治す';
        }
        if (spell.magicKind === 'utility') return '宝箱の画面から使う';   // アンロック・トラップ
        return `${spell.target === 'stamina' ? 'スタミナ' : 'HP'}回復 ${dice}`;
    },

    // 自分に使う魔法（回復: HP またはスタミナを power だけ回復。補助: 効果を、決まった時間つける）
    castSelfSpell(spell, power) {
        const p = this.player;
        if (spell.type === 'heal' && spell.target === 'stamina') {
            const before = p.stamina;
            p.stamina = Math.min(p.maxStamina, p.stamina + power);
            if (p.staminaExhausted && p.stamina >= p.maxStamina * this.staminaDef.resumeRatio) p.staminaExhausted = false;
            this.addPopup(`スタミナ +${Math.round(p.stamina - before)}`, '#facc15');
        } else if (spell.type === 'heal' && spell.target === 'status') {
            delete p.status.poison; delete p.status.venom;   // 毒と猛毒を治す
            this.addPopup('毒が治った', '#c084fc');
        } else if (spell.type === 'heal') {
            const before = p.hp;
            p.hp = Math.min(p.maxHp, p.hp + Math.max(1, Math.floor(power * (this.accRate?.('healHp') ?? 1))));
            this.addPopup(`HP +${Math.round(p.hp - before)}`, '#4ade80');
        } else if (spell.effect?.type === 'search') {   // サーチ（js/game/search.js）
            this.addPopup(`${spell.name}！ 半径${this.startSearch(spell.effect)}マス ${spell.effect.duration}秒`, '#60a5fa');
        } else if (spell.effect) {
            const sec = this.supportSeconds(spell);
            p.buffs = { ...p.buffs, [spell.effect.type]: { t: sec, rate: spell.effect.rate, restore: spell.effect.restore, minFar: spell.effect.minFar } };   // 同じ効果は、時間をつけ直す（重ね掛けなし）
            this.addPopup(`${spell.name}！ ${sec}秒`, '#60a5fa');
        }
        if (spell.style && this.spellEffects) this.spellEffects.selfCast(spell.style, p.x, p.z, { color: spell.color, scale: spell.scale ?? 1, speed: spell.speed ?? 1 });   // コードで描く演出（selfSpellEffect.js）
        else this.particles.spawnBurst(p.x, 1.0, p.z, parseInt(spell.color.slice(1), 16), 14, 3.0);
        if (this.sound.playSelfSpell) this.sound.playSelfSpell(spell.sound); else this.sound.playHeal?.();   // 魔法ごとの音（audioSpellFx.js）
    },

    // デバッグ・テスト用: 使える魔法を、全部覚えている状態にする
    giveAllMagics() {
        this.player.magics = Object.values(this.items).filter((i) => i.kind === 'spell').map((i) => i.id);
        this.updateEquipHud();
    },

    // ---- 魔法を覚える（魔法ギルドで買う／宝箱などで取得する）----
    isSpellLearned(id) {
        return this.player.magics.includes(id);
    },

    // 魔法を覚える。{ ok, message }
    learnSpell(id) {
        const it = this.items[id];
        if (!it || it.kind !== 'spell') return { ok: false, message: '覚えられません' };
        if (this.isSpellLearned(id)) return { ok: false, message: `${it.name}は、すでに覚えています` };
        this.player.magics.push(id);
        this.updateEquipHud();
        return { ok: true, message: `${it.name}を覚えました` };
    },

    // 買えない理由（売り物の requires。その店の jobGroups の職業でないと買えない）。買えるなら null
    spellBuyBlock(good, shop) {
        const grp = good.requires?.group;
        if (!grp) return null;
        const jobs = shop?.jobGroups?.[grp] ?? [];
        if (jobs.includes(this.player.job)) return null;
        return `${good.name}は、${shop?.groupNames?.[grp] ?? '特定'}の職業でないと買えません`;
    },

    // 魔法ギルドで買う（good = shops.json の goods の 1 件。spellId と price。shop は、その店の定義で、購入条件に使う）。買い切りで、売れない
    buySpell(good, shop) {
        const p = this.player;
        const block = this.spellBuyBlock(good, shop);
        if (block) return { ok: false, message: block };
        if (this.isSpellLearned(good.spellId)) return { ok: false, message: `${good.name}は、すでに覚えています` };
        if ((p.gold ?? 0) < good.price) return { ok: false, message: `お金が足りません（${good.price}G・所持 ${p.gold ?? 0}G）` };
        const r = this.learnSpell(good.spellId);
        if (r.ok) { p.gold -= good.price; this.updateUI?.(); this.sound?.playCoin?.(); }
        return r.ok ? { ok: true, message: `${good.name}を買って、覚えました（${good.price}G）` } : r;
    }
};
