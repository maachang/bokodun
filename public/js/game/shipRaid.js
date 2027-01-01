// 船のイベント（海賊の襲撃）。GameEngine のメソッド（this は GameEngine）
//   渡し船に乗ると、確率で、船の上のマップ（ship_raid）での戦いになる。海賊は、隣の海賊船から、渡し板を通って攻め込む。
//   全部倒すと、海賊船に宝箱が出て、船頭に話すと、目的の港へ着く。負けたとき・帰還の石は、ふつうのマップと同じ。
//   数値は public/data/shops.json の ship_deck.deck（すべて仮）。仕様は docs/map-spec.md「船のイベント」
const MAP = 'ship_raid', KRAKEN_MAP = 'ship_kraken', REST = 'ship_rest_', LANE = 0.7, INSIDE = 1.5, NEAR = 15, MAST_GAP = 0.8;   // MAST_GAP: 帆柱から、これだけ（＋敵の半径）離れて回り込む。 NEAR: これより遠いと、走って近づく（ふつうの敵は、18 より遠い相手を追わない）。INSIDE: 縁からこれだけ甲板の内側に入るまでは、渡っている途中とみなす（渡り切った直後に、手すりの角へ引っかからないように）。REST: 次に襲われるまでの残りの乗船回数（quest.events に「ship_rest_3」の形で保存する）

