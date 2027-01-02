// 索敵（ミニマップに、敵・罠・宝箱を出す）。GameEngine のメソッド（this は GameEngine）。
//   決まったこと: docs/enemy-behavior-spec.md 4 章。敵は、いつもは出さない。魔法・道具は、自分を中心にした円の中の敵（強さで色分け・隠れる敵は「不明」）・罠・宝箱を、効果時間の間だけ出す。
//   アクセサリは、着けている間ずっと働くが、円が狭く、敵の位置だけ。数値はすべて草案・仮（2026-12-28）: 魔法は magic.json、道具は items.json、アクセサリは equipment.json の effect（type: 'search'）。
const NEAR_LEVEL = 5, FAR_LEVEL = 15;   // 自分とのレベルの差の区切り
const COLORS = { weak: '#94a3b8', low: '#22c55e', even: '#facc15', high: '#f97316', deadly: '#ef4444' };
const PLAIN = '#e2e8f0';    // アクセサリ（位置だけ）の色
const UNKNOWN = '#c084fc';
const SPIRITS = new Set(['ghost', 'banshee', 'phantom', 'wraith', 'grim_reaper']);   // 死霊: いつも「不明」

/** 敵のレベルと自分のレベルの差から、点の色を決める */
export function threatColor(level, own) {
    const d = level - own;
    return d <= -FAR_LEVEL ? COLORS.weak : d <= -NEAR_LEVEL ? COLORS.low : d < NEAR_LEVEL ? COLORS.even : d < FAR_LEVEL ? COLORS.high : COLORS.deadly;
}

/** 隠れる敵か（死霊・姿を消している敵・まだ気づいていない隠密の敵） */
export const isUnknownFoe = (m) => SPIRITS.has(m.type) || !!m.cloaked || !!m.ambushHidden || (m.stealth === 'high' && m.state !== 'chase');

export const searchMethods = {
    // 効果の円の半径（マス）。魔法は、レベルと知力（アクセサリ込み）で広がる
    searchRadius(e) {
        const lv = e.perLevel10 ? Math.floor((this.player.level ?? 1) / 10) * e.perLevel10 : 0;
        const ab = e.perIntel10 ? Math.floor((this.effAbilities().intel ?? 0) / 10) * e.perIntel10 : 0;
        return Math.min(e.max ?? Infinity, e.radius + lv + ab);
    },

    // いま、もっと広い索敵が続いているなら、その断りの文（狭いもので上書きしない）。使えるなら null
    searchUseless(e) {
        const b = this.player.buffs?.search;
        return b?.t > 0 && b.radius > this.searchRadius(e) ? 'もっと広く探せる効果が、まだ続いています' : null;
    },

    startSearch(e) {
        const radius = this.searchRadius(e);
        this.player.buffs = { ...this.player.buffs, search: { t: e.duration, radius } };   // 同じ効果は、時間をつけ直す（重ね掛けなし）
        return radius;
    },

    // いまの円。{ radius（マス）, full（色分け・罠・宝箱も出すか）, left（残り秒） }。働いていなければ null
    activeSearch() {
        const b = this.player.buffs?.search;
        if (b?.t > 0) return { radius: b.radius, full: true, left: b.t };
        const radius = Math.max(0, this.rangerSense?.() ?? 0, ...this.accEffectsOf('search').map((e) => e.radius));   // アクセサリと、レンジャーの探知（js/game/supportJobs.js）の、広いほう
        return radius > 0 ? { radius, full: false } : null;
    },

    // マップの罠の位置（作動し終わったもの・崩れ落ちた床は除く）
    searchTraps() {
        const at = (list, keep = () => true) => (list ?? []).filter(keep).map((t) => ({ x: t.baseX ?? t.x, z: t.baseZ ?? t.z }));
        const floors = (this.terrainGrid ?? []).filter((t) => t.isTrap || t.isBarrier).map((t) => ({ x: (t.minX + t.maxX) / 2, z: (t.minZ + t.maxZ) / 2 }));   // トゲの床・電気の床
        return [...floors, ...at(this.chompers), ...at(this.popSpikes), ...at(this.dartTraps), ...at(this.fireJets), ...at(this.buzzsaws),
            ...at(this.crumblingFloors, (t) => t.state === 'intact' || t.state === 'shaking'), ...at(this.deepTraps, (t) => t.state !== 'spent')];
    },

    // 円の中のもの。{ foes: [{ x, z, color, unknown }], traps: [{ x, z }] }。魔法・道具なら、円の中の宝箱を「見つけた箱」にする（効果が切れても残る）
    searchTargets(s) {
        const p = this.player, r = s.radius * (this.currentTileSize || 4);
        const inside = (o) => Math.hypot(o.x - p.x, o.z - p.z) <= r;
        const foes = (this.monsters ?? []).filter((m) => m.active && !(m.hp <= 0) && inside(m)).map((m) => {
            const unknown = s.full && isUnknownFoe(m);
            return { x: m.x, z: m.z, unknown, color: !s.full ? PLAIN : unknown ? UNKNOWN : threatColor(m.stats?.level ?? p.level, p.level) };
        });
        if (!s.full) {
            const near = (this.highPerk?.('explorer', 'chests') ? this.rangerSense() : 0) * (this.currentTileSize || 4);   // 探検家: いつもの探知の円で、宝箱も見つける
            for (const c of this.chests ?? []) if (c.group.visible && Math.hypot(c.x - p.x, c.z - p.z) <= near) c.found = true;
            return { foes, traps: [] };
        }
        for (const c of this.chests ?? []) if (c.group.visible && inside(c)) c.found = true;
        return { foes, traps: this.searchTraps().filter(inside) };
    },

    // ミニマップに、円・敵・罠を描く（hud.js の renderMinimap から。sx・sz: ワールド座標 → 画素）
    drawSearch(ctx, sx, sz) {
        const s = this.activeSearch();
        if (!s) return;
        const p = this.player, r = s.radius * (this.currentTileSize || 4), { foes, traps } = this.searchTargets(s);
        ctx.beginPath();
        ctx.ellipse(p.x * sx, p.z * sz, r * sx, r * sz, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.10)'; ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.strokeStyle = '#f87171'; ctx.lineWidth = 1.5;
        for (const t of traps) {
            const x = t.x * sx, y = t.z * sz;
            ctx.beginPath(); ctx.moveTo(x - 2, y - 2); ctx.lineTo(x + 2, y + 2); ctx.moveTo(x + 2, y - 2); ctx.lineTo(x - 2, y + 2); ctx.stroke();
        }
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const f of foes) {
            const x = f.x * sx, y = f.z * sz;
            ctx.fillStyle = f.color; ctx.strokeStyle = '#0f172a';
            if (f.unknown) { ctx.lineWidth = 2.5; ctx.strokeText('?', x, y); ctx.fillText('?', x, y); continue; }
            ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y); ctx.closePath();   // ひし形（村人の丸・宝箱の四角と、見分ける）
            ctx.lineWidth = 1; ctx.fill(); ctx.stroke();
        }
        if (s.left) { ctx.fillStyle = '#7dd3fc'; ctx.textAlign = 'right'; ctx.textBaseline = 'top'; ctx.fillText(`${Math.ceil(s.left)}`, this.minimapCanvas.width - 4, 3); }   // 残りの秒数
    }
};
