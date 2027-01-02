/**
 * 通常プレイ画面の操作部分（メニュー・ダイアログ・一時停止・画面の拡大縮小）
 *
 * 画面の見た目の元は public/mock/play_layout.html（ユーザーと決めたレイアウト）。
 * 決まっていないもの（ストック・装備・道具・設定の中身、受注イベント、ボスの帯、会話、死亡の墓）は、モックと同じ「見た目だけ」の表示。
 * ゲームの値を使っているのは、HP・MP・スタミナ・GOLD・経験値・レベル・現在位置・敵の情報・ミニマップ（hud.js が書く）。
 *
 * ダイアログ・会話・死亡の画面を開いている間は、game.uiPaused を立てて、ゲームの進行と操作を止める（game.js の update と controls.js）。
 */
const { $, refs, on, html, show, hide, raw } = jhtml;

import { MENU, keymap, MSG_SIZES, prefs } from '/js/playUiData.js';
import { GEAR_KINDS, GEAR_NAMES } from '/js/game/gear.js';
import { iconTag } from '/js/game/itemDefs.js';
import { initEnding } from '/js/endingUi.js';
import { initTrial } from '/js/trialUi.js';
import { TalkTyper } from '/js/talkType.js';

// 本体は、ここから先
// 状態と、部品どうしの受け渡し（S）を作って、部品ごとの初期化を呼ぶ
export function initPlayUi(game) {
    const S = {
        game,
        paused: false,          // ダイアログ・会話・死亡の画面が出ている間は true（ゲームを止める）
        winBackTo: null,        // 「← 戻る」の戻り先
        keyCapture: null,       // ショートカットの割り当て中の、メニューの項目
        E: refs('eventText', 'talk', 'death', 'deathMsg', 'pauseBadge', 'miniTitle', 'slots', 'menu', 'charName', 'charTitle', 'jobMain', 'jobSub', 'subLvText', 'levelText', 'expText', 'win', 'winBody', 'winBack', 'winClose', 'bottomStack', 'bossBar', 'panel-location', 'panel-event', 'panelStore', 'region-debug')
    };
    initStock(S);
    initWindow(S);
    initBodies(S);
    initTalk(S);
    initEnding(S);
    initTrial(S);
    initKeys(S);
    initTimeAndFit(S);
    game.ui = { setPaused: S.setPaused, setBosses: S.setBosses, die: S.die, talk: (...a) => S.talk(...a), ending: S.ending, closeWin: () => S.closeWin(), questChanged: () => S.questChanged?.() };   // 店のメニュー（interact.js）が、開閉のときに呼ぶ。ボスの HP バー（game/bossBar.js）が、setBosses を呼ぶ
    S.renderSlots(); S.renderMenu(); S.showTime(); S.fit();
    // 動きの確認は、ブラウザのコンソールから（例: mock.die()、mock.bossHit()、mock.talk('村人', '…')、mock.guild()）
    window.mock = { die: () => S.game.playerDie(), guild: S.guild, talk: S.talk, openDebug: S.openDebug, bossHit: S.bossHit, bossEnd: S.bossEnd };
}

// ストックの種類の表示名・詳細（ゲームのアイテム定義から作る）
function kindLabel(game, it) {
    if (it.kind === 'spell') return '魔法';
    const a = game.weaponClasses?.[it.weaponClass]?.attack;
    return { melee: '近接', cast: '杖', shoot: '弓' }[a] ?? '武器';
}
const diceText = (it) => it.dice ? `${it.dice.n}d${it.dice.m}${it.dice.k ? '+' + it.dice.k : ''}` : '';
// 右の列の枠に、マウスを乗せたときの説明
function slotTitle(game, it) {
    if (it.kind === 'spell' || !it.dice) return game.itemLabel(it);
    return [game.itemLabel(it), `攻撃 ${diceText(it)}`, `重さ ${game.weaponWeight(it)}`, game.weaponCritText(it), game.gearEffectText(it)].filter(Boolean).join('\n');
}
// ボス専用の装備の、特別な効果の行（なければ空）
const effectLine = (game, def) => (def.effects ? raw(html`<br><span style="color:#7dd3fc">${game.gearEffectText(def)}</span>`) : '');
// 詳細（HTML。武器は、重さを太字にして、クリティカル率を足す）
function itemDetail(game, it) {
    const dice = diceText(it);
    if (it.kind === 'spell') {
        const what = it.magicKind === 'attack' ? dice : game.selfSpellText(it, dice);   // js/game/character.js
        return raw(html`${what}　重さ ${it.weight}　消費MP ${game.spellCost(it)}　失敗 ${game.spellFailRate(it)}%`);
    }
    const cls = game.weaponClasses?.[it.weaponClass]?.name ?? '';
    if (!it.dice) return cls;
    const crit = game.weaponCritText(it);
    return raw(html`${cls}　攻撃 ${dice}　<b style="color:#fde68a">重さ ${game.weaponWeight(it)}</b>${game.canCarry(it) ? '' : '　（筋力が足りず、装備できない）'}${crit ? raw(html`<br>${crit}`) : ''}${effectLine(game, it)}`);
}