export const shipRaidMethods = {
    shipRaidDef() { return this.shops?.ship_deck?.deck; },

    // 乗船したとき、襲われるか。襲われたら、そのあと def.rest 回の乗船は、出ない
    rollShipRaid(rnd = Math.random) {
        const D = this.shipRaidDef();
        if (!D) return false;
        const st = this.questState(), ev = st.events ?? [], mark = ev.find((e) => e.startsWith(REST));
        const left = mark ? Number(mark.slice(REST.length)) : 0, hit = left <= 0 && rnd() < D.chance;
        const next = hit ? D.rest : Math.max(0, left - 1);
        if (mark || next) st.events = [...ev.filter((e) => e !== mark), ...(next ? [REST + next] : [])];
        return hit;
    },

    // 襲ってくる相手: D.kraken.level 以上なら、D.kraken.chance で、海賊の代わりにクラーケン（js/game/krakenRaid.js）
    startShipRaid(route, rnd = Math.random) {
        const D = this.shipRaidDef(), lv = this.player.level ?? 1, captain = lv >= D.captainLevel;
        const men = lv < D.few.below ? D.waves.map((w) => w.slice(0, D.few.men)) : D.waves;   // 弱いうちは、人数を減らす
        if (D.kraken && lv >= D.kraken.level && rnd() < D.kraken.chance) {
            const go = () => { this.shipRaid = { route, kind: 'kraken', wait: D.firstWait, cleared: false }; this.enterMap(KRAKEN_MAP, { message: 'クラーケンだ！' }); };
            if (D.kraken.event) this.playTravelEvent(D.kraken.event, go); else go();
            return;
        }
        this.showPirateShip(() => {
            this.shipRaid = { route, captain, waves: captain ? [...men, D.captain] : [...men], next: 0, wait: D.firstWait, cleared: false };
            this.enterMap(MAP, { message: '海賊船だ！' });
        });
    },

    // 海賊船が近づいてくる絵を見せてから、船の上へ（護衛の依頼〔js/game/shipEscort.js〕も使う）
    showPirateShip(go) {
        const ev = this.shipRaidDef().event;
        if (ev) this.playTravelEvent(ev, go); else go();
    },

    // 毎フレーム: 次の海賊を出す・渡し板へ誘導する・勝ったかを見る
    updateShipRaid(dt) {
        if (this.currentMapId !== MAP && this.currentMapId !== KRAKEN_MAP) { if (this.shipRaid) this.endShipRaid(); return; }
        const R = this.shipRaid ??= { route: this.shops?.ferry_e?.routes?.[0], waves: [], next: 0, wait: 0, cleared: true };   // 襲撃なしで、直接このマップを開いたとき（確認用）
        if (this.currentMapId === KRAKEN_MAP) {
            if (R.kind !== 'kraken') Object.assign(R, { kind: 'kraken', cleared: false });   // 確認用に直接開いたとき
            this.shipSpeech(['クラーケンだ！ 足を全部やっつけてくれ！', '甲板の真ん中なら、足が届きにくいぞ！']);
            this.updateEscort?.(dt);   // 護衛の依頼の商人（js/game/krakenEscort.js）
            return R.failed ? undefined : this.updateKraken(dt);
        }
        this.updateEscort?.(dt);   // 護衛の依頼の商人（js/game/shipEscort.js）
        this.guideBoarders(dt);
        if (R.cleared || R.failed || this.player.dying || this.monsters.some((m) => m.active)) return;
        R.wait -= dt;
        if (R.wait > 0) return;
        if (R.next < R.waves.length) { this.spawnBoarders(R.waves[R.next]); R.next++; R.wait = this.shipRaidDef().wait; } else this.winShipRaid();
    },

    spawnBoarders(types) {
        const D = this.shipRaidDef(), first = this.shipRaid.next === 0, boss = types.some((t) => this.enemyDefinitions?.[t]?.boss);
        const list = [];
        types.forEach((type, i) => {
            const [c, r] = D.spots[i % D.spots.length], m = this.placeEnemy(type, r, c, this.currentTileSize || 4);
            if (!m) return;
            m.state = 'chase'; m.lostTimer = 0; m.provokedTimer = 9999;   // はじめから、プレイヤーを追う
            m.fleeing = false;   // レアの個体（js/game/enemyVariant.js）も、船の上では逃げない（全員倒さないと、先へ進めないため）
            list.push(m);
        });
        this.assignRaiders?.(list);   // 護衛の依頼: 商人を狙う海賊
        this.addPopup(boss ? '海賊船長が出てきた！' : first ? '海賊船だ！ 海賊が渡ってくるぞ！' : '海賊が、また渡ってくるぞ！', '#f87171', undefined, undefined, undefined, 2500);
    },

    winShipRaid() {
        const D = this.shipRaidDef();
        this.clearShipRaid(D.chest[this.shipRaid.captain ? 1 : 0], D.chestSpot, '海賊を追い払った！ 海賊船に宝箱がある');
    },

    // 船頭のセリフを替える（1 回だけ）
    shipSpeech(lines) {
        for (const n of this.npcs ?? []) if (n.shopId === 'ship_deck' && !n.shipLines) { n.lines = lines; n.shipLines = true; n.currentLine = null; }
    },

    // 勝った: 宝箱を出して、港へ向かえるようにする
    clearShipRaid(rank, [c, r], text) {
        const D = this.shipRaidDef(), ts = this.currentTileSize || 4;
        this.shipRaid.cleared = true;
        this.spawnEnemyChest(rank, (c + 0.5) * ts, (r + 0.5) * ts, -1e6);   // 年齢を大きく戻して、消えないようにする
        for (const n of this.npcs ?? []) if (n.shopId === 'ship_deck') { n.lines = D.afterLines; n.currentLine = null; }
        this.sound.playLevelClear?.();
        this.addPopup(text, '#fde68a', undefined, undefined, undefined, 3500);
    },

    // 船を離れた: 記録を消す（船に残した物は、次の襲撃の船には残らない）
    endShipRaid() {
        this.clearEscort?.();
        this.shipRaid = this.grab = null;
        for (const id of [MAP, KRAKEN_MAP]) { delete this.dropStore?.[id]; delete this.chestStore?.[id]; }
    },

    // ---- 渡し板への誘導 ----
    // x の位置が、どこか: own=自分の船 / foe=海賊船 / gap=その間（渡し板）
    shipSide(x, inside = 0) { const ts = this.currentTileSize || 4, [a, b] = this.mapData.ship; return x < (a.cols[1] + 1) * ts - inside ? 'own' : x >= b.cols[0] * ts + inside ? 'foe' : 'gap'; },

    // 海賊とプレイヤーが、別の船にいる間は、近い渡し板を通って、プレイヤーの船へ歩かせる（まっすぐ追うと、手すりに引っかかるため）。攻撃の途中は、触らない
    guideBoarders(dt) {
        const ts = this.currentTileSize || 4, [a, b] = this.mapData.ship, smoke = this.player.buffs?.smoke?.t > 0;
        for (const m of this.monsters) {
            const vip = this.raidTarget?.(m), p = vip ?? this.player, ps = this.shipSide(p.x);   // vip: この海賊が狙う、護衛の依頼の商人
            if (smoke && !vip) continue;   // 煙玉: 見失う
            const ms = this.shipSide(m.x, INSIDE);
            if (m.active && m.state !== 'chase') { m.state = 'chase'; m.lostTimer = 0; }   // 見失わない
            if (!m.active || (m.bossAtk?.state ?? 'idle') !== 'idle') continue;
            if (vip && ms === ps) { if (!this.strikeVip(m, vip, dt)) this.walkBoarder(m, this.aroundMast(m, vip) ?? vip, dt); continue; }
            const side = ms === ps && !m.isBoss ? this.aroundMast(m, p) : null;   // 船長は、自分の攻撃の動きに任せる
            if (side) { this.walkBoarder(m, side, dt, Math.hypot(p.x - m.x, p.z - m.z) > NEAR ? undefined : m.speed); continue; }   // 帆柱の向こう: 回り込む
            if (ms === ps) { if (Math.hypot(p.x - m.x, p.z - m.z) > NEAR) this.walkBoarder(m, p, dt); continue; }
            const lanes = this.mapData.planks.map((r) => (r + 0.5) * ts), far = (z) => Math.abs(m.z - z) + Math.abs(p.z - z);
            const z = ms === 'gap' ? lanes.reduce((q, l) => (Math.abs(m.z - l) < Math.abs(m.z - q) ? l : q)) : lanes.reduce((q, l) => (far(l) < far(q) ? l : q));
            const onLane = Math.abs(m.z - z) < LANE;
            if (onLane && ps === 'gap') continue;   // 渡し板の上のプレイヤーへは、まっすぐ追う
            const edge = ms === 'own' ? (a.cols[1] + 0.5) * ts : (b.cols[0] + 0.5) * ts;
            const to = onLane ? { x: ps === 'own' ? (a.cols[1] + 0.5) * ts : (b.cols[0] + 0.5) * ts, z } : { x: edge, z };
            this.walkBoarder(m, to, dt);
        }
    },

    // 相手までの間に帆柱があれば、その横を通る点（なければ null）。左右は、はじめに決めて、通り過ぎるまで変えない（毎回選ぶと、柱の前で行き来して止まる）
    aroundMast(m, to) {
        const ts = this.currentTileSize || 4, dx = to.x - m.x, dz = to.z - m.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, wide = MAST_GAP + (m.radius ?? 0.5);
        for (const [c, r] of this.mapData.ship.flatMap((s) => s.mast)) {
            const x = (c + 0.5) * ts - m.x, z = (r + 0.5) * ts - m.z, along = x * ux + z * uz, off = x * uz - z * ux;   // along: 相手の向きに測った柱までの距離・off: 道筋から柱までの、横のずれ
            if (along <= 0 || along >= d || Math.abs(off) >= wide) continue;
            if (m.mastSide?.key !== `${c},${r}`) m.mastSide = { key: `${c},${r}`, side: off > 0 ? -1 : 1 };
            const s = m.mastSide.side * (wide + 0.4);
            return { x: m.x + x + uz * s, z: m.z + z - ux * s };
        }
        m.mastSide = null;
        return null;
    },

    // 渡し板を渡る間は、boardSpeed（ふつうの追う速さより速い）で走る
    walkBoarder(m, to, dt, speed = Math.max(m.speed, this.shipRaidDef().boardSpeed)) {
        const dx = to.x - m.x, dz = to.z - m.z, d = Math.hypot(dx, dz), step = Math.min(d, speed * (m.slowTimer > 0 ? m.slowScale : 1) * dt);
        m.state = 'chase'; m.lostTimer = 0;
        if (!(m.stunTimer > 0.06)) {   // 本当のスタンの間は、歩かない
            m.stunTimer = 0.05;        // 自分の判断では動かないようにする
            const ux = dx / (d || 1), uz = dz / (d || 1);
            const free = (x, z) => !m.checkWallCollision(m.x + x * step, m.z + z * step, this.colliders);
            const go = [[ux, uz], [Math.sign(ux), 0], [0, Math.sign(uz)], [0, 1], [0, -1], [uz, -ux]].find(([x, z]) => (x || z) && free(x, z));   // 樽・帆柱は、横へずれてよける
            if (go) { m.x += go[0] * step; m.z += go[1] * step; }
        }
    },

    // ---- 船頭との会話 ----
    shipDeckTitle() { return this.shipRaid?.cleared ? `助かった！ ${this.shipRaid.route?.name ?? '港'}へ向かうかい？` : this.shipRaid?.kind === 'kraken' ? 'まだクラーケンがいる！ 足を狙ってくれ！' : 'まだ海賊がいる！ 追い払ってくれ！'; },

    shipDeckChoices() {
        const R = this.shipRaid, close = { label: 'やめる', act: () => this.closeShopMenu() };
        if (!R?.cleared || !R.route) return [close];
        return [{ label: `${R.route.name}へ向かう`, act: () => { this.closeShopMenu(); this.sound.playShipBoard?.(); this.escortArrived?.(); this.enterMap(R.route.nextMap, R.route); } }, { ...close, label: 'まだ船に残る' }];
    },
};
