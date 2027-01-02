// 所持品（道具）: 持つ・買う・使う。GameEngine のメソッド（this は GameEngine）。
//   仕様: docs/item-spec.md 1 章（所持品: 種類 99・各 99 個まで）・5 章（最小セット: 回復量は、重さ＋ダイスをダメージ表に通す）。データは items.json の consumable・key。
//   player.inventory = { アイテム ID: 個数 }（保存データの inventory と同じ形）。
//   使うのは「道具」ダイアログから（失敗しない）。自動使用（item-spec 4 章）・預かり・売却は、仕様が未決なので、まだない。
//   武器・防具の所持（持っているものだけ装備できる）は、まだない（いまは、定義済みの全部から選べる）。
import * as R from '/js/game/rules.js';

export const MAX_KINDS = 99;   // 持てる種類
export const MAX_COUNT = 99;   // 1 種類ごとの個数

export const inventoryMethods = {
    itemCount(id) {
        return this.player.inventory[id] ?? 0;
    },

    // 持ち物に足す。実際に足せた個数を返す（種類・個数の上限まで）
    addItem(id, n = 1) {
        const inv = this.player.inventory;
        if (!(id in inv) && Object.keys(inv).length >= MAX_KINDS) return 0;
        const added = Math.max(0, Math.min(n, MAX_COUNT - (inv[id] ?? 0)));
        if (added > 0) { inv[id] = (inv[id] ?? 0) + added; this.questChanged?.(); }   // 集める依頼の進み具合は、持ち物の数（js/game/quest.js）
        return added;
    },

    // 持ち物から減らす。足りなければ false
    removeItem(id, n = 1) {
        const inv = this.player.inventory;
        if ((inv[id] ?? 0) < n) return false;
        inv[id] -= n;
        if (inv[id] <= 0) delete inv[id];
        this.questChanged?.();   // 集める依頼の進み具合は、持ち物の数（js/game/quest.js）
        return true;
    },

    // 道具屋・神殿で買う（good = shops.json の goods の 1 件。itemId と price）。{ ok, message }
    buyItem(good) {
        const p = this.player, it = this.items[good.itemId];
        if (!it) return { ok: false, message: '買えません' };
        if (this.itemCount(good.itemId) >= MAX_COUNT) return { ok: false, message: `${it.name}は、これ以上持てません（${MAX_COUNT} 個まで）` };
        if (!(good.itemId in p.inventory) && Object.keys(p.inventory).length >= MAX_KINDS) return { ok: false, message: `持てる種類が、いっぱいです（${MAX_KINDS} 種類まで）` };
        const price = this.shopPrice?.(good.price) ?? good.price;   // 商人ギルドのランクの割引（js/game/guildRank.js）
        if ((p.gold ?? 0) < price) return { ok: false, message: `お金が足りません（${price}G・所持 ${p.gold ?? 0}G）` };
        p.gold -= price;
        this.addItem(good.itemId, 1);
        this.updateUI?.();   // 所持金の表示
        this.sound?.playCoin?.();
        return { ok: true, message: `${it.name}を買いました（${price}G・所持 ${this.itemCount(good.itemId)} 個）` };
    },

    // 回復道具の効果の倍率（薬師・医術師のレベルで増える。jobs.json の healItemRatePerLevel。魔法のヒールには掛けない）
    healItemRate() {
        let rate = 1;
        for (const [id, lv] of Object.entries(this.player.jobs.levels)) rate += lv * (this.rules.jobs[id]?.healItemRatePerLevel ?? 0);
        return rate;
    },

    // 回復量（重さ＋ダイスを、ダメージ表に通す。道具にレベル加算はない）× 薬師・医術師の倍率
    // HP の回復量（呪いのアクセサリで減る。js/game/curse.js）
    rollHealHp(effect) { return Math.max(1, Math.floor(this.rollHealAmount(effect) * (this.accRate?.('healHp') ?? 1))); },

    rollHealAmount(effect) {
        const r = R.rollDice(effect.dice.n, effect.dice.m);
        return Math.floor(R.tableValue(this.rules, effect.weight, r.total + effect.dice.k) * this.healItemRate());
    },

    // 道具を使う。使えた（効果が出た）ときだけ、1 個減る。{ ok, message }
    useItem(id) {
        const it = this.items[id], p = this.player, e = it?.effect;
        if (!it || !e || this.itemCount(id) < 1) return { ok: false, message: '使えません' };
        const done = (message) => { this.removeItem(id, 1); this.updateEquipHud(); this.updateUI?.(); return { ok: true, message }; };   // 一時停止中（ダイアログ）も、HP などの表示を更新する
        if (String(e.type).startsWith('cure_')) {   // 医術師 Lv30: どの治す道具でも、全部治る（js/game/supportJobs.js）
            const all = this.cureEverything?.();
            if (all) { this.guardAfterCure(all); return all.length ? done(`${it.name}を使いました（状態異常が、すべて治りました）`) : { ok: false, message: '治す状態異常がありません' }; }
        }
        switch (e.type) {
            case 'heal_hp': {
                if (p.hp >= p.maxHp) return { ok: false, message: 'HPは満タンです' };
                const before = p.hp; p.hp = Math.min(p.maxHp, p.hp + this.rollHealHp(e));
                return done(`${it.name}を使いました（HP +${Math.round(p.hp - before)}）`);
            }
            case 'heal_mp': {
                if (p.mp >= p.maxMp) return { ok: false, message: 'MPは満タンです' };
                const before = p.mp; p.mp = Math.min(p.maxMp, p.mp + this.rollHealAmount(e));
                return done(`${it.name}を使いました（MP +${Math.round(p.mp - before)}）`);
            }
            case 'heal_stamina': {   // 回復停止（敵の攻撃）も打ち消す
                if (p.stamina >= p.maxStamina && !p.staminaExhausted) return { ok: false, message: 'スタミナは満タンです' };
                const before = p.stamina; p.stamina = Math.min(p.maxStamina, p.stamina + this.rollHealAmount(e));
                p.staminaPause = 0;
                if (p.staminaExhausted && p.stamina >= p.maxStamina * this.staminaDef.resumeRatio) p.staminaExhausted = false;
                return done(`${it.name}を使いました（スタミナ +${Math.round(p.stamina - before)}）`);
            }
            case 'eat': {   // 肉を食べる: HP・スタミナ（竜の肉は MP も）が、同時に回復する。どれも回復できないときは、使わない（js/game/itemDefs.js・scripts/gen_materials.py。数値は草案・仮）
                const got = [];
                if (e.hp && p.hp < p.maxHp) { const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + this.rollHealHp(e.hp)); got.push(`HP +${Math.round(p.hp - b)}`); }
                if (e.mp && p.mp < p.maxMp) { const b = p.mp; p.mp = Math.min(p.maxMp, p.mp + this.rollHealAmount(e.mp)); got.push(`MP +${Math.round(p.mp - b)}`); }
                if (e.stamina && (p.stamina < p.maxStamina || p.staminaExhausted)) {
                    const b = p.stamina; p.stamina = Math.min(p.maxStamina, p.stamina + this.rollHealAmount(e.stamina)); p.staminaPause = 0;
                    if (p.staminaExhausted && p.stamina >= p.maxStamina * this.staminaDef.resumeRatio) p.staminaExhausted = false;
                    got.push(`スタミナ +${Math.round(p.stamina - b)}`);
                }
                if (!got.length) return { ok: false, message: 'いまは食べる必要がありません（満タンです）' };
                return done(`${it.name}を食べました（${got.join('・')}）`);
            }
            case 'regen_boost':   // 疲労回復の香: 一定時間、スタミナの自然回復が増える。回復遅延も打ち消す
                p.buffs = { ...p.buffs, staminaRegenRate: { t: e.duration, rate: e.rate } };
                if (e.cureRegenDelay) p.staminaPause = 0;
                return done(`${it.name}を使いました（${e.duration}秒間、スタミナの回復が ${e.rate} 倍）`);
            case 'smoke':   // 煙玉（盗賊の道具）: 一定時間、敵がこちらを見失う（追ってくる敵も、見失って未発見に戻る。攻撃されると、また気づく。ボス・常に気づく敵には効かない。草案・仮）
                p.buffs = { ...p.buffs, smoke: { t: e.duration } };
                return done(`${it.name}を投げました（${e.duration}秒間、敵に見つかりにくくなります）`);
            case 'enchant':   // エンチャントの粉: 一定時間、武器に魔法の力が宿り、ゴーストなどに効く（攻撃力は上がらない。js/game/elementAttack.js。数値は仮）
                p.buffs = { ...p.buffs, enchant: { t: e.duration } };
                return done(`${it.name}を使いました（${e.duration}秒間、武器がゴーストなどに効きます）`);
            case 'light':   // たいまつ: 一定時間、暗さ（夜・暗い洞窟）で悪くなった視界を戻す（魔法のライトと同じ効果。js/game/timeLight.js）
                p.buffs = { ...p.buffs, light: { t: e.duration, restore: e.restore, minFar: e.minFar } };
                return done(`${it.name}をともしました（${e.duration}秒間、明るくなります）`);
            case 'search': {   // 探しの粉・鈴・水晶: 一定時間、周りの敵・罠・宝箱が、ミニマップに出る（js/game/search.js。草案・仮）
                const useless = this.searchUseless(e);
                if (useless) return { ok: false, message: useless };
                return done(`${it.name}を使いました（${e.duration}秒間、周り ${this.startSearch(e)} マスの敵・罠・宝箱が、ミニマップに出ます）`);
            }
            case 'cure_poison': case 'cure_venom': {   // 毒消し: 毒を治す。猛毒は、薬師 Lv20 以上か医術師だけが治せる（venomRequires）。猛毒消し: 誰でも、毒と猛毒を治す（docs/item-spec.md 3 章）
                const poison = p.status?.poison?.t > 0, venom = p.status?.venom?.t > 0;
                if (!poison && !venom) return { ok: false, message: '毒にかかっていません' };
                const canVenom = e.type === 'cure_venom' || (e.venomRequires ?? []).some((q) => (p.jobs?.levels?.[q.job] ?? 0) >= q.level);
                if (venom && !canVenom && !poison) return { ok: false, message: '猛毒には、この毒消しは効きません（猛毒消しが必要です）' };
                if (poison) delete p.status.poison;
                if (venom && canVenom) delete p.status.venom;
                this.guardAfterCure?.(['poison']);
                return done(`${it.name}を使いました（${venom && !canVenom ? '毒が治りました。猛毒は残っています' : venom && poison ? '毒と猛毒が治りました' : venom ? '猛毒が治りました' : '毒が治りました'}）`);
            }
            case 'cure_paralysis':
                if (!(p.status?.paralysis?.t > 0)) return { ok: false, message: '麻痺していません' };
                delete p.status.paralysis;
                this.guardAfterCure?.(['paralysis']);
                return done(`${it.name}を使いました（麻痺が治りました）`);
            case 'revive': return { ok: false, message: '蘇生の薬は、倒れたときに使う道具です。「自動使用」を ON にしておくと、倒れたときに自動で使われます' };
            case 'return_town': {   // 帰還の石: 最後にセーブしたギルドの前へ戻る（死んだときの復活先と同じ。HP などはそのまま。草案・仮）
                const to = this.guildRespawnId();
                if (this.currentMapId === to) return { ok: false, message: 'ここが、戻る先です（最後にセーブしたギルド）' };
                if (this.beingChased?.()) return { ok: false, message: '守衛に追われていて、使えません' };   // js/game/theft.js
                if (p.isFalling || p.dying) return { ok: false, message: 'いまは使えません' };
                this.ui?.closeWin?.();   // 道具の画面を閉じて、戻る（マップを読み込み直す）
                this.returnToGuild(to);
                return done(`${it.name}を使いました（光に包まれて、ギルドへ戻ります）`);
            }
            default: return { ok: false, message: 'いまは使えません' };
        }
    }
};
