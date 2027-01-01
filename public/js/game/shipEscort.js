// 護衛（船旅）の依頼。GameEngine のメソッド（this は GameEngine）
//   渡し場で「護衛の船に乗る」を選ぶと、必ず海賊に襲われる（戦い・船頭・宝箱は js/game/shipRaid.js と同じ）。甲板の商人を守りきって、目的の港に着くと達成。
//   海賊は、段階ごとに E.raiders 人が商人を狙う（頭の上に印）。プレイヤーの攻撃が当たると、プレイヤーを追う。
//   商人の体力がなくなると、船は港へ引き返す（依頼は続き、期限内なら、何度でもやり直せる）。
//   数値は public/data/shops.json の ship_deck.deck.escort（すべて仮）。依頼は quests.json の目標 type: 'escort'。仕様は docs/map-spec.md「船のイベント」
import * as THREE from '/js/three.module.js';

const BAR_W = 1.6, BAR_H = 0.16, CRY = 3;   // 体力バーの大きさ・商人を狙う海賊の印の色・「襲われている」を出す間隔（秒）

export const MARK_COLOR = 0xff3b30;

// 壁や人に隠れない、単色の板（体力バー・印。js/game/krakenEscort.js も使う）
export function plate(color, order) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, depthWrite: false, fog: false, transparent: true }));
    s.renderOrder = order;
    return s;
}

