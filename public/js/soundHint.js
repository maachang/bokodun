// 「音が止まっている間」だけ出す案内。ブラウザの決まりで、音は最初の操作（キー・クリック・タッチ）のあとに鳴り始める。
//   showSoundHint(doc) : 画面の下に「♪ 何かキーを押すか、クリックすると、音が出ます」を出す。最初の操作で消える。
export function showSoundHint(doc = document) {
    if (!doc?.body) return null;
    const d = doc.createElement('div');
    d.textContent = '♪ 何かキーを押すか、クリックすると、音が出ます';
    d.style.cssText = 'position:fixed;left:50%;bottom:14px;transform:translateX(-50%);padding:6px 14px;font-size:13px;border-radius:16px;background:rgba(17,24,39,.8);border:1px solid #334155;color:#e5e7eb;z-index:10;pointer-events:none;white-space:nowrap';
    doc.body.appendChild(d);
    const events = ['pointerdown', 'keydown', 'touchstart'];
    const hide = () => { d.remove(); for (const e of events) doc.removeEventListener(e, hide, true); };
    for (const e of events) doc.addEventListener(e, hide, true);
    return d;
}
