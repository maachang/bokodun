// 街道の馬車（町から町への移動）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/map-spec.md「街道の馬車」。路線・料金は shops.json の coach_*（coach: その町のマップ ID・routes: 行き先）。料金・秒数・文章は草案・仮。
//   門のそばの御者（npcs.json の coachman）に話しかけて、行き先を選ぶ。乗れるのは、一度、自分で行った町だけ。
//   記録: this.quest.events の「been_<町のマップ ID>」（保存する）。町に入ったとき（game.js の loadMapBody）に付く。
const beenOf = (mapId) => `been_${mapId}`;
const BOARD = { image: '/images/events/sd_373.png', seconds: 3 }, ROAD = { image: '/images/events/sd_532.png', seconds: 3, caption: '街道を、馬車がゆく……' };

export const coachMethods = {
    // 町に着いたとき: 馬車の通う町なら、行った記録を付ける（1 回だけ）
    coachArrive(mapId) {
        if (!Object.values(this.shops ?? {}).some((s) => s.coach === mapId)) return;
        const st = this.questState(), mark = beenOf(mapId);
        if (!(st.events ?? []).includes(mark)) st.events = [...(st.events ?? []), mark];
    },

    coachKnows(route) { return (this.questState().events ?? []).includes(beenOf(route.nextMap)); },

    // 御者のメニュー: 行き先と料金。まだ行ったことのない町は、選んでも乗れない
    coachChoices(m, shop) {
        return [...shop.routes.map((r) => {
            const known = this.coachKnows(r);
            return { label: `${r.name}　${r.price}G${known ? '' : '（まだ行ったことがない）'}`, act: () => { m.note = known ? this.boardCoach(shop, r) : `${r.name}へは、まだ行ったことがありません。一度、歩いて行くと、乗れるようになります`; } };
        }), { label: 'やめる', act: () => this.closeShopMenu() }];
    },

    // 乗る: 料金を払って、乗り込む絵 → 道の絵 → 行き先の門の前。乗れないときは、その理由を返す
    boardCoach(shop, route) {
        const p = this.player, gold = p.gold ?? 0;
        if (gold < route.price) return `お金が足りません（料金 ${route.price}G・所持 ${gold}G）`;
        p.gold = gold - route.price;
        this.closeShopMenu();
        this.sound?.playCarriage?.();
        const raid = this.rollCoachRaid?.(), go = () => (raid ? this.startCoachRaid(route) : this.playTravelEvent(ROAD, () => this.enterMap(route.nextMap, { spawn: route.spawn })));   // 山賊の襲撃（js/game/coachRaid.js）
        this.playTravelEvent({ ...BOARD, caption: `${shop.place} → ${route.name}` }, go);
        return '';
    }
};
