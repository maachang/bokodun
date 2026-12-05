// 依頼（受注イベント）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー指示 2026-11-30: 冒険者ギルドの掲示板（quest_board）で受け、ギルドの受付（Eキーのメニュー）で達成を報告する。同時に 1 つだけ・達成した依頼は、もう受けられない。
//   依頼の定義は public/data/quests.json（目標は collect＝集める・defeat＝倒す・visit＝会いに行く）。状態は this.quest = { current: { id, acceptedAt, place, progress } | null, done: [ID] }（保存データの quest）。
//   進み具合: collect は、持ち物の個数（その場の数）・defeat と visit は、受けたあとの数（current.progress）。

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BOARD_RANGE = 1;   // 掲示板に話しかけられる距離（自分のいるマスから、何マス以内の掲示板か）

export const questMethods = {
    questState() { return (this.quest ??= { current: null, done: [] }); },
    questDef(id) { return this.questDefs?.quests?.[id] ?? null; },

    // 受けている依頼の進み具合 { have, need }（have は need までに丸める）
    questProgress(def, cur) {
        const o = def.objective;
        const have = o.type === 'collect' ? this.itemCount(o.item) : (cur?.progress ?? 0);
        return { have: Math.min(have, o.count ?? 1), need: o.count ?? 1 };
    },

    // 今の依頼の見せ方（なければ null）。左のパネル・詳細の画面が使う。complete: 達成している（報告できる）
    questView() {
        const cur = this.questState().current, def = cur && this.questDef(cur.id);
        if (!def) return null;
        const p = this.questProgress(def, cur);
        const min = cur.acceptedAt ?? 0, day = Math.floor(min / 1440) + 1, hh = String(Math.floor((min % 1440) / 60)).padStart(2, '0'), mm = String(Math.floor(min % 60)).padStart(2, '0');
        return { id: cur.id, name: def.name, at: `ゲーム内 ${day} 日目 ${hh}:${mm}`, place: cur.place || def.place || '', progress: `${p.have} / ${p.need}`, label: def.objective.label ?? '', detail: def.detail ?? '', complete: p.have >= p.need };
    },

    // 画面（js/playUi.js）へ、依頼が変わったことを知らせる
    questChanged() { this.ui?.questChanged?.(); },

    // この掲示板（ギルドのマップ ID）に出ている、受けられる依頼の ID（達成済みは出さない）
    questAvailable(boardMapId) {
        const done = this.questState().done;
        return Object.entries(this.questDefs?.quests ?? {}).filter(([id, d]) => !done.includes(id) && (d.boards ?? []).some((b) => b === '*' || b === boardMapId)).map(([id]) => id);
    },

    acceptQuest(id) {
        const st = this.questState(), def = this.questDef(id);
        if (!def) return { ok: false, message: 'その依頼は、ありません。' };
        if (st.current) return { ok: false, message: 'すでに依頼を受けています。先に、達成の報告をしてください。' };
        if (st.done.includes(id)) return { ok: false, message: 'この依頼は、達成済みです。' };
        st.current = { id, acceptedAt: Math.floor(this.gameMinutes?.() ?? 0), place: String(this.mapData?.name ?? def.place ?? '').slice(0, 100), progress: 0 };
        this.questChanged();
        return { ok: true, message: `依頼「${def.name}」を受けました。` };
    },

    // ギルドの受付で、達成を報告する（集めた道具は、渡す。報酬を受け取る）
    reportQuest() {
        const st = this.questState(), cur = st.current, def = cur && this.questDef(cur.id);
        if (!def) return { ok: false, message: '受けている依頼は、ありません。' };
        const p = this.questProgress(def, cur);
        if (p.have < p.need) return { ok: false, message: `まだ達成していません。（${def.objective.label ?? ''}　${p.have} / ${p.need}）` };
        if (def.objective.type === 'collect') this.removeItem(def.objective.item, def.objective.count);
        const r = def.reward ?? {}, got = [];
        if (r.gold) { this.player.gold = (this.player.gold ?? 0) + r.gold; got.push(`${r.gold}G`); }
        for (const [item, n] of Object.entries(r.items ?? {})) { this.addItem(item, n); got.push(`${this.items?.[item]?.name ?? item} ${n} 個`); }
        const pt = this.questContributionOf?.(def) ?? 0;   // 冒険者ギルドの貢献度（期限はまだないので、満額。js/game/guildRank.js）
        if (pt) this.addAdvContribution(pt);
        st.done.push(cur.id); st.current = null;
        this.questChanged();
        return { ok: true, message: `依頼「${def.name}」を達成しました。${got.length ? `報酬: ${got.join('・')}` : ''}${pt ? `　貢献度 +${pt}` : ''}` };
    },

    // 敵を倒した（defeat の依頼の数える。経験値も、ここで入れる。combat.js の 4 か所の倒したときから呼ぶ）
    onEnemyDefeated(m) {
        this.gainExp(m.exp);
        const cur = this.questState().current, o = cur && this.questDef(cur.id)?.objective;
        if (o?.type === 'defeat' && o.enemy === m.type && (cur.progress ?? 0) < o.count) { cur.progress = (cur.progress ?? 0) + 1; this.questChanged(); }
    },

    // 住民の話しかけられる距離に入った（visit の依頼）。interact.js の nearbyNpcSpeech から呼ぶ
    questOnMeet(npc) {
        const cur = this.questState().current, o = cur && this.questDef(cur.id)?.objective;
        if (o?.type !== 'visit' || (cur.progress ?? 0) >= 1 || o.npc !== npc.type || (o.map && o.map !== this.currentMapId)) return;
        cur.progress = 1; this.questChanged();
    },

    // 自分のいるマスの周り（BOARD_RANGE マス以内）に、依頼の掲示板があるか
    nearQuestBoard() {
        const md = this.mapData, ts = md?.tileSize || 4, lay = md?.layout, leg = md?.legend;
        if (!lay) return false;
        const c0 = Math.floor(this.player.x / ts), r0 = Math.floor(this.player.z / ts);
        for (let r = r0 - BOARD_RANGE; r <= r0 + BOARD_RANGE; r++) for (let c = c0 - BOARD_RANGE; c <= c0 + BOARD_RANGE; c++) {
            if (String(leg?.[lay[r]?.[c]] ?? '').startsWith('quest_board')) return true;
        }
        return false;
    },

    // ---- 掲示板のメニュー（shops.json の quest_board。interact.js の店のメニューの仕組みに乗る）----
    questBoardTitle(m) { return m.screen === 'detail' ? '依頼の内容' : '依頼の掲示板'; },

    questBoardInfo(m) {
        const note = (t) => `<div style="margin:6px 0;color:#94a3b8;white-space:pre-line">${t}</div>`;
        const cur = this.questView();
        if (m.screen === 'detail') {
            const d = this.questDef(m.qid), r = d.reward ?? {};
            return note(`${esc(d.name)}（依頼主: ${esc(d.client ?? '')}）\n${esc(d.detail ?? '')}\n目標: ${esc(d.objective.label ?? '')}\n報酬: ${r.gold ? `${r.gold}G` : ''}${Object.entries(r.items ?? {}).map(([i, n]) => `　${esc(this.items?.[i]?.name ?? i)} ${n} 個`).join('')}`);
        }
        if (cur) return note(`受けている依頼: ${esc(cur.name)}（${cur.progress}）\n先に、受付で達成の報告をしてください。`);
        return this.questAvailable(this.currentMapId).length ? note('受ける依頼を選んでください。（同時に受けられるのは 1 つだけ）') : note('いま、掲示されている依頼は、ありません。');
    },

    questBoardChoices(m) {
        const back = { label: 'やめる', act: () => this.closeShopMenu() };
        if (m.screen === 'detail') {
            return [{ label: 'この依頼を受ける', act: () => { const r = this.acceptQuest(m.qid); m.note = r.message; if (r.ok) { m.screen = 'top'; m.index = 0; } } },
                { label: 'もどる', act: () => { m.screen = 'top'; m.index = 0; m.note = ''; } }];
        }
        if (this.questState().current) return [back];
        return [...this.questAvailable(this.currentMapId).map((id) => ({ label: `${this.questDef(id).name}（報酬 ${this.questDef(id).reward?.gold ?? 0}G）`, act: () => { m.screen = 'detail'; m.qid = id; m.index = 0; m.note = ''; } })), back];
    }
};