// ストック（右の列の 9 枠。ゲームの player.stock を映す）とメニュー
function initStock(S) {
    const { E, game } = S;
    let lastSig = '';
    S.renderSlots = () => {
        const p = game.player, items = game.items;
        if (!p || !items) return;
        const sig = JSON.stringify([p.stock, p.selMelee, p.selFocus, p.selMagic, Math.floor(p.mp), p.job, p.level, p.equip, p.owned]);
        if (sig === lastSig) return;   // 変わっていないときは、描き直さない
        lastSig = sig;
        E.slots.innerHTML = p.stock.map((id, i) => {
            const it = id && items[id];
            if (!it) return html`<div class="slot empty"><span class="no">${i + 1}</span>空き</div>`;
            const lack = it.kind === 'spell' && p.mp < it.mp;   // MP が足りない魔法
            const cls = [i === p.selMelee ? 'selW' : '', i === p.selFocus ? 'selF' : '', i === p.selMagic ? 'selM' : '', lack ? 'lack' : ''].join(' ');
            return html`<div class="slot ${cls}" data-i="${i}" title="${slotTitle(game, it)}"><span class="no">${i + 1}</span><span class="tag">${kindLabel(game, it)}</span>${game.iconIds?.has(id) ? raw(iconTag(game, id, 28)) : game.itemLabel(it)}</div>`;
        }).join('');
    };
    game.onStockChange = () => { lastSig = ''; S.renderSlots(); };
    setInterval(S.renderSlots, 200);   // MP の増減で、足りない魔法の薄い表示が変わる
    // 職業パネル（左）: 第一職業・サブ職業とレベル。訓練所での変更を、映す（レベルのメインは、hud.js の levelText）
    S.renderJob = () => {
        const j = game.player?.jobs;
        if (!j || !game.rules) return;
        E.charName.textContent = `${game.isHero?.() ? '英雄 ' : ''}${game.characterName || ''}`;   // 英雄: エンディングを見たあとの称号
        E.charTitle.textContent = game.isGuardSlayer?.() ? '守衛を倒したプレイヤー' : '';   // 長い称号は、名前の下の行（js/game/wanted.js）
        E.jobMain.textContent = game.jobName(j.primary);
        E.levelText.textContent = game.player.level;   // 一時停止中（訓練所のメニューなど）も、変更を映す
        E.expText.textContent = j.expStock;
        E.jobSub.textContent = j.sub ? game.jobName(j.sub) : 'なし';
        E.subLvText.textContent = j.sub ? j.levels[j.sub] : '-';
    };
    setInterval(S.renderJob, 200);
    on(E.slots, 'click', '.slot[data-i]', (e, t) => game.selectSlot(Number(t.dataset.i)));
    S.renderMenu = () => { E.menu.innerHTML = MENU.map(([id, name]) => html`<div class="mi" data-id="${id}"><span>${name}</span><kbd>${keymap[id].toUpperCase()}</kbd></div>`).join(''); };
    on(E.menu, 'click', '.mi', (e, t) => S.openWin(t.dataset.id));
}

// ダイアログの開閉・一時停止・「← 戻る」・現在位置（開発用）と受注イベント
function initWindow(S) {
    const { E, game } = S;
    S.markMenu = (id) => document.querySelectorAll('.mi').forEach(el => el.classList.toggle('on', el.dataset.id === id));
    S.setPaused = () => {
        S.paused = E.win.style.display === 'block' || (E.talk.style.display === 'flex' && !game.shopMenu?.live) || E.death.style.display === 'flex' || !!S.endingOpen?.();
        E.pauseBadge.style.display = S.paused && !S.endingOpen?.() ? 'block' : 'none';
        game.uiPaused = S.paused;
    };
    // デバッグ用のパネル（region-debug）は、ダイアログの中身を作り直すとき、壊れないよう、先にパネル置き場へ戻す
    const stashDebug = () => { if (E['region-debug'].parentNode !== E.panelStore) E.panelStore.appendChild(E['region-debug']); };
    S.setBody = (h) => { stashDebug(); E.winBody.innerHTML = h; };
    S.sfx = (name) => S.game?.sound?.[name]?.();   // 効果音（音が使えない・ゲームがまだなら、何もしない）
    S.openWindow = (menuId) => { if (E.win.style.display !== 'block') S.sfx('playMenuOpen'); show(E.win); S.markMenu(menuId); S.setPaused(); };
    S.setBack = (fn) => { S.winBackTo = fn; E.winBack.style.display = fn ? 'inline-block' : 'none'; };
    on(E.winBack, 'click', () => { if (S.winBackTo) S.winBackTo(); });
    S.closeWin = () => { if (E.win.style.display === 'block') S.sfx('playMenuClose'); S.setBack(null); stashDebug(); hide(E.win); S.markMenu(null); S.setPaused(); };
    on(E.winClose, 'click', S.closeWin);
    // ダイアログの枠の外をクリックしたら、閉じる（開く操作そのもの＝メニュー・現在位置・イベント・選択中の武器/魔法は除く）。
    // 中身を作り直す操作で、クリックされた要素が消えても誤って閉じないよう、中身の処理より先（キャプチャ段階）で判定する
    document.addEventListener('click', (e) => {
        if (E.win.style.display !== 'block' || S.keyCapture) return;
        if (e.target.closest('#win, #workshopModal, .mi, #panel-location, #panel-event')) return;
        S.closeWin();
    }, true);
    S.openWin = (id) => {
        S.setBack(null);
        const m = MENU.find(x => x[0] === id); if (!m) return;
        S.setBody('<h3>' + m[1] + '</h3>' + S.bodies[id]());
        S.openWindow(id);
    };
    const devRunButton = () => `<button data-devrun>ダッシュ 5 倍: ${game.devRun ? 'ON' : 'OFF'}</button>`;   // 最初は OFF。読み込み直すと、OFF に戻る
    on(E.winBody, 'click', '[data-devrun]', (e, t) => { game.devRun = !game.devRun; t.outerHTML = devRunButton(); });
    // 現在位置をクリックすると、開発用の機能（マップ切り替え・AI工房・エフェクトテスト）のダイアログ
    S.openDebug = () => {
        S.setBack(null);
        S.setBody(`<h3>開発用（マップ切り替え・AI工房・エフェクトテストなど）</h3><p>${devRunButton()}</p>`);
        E.winBody.appendChild(E['region-debug']);
        S.openTrial();
        S.openWindow(null);
    };
    on(E['panel-location'], 'click', S.openDebug);
    // 受注イベント（依頼。js/game/quest.js の questView）: 左のパネルと、クリックで出る詳細
    const renderQuest = () => {
        const q = S.game?.questView?.(), el = E.eventText;
        if (!el) return;
        el.style.color = q?.color ?? '';   // 強制依頼・直接依頼は、通常と区別できる色
        el.innerHTML = q ? html`${q.forced ? '【強制】' : q.direct ? '【直接】' : ''}${q.name} <small style="color:${q.complete ? '#86efac' : '#9ca3af'}">（${q.progress}${q.complete ? '　達成。受付へ' : ''}）</small>` : html`<span style="color:#9ca3af">なし</span>`;
    };
    S.questChanged = renderQuest;
    on(E['panel-event'], 'click', () => {
        const q = S.game?.questView?.();
        S.setBack(null);
        S.setBody(q ? html`<h3>${q.forced ? '強制依頼' : q.direct ? '直接依頼' : '受注イベント'}：${q.name}</h3>
            <div class="cols" style="--c:7em 1fr"><span class="title">受けた日時</span><span>${q.at}</span></div>
            <div class="cols" style="--c:7em 1fr"><span class="title">受けた場所</span><span>${q.place}</span></div>
            <div class="cols" style="--c:7em 1fr"><span class="title">目標</span><span>${q.label}</span></div>
            ${q.deadline ? raw(html`<div class="cols" style="--c:7em 1fr"><span class="title">期限</span><span>${q.deadline}</span></div>`) : ''}
            <div class="cols" style="--c:7em 1fr"><span class="title">進み具合</span><span>${q.progress}${q.complete ? '（達成。ギルドの受付に報告）' : ''}</span></div>
            <div class="title" style="margin-top:8px">詳細内容</div><p>${q.detail}</p>` : html`<h3>受注イベント</h3><p>いま、受けている依頼は、ありません。冒険者ギルドの掲示板で、受けられます。</p>`);
        S.openWindow(null);
    });
}

