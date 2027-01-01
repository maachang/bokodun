// 全種類のタイル（objects.json の type）を含むマップを、1 種類ずつ選び、ブラウザ（headless Chrome）で順に読み込んで、例外・console.error が出ないことを確かめる。
// game.js などの描画コードを分割・整理したときの確認に使う（テストでは、描画の実行は確かめられないため）。
// 各マップで、立っているだけでなく、前へ歩く（120 フレーム）・左へ回る（30 フレーム）の更新も実行して、操作のキー（装備・魔法・攻撃・調べる）・クリック・HUD・描画も動かして、毎フレームの処理（移動・罠・弾・戦闘・HUD など）の例外を拾う（歩いて、門などから別のマップへ移るのは、正常。読み込んだ直後に、そのマップであることを確かめる）。
// 使い方: maachang -p 3012 を起動しておき、`bun scripts/verify_maps.mjs [ポート 3012]`。追加で見たいマップは、引数の後ろに ID を並べる（約 40 秒）
// ログインと冒険者の読み込みには、確認用の仮の返事をする（FAKE_API）。本物のアカウントは作らず、保存もしない（ログイン・保存の動きは、ここでは確かめない）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const server = Number(process.argv[2] ?? 3012), extra = process.argv.slice(3), url = `http://localhost:${server}/`;
const DEEP = 'deep_final_01', DEEP_KIND = 'trap';   // 最終ダンジョンの、入るたびに作り直す階（罠の回廊）。「深い階の罠」は、マップのファイルにはなく、ここにだけ出る
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (!await fetch(url).then((r) => r.ok, () => false)) { console.log(`NG: ${url} に、つながりません。maachang -p ${server} で、サーバーを起動してください`); process.exit(1); }

const objects = JSON.parse(fs.readFileSync(path.join(root, 'public/data/objects.json'), 'utf8'));
const dir = path.join(root, 'public/data/maps');
const maps = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort((a, b) => (a.startsWith('w_') - b.startsWith('w_')) || a.localeCompare(b));
const pick = {};
for (const f of maps) {
    const legend = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).legend ?? {};
    for (const v of Object.values(legend)) { const t = objects[v]?.type; if (t && !pick[t]) pick[t] = f.replace('.json', ''); }
}
const ids = [...new Set([...Object.values(pick), DEEP, ...extra])];
console.log(`種類 ${Object.keys(pick).length} → マップ ${ids.length} 枚:`, ids.join(' '));

// ここから 2 つは、ブラウザの中で動く関数（外の変数は使えない）
// /api/ への通信だけ、確認用の仮の返事に替える
function FAKE_API() {
    const real = window.fetch.bind(window), reply = (o) => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    window.fetch = (u, o) => {
        const p = new URL(u.url ?? u, location.href).pathname, read = (o?.method ?? 'GET') === 'GET';
        if (!p.startsWith('/api/')) return real(u, o);
        if (p === '/api/me') return reply({ authenticated: true, email: 'verify', csrfToken: 'verify' });
        if (p === '/api/character') return reply(read ? { character: { name: '確認用', status: 'confirmed', rev: 1, data: { profile: { race: 'human' } } } } : { ok: true, rev: 1 });
        return reply({});
    };
}

async function CHECK(ids, deep, deepKind) {
    const wait = (ms) => new Promise(r => setTimeout(r, ms)), errs = [], bad = [], g = window.game, seen = new Set();
    window.addEventListener('error', e => errs.push('error: ' + e.message));
    window.addEventListener('unhandledrejection', e => errs.push('reject: ' + (e.reason && e.reason.stack || e.reason)));
    console.error = (...a) => { errs.push('console.error: ' + a.map(String).join(' ').slice(0, 200)); };
    const frames = (n) => { for (let i = 0; i < n; i++) { g.player.hp = g.player.maxHp; g.update(1 / 60); } };   // HP は、毎コマ戻す（力尽きたまま、確かめないように）
    const press = (code) => { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true })); frames(20); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); };
    for (const id of ids) {
        const before = errs.length; let moved = false;
        try {
            await g.loadMap(id, id === deep ? { params: { kind: deepKind } } : {});
            await wait(700);
            moved = g.currentMapId !== id;
            if (id === deep) for (const row of g.mapData.layout) for (const ch of row) { const t = g.objectDefinitions?.[g.mapData.legend?.[ch]]?.type; if (t) seen.add(t); }
            g.keys.forward = true; frames(120); g.keys.forward = false;
            g.keys.turnLeft = true; frames(30); g.keys.turnLeft = false;
            for (const code of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyF', 'Space', 'KeyE', 'KeyQ', 'Tab']) press(code);
            for (const type of ['mousedown', 'mouseup']) g.canvas.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true }));
            frames(30);
            for (const shape of ['slash', 'thrust', 'smash', 'punch']) { g.slashEffects.spawn(3, 90, { shape, color: '#ffffff' }, 1.2); g.slashEffects.update(0.05); }
            g.updateUI(0.016); g.renderMinimap(); g.updateCompass(); g.render();
            for (let w = 0; w < 100 && g.nav.busy; w++) await wait(100);
            await wait(300);
            if (!(Number.isFinite(g.player.x) && Number.isFinite(g.player.z))) errs.push('NaN: ' + id);
        } catch (e) { errs.push('throw: ' + e.stack); }
        if (moved || errs.length > before) bad.push(id);
    }
    return { checked: ids.length, bad, errs: errs.slice(0, 15), deepTypes: [...seen] };
}

const port = 9334;
// PROF 未指定のときは一時ディレクトリを作る（未指定のまま渡すと、プロジェクト直下に undefined/ ができるため）。終了時に、自分で作った分だけ削除する
const ownProf = !process.env.PROF;
const prof = process.env.PROF || fs.mkdtempSync(path.join(os.tmpdir(), 'verify_maps_'));
const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=900,600', `--user-data-dir=${prof}`, 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; i < 50; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch {} await sleep(200); }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const run = async (expression, timeout = 10000) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, timeout })).result?.result?.value;
const finish = async (code) => { ws.close(); chrome.kill(); if (ownProf) { await sleep(500); fs.rmSync(prof, { recursive: true, force: true }); } process.exit(code); };

await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${FAKE_API})()` });
await send('Page.navigate', { url });
let ready = false;
for (let i = 0; i < 120 && !ready; i++) { await sleep(250); ready = await run('!!(window.game?.player?.jobs && game.currentMapId && !game.nav?.busy)') === true; }   // 最長 30 秒
if (!ready) { console.log(`NG: 30 秒待っても、ゲームが始まりません（いまの画面: ${await run('location.pathname')}）。ログイン・読み込みの流れが変わったなら、FAKE_API を直してください`); await finish(1); }
await sleep(1500);
const res = await run(`(${CHECK})(${JSON.stringify(ids)}, '${DEEP}', '${DEEP_KIND}')`, 280000) ?? { bad: ['(評価に失敗)'], errs: [] };
const known = new Set([...Object.keys(pick), ...(res.deepTypes ?? [])]), left = [...new Set(Object.values(objects).map((o) => o?.type).filter((t) => t && !known.has(t)))];
if (left.length) console.log(`確かめていない種類: ${left.join('・')}`);
console.log(res.bad.length ? `NG: ${res.bad.join(', ')}\n${res.errs.join('\n')}` : `OK: ${res.checked} 枚、エラーなし`);
await finish(res.bad.length ? 1 : 0);
