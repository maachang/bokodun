// パブの情報（ダンジョンの場所・ボスの弱点・よけ方）と、噂帳。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   仕様: docs/item-spec.md 10 章。文章・情報料: public/data/rumors.json（草案・仮 2027-01-03）
//   無料の噂: 酒場の客・給仕に近づくと、ふだんのセリフに混ざる。有料の情報: 主人のメニューの「情報を買う」。近いダンジョン 3 か所から選ぶ
//   買った情報は this.rumors（場所のマップ ID の配列）。保存する（world.rumors）。メニューの「噂帳」で、いつでも読める
const DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
const ELEMENTS = { fire: '炎', ice: '氷', thunder: '雷', holy: '聖', dark: '闇', poison: '毒' };
const RANKS = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
const cellOf = (id) => { const m = /^w_(\d+)_(\d+)$/.exec(id ?? ''); return m && { r: +m[1], c: +m[2] }; };   // 行は北から、列は西から
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 外のマップ from から見た to の { dir: 方角（同じマップなら ''）, steps: マップ何枚分か, dist }
export function rumorWay(from, to) {
    const a = cellOf(from), b = cellOf(to), dr = b.r - a.r, dc = b.c - a.c;
    return { dir: dr || dc ? DIRS[(Math.round(Math.atan2(dc, -dr) / (Math.PI / 4)) + 8) % 8] : '', steps: Math.max(Math.abs(dr), Math.abs(dc)), dist: Math.hypot(dr, dc) };
}

export const rumorMethods = {
    async loadRumors() { return (this.rumorDefs ??= await (await fetch('/data/rumors.json')).json()); },

    // 今いるパブのある、外のマップ。パブでなければ undefined
    rumorHome() { return this.rumorDefs?.pubs[this.currentMapId]; },

    rumorName(id) { return this.deepDefs?.final?.seal?.[id] ?? id; },

    // 外のマップ home から近い順の、ダンジョン [{ id, dir, steps }]
    rumorPlaces(home) {
        const D = this.rumorDefs;
        return Object.entries(D.places).map(([id, p]) => ({ id, ...rumorWay(home, p.map) })).sort((a, b) => a.dist - b.dist || (a.id < b.id ? -1 : 1)).slice(0, D.count);
    },

    rumorPrice(id) {
        const D = this.rumorDefs, rank = Math.max(...D.places[id].bosses.map((b) => this.enemyDefinitions[b].rank));
        return D.price.find((p) => rank <= p.upTo).gold;
    },

    hasRumor(id) { return !!this.rumors?.includes(id); },

    buyRumor(id) {
        if (this.hasRumor(id)) return { ok: true, message: '' };
        const p = this.player, price = this.rumorPrice(id);
        if ((p.gold ?? 0) < price) return { ok: false, message: `お金が足りません（情報料 ${price}G・所持 ${p.gold ?? 0}G）` };
        p.gold -= price;
        this.rumors = [...(this.rumors ?? []), id];
        return { ok: true, message: '' };
    },

    // ---- 主人のメニュー（js/game/interact.js の shopMenuChoices）----
    rumorEntry(m) {
        return this.rumorHome() ? [{ label: '情報を買う', act: () => { m.screen = 'rumor'; m.index = 0; m.note = ''; } }] : [];
    },

    rumorChoices(m) {
        const go = (screen) => () => { m.screen = screen; m.index = 0; m.note = ''; };
        if (m.screen === 'rumorInfo') return [{ label: 'もどる', act: go('rumor') }];
        const S = this.rumorDefs.secret, done = this.questState?.().events ?? [];
        return [...this.rumorPlaces(this.rumorHome()).map(({ id, dir }) => ({
            label: `${this.rumorName(id)}${dir ? `（${dir}）` : ''}　${this.hasRumor(id) ? '聞いた' : `${this.rumorPrice(id)}G`}${done.includes(`clear_${id}`) ? '・制覇済み' : ''}`,
            act: () => { const r = this.buyRumor(id); if (r.ok) { m.rumor = id; go('rumorInfo')(); } else m.note = r.message; }
        })), { label: S.label, act: () => { m.note = S.text; } }, { label: 'もどる', act: go('top') }];
    },

    // ---- 情報の中身 ----
    // ボスの弱点（戦闘で使う enemies.json の magicRates から出すので、敵を調整しても、ずれない）
    rumorWeak(type) {
        const rates = this.enemyDefinitions[type].magicRates ?? {}, pick = (ok) => Object.keys(ELEMENTS).filter((el) => ok(rates[el] ?? 100)).map((el) => ELEMENTS[el]).join('・');
        const weak = pick((r) => r > 100), hard = pick((r) => r > 0 && r < 100), none = pick((r) => r <= 0);
        return `弱点: ${weak || 'なし'}${hard ? `　効きにくい: ${hard}` : ''}${none ? `　効かない: ${none}` : ''}`;
    },

    // 1 か所分の HTML。way: 今いるパブからの方角も出す
    rumorHtml(id, way = false) {
        const D = this.rumorDefs, p = D.places[id], home = way && this.rumorHome();
        const w = home && rumorWay(home, p.map);
        const where = !w ? '' : w.dir ? `。ここから${w.dir}へ、マップ ${w.steps} 枚分ほど` : '。この町のすぐ近く';
        const boss = p.bosses.map((b) => {
            const e = this.enemyDefinitions[b], [move, how] = D.hints[b];
            return `<div style="margin-top:6px"><b style="color:#f87171">${esc(e.name)}</b>　ランク ${RANKS[e.rank - 1]}<br>${esc(this.rumorWeak(b))}<br>危ない技「${esc(move)}」: ${esc(how)}</div>`;
        }).join('');
        return `<div style="margin-bottom:12px"><b style="color:#facc15">${esc(this.rumorName(id))}</b><br>場所: ${esc(p.area)}${esc(where)}${boss}</div>`;
    },

    // 噂帳（メニュー。js/playUi.js）
    rumorBook() {
        const list = this.rumorDefs ? (this.rumors ?? []).filter((id) => this.rumorDefs.places[id]) : [];
        return list.map((id) => this.rumorHtml(id)).join('') || '<p class="legend">まだ、何も書いていない。宿屋・酒場の主人から、情報を買うと、ここに残る。</p>';
    },

    // ---- 無料の噂（js/game/interact.js の nearbyNpcSpeech）----
    // この人が話す噂（{ lines, rate }）。パブの外・噂を話さない人は null。毎フレーム呼ぶので、マップごとに覚えておく
    rumorTalk(npc) {
        const home = this.rumorHome(), T = this.rumorDefs?.talk;
        if (!home || !T.npcs.includes(npc.type)) return null;
        if (this.rumorLines?.map !== this.currentMapId) {
            const [{ id, dir }] = this.rumorPlaces(home);
            const near = T.near.map((t) => t.replace('{dir}', dir || 'すぐ近く').replace('{name}', this.rumorName(id)));
            this.rumorLines = { map: this.currentMapId, lines: [...T.tips, ...near], rate: T.rate };
        }
        return this.rumorLines;
    }
};