// 各ダイアログの中身（見た目だけ）。ストック・設定・ステータス・装備・道具
function initBodies(S) {
    const { E, game } = S;
    const slotItem = (i) => { const id = game.player.stock[i]; return id ? game.items[id] : null; };
    const stockBody = () => '<p class="legend">最大 9 枠。✕ で外し、「＋追加」で武器・魔法を選んで入れます。</p><div class="grid3">' + game.player.stock.map((id, i) => id
        ? html`<div class="cell filled" data-detail="${i}"><button class="x" data-rm="${i}">✕</button><b>${i + 1}</b> ${raw(iconTag(game, id, 32))}${game.itemLabel(game.items[id])}<br><small>${kindLabel(game, game.items[id])}　${itemDetail(game, game.items[id])}</small></div>`
        : html`<div class="cell add" data-add="${i}">＋ 追加（${i + 1}）</div>`).join('') + '</div>';
    const pickBody = (slotNo) => {
        const used = new Set(game.player.stock.filter(Boolean));
        const all = Object.values(game.items).filter(it => game.isStockable(it) && (it.kind === 'spell' ? game.isSpellLearned(it.id) : it.id !== 'fists' && game.isOwned(it.id)));   // 魔法は覚えたもの、武器は持っているものだけ（武器は、武器屋で買う）
        const row = (it) => html`<div class="pick cols ${used.has(it.id) ? 'dis' : ''}" style="--c:1fr 6em 21em" data-id="${it.id}" data-slot="${slotNo}"><span>${raw(iconTag(game, it.id))}${game.itemLabel(it)}</span><small>${used.has(it.id) ? '入っています' : ''}</small><small>${kindLabel(game, it)}　${itemDetail(game, it)}</small></div>`;
        return '<p>枠 ' + (slotNo + 1) + ' に入れる武器・魔法</p><div class="title">武器・杖</div>' + all.filter(it => !game.isMagicItem(it)).map(row).join('') + '<div class="title" style="margin-top:8px">魔法・弓</div>' + all.filter(it => game.isMagicItem(it)).map(row).join('');
    };
    const settingBody = () => '<p class="legend">ショートカットキーの割り当て（「変更」を押して、割り当てたいキーを押す。1〜9 と Esc は使えません）</p>' + MENU.map(([id, name]) => html`<div class="cols" style="--c:110px 3em 9em;margin-bottom:4px"><span>${name}</span><kbd>${keymap[id].toUpperCase()}</kbd><button data-keyset="${id}">変更</button></div>`).join('') + '<div class="cols" style="--c:110px auto;margin-top:10px"><span>BGM</span><label><input type="checkbox" data-bgmon ' + (game.sound.bgmEnabled === false ? '' : 'checked') + '> 鳴らす</label></div>' + '<div class="cols" style="--c:110px 200px;margin-top:6px"><span>BGM の音量</span><input type="range" min="0" max="100" value="' + Math.round((game.sound.bgmVolume ?? 0.6) * 100) + '" data-bgmvol></div>' + '<div class="cols" style="--c:110px auto;margin-top:10px"><span>環境音</span><label><input type="checkbox" data-ambon ' + (game.sound.ambEnabled === false ? '' : 'checked') + '> 鳴らす</label></div>' + '<div class="cols" style="--c:110px 200px;margin-top:6px"><span>環境音の音量</span><input type="range" min="0" max="100" value="' + Math.round((game.sound.ambVolume ?? 0.5) * 100) + '" data-ambvol></div>'
        + html`<div class="cols" style="--c:110px auto;margin-top:10px"><span>メッセージ文字</span><span>${jhtml.raw(Object.entries(MSG_SIZES).map(([k, v]) => html`<button data-msg="${k}" class="${prefs.msg === k ? 'on' : ''}">${v[0]}</button>`).join(' '))}</span></div>`;
    const statusBody = () => {
        const p = game.player, j = p.jobs, ab = p.abilities, r = game.rules;
        const lvRow = (label, id) => id ? `<div class="cols" style="--c:5em 1fr 4.2em"><span>${label}</span><span>${game.jobName(id)}</span><span class="lv"><span>Lv.</span><span>${j.levels[id]}</span></span></div>` : `<div class="cols" style="--c:5em 1fr 4.2em"><span>${label}</span><span>なし</span><span></span></div>`;
        const abil = [['筋力', 'str'], ['器用度', 'dex'], ['敏捷度', 'agi'], ['知力', 'intel'], ['精神力', 'mnd'], ['生命力', 'vit'], ['持久力', 'end']];
        return `<div class="cols" style="--c:5em 1fr"><span class="k">種族</span><span>${r.races[p.race].name}</span></div>`
            + (game.titles?.().length ? html`<div class="cols" style="--c:5em 1fr"><span class="k">称号</span><span>${game.titles().join('・')}</span></div>` : '') + (game.wantedText?.() ? html`<div class="cols" style="--c:5em 1fr"><span class="k">手配</span><span style="color:#f87171">${game.wantedText()}</span></div>` : '')
            + `<div class="title" style="margin-top:8px">職業</div>`
            + lvRow('メイン', j.primary) + (game.jobBonusText() ? `<div class="cols" style="--c:5em 1fr"><span></span><small>${game.jobBonusText()}</small></div>` : '') + lvRow('サブ', j.sub) + `<div class="cols" style="--c:5em 1fr"><span class="k">経験値</span><span>${j.expStock}（職業訓練所で、レベルに割り振る）</span></div><hr>`
            + '<div class="abil">' + abil.map(([n, k]) => `<span>${n}<b>${ab[k]}</b><i>(${Math.floor(ab[k] / 5)})</i></span>`).join('') + '</div>'
            + `<p>最大HP ${p.maxHp}　最大MP ${Math.floor(p.maxMp)}　最大スタミナ ${p.maxStamina}　歩く速さ ${p.speed.toFixed(1)}　重量比 ${game.loadRatio().toFixed(2)}</p>`
            + (game.sideBoostText() ? `<p class="legend">ほかの職業から：${game.sideBoostText()}</p>` : '');
    };
    // 防具（鎧・兜・盾）。いま着けているものと、重量（積載）を出す。クリックで、選ぶ画面
    const blockOf = (def) => game.jobGearBlock(game.equipDefOf(def.id).kind, def);   // 職業の装備の条件（js/game/jobGear.js）
    const gearInfo = (def) => raw(html`防御 ${def.dice.n}d${def.dice.m}${def.dice.k ? '+' + def.dice.k : ''}　<b style="color:#fde68a">重さ ${game.gearWeight(def)}</b>${def.heavy ? '　重装備' : ''}${game.canWear(def) ? '' : '　（筋力が足りず、装備できない）'}${blockOf(def) ? `　（${blockOf(def)}）` : ''}${effectLine(game, def)}`);
    const equipBody = () => {
        const p = game.player, weapon = game.getBumpWeapon(), limit = Math.round(game.rules ? game.totalWeight() / (game.loadRatio() || 1) : 0);
        return '<p class="legend">鎧・兜・盾・アクセサリを選びます（武器・魔法は「ストック」）。積載の限界を超えると、動きが遅くなります。</p>'
            + (weapon ? html`<div class="cols" style="--c:4em 1fr 19em"><span class="k">武器</span><span>${raw(iconTag(game, weapon.id, 40))}${game.itemLabel(weapon)}</span><small>${itemDetail(game, weapon)}</small></div>` : '')
            + GEAR_KINDS.map(k => { const def = game.gearDef(k, p.equip?.[k]); return html`<div class="pick cols" style="--c:4em 1fr 19em" data-gk="${k}"><span class="k">${GEAR_NAMES[k]}</span><span style="text-align:left">${def ? raw(iconTag(game, def.id, 40)) : raw(iconTag(game, null, 40))}${def ? game.itemLabel(def) : '（なし）'}</span><small>${def ? gearInfo(def) : ''}</small></div>`; }).join('')
            + (() => { const a = game.accessoryDef(p.equip?.accessory); return html`<div class="pick cols" style="--c:4em 1fr 19em" data-gk="accessory"><span class="k">アクセサリ</span><span style="text-align:left">${raw(iconTag(game, a ? a.id : null, 40))}${a ? a.name : '（なし）'}</span><small>${a ? game.accessoryInfo(a) : ''}</small></div>`; })()
            + html`<div class="cols" style="--c:4em 1fr 19em;margin-top:8px"><span class="k">重量</span><span>${game.totalWeight()} / ${limit}（武器・鎧・兜・盾の合計 / 積載の限界）</span><small></small></div>`;
    };
    const gearPickBody = (kind) => {
        if (kind === 'accessory') {   // アクセサリ（持っているものだけ。入手は未決）
            const cur = game.player.equip?.accessory;
            const row = (a) => html`<div class="pick cols ${game.wornCurse() && a.id !== cur ? 'dis' : ''}" style="--c:1fr 5em 19em" data-gset="accessory" data-gid="${a.id}"><span style="text-align:left">${raw(iconTag(game, a.id, 32))}${a.name}</span><small>${a.id === cur ? '着けています' : ''}</small><small>${game.accessoryInfo(a)}</small></div>`;
            const bound = game.wornCurse(), self = bound && game.canLiftCurse();   // 呪いのアクセサリ（js/game/curse.js）
            return html`<p>${bound ? `${bound.name}に呪われていて、外せません${self ? '' : '（神殿で、解呪できます）'}` : 'アクセサリを選びます'}</p><div class="pick cols ${bound && !self ? 'dis' : ''}" style="--c:1fr 5em 19em" data-gset="accessory" data-gid=""><span>${self ? '解呪して外す（ビショップの力）' : '外す'}</span><small>${cur ? '' : '外しています'}</small><small></small></div>` + game.accessoryList().filter(a => game.hasAccessory(a.id)).map(row).join('');
        }
        const cur = game.player.equip?.[kind], bound = game.curseIn(kind), self = bound && game.canLiftCurse();   // 呪いの防具（js/game/curseGear.js）
        const row = (def) => html`<div class="pick cols ${game.canWear(def) && !blockOf(def) && (!bound || def.id === cur) ? '' : 'dis'}" style="--c:1fr 5em 19em" data-gset="${kind}" data-gid="${def.id}"><span style="text-align:left">${raw(iconTag(game, def.id, 32))}${game.itemLabel(def)}</span><small>${def.id === cur ? '着けています' : ''}</small><small>${gearInfo(def)}</small></div>`;
        return html`<p>${bound ? `${bound.name}に呪われていて、外せません${self ? '' : '（神殿で、解呪できます）'}` : `${GEAR_NAMES[kind]}を選びます`}</p><div class="pick cols ${bound && !self ? 'dis' : ''}" style="--c:1fr 5em 19em" data-gset="${kind}" data-gid=""><span>${self ? '解呪して外す（ビショップの力）' : '外す'}</span><small>${cur ? '' : '外しています'}</small><small></small></div>` + game.gearList(kind).filter(def => game.isOwned(def.id)).map(row).join('');   // 持っている防具だけ（武器屋で買う）
    };
    const helpBody = () => '<p class="legend">操作の説明</p>' + jhtml.$('instructions').innerHTML + (jhtml.$('panel-hints') ? '<div style="margin-top:10px">' + jhtml.$('panel-hints').innerHTML + '</div>' : '');
    S.bodies = { stock: stockBody, status: statusBody, equip: equipBody, setting: settingBody, help: helpBody, rumor: () => game.rumorBook() };
    initItems(S);     // 道具（持ち物・使う）
    initAccount(S);   // アカウント（ログアウト・パスワードとキーワードの変更・削除）

    on(E.winBody, 'click', '[data-rm]', (e, t) => {
        const held = game.heldCurses().find((c) => c.def.id === game.player.stock[Number(t.dataset.rm)]);   // 持っている呪いの武器: ビショップの力があれば、解いてから外す
        if (held) { game.addPopup(game.liftCurse(false, held.slot).message, '#c084fc'); if (game.curseIn(held.slot)) return; }
        game.setStockSlot(Number(t.dataset.rm), null); S.openWin('stock'); });
    on(E.winBody, 'click', '[data-detail]', (e, t) => {
        if (e.target.closest('[data-rm]')) return;
        const i = Number(t.dataset.detail), it = slotItem(i);
        S.setBody(html`<h3>ストック</h3><p>枠 ${i + 1}</p><h3>${raw(iconTag(game, it.id, 48))}${game.itemLabel(it)}</h3><p>${kindLabel(game, it)}</p><p>${itemDetail(game, it)}</p>`);
        S.setBack(() => S.openWin('stock'));
    });
    on(E.winBody, 'click', '[data-add]', (e, t) => { S.setBody('<h3>ストック</h3>' + pickBody(Number(t.dataset.add))); S.setBack(() => S.openWin('stock')); });
    on(E.winBody, 'click', '.pick[data-slot]:not(.dis)', (e, t) => { game.setStockSlot(Number(t.dataset.slot), t.dataset.id); S.openWin('stock'); });
    on(E.winBody, 'click', 'button, .pick:not(.dis), [data-id]', () => S.sfx('playUiSelect'));   // 画面の中の決定（ボタン・選ぶ行）の音
    on(E.winBody, 'change', '[data-bgmon]', (e, t) => game.sound.setBgmEnabled(t.checked));   // BGM の ON / OFF（ブラウザに保存される）
    on(E.winBody, 'input', '[data-bgmvol]', (e, t) => game.sound.setBgmVolume(Number(t.value) / 100));   // BGM の音量（ブラウザに保存される）
    on(E.winBody, 'change', '[data-ambon]', (e, t) => game.sound.setAmbEnabled(t.checked));   // 環境音の ON / OFF（ブラウザに保存される）
    on(E.winBody, 'input', '[data-ambvol]', (e, t) => game.sound.setAmbVolume(Number(t.value) / 100));   // 環境音の音量（ブラウザに保存される）
    on(E.winBody, 'click', '[data-keyset]', (e, t) => { S.keyCapture = t.dataset.keyset; t.textContent = 'キーを押してください'; });
    // 装備を選んだとき。呪いの品は、着ける前に確認の画面を出す（出したら true）
    const putOn = (slot, id) => (slot === 'accessory' ? game.equipAccessory(id) : slot === 'melee' || slot === 'focus' ? game.selectSlot(game.player.stock.indexOf(id), true) : game.equipGear(slot, id));
    const askCurse = (slot, a) => {
        S.setBody(html`<h3>装備</h3><h3>${raw(iconTag(game, a.id, 48))}${a.name}</h3><p>${slot === 'accessory' ? game.accessoryInfo(a) : game.gearEffectText(a)}</p><p style="color:#f87171">${game.curseWarning(a, slot)}</p><div style="margin:8px 0"><button data-curse="">やめる</button>　<button data-curse="${a.id}" data-slot-name="${slot}" style="color:#f87171">それでも着ける</button></div>`);
        S.setBack(() => S.openWin('equip'));
        return true;
    };
    const pickGear = (slot, id) => {
        const a = slot === 'accessory' ? game.accessoryDef(id) : game.gearDef(slot, id);
        if (!id && game.curseIn(slot)) { game.addPopup(game.liftCurse(false, slot).message, '#c084fc'); return false; }
        if (!a?.cursed || game.player.equip?.[slot] === id) { putOn(slot, id); return false; }
        return askCurse(slot, a);
    };
    game.onCurseAsk = (slot, item) => { S.openWin('equip'); askCurse(game.weaponClasses[item.weaponClass]?.attack === 'cast' ? 'focus' : 'melee', item); };   // 呪いの武器を、枠から選んだとき
    on(E.winBody, 'click', '[data-curse]', (e, t) => { if (t.dataset.curse) putOn(t.dataset.slotName, t.dataset.curse); S.openWin('equip'); });
    on(E.winBody, 'click', '.pick[data-gk]:not(.dis)', (e, t) => { S.setBody('<h3>装備</h3>' + gearPickBody(t.dataset.gk)); S.setBack(() => S.openWin('equip')); });
    on(E.winBody, 'click', '.pick[data-gset]:not(.dis)', (e, t) => { if (!pickGear(t.dataset.gset, t.dataset.gid || null)) S.openWin('equip'); });
}