export const shipEscortMethods = {
    shipEscortDef() { const D = this.shipRaidDef(); return this.shipRaid?.kind === 'kraken' ? D?.krakenEscort : D?.escort; },

    // この渡し場（店の ID）から出る、護衛の依頼の目標（受けていない・依頼主の話を聞く前・もう送り届けた、は null）
    escortQuest(shopId) {
        const cur = this.questState?.().current, def = cur && this.questDef(cur.id), o = def?.objective;
        return o?.type === 'escort' && o.shop === shopId && !this.questNeedsMeet?.(def, cur) && (cur.progress ?? 0) < 1 ? o : null;
    },

    // 渡し場の行き先の一覧の、先頭に足す選択肢（なければ空）
    escortChoices(shopId, routes) {
        const o = this.escortQuest(shopId);
        return o ? [{ label: `護衛の船に乗る（${routes[0].name}へ）`, act: () => (o.foe === 'kraken' ? this.boardKrakenEscort(routes[0]) : this.boardEscort(routes[0])) }] : [];
    },

    boardEscort(route) {
        const E = this.shipEscortDef();
        this.closeShopMenu();
        this.sound.playShipBoard?.();
        this.nav.stack.pop();   // travel.js の boardFerry と同じ
        const go = () => {
            this.shipRaid = { route, captain: false, waves: [...E.waves], next: 0, wait: this.shipRaidDef().firstWait, cleared: false, escort: { hp: E.hp, npc: null, fx: [], cry: 0 } };
            this.enterMap('ship_raid', { message: '海賊船だ！ 商人を守れ！' });
        };
        const raid = () => this.showPirateShip(go);   // 乗船の絵 → 海賊船の絵 → 船の上
        if (route.event?.image) this.playTravelEvent(route.event, raid); else raid();
    },

    // 段階ごとの海賊を出したとき（shipRaid.js の spawnBoarders）: 先頭から E.raiders 人が、商人を狙う
    assignRaiders(list) {
        const V = this.shipRaid?.escort;
        if (!V) return;
        for (const m of list.slice(0, this.shipEscortDef().raiders)) {
            m.raid = { hp: m.hp, t: this.shipEscortDef().every };
            m.raid.mark = plate(MARK_COLOR, 20);
            m.raid.mark.scale.set(0.5, 0.5, 1); m.raid.mark.material.rotation = Math.PI / 4;
            this.scene.add(m.raid.mark); V.fx.push(m.raid.mark);
        }
    },

    // この海賊が狙う商人（狙っていなければ null）。攻撃を受けた海賊は、プレイヤーを追う
    raidTarget(m) {
        if (!m.raid) return null;
        const npc = this.shipRaid?.escort?.npc;
        if (npc && m.active && m.hp >= m.raid.hp && !this.shipRaid.failed) return npc;
        this.scene.remove(m.raid.mark);
        m.raid = null;
        return null;
    },

    // 商人のそばに着いた海賊: 止まって、E.every 秒ごとに斬りつける。まだ遠ければ false
    strikeVip(m, npc, dt) {
        const E = this.shipEscortDef(), V = this.shipRaid.escort;
        if (Math.hypot(npc.x - m.x, npc.z - m.z) > E.reach) return false;
        m.state = 'chase'; m.lostTimer = 0;
        if (m.stunTimer > 0.06) return true;   // ひるんでいる間は、斬れない
        m.stunTimer = 0.05;   // 自分の判断では動かないようにする（shipRaid.js の walkBoarder と同じ）
        if ((m.raid.t -= dt) > 0) return true;
        m.raid.t = E.every;
        V.hp = Math.max(0, V.hp - E.hit);
        this.sound.playHurt?.();
        this.particles?.spawnBurst(npc.x, (npc.floorY ?? 0) + 1.2, npc.z, 0xef4444, 8, 2.5);
        if (V.cry <= 0) { V.cry = CRY; this.addPopup('商人が襲われている！', '#f87171', undefined, undefined, undefined, 1800); }
        if (V.hp <= 0) this.failEscort();
        return true;
    },

    // 毎フレーム（shipRaid.js の updateShipRaid）: 商人を出す・体力バーと印を動かす
    updateEscort(dt) {
        const V = this.shipRaid.escort, E = this.shipEscortDef();
        if (!V) return;
        if (!V.npc) {
            V.npc = this.addNpc({ id: E.npc, x: E.spot[0], z: E.spot[1], wanderRadius: 0 }, this.currentTileSize || 4);
            V.npc.lines = E.lines;
            V.back = plate(0x1f2937, 20); V.bar = plate(0x22c55e, 21);
            for (const s of [V.back, V.bar]) { this.scene.add(s); V.fx.push(s); }
        }
        if (this.shipRaid.cleared && !V.calm) { V.calm = true; V.npc.lines = E.afterLines; V.npc.currentLine = null; }
        V.cry -= dt;
        const n = V.npc, y = (n.floorY ?? 0) + 2.7, rate = V.hp / E.hp;
        V.back.scale.set(BAR_W + 0.08, BAR_H + 0.08, 1); V.back.position.set(n.x, y, n.z);
        V.bar.scale.set(Math.max(0.001, BAR_W * rate), BAR_H, 1); V.bar.position.set(n.x, y, n.z);
        V.bar.material.color.setHex(rate > 0.5 ? 0x22c55e : rate > 0.25 ? 0xfacc15 : 0xef4444);
        for (const m of this.monsters) if (m.raid && this.raidTarget(m)) m.raid.mark.position.set(m.x, (m.floorY ?? 0) + 2.8, m.z);
    },

    // 商人の体力がなくなった: 船は港へ引き返す（依頼は続く）
    failEscort() {
        const R = this.shipRaid, E = this.shipEscortDef(), back = this.shops[E.backShop].routes[0];
        if (R.failed || this.player.dying) return;
        R.failed = true; this.grab = null;
        this.playTravelEvent({ ...back.event, caption: E.failText }, () => this.enterMap(back.nextMap, back));
    },

    // 勝って、船頭に話して港へ向かった: 依頼の目標を達成する
    escortArrived() {
        const V = this.shipRaid?.escort, cur = this.questState?.().current;
        if (!V || !cur || this.questDef(cur.id)?.objective.type !== 'escort') return;
        cur.progress = 1;
        this.addPopup('商人を送り届けた！ ギルドの受付に報告しよう', '#fde68a', undefined, undefined, undefined, 3500);
        this.questChanged();
    },

    // 船を離れた（shipRaid.js の endShipRaid）: 体力バーと印を片付ける
    clearEscort() { for (const s of this.shipRaid?.escort?.fx ?? []) { this.scene.remove(s); s.material.dispose(); } },
};
