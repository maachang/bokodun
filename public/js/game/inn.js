// 宿屋に泊まる。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
// 宿の主人に話しかけて（E キー）、店のメニュー（shops.json の inn）から「泊まる」を選ぶ。HP・MP・スタミナが全回復する（状態異常は治さない）。
// 宿代は、場所で変わる（shops.json の priceRules。仮）。演出: 暗転 → 宿のジングル → 全回復 →「ゆっくり休んだ。全回復した」→ 明ける。
// ゲーム内の時間が進む処理は、時間の仕組みができてから。
import { pickByRules } from '/js/game/bgm.js';

const FADE_IN = 0.6, HOLD = 2.4, FADE_OUT = 0.8;   // 暗転・暗いまま（ジングルが鳴る）・明ける（秒）

export const innMethods = {
    // 今いる場所の宿代（shops.json の priceRules。当たらなければ price）
    innPrice(shop) {
        const base = pickByRules(shop.priceRules, this.currentMapId ?? '', this.bgmMapType, this.bgmMapName, 'price') ?? shop.price ?? 0;
        return this.innDiscount?.(base) ?? base;   // 冒険者ギルドのランクの割引（js/game/guildRank.js）
    },

    // 泊まる（店のメニューの「泊まる」）。{ ok, message }。全部満タンなら、お金は取らない
    stayAtInn(shop) {
        const p = this.player;
        if (p.hp >= p.maxHp && p.mp >= p.maxMp && p.stamina >= p.maxStamina) return { ok: false, message: '今は、休まなくても大丈夫そうだ' };
        const price = this.innPrice(shop);
        if ((p.gold ?? 0) < price) return { ok: false, message: `お金が足りません（宿代 ${price}G・所持 ${p.gold ?? 0}G）` };
        p.gold -= price;
        this.closeShopMenu();
        this.playStayScene(() => this.restoreAtInn());
        return { ok: true, message: '' };
    },

    // 全回復（HP・MP・スタミナ。状態異常は、治さない）
    restoreAtInn() {
        const p = this.player;
        p.hp = p.maxHp; p.mp = p.maxMp; p.stamina = p.maxStamina; p.staminaExhausted = false;
        this.clockAfterInnStay?.();   // 夕・夜なら、朝まで進む（js/game/clock.js）
        this.updateUI?.();
    },

    // 暗転 → ジングル → onRest（全回復）→ 明ける。演出中は、ゲームが止まる（travelScene と同じ）。Enter/Space/E/Esc/クリックで、飛ばせる
    playStayScene(onRest) {
        const el = document.createElement('div');
        el.style.cssText = 'position:fixed;inset:0;background:#000;z-index:300;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity ' + FADE_IN + 's;color:#f8fafc;font-size:22px;text-shadow:0 0 6px #000;';
        el.textContent = 'ゆっくり休んでいる…';
        document.body.appendChild(el);
        this.sound?.playInnJingle?.();
        let restored = false, finished = false;
        const rest = () => { if (!restored) { restored = true; onRest(); this.addPopup?.('ゆっくり休んだ。全回復した', '#86efac'); } };
        const finish = () => {
            if (finished) return;
            finished = true;
            rest();
            this.travelScene = null;
            el.style.transition = 'opacity ' + FADE_OUT + 's';
            el.style.opacity = '0';
            setTimeout(() => el.remove(), FADE_OUT * 1000 + 100);
        };
        this.travelScene = { skip: finish };
        el.onclick = finish;
        requestAnimationFrame?.(() => { el.style.opacity = '1'; });
        setTimeout(rest, (FADE_IN + 0.8) * 1000);   // 暗くなってしばらくして、回復する
        setTimeout(finish, (FADE_IN + HOLD) * 1000);
    }
};