// 道具（持ち物・詳細・使う）のダイアログ
function initItems(S) {
    const { E, game } = S;
    // 道具: 持ち物（個数つき）。クリックで詳細と「使う」。使うのは、いつでも（失敗しない）。買うのは、道具屋・神殿
    const effectText = (it) => {
        const e = it.effect ?? {}, dice = e.dice ? `${e.dice.n}d${e.dice.m}+${e.dice.k}` : '';
        if (e.type === 'eat') return '食べると回復する（' + [e.hp && 'HP', e.mp && 'MP', e.stamina && 'スタミナ'].filter(Boolean).join('・') + '）';
        if (it.quality) return `品質 +${it.quality} の素材（ふつうの ${2 ** it.quality} 倍の値段で売れる${it.base.startsWith('magic_stone') ? '。鍛冶屋の強化に使うと、成功率が上がる' : ''}。依頼と、鍛冶屋の「作る」には使えない）`;
        if (!it.effect) return '素材（売る・依頼に使う物です）';
        return { heal_hp: `HP を回復する（${dice}）`, heal_mp: `MP を回復する（${dice}）`, heal_stamina: `スタミナを回復する（${dice}）。回復停止も打ち消す`, regen_boost: `${e.duration}秒間、スタミナの自然回復が ${e.rate} 倍`, enchant: `${e.duration}秒間、武器がゴーストなどに効くようになる（攻撃力は上がらない）`, cure_poison: '毒を治す', cure_venom: '毒と猛毒を治す', cure_paralysis: '麻痺を治す', revive: '戦闘不能から復帰する（HP を少し回復）', return_town: '街へ戻る（まだ使えません）', unlock_chest_lock: '宝箱の鍵を開ける' }[e.type] ?? '';
    };
    S.bodies.item = () => {
        const ids = Object.keys(game.player.inventory);
        return '<p class="legend">持ち物です。クリックで詳細と「使う」。道具は、道具屋・神殿で買えます。</p>'
            + (ids.length ? ids.map(id => html`<div class="pick cols" data-item="${id}" style="--c:1fr 4em"><span>${raw(iconTag(game, id))}${game.items[id].name}</span><span class="n">× ${game.itemCount(id)}</span></div>`).join('') : '<p style="color:#94a3b8">（持っている道具は、ありません）</p>')
            + (game.unknownHtml?.() ?? '')
            + html`<div class="cols" style="--c:6em 1fr;margin-top:8px"><span class="k">所持金</span><span>${game.player.gold ?? 0} G</span></div>`;
    };
    const itemDetailBody = (id, note = '') => {
        const it = game.items[id];
        return html`<h3>${it.name}</h3><p>所持 ${game.itemCount(id)} 個</p><p>${effectText(it)}</p><p>価格 ${it.price ?? '—'}${it.price ? ' G' : ''}</p>`
            + (game.itemCount(id) > 0 ? html`<div style="margin:8px 0"><button data-use="${id}">使う</button></div>` : '')
            + (it.autoUsable ? html`<div style="margin:8px 0"><button data-auto="${id}">自動使用: ${game.isAutoUse(id) ? 'ON' : 'OFF'}</button>　<small>必要になったとき、自動で使う</small></div>` : '')
            + (it.effect?.type === 'heal_hp' && game.autoHpChoices?.() ? html`<div style="margin:8px 0"><button data-auto-hp="${id}">自動で使う目安: HP ${game.player.autoHp ?? game.autoHpChoices()[0]}% 以下</button>　<small>HP を回復する道具すべてに共通</small></div>` : '') + html`<p style="color:#fbbf24;min-height:1.4em">${note}</p>`;
    };
    on(E.winBody, 'click', '.pick[data-item]', (e, t) => { S.setBody('<h3>道具</h3>' + itemDetailBody(t.dataset.item)); S.setBack(() => S.openWin('item')); });
    on(E.winBody, 'click', '[data-identify]', (e, t) => {   // セージの鑑定（js/game/unidentified.js）
        const r = game.identifyItem(Number(t.dataset.identify));
        S.setBody('<h3>道具</h3>' + html`<p style="color:#fbbf24">${r.message}</p>` + S.bodies.item());
        S.setBack(() => S.openWin('item'));
    });
    on(E.winBody, 'click', '[data-auto]', (e, t) => {   // 自動使用の ON / OFF（js/game/autoUse.js）
        game.setAutoUse(t.dataset.auto, !game.isAutoUse(t.dataset.auto));
        S.setBody('<h3>道具</h3>' + itemDetailBody(t.dataset.auto, `自動使用を ${game.isAutoUse(t.dataset.auto) ? 'ON' : 'OFF'} にしました`));
        S.setBack(() => S.openWin('item'));
    });
    on(E.winBody, 'click', '[data-auto-hp]', (e, t) => {   // 医術師: 自動で HP を回復する目安（js/game/supportJobs.js）
        game.cycleAutoHp();
        S.setBody('<h3>道具</h3>' + itemDetailBody(t.dataset.autoHp, `HP が ${game.player.autoHp}% 以下で使います`));
        S.setBack(() => S.openWin('item'));
    });
    on(E.winBody, 'click', '[data-cancel-use]', (e, t) => { S.setBody('<h3>道具</h3>' + itemDetailBody(t.dataset.cancelUse)); S.setBack(() => S.openWin('item')); });
    on(E.winBody, 'click', '[data-use]', (e, t) => {
        // 帰還の石は、使う前に確認する（誤操作で戻されないため。ユーザー決定 2026-12-10）
        if (game.items[t.dataset.use]?.effect?.type === 'return_town' && !t.dataset.yes) {
            S.setBody('<h3>道具</h3>' + html`<p>${game.items[t.dataset.use].name}: 最後にセーブしたギルドへ戻ります。使いますか？</p><div style="margin:8px 0"><button data-use="${t.dataset.use}" data-yes="1">戻る</button>　<button data-cancel-use="${t.dataset.use}">やめる</button></div>`);
            S.setBack(() => S.openWin('item'));
            return;
        }
        const r = game.useItem(t.dataset.use);
        S.setBody('<h3>道具</h3>' + itemDetailBody(t.dataset.use, r.message));
        S.setBack(() => S.openWin('item'));
    });
}

