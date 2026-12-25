// 制覇の印と、最終ダンジョンの入口の封印。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー決定: 制覇系ダンジョンのボスを倒すと「制覇の印」をもらえる。全部そろうまで、最終ダンジョンの入口は閉まっている（2026-12-02）。範囲は、ボスのいる 19 か所（2026-12-25）。
//   対象の一覧は public/data/deepDungeons.json の final.seal（マップ ID → 名前）。印は this.quest.events の「clear_<マップ ID>」（保存する）。
//   ボスが 2 体以上いる場所は、同じ回に全部倒すと制覇（入り直すと、ボスも復活するため）。
const markOf = (mapId) => `clear_${mapId}`;

export const conquestMethods = {
    // 制覇の様子 { have, need, left: まだの場所の名前 }
    conquestView() {
        const all = Object.entries(this.deepDefs?.final?.seal ?? {}), ev = this.questState().events ?? [];
        const left = all.filter(([id]) => !ev.includes(markOf(id))).map(([, name]) => name);
        return { have: all.length - left.length, need: all.length, left };
    },

    // 敵を倒したときに呼ぶ。その場所のボスが残っていなければ、制覇の印を付ける。付けたら true
    conquestOnKill(m) {
        const F = this.deepDefs?.final, last = !!F && this.currentMapId === F.fixed[F.floors].map, name = last ? F.name : F?.seal?.[this.currentMapId], st = this.questState(), mark = markOf(this.currentMapId);
        if (!name || !m.isBoss || (st.events ?? []).includes(mark)) return false;
        if ((this.monsters ?? []).some((o) => o !== m && o.isBoss && o.active !== false && o.hp > 0)) return false;
        st.events = [...(st.events ?? []), mark];
        if (last) return true;   // 最下層: このあと、エンディング（js/game/ending.js の updateEnding）
        const v = this.conquestView();
        this.conquestSay(1500, `「${name}」を制覇！　制覇の印 ${v.have} / ${v.need}`, '#fbbf24');
        if (!v.left.length) this.conquestSay(4000, 'すべての印がそろった。北の雪山の奥で、封印が解けた', '#a78bfa');
        return true;
    },

    // 少し遅らせて知らせる（倒した直後の、経験値・宝箱の表示と重ならないように）
    conquestSay(ms, text, color) { setTimeout(() => { this.sound?.playItemGet?.(); this.addPopup?.(text, color); }, ms); },

    // 最終ダンジョンの入口（links の seal: true）: 印がそろうまで、開かない
    sealBarred(door) { return !!door.link?.seal && this.conquestView().left.length > 0; },
    sealText() { const v = this.conquestView(); return `扉は、古い封印で閉ざされている。すべての迷宮を制した者にだけ、開く（制覇の印 ${v.have} / ${v.need}）`; },

    // ギルドの受付の『制覇の印を確認する』の文
    conquestNote() {
        const v = this.conquestView();
        return `制覇の印 ${v.have} / ${v.need}。${v.left.length ? `まだの場所: ${v.left.join('・')}` : 'すべて制覇しました。最終ダンジョンの封印は、解けています。'}`;
    }
};
