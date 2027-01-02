// 依頼（受注イベント）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   ユーザー指示 2026-11-30: 冒険者ギルドの掲示板（quest_board）で受け、ギルドの受付（Eキーのメニュー）で達成を報告する。同時に 1 つだけ・達成した依頼は、もう受けられない。
//   依頼の定義は public/data/quests.json（目標は collect＝集める・defeat＝倒す・visit＝会いに行く）。状態は this.quest = { current: { id, acceptedAt, place, progress } | null, done: [ID] }（保存データの quest）。
//   進み具合: collect は、持ち物の個数（その場の数）・defeat と visit は、受けたあとの数（current.progress）。

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BOARD_RANGE = 1;   // 掲示板に話しかけられる距離（自分のいるマスから、何マス以内の掲示板か）

export const questMethods = {
    questState() { return (this.quest ??= { current: null, done: [] }); },
    questDef(id) { return this.questDefs?.quests?.[id] ?? this.questDefs?.forcedQuests?.[id] ?? this.questDefs?.directQuests?.[id] ?? null; },   // forcedQuests: 強制依頼（js/game/forcedQuest.js）・directQuests: 断れる直接依頼（directQuest.js）

    // 受けている依頼の進み具合 { have, need }（have は need までに丸める）
    questProgress(def, cur) {
        const o = def.objective;
        if (this.questNeedsMeet?.(def, cur)) return { have: 0, need: o.count ?? 1 };   // 強制依頼: 依頼主の話を聞くまでは、進まない
        const have = o.type === 'collect' ? this.itemCount(o.item) : (cur?.progress ?? 0);
        return { have: Math.min(have, o.count ?? 1), need: o.count ?? 1 };
    },

    // 今の依頼の見せ方（なければ null）。左のパネル・詳細の画面が使う。complete: 達成している（報告できる）
    questView() {
        const cur = this.questState().current, def = cur && this.questDef(cur.id);
        if (!def) return null;
        const p = this.questProgress(def, cur);
        const min = cur.acceptedAt ?? 0, day = Math.floor(min / 1440) + 1, hh = String(Math.floor((min % 1440) / 60)).padStart(2, '0'), mm = String(Math.floor(min % 60)).padStart(2, '0');
        const meet = !!this.questNeedsMeet?.(def, cur), forced = !!this.isForcedQuest?.(cur.id), direct = !!this.isDirectQuest?.(cur.id);
        return { id: cur.id, name: def.name, forced, direct, color: forced ? this.questDefs.forced.color : direct ? this.questDefs.direct.color : '', at: `ゲーム内 ${day} 日目 ${hh}:${mm}`, place: cur.place || def.place || '', progress: meet ? '話を聞く前' : `${p.have} / ${p.need}`, deadline: this.deadlineText?.(cur, def) ?? '', label: (meet ? def.meet.label : def.objective.label) ?? '', detail: def.detail ?? '', complete: p.have >= p.need };
    },

    // 期限の表示（ゲーム内の日。なければ空）
    deadlineText(cur, def) {
        const t = this.questTiming(cur, def);
        if (!t) return '';
        const left = t.soft - t.now;
        return left >= 0 ? `期限まで あと ${Math.ceil(left / 1440)} 日` : t.now <= t.hard ? '期限を過ぎています（達成の貢献度は半分）' : '期限切れ';
    },

    // 画面（js/playUi.js）へ、依頼が変わったことを知らせる
    questChanged() { this.ui?.questChanged?.(); },

    // この掲示板（ギルドのマップ ID）に出ている、受けられる依頼の ID（達成済みと、先に達成する依頼〔after〕が残っているものは出さない）
    questAvailable(boardMapId) {
        const done = this.questState().done;
        return Object.entries(this.questDefs?.quests ?? {}).filter(([id, d]) => !done.includes(id) && (d.after ?? []).every((x) => done.includes(x)) && (d.boards ?? []).some((b) => b === '*' || b === boardMapId)).map(([id]) => id);
    },

    acceptQuest(id) {
        const st = this.questState(), def = this.questDef(id);
        if (!def) return { ok: false, message: 'その依頼は、ありません。' };
        if (st.current) return { ok: false, message: 'すでに依頼を受けています。先に、達成の報告をしてください。' };
        if (st.done.includes(id)) return { ok: false, message: 'この依頼は、達成済みです。' };
        const rk = this.questRankCheck(def);
        if (!rk.ok) return { ok: false, message: `この依頼は、${rk.need}以上でないと、受けられません。` };   // 冒険者ランクが足りない（guildRank.js）
        st.current = { id, acceptedAt: Math.floor(this.gameMinutes?.() ?? 0), place: String(this.mapData?.name ?? def.place ?? '').slice(0, 100), progress: 0 };
        this.questChanged();
        return { ok: true, message: `依頼「${def.name}」を受けました。` };
    },

    // 依頼の期限（ゲーム内の分。quests.json の guildRank.deadline・questDays。草案・仮）。{ soft: 期限, hard: キャンセル期限, now }（定義がなければ null）
    questTiming(cur, def) {
        const g = this.rankDefs?.();
        if (!g || !cur || !def) return null;
        const days = def.days ?? g.questDays?.[def.rank ?? g.ranks[0].id];
        if (!(days > 0)) return null;
        const at = cur.acceptedAt ?? 0;
        return { soft: at + days * 1440, hard: at + days * 1440 * (g.deadline?.cancelFactor ?? 2), now: Math.floor(this.gameMinutes?.() ?? 0) };
    },

    // その依頼が貢献度を入れるギルド（'adv' 冒険者／'merchant' 商人。依頼の guild。省略は冒険者）
    questGuildKind(def) { return def?.guild === 'merchant' ? 'merchant' : 'adv'; },

    // キャンセル期限を過ぎていたら、自動で取り消す（貢献度が大きく下がる）。取り消したら true
    questCheckExpire() {
        const st = this.questState(), cur = st.current, def = cur && this.questDef(cur.id), t = this.questTiming(cur, def);
        if (!t || t.now <= t.hard) return false;
        if (this.isForcedQuest?.(cur.id)) {   // 強制依頼の失敗: ランクが 2 つ下がる
            const to = this.failForcedQuest();
            st.current = null; this.questChanged();
            this.addPopup?.(`強制依頼「${def.name}」に失敗しました。冒険者ランクが ${to} に下がりました`, '#ef4444');
            return true;
        }
        if (this.isDirectQuest?.(cur.id)) this.directRest();   // 次の直接依頼まで、間を空ける
        const pt = Math.round(this.questContributionOf(def) * (this.rankDefs?.().deadline?.expired ?? 2));
        this.addGuildContribution(this.questGuildKind(def), -pt);
        st.current = null; this.questChanged();
        this.addPopup?.(`依頼「${def.name}」は、キャンセル期限を過ぎたため、取り消されました（貢献度 −${pt}）`, '#ef4444');
        return true;
    },

    // 毎フレーム呼ぶ（5 秒ごとに、期限を調べる）
    updateQuestExpire(dt) {
        this._qeTimer = (this._qeTimer ?? 0) - dt;
        if (this._qeTimer > 0 || !this.quest?.current) return;
        this._qeTimer = 5; this.questCheckExpire();
    },

    // 自分でキャンセルする（ギルドの受付）。期限内は少しのマイナス・期限を過ぎてからは中くらいのマイナス。依頼は、また受けられる
    cancelQuest() {
        const st = this.questState(), cur = st.current, def = cur && this.questDef(cur.id);
        if (!def) return { ok: false, message: '受けている依頼は、ありません。' };
        if (this.questCheckExpire()) return { ok: true, message: '期限を過ぎていたため、依頼は取り消されました。' };
        if (this.isForcedQuest?.(cur.id)) return { ok: false, message: '強制依頼は、キャンセルできません。' };
        const t = this.questTiming(cur, def), D = this.rankDefs?.()?.deadline ?? {};
        const late = !!t && t.now > t.soft, pt = Math.round(this.questContributionOf(def) * (late ? (D.late ?? 1) : (D.inTime ?? 0.25)));
        this.addGuildContribution(this.questGuildKind(def), -pt);
        if (this.isDirectQuest?.(cur.id)) this.directRest(cur.id);
        st.current = null; this.questChanged();
        return { ok: true, message: `依頼「${def.name}」をキャンセルしました。${pt ? `貢献度 −${pt}` : ''}` };
    },

    // ギルドの受付で、達成を報告する（集めた道具は、渡す。報酬を受け取る）
    reportQuest(at = 'guild') {   // at: 報告する場所。ギルドの受付は 'guild'、掲示板はそのマップ ID。依頼の reportAt（省略は 'guild'）と同じ場所でだけ、報告できる（盗賊の町の依頼は、その町の掲示板。草案・仮）
        if (this.questCheckExpire()) return { ok: false, message: 'キャンセル期限を過ぎていたため、依頼は取り消されました。' };
        const st = this.questState(), cur = st.current, def = cur && this.questDef(cur.id);
        if (!def) return { ok: false, message: '受けている依頼は、ありません。' };
        if ((def.reportAt ?? 'guild') !== at) return { ok: false, message: def.reportAt ? `この依頼は、${def.reportLabel ?? '依頼を受けた場所'}でしか、報告できません。` : 'この依頼は、ギルドの受付で報告します。' };
        if (this.questNeedsMeet?.(def, cur)) return { ok: false, message: `まだ、依頼主の話を聞いていません。（${def.meet.label}）` };
        const p = this.questProgress(def, cur);
        if (p.have < p.need) return { ok: false, message: `まだ達成していません。（${def.objective.label ?? ''}　${p.have} / ${p.need}）` };
        if (def.objective.type === 'collect') this.removeItem(def.objective.item, def.objective.count);
        const r = def.reward ?? {}, got = [];
        const pay = this.questGold?.(r.gold) ?? r.gold;   // 大商人の上乗せ（js/game/highJobs.js）
        if (pay) { this.player.gold = (this.player.gold ?? 0) + pay; got.push(`${pay}G`); }
        for (const [item, n] of Object.entries(r.items ?? {})) { this.addItem(item, n); got.push(`${this.items?.[item]?.name ?? item} ${n} 個`); }
        const gear = this.forcedRewardGear?.(def); if (gear) got.push(gear);
        const spell = this.giveBonusSpell?.(def); if (spell) got.push(spell);   // 足してもらえる魔法（js/game/questSpell.js）
        const t = this.questTiming(cur, def), late = !!t && t.now > t.soft;   // 期限を過ぎてからの達成は、貢献度が半分（キャンセル期限までなら、達成できる）
        const pt = Math.round((this.questContributionOf?.(def) ?? 0) * (late ? (this.rankDefs?.()?.deadline?.lateReward ?? 0.5) : 1));   // 貢献度（js/game/guildRank.js）
        if (pt) this.addGuildContribution?.(this.questGuildKind(def), pt);
        if (this.isForcedQuest?.(cur.id)) this.forcedRest();   // 次の強制依頼まで、間を空ける
        if (this.isDirectQuest?.(cur.id)) this.directRest();
        st.done.push(cur.id); st.current = null;
        this.questChanged();
        return { ok: true, message: `依頼「${def.name}」を達成しました。${got.length ? `報酬: ${got.join('・')}` : ''}${pt ? `　貢献度 +${pt}${late ? '（期限後のため半分）' : ''}` : ''}${def.doneNote ? `　${def.doneNote}` : ''}` };
    },

    // 敵を倒した（defeat の依頼の数える。経験値も、ここで入れる。combat.js の 4 か所と、突進〔movement.js の resolveYsBump〕の、倒したときから呼ぶ）
    onEnemyDefeated(m) {
        this.gainExp(m.exp);
        this.rollEnemyDrop?.(m);   // 素材・お金のドロップ（js/game/drops.js）
        this.rollEnemyChest?.(m);   // 宝箱（js/game/enemyChest.js）
        this.conquestOnKill?.(m);   // 制覇の印（js/game/conquest.js）
        const cur = this.questState().current, def = cur && this.questDef(cur.id), o = def?.objective;
        if (this.questNeedsMeet?.(def, cur)) return;
        if (o?.type === 'defeat' && o.enemy === m.type && (cur.progress ?? 0) < o.count) { cur.progress = (cur.progress ?? 0) + 1; this.questChanged(); }
    },

    // 住民の話しかけられる距離に入った（visit の依頼）。interact.js の nearbyNpcSpeech から呼ぶ
    questOnMeet(npc) {
        this.forcedOnMeet?.(npc);   // 強制依頼の依頼主（js/game/forcedQuest.js）
        const cur = this.questState().current, o = cur && this.questDef(cur.id)?.objective;
        if (this.questNeedsMeet?.(cur && this.questDef(cur.id), cur)) return;   // 直接依頼の使者: 依頼主の話を聞く前に、届け先へ行っても、進まない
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
            return note(`${esc(d.name)}（依頼主: ${esc(d.client ?? '')}）\n${esc(d.detail ?? '')}\n目標: ${esc(d.objective.label ?? '')}\n必要ランク: ${esc(this.questRankCheck(d).need)}${this.questRankCheck(d).ok ? '' : '（足りません）'}\n報酬: ${r.gold ? `${r.gold}G` : ''}${Object.entries(r.items ?? {}).map(([i, n]) => `　${esc(this.items?.[i]?.name ?? i)} ${n} 個`).join('')}`);
        }
        if (cur) return note(`受けている依頼: ${esc(cur.name)}（${cur.progress}）\n${this.questReportHere() ? 'ここで、達成の報告ができます。' : '先に、達成の報告をしてください。'}`);
        return this.questAvailable(this.currentMapId).length ? note('受ける依頼を選んでください。（同時に受けられるのは 1 つだけ）') : note('いま、掲示されている依頼は、ありません。');
    },

    // いま受けている依頼を、この掲示板（いるマップ）で報告できるか（依頼の reportAt）
    questReportHere() { const c = this.questState().current, d = c && this.questDef(c.id); return !!d?.reportAt && d.reportAt === this.currentMapId; },

    questBoardChoices(m) {
        const back = { label: 'やめる', act: () => this.closeShopMenu() };
        if (m.screen === 'detail') {
            return [{ label: 'この依頼を受ける', act: () => { const r = this.acceptQuest(m.qid); m.note = r.message; if (r.ok) { m.screen = 'top'; m.index = 0; } } },
                { label: 'もどる', act: () => { m.screen = 'top'; m.index = 0; m.note = ''; } }];
        }
        if (this.questState().current) return [...(this.questReportHere() ? [{ label: '依頼の達成を報告する', act: () => { m.note = this.reportQuest(this.currentMapId).message; } }] : []), back];
        return [...this.questAvailable(this.currentMapId).map((id) => ({ label: `[${this.questDef(id).rank ?? 'G'}] ${this.questDef(id).name}（報酬 ${this.questGold?.(this.questDef(id).reward?.gold) ?? this.questDef(id).reward?.gold ?? 0}G）`, act: () => { m.screen = 'detail'; m.qid = id; m.index = 0; m.note = ''; } })), back];
    }
};