// アカウントのダイアログ
function initAccount(S) {
    const { E, game } = S;
    // アカウント: ログイン中のメールアドレス、ログアウト、パスワード変更、アカウント削除（匿名ユーザーはなし。原則ユーザー登録）
    S.bodies.account = () => html`<p class="legend">ログイン中のアカウントの操作です。冒険者のデータは、このアカウントに保存されています。</p>
        <div class="cols" style="--c:7em 1fr"><span class="k">メール</span><span>${game.account?.email ?? ''}</span></div>
        <div style="margin:8px 0"><button data-acct="logout">ログアウト</button></div>
        <div class="title" style="margin-top:12px">パスワードの変更</div>
        <div class="cols" style="--c:9em 1fr"><span>現在のパスワード</span><input id="acctCur" type="password" autocomplete="current-password"></div>
        <div class="cols" style="--c:9em 1fr"><span>新しいパスワード</span><input id="acctNew" type="password" autocomplete="new-password"></div>
        <div style="margin:6px 0"><button data-acct="password">変更する</button>　<small>8 文字以上</small></div>
        <div class="title" style="margin-top:12px">再設定用キーワードの変更</div>
        <div class="cols" style="--c:9em 1fr"><span>現在のパスワード</span><input id="acctKwPw" type="password" autocomplete="current-password"></div>
        <div class="cols" style="--c:9em 1fr"><span>新しいキーワード</span><input id="acctKw" type="text" autocomplete="off"></div>
        <div style="margin:6px 0"><button data-acct="keyword">変更する</button>　<small>4 文字以上。パスワードを忘れたときの再設定に使います</small></div>
        <div class="title" style="margin-top:12px">アカウントの削除</div>
        <p class="legend">冒険者のデータも、すべて消えます（元に戻せません）。</p>
        <div class="cols" style="--c:9em 1fr"><span>パスワード</span><input id="acctDel" type="password" autocomplete="current-password"></div>
        <div style="margin:6px 0"><button data-acct="delete" style="color:#f87171">アカウントを削除する</button></div>
        <p id="acctMsg" style="min-height:1.4em;color:#fbbf24"></p>`;
    on(E.winBody, 'click', '[data-acct]', async (e, t) => {
        const msg = (text) => { const m = jhtml.$('acctMsg'); if (m) m.textContent = text; };
        const val = (id) => jhtml.$(id)?.value ?? '';
        const errText = (ex) => ex.data?.errors?.map(x => x.message).join(' / ') || ex.message;
        try {
            if (t.dataset.acct === 'logout') {
                await game.postAuthed('/api/logout', {});
                location.replace('/login.html');
            } else if (t.dataset.acct === 'password') {
                const r = await game.postAuthed('/api/account', { action: 'password', current: val('acctCur'), next: val('acctNew') });
                game.account.csrfToken = r.csrfToken;   // パスワードを変えると、セッション ID が変わる（トークンも変わる）
                ['acctCur', 'acctNew'].forEach(id => { jhtml.$(id).value = ''; });
                msg('パスワードを変更しました');
            } else if (t.dataset.acct === 'keyword') {
                await game.postAuthed('/api/account', { action: 'keyword', password: val('acctKwPw'), keyword: val('acctKw') });
                ['acctKwPw', 'acctKw'].forEach(id => { jhtml.$(id).value = ''; });
                msg('キーワードを変更しました');
            } else if (t.dataset.acct === 'delete') {
                if (!window.confirm('アカウントと冒険者のデータを、すべて削除します。よろしいですか？')) return;
                await game.postAuthed('/api/account', { action: 'delete', password: val('acctDel') });
                location.replace('/login.html');
            }
        } catch (ex) { msg(errText(ex)); }
    });
}

