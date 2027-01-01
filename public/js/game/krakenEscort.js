// 護衛（船旅）の依頼のうち、クラーケンから守るもの。GameEngine のメソッド（this は GameEngine）
//   戦いは js/game/krakenRaid.js、商人・体力バー・失敗・達成は js/game/shipEscort.js と同じ。ここでは、足が商人を狙う動きを足す:
//   E.every 秒ごとに、商人に届く足 1 本に赤い印が付いて伸びる → E.warn 秒のうちに攻撃が当たれば、引っこむ → 間に合わないと巻きつき、商人の体力が毎秒 E.drain 減る → その足に E.break のダメージか、足を倒すと外れる
//   数値は public/data/shops.json の ship_deck.deck.krakenEscort（すべて仮）。依頼は quests.json の目標 type: 'escort'・foe: 'kraken'。仕様は docs/map-spec.md「船のイベント」
import { plate, MARK_COLOR } from '/js/game/shipEscort.js';

const MAP = 'ship_kraken', MARK_Y = 3.4, HOLD_COLOR = 0xfacc15;   // 印の高さ・巻きついている間の印の色

export const krakenEscortMethods = {
    boardKrakenEscort(route) {
        const D = this.shipRaidDef(), E = D.krakenEscort;
        this.closeShopMenu();
        this.sound.playShipBoard?.();
        this.nav.stack.pop();   // travel.js の boardFerry と同じ
        const go = () => {
            this.shipRaid = { route, kind: 'kraken', wait: D.firstWait, cleared: false, escort: { hp: E.hp, npc: null, fx: [], cry: 0, next: E.first, grip: null } };
            this.enterMap(MAP, { message: 'クラーケンだ！ 商人を守れ！' });
        };
        const sea = () => this.playTravelEvent(D.kraken.event, go);   // 乗船の絵 → クラーケンの絵 → 船の上
        if (route.event?.image) this.playTravelEvent(route.event, sea); else sea();
    },

    // 商人に届く足か
    reachesVip(m, npc) { return Math.hypot(m.x - npc.x, m.z - npc.z) <= this.shipEscortDef().reach; },

    // 次の足を、どちらの近くに出すか: 商人に届く足が 1 本もなければ商人、あればプレイヤー（護衛でなければ、いつもプレイヤー）
    krakenFocus(K) {
        const npc = this.shipRaid.escort?.npc;
        return npc && !K.legs.some((L) => L.m.active && this.reachesVip(L.m, npc)) ? npc : this.player;
    },

    // この足が商人に巻きついていれば、その商人（足の見た目の、巻きつく相手）
    vipHeldBy(m) { const V = this.shipRaid?.escort; return V?.grip?.m === m && V.grip.held ? V.npc : null; },

    // 毎フレーム（krakenRaid.js の updateKraken）
    updateKrakenVip(alive, over, dt) {
        const V = this.shipRaid.escort, E = V && this.shipEscortDef();
        if (!V?.npc) return;
        if (over) { this.dropGrip(V); return; }
        if (!V.grip) {
            if ((V.next -= dt) > 0) return;
            const L = alive.filter(({ m }) => !(m.emerge > 0) && m.bossAtk.state !== 'wind' && this.grab?.m !== m && this.reachesVip(m, V.npc))[0];
            if (!L) return;
            const mark = plate(MARK_COLOR, 20);
            mark.scale.set(0.9, 0.9, 1); mark.material.rotation = Math.PI / 4;
            this.scene.add(mark); V.fx.push(mark);
            V.grip = { m: L.m, hp: L.m.hp, t: E.warn, held: false, mark };
            this.addPopup('足が商人を狙っている！ 印の足を攻撃しろ！', '#f87171', undefined, undefined, undefined, 2200);
            this.sound.playHurt?.();
        }
        const g = V.grip, m = g.m, st = m.bossAtk, hurt = g.hp - m.hp;
        g.mark.position.set(m.x, (m.floorY ?? 0) + MARK_Y, m.z);
        if (!m.active || hurt >= (g.held ? E.break : 1e-6)) {
            this.addPopup(g.held ? '商人を助けた！' : '足が引っこんだ！', '#fde68a', undefined, undefined, undefined, 1800);
            this.dropGrip(V);
            return;
        }
        Object.assign(st, { state: 'rest', timer: Math.max(st.timer, 0.3), atk: m.profile?.attacks?.find((a) => a.id === 'grab') ?? { id: 'grab' }, pos: { x: V.npc.x, z: V.npc.z } });   // 商人を狙っている間は、自分の攻撃をしない
        m.vipReach = !g.held;   // 見た目（krakenVisual.js）: 頭の上へ伸ばす
        if (this.grab) return;   // プレイヤーが巻きつかれている間は、待つ
        if (!g.held) {
            if ((g.t -= dt) > 0) return;
            g.held = true; g.hp = m.hp; g.mark.material.color.setHex(HOLD_COLOR);
            this.addPopup('商人が巻きつかれた！ 印の足を斬れ！', '#f87171', undefined, undefined, undefined, 2500);
            return;
        }
        V.hp = Math.max(0, V.hp - E.drain * dt);
        if (V.hp <= 0) this.failEscort();
    },

    // 商人を狙うのを、やめる
    dropGrip(V) {
        const g = V.grip;
        if (!g) return;
        g.m.vipReach = false;
        this.scene.remove(g.mark); g.mark.material.dispose();
        V.fx = V.fx.filter((s) => s !== g.mark);
        V.grip = null; V.next = this.shipEscortDef().every;
    },
};
