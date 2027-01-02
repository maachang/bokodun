// 盗みと守衛。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）
//   人の宝箱（combat.json の theft.owned のマップ）を、人に見られて開けると、守衛（enemies.json の royal_guard）が 1 人、入口から追ってくる。
//   外のマップ（w_〜）へ出るか、倒せば、逃げ切り。倒れると「捕まった」になり、罰金を払って、牢（ない国は建物の前）で目を覚ます。
//   追跡は、見えていれば、まっすぐ（敵のふつうの動き）。見えなければ、プレイヤーの歩いた跡（trail）をたどる。
//   仕様: docs/enemy-spec.md「守衛」（数値は仮）。国ごとの手配と称号は、js/game/wanted.js
import { TEST_RUN_SPEED_SCALE } from '/js/game/constants.js';
import { MIN_PER_DAY } from '/js/game/clock.js';

const TRAIL_STEP = 0.8, TRAIL_MAX = 900;   // 歩いた跡を残す間隔・数の上限
const JAIL_SCENE = { image: '/images/events/sd_729.png', seconds: 4 };   // 牢の絵（sdServer の ID 729）
const BLIND = /^prisoner/;                 // 見ても、知らせない人（囚人）

export const theftMethods = {
    theftDef() { return this.rules?.combat?.theft ?? null; },
    ownedChest(chest) { return !chest.enemyDrop && !chest.isMimic && !!this.theftDef()?.owned[this.currentMapId]; },

    // ---- 開ける前の確認 ----
    // 人の宝箱なら、確認の画面を出して true（「開ける」を選んだ箱は、もう聞かない）
    askTheft(chest) {
        if (chest.theftOk || !this.ownedChest(chest)) return false;
        this.openShopMenu('theft', { loot: chest });
        return true;
    },

    theftTitle() { return `人の物です。開けると、盗みになります。${this.theftWitness() ? '……人が見ています！' : '（いまは、だれも見ていません）'}`; },

    theftChoices(m) {
        return [
            { label: 'やめる', act: () => this.closeShopMenu() },
            { label: '開ける（盗む）', act: () => { const c = m.loot; this.closeShopMenu(); c.theftOk = true; this.tryOpenChest(c); } }
        ];
    },

    // 見ている人（theft.see 以内にいて、間に壁がない）。いなければ null
    theftWitness() {
        const p = this.player, see = this.theftDef()?.see ?? 0;
        return (this.npcs ?? []).find((n) => {
            const d = Math.hypot(n.x - p.x, n.z - p.z);
            return d <= see && n.sprite?.visible !== false && !BLIND.test(n.type) && this.clearLine(n.x, n.z, p.x, p.z);
        }) ?? null;
    },

    // 2 点の間に、壁・閉まった扉がないか（wide: 通る体の半径。0 は、視線。視線は、低い家具もさえぎる）
    clearLine(x0, z0, x1, z1, wide = 0) {
        const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4);
        for (let i = 1; i < n; i++) {
            const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
            for (const c of this.colliders ?? []) if (!c.disabled && !(wide && this.isDoorWall(c)) && x > c.minX - wide && x < c.maxX + wide && z > c.minZ - wide && z < c.maxZ + wide) return false;
        }
        return true;
    },
    isDoorWall(c) { return (this.doors ?? []).some((d) => d.collider === c); },   // 扉は、守衛が近づくと開く

    // 宝箱を開けた（interact.js の openChest から）
    theftOpened(chest) {
        if (this.guardChase || !this.ownedChest(chest)) return;
        const who = this.theftWitness();
        if (!who) { this.addPopup('だれにも見られなかった…', '#94a3b8'); return; }
        this.guardChase = { from: this.currentMapId, country: this.countryOf(), wait: this.theftDef().delay, guard: null };
        this.sound?.playHurt?.();
        this.addPopup('「盗みだ！ 守衛を呼べ！」', '#f87171', undefined, undefined, undefined, 1800);
    },

    // ---- 追跡 ----
    beingChased() { return !!this.guardChase; },

    updateTheft(dt) {
        const p = this.player, map = this.currentMapId;
        if (this.theftMap !== map) {   // マップに入った: 入口と、歩いた跡を、覚え直す
            this.theftMap = map; this.theftEntry = { x: p.x, z: p.z }; this.trail = [];
            const C = this.guardChase;
            if (C && this.countryOf(map) !== C.country) {   // 国の外へ出た: 逃げ切り。その国で、手配される
                this.guardChase = null; this.setWanted(C.country);
                this.addPopup(`守衛から逃げ切った！（${this.countryName(C.country)}で、手配された）`, '#4ade80', undefined, undefined, undefined, 3000);
            }
            else if (C) { C.guard = null; C.wait = this.theftDef().follow; }   // 街・建物の中: 少し遅れて、同じ入口から来る
            this.wantedEnter(map);
        }
        const C = this.guardChase;
        if (!C && !this.theftDef()?.owned[map]) return;
        const last = this.trail.at(-1) ?? this.theftEntry;
        if (Math.hypot(p.x - last.x, p.z - last.z) >= TRAIL_STEP) { this.trail.push({ x: p.x, z: p.z }); if (this.trail.length > TRAIL_MAX) { this.trail.shift(); if (C?.guard) C.guard.crumb = Math.max(0, C.guard.crumb - 1); } }
        if (!C || p.dying) return;
        if (!C.guard) { C.wait -= dt; if (C.wait <= 0) this.guardArrives(C); return; }
        if (!C.guard.active) { this.guardChase = null; this.guardBeaten(C); return; }
        this.guideGuard(C.guard, dt);
    },

    guardArrives(C) {
        const ts = this.currentTileSize || 4, e = this.theftEntry;
        const m = this.placeEnemy('royal_guard', Math.floor(e.z / ts), Math.floor(e.x / ts), ts, { plain: true });
        if (!m) { this.guardChase = null; return; }
        Object.assign(m, { x: e.x, z: e.z, homeX: e.x, homeZ: e.z, exp: 0, noChest: true, state: 'chase', crumb: 0, stuck: 0 });
        if (Math.hypot(this.player.x - e.x, this.player.z - e.z) < 8) m.standBy = m.stunTimer = this.theftDef().ready;   // 入口に立っていても、現れた瞬間に斬られないように、少し待つ
        C.guard = m;
        this.addPopup('守衛が来た！ 街の外へ逃げろ！', '#f87171', undefined, undefined, undefined, 3000);
    },

    // 守衛の速さ: プレイヤーのダッシュ（テスト用の倍率を除く）の speedRate 倍
    guardSpeed() { return this.player.runSpeed / TEST_RUN_SPEED_SCALE * this.theftDef().speedRate; },

    guideGuard(m, dt) {
        const p = this.player;
        if (m.standBy > 0) { m.standBy -= dt; return; }   // 現れたばかり（重なっていても、体当たりしない。movement.js の resolveYsBump）
        m.speed = m.baseSpeed = this.guardSpeed();
        if ((m.bossAtk?.state ?? 'idle') !== 'idle') return;   // 攻撃の途中
        if (Math.hypot(p.x - m.x, p.z - m.z) < 16 && this.clearLine(m.x, m.z, p.x, p.z, m.radius)) { m.crumb = this.trail.length; m.stuck = 0; return; }   // 見えている: 敵のふつうの動き
        // 見えない: 歩いた跡のうち、まっすぐ行ける、いちばん新しい所へ。なければ、次の跡へ
        if ((m.look = (m.look ?? 0) - dt) <= 0 || !m.goal) {
            m.look = 0.25;
            let i = this.trail.length - 1;
            const near = (t) => Math.hypot(t.x - m.x, t.z - m.z) < 24;
            while (i > m.crumb && !(near(this.trail[i]) && this.clearLine(m.x, m.z, this.trail[i].x, this.trail[i].z, m.radius))) i--;
            m.crumb = Math.min(Math.max(i, 0), Math.max(0, this.trail.length - 1));
            m.goal = this.trail[m.crumb] ?? p;
        }
        if (Math.hypot(m.goal.x - m.x, m.goal.z - m.z) < 0.4) { m.crumb = Math.min(m.crumb + 1, Math.max(0, this.trail.length - 1)); m.goal = this.trail[m.crumb] ?? p; }
        this.walkBoarder(m, m.goal, dt, m.speed);
        const left = Math.hypot(m.goal.x - m.x, m.goal.z - m.z);
        if (m.goal !== m.goal0 || left < m.best - 0.3) { m.goal0 = m.goal; m.best = left; m.stuck = 0; } else m.stuck += dt;   // 目的の跡へ、近づけているか（壁ぎわの行き来も、近づいていないと数える）
        if (m.stuck > 1.5) { m.stuck = 0; m.x = m.goal.x; m.z = m.goal.z; }   // 家具などに引っかかった: 跡の上へ戻す（プレイヤーが通った所なので、必ず通れる）
    },

    // 守衛が扉のそばにいるか（扉を開けておく。updateObjects.js）
    guardAtDoor(d) { const m = this.guardChase?.guard; return !!m?.active && !d.link?.nextMap && Math.hypot(m.x - d.x, m.z - d.z) < 3.4; },

    // ---- 捕まった ----
    theftFine() { const F = this.theftDef().fine, g = this.player.gold ?? 0; return { want: Math.max(F.min, Math.floor(g * F.rate)), pay: Math.min(g, Math.max(F.min, Math.floor(g * F.rate))) }; },

    // 追われている間に倒れたとき（guild.js の playerDie から）。true なら、死なずに捕まる
    caughtByGuard() {
        const C = this.guardChase, D = this.theftDef();
        if (!C || !D) return false;
        const p = this.player, at = this.caughtPlace(C), { want, pay } = this.theftFine(), short = pay < want;
        this.guardChase = null; this.clearWanted(C.country);   // 罰金で、罪は償われる
        p.gold = (p.gold ?? 0) - pay;
        if (short) { this.gameTime = this.gameMinutes() + D.days * MIN_PER_DAY; this.rollWeather?.(); }
        Object.assign(p, { hp: p.maxHp, mp: p.maxMp, stamina: p.maxStamina, staminaExhausted: false, status: {}, fallDepth: 0, fallVelocityY: 0, pitch: 0, isInvincible: true, invincibleTimer: 3 });
        if (this.shopMenu) this.closeShopMenu();
        const where = at.jail ? '牢の中' : '建物の前';
        const text = `守衛に捕まった。罰金 ${pay}G を取られ、${short ? `足りない分は、${D.days} 日、牢で過ごした。` : ''}${where}で目を覚ました。${at.jail ? '（罪は償った。出ていってよい）' : ''}`;
        const go = () => this.goAfterCaught(at, text);
        if ((at.jail || short) && this.playTravelEvent) this.playTravelEvent({ ...JAIL_SCENE, caption: '守衛に捕まった……' }, go);   // 牢に入るときは、牢の絵を見せる
        else go();
        return true;
    },

    async goAfterCaught(at, text) {
        const to = at.jail ?? at.out;
        this.nav.clear();
        if (at.jail) this.nav.stack.push({ mapId: at.out.map, spawn: at.out.spawn });   // 城を出たら、街の、城の門の前へ
        try { await this.loadMap(to.map, { keepStack: true, spawn: to.spawn }); } catch (e) { console.warn('牢へ移れません:', e?.message); }
        if (this.ui?.talk) setTimeout(() => this.ui.talk('守衛', text, [['はい']]), 300);   // 枠を出すと、更新が止まる。先に、新しい場所の画面に切り替える
        else this.addPopup(text, '#fbbf24');
    }
};
