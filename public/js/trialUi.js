// お試しの冒険者の選択（開発用のパネル。左上の「現在位置」）。playUi.js が組み込む。中身は js/game/trialHero.js
const { $, on, html, show, hide } = jhtml;

export function initTrial(S) {
    const sel = $('trialJob'), back = $('trialEnd'), note = $('trialNote');
    const render = () => { if (S.game.trial) show(back); else hide(back); };
    const run = async (act) => {
        sel.disabled = back.disabled = true;
        try { note.textContent = (await act()).message; }
        catch (e) { console.warn('お試しの冒険者:', e); note.textContent = '入れ替えに失敗しました'; }
        sel.disabled = back.disabled = false; render();
    };
    on(sel, 'change', () => { const id = sel.value; sel.selectedIndex = 0; sel.blur(); if (id) run(() => S.game.startTrial(id)); });
    on(back, 'click', () => { back.blur(); run(() => S.game.endTrial()); });
    // 開いたときに、職業の一覧を作る（定義の読み込みが終わってから）
    S.openTrial = async () => {
        render();
        if (sel.options.length > 1 || !S.game.rules) return;
        const D = await S.game.loadTrialDefs().catch(() => null);
        if (D && sel.options.length === 1) sel.insertAdjacentHTML('beforeend', Object.keys(D.jobs).map((id) => html`<option value="${id}">${S.game.jobName(id)}（Lv.${D.level}）</option>`).join(''));
    };
}