// 会話・ボスの帯・死亡（見た目だけ。コンソールの window.mock から確認できる）
function initTalk(S) {
    const { E } = S;
    // 会話は、1 文字ずつ表示し、話し声の音を鳴らす（村人のセリフと同じ。js/talkType.js）。出し終わるまで、選択肢は隠す。Enter・Space・クリックで、一気に出せる
    const typer = new TalkTyper(() => S.game?.sound);
    S.talkSkip = () => typer.finish();
    S.talk = (who, text, choices = []) => {
        E.talk.innerHTML = html`<div class="who">${who}</div><div class="line"></div><div class="ch">${choices.map((c, i) => html`<button data-ch="${i}">${c[0]}</button>`)}${choices.length ? '' : jhtml.raw('<small style="color:#9ca3af">Esc で閉じる</small>')}</div>`;
        E.talk._choices = choices; E.talk.style.display = 'flex'; E.bottomStack.classList.add('talking'); S.setPaused();
        typer.start(E.talk.querySelector('.line'), E.talk.querySelector('.ch'), text, who);
    };
    S.closeTalk = () => { typer.stop(); E.talk.style.display = 'none'; E.bottomStack.classList.remove('talking'); S.setPaused(); };
    on(E.talk, 'click', e => { if (!e.target.closest('[data-ch]')) typer.finish(); });   // 文字送り中に、会話の枠をクリックしたら、一気に出す
    on(E.talk, 'click', '[data-ch]', (e, t) => { const c = E.talk._choices[Number(t.dataset.ch)]; if (c[1]) c[1](); else S.closeTalk(); });
    S.guild = () => S.talk('冒険者ギルド', 'いらっしゃいませ。ご用件は？', [['セーブする', async () => { const r = await S.game.saveCharacter(); S.talk('冒険者ギルド', r.ok ? 'セーブしました。（保存したのは、ストックだけ。ほかは、あとでつなぎます）' : `セーブできませんでした。（${r.message}）`, [['やめる']]); }], ['預ける・引き出す', () => S.talk('冒険者ギルド', '（預かりの画面は、あとで作ります）', [['戻る', S.guild]])], ['やめる']]);
    let deathTimer = null;
    // 死亡: 墓の画面（5 秒か Enter で復活）→ 最後にセーブしたギルドで復活（game.reviveAtGuild。js/game/guild.js）。die は、game.playerDie が呼ぶ
    S.revive = async () => {
        if (E.death.style.display !== 'flex' || S.reviving) return;   // 二重に呼ばれても（タイマーと Enter）、1 回だけ
        S.reviving = true; clearTimeout(deathTimer);
        try { await S.game.reviveAtGuild(); } catch (e) { console.warn('復活に失敗しました:', e?.message); }
        E.death.style.display = 'none'; S.reviving = false; S.setPaused();
        S.talk('冒険者ギルド', '冒険者は、ギルドで目を覚ました。（所持金・持ち物はそのまま）', [['はい']]);
    };
    S.die = (msg) => { S.closeAll(); E.deathMsg.textContent = msg || '冒険者は 力尽きた…'; E.death.style.display = 'flex'; S.setPaused(); clearTimeout(deathTimer); deathTimer = setTimeout(S.revive, 5000); };
    // ボスの HP バー: bosses は、[{ name, hp, maxHp, note }]（note: バーの下に出す文字。死の宣告など。近い順。全員を縦に並べる）。空なら、消す。ゲーム側は js/game/bossBar.js が渡す
    let bosses = [];
    const renderBoss = () => {
        E.bossBar.innerHTML = bosses.map((b) => html`<div class="row"><span class="nm">${b.name}</span><div class="bar"><i style="width:${b.maxHp ? b.hp / b.maxHp * 100 : 0}%;background:#ef4444"></i></div><span class="num">${b.hp} / ${b.maxHp}</span></div>` + (b.note ? html`<div class="note">${b.note}</div>` : '')).join('');
    };
    S.setBosses = (list) => { bosses = list ?? []; renderBoss(); };
    // 動きの確認用（mock.bossHit / mock.bossEnd。ゲームのボスとは別に、仮のボスを 1 体出す）
    S.bossHit = () => { const b = bosses[0]?.mock ? bosses[0] : null; if (!b) bosses = [{ name: 'ワイバーン', hp: 1200, maxHp: 1200, mock: true }]; else b.hp = Math.max(0, b.hp - 150); renderBoss(); };
    S.bossEnd = () => { bosses = []; renderBoss(); };
    S.closeAll = () => { S.closeWin(); S.closeTalk(); };
}

