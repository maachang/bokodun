// エンディングの画面（1 頁ずつ。Enter・Space・クリックで次へ）。playUi.js が組み込む。中身は js/game/ending.js が渡す
const { $, on, html, raw } = jhtml;
const GUARD_MS = 700;   // 頁が出た直後の、押し間違い（戦いの続きの連打）では、進めない

export function initEnding(S) {
    const el = $('ending');
    let pages = [], at = 0, done = null, shownAt = 0;
    const render = () => {
        const p = pages[at];
        el.innerHTML = html`<div class="page">${p.image ? raw(html`<img src="${p.image}" alt="">`) : ''}${p.lines.map((l) => html`<p>${l}</p>`)}${p.big ? raw(html`<h2>${p.big}</h2>`) : ''}${p.stats ? raw(html`<table>${p.stats.map(([k, v]) => html`<tr><th>${k}</th><td>${v}</td></tr>`)}</table>`) : ''}</div><small>Enter か クリックで${at < pages.length - 1 ? '次へ' : '、冒険にもどる'}</small>`;
        shownAt = performance.now();
    };
    S.endingOpen = () => el.style.display === 'flex';
    S.ending = (list, onDone) => { S.closeAll(); pages = list; at = 0; done = onDone; el.style.display = 'flex'; S.setPaused(); render(); };
    S.endingNext = () => {
        if (!S.endingOpen() || performance.now() - shownAt < GUARD_MS) return;
        if (++at < pages.length) return render();
        el.style.display = 'none'; el.innerHTML = ''; S.setPaused(); done?.();
    };
    on(el, 'click', S.endingNext);
}