// キー操作（メニューのショートカット・Esc・ショートカットの割り当て）
function initKeys(S) {
    const { E } = S;
    on(document, 'keydown', e => {
        if (S.endingOpen()) { e.preventDefault(); if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) S.endingNext(); return; }   // エンディング（js/endingUi.js）
        if (S.keyCapture) {
            if (e.key.length === 1 && !/^[1-9]$/.test(e.key) && e.key !== ' ') { const k = e.key.toLowerCase(); Object.keys(keymap).forEach(id => { if (keymap[id] === k && id !== S.keyCapture) keymap[id] = keymap[S.keyCapture]; }); keymap[S.keyCapture] = k; S.renderMenu(); }
            S.keyCapture = null; e.preventDefault(); return S.openWin('setting');
        }
        if (S.game.shopMenu) return;   // 店のメニュー（ゲーム側が、キーを処理する）の間は、ここでは何もしない
        if ((e.key === 'Enter' || e.key === ' ') && S.talkSkip?.()) { e.preventDefault(); return; }   // 会話の文字送り中: 一気に出す（選択肢は、そのあと）
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;   // 入力中は、ショートカットにしない
        if (e.key === 'Enter' && E.death.style.display === 'flex') return S.revive();
        if (e.key === 'Escape') return S.closeAll();
        if (S.paused || e.ctrlKey || e.metaKey || e.altKey) return;
        const id = Object.keys(keymap).find(k => keymap[k] === e.key.toLowerCase());
        if (id) S.openWin(id);
    });
}

// ミニマップの見出しのゲーム内の日時（ダミー。時間の進み方は、あとで決める）と、画面全体の縮小・拡大
function initTimeAndFit(S) {
    const { E } = S;
    let gameTime = new Date(2026, 10, 15, 14, 32, 0);
    const p2 = n => String(n).padStart(2, '0');
    S.showTime = () => { const d = gameTime; E.miniTitle.textContent = `ミニマップ: ${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
    setInterval(() => { if (!S.paused) { gameTime = new Date(gameTime.getTime() + 100); S.showTime(); } }, 100);
    // 縦横の合う方に合わせ、上限は MAX_SCALE 倍。余白は中央に寄せる
    const MAX_SCALE = 3;
    S.fit = () => {
        const app = $('app');
        app.style.transform = 'none';
        const w = app.offsetWidth, h = app.offsetHeight;
        const k = Math.min(MAX_SCALE, window.innerWidth / w, window.innerHeight / h);
        app.style.transform = `scale(${k})`;
        app.style.left = `${Math.max(0, (window.innerWidth - w * k) / 2)}px`;
        app.style.top = `${Math.max(0, (window.innerHeight - h * k) / 2)}px`;
    };
    on(window, 'resize', S.fit);
}
