// 宝箱のセキュリティ装置（鍵・罠・毒針・爆発・警報）と、その解除。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   決まった方針: docs/chest-spec.md 2〜5 章・9 章（鍵は、手段がないと開かない。ほかの装置は、無理に開けられるが必ず作動する。選ぶ画面で操作する。ユーザー決定 2026-12-24）。
//   数値は、すべて草案・仮。難易度は、ミミックの見破り（mimic.js の MIMIC_RANKS の diff）と同じ値を使う。
//   選ぶ画面は、店のメニューの枠（js/game/interact.js）を使うが、時間は止まらない（shopMenu.live）。敵の攻撃を受けると、手が止まって閉じる（戦闘中に開けるのは難しい、の決定 2026-12-07）。
import * as THREE from '/js/three.module.js';
import { rollDice } from '/js/game/rules.js';
import { MIMIC_RANKS, scoutLevel } from '/js/game/mimic.js';

export const DEVICES = {
    lock:   { name: '鍵',   weight: 40 },
    trap:   { name: '罠',   weight: 25 },
    needle: { name: '毒針', weight: 15 },
    alarm:  { name: '警報', weight: 10 },
    bomb:   { name: '爆発', weight: 10 }   // 鉄以上の箱だけ（下の bomb が 0 の箱には付かない）
};
// 箱のランクごと。count: 装置が 0・1・2・3 個つく割合、trap・bomb: ダメージ、lose: 装置が作動したとき、中身がなくなる確率、magic: 魔法の成功率（%。知力 10 のとき）
export const CHEST_LOCKS = {
    wood:    { count: [70, 30, 0, 0],   trap: 8,  bomb: 0,  lose: 0.10, magic: 90 },
    copper:  { count: [50, 45, 5, 0],   trap: 12, bomb: 0,  lose: 0.15, magic: 80 },
    iron:    { count: [35, 50, 15, 0],  trap: 16, bomb: 30, lose: 0.20, magic: 70 },
    silver:  { count: [20, 50, 30, 0],  trap: 22, bomb: 42, lose: 0.25, magic: 58 },
    gold:    { count: [10, 45, 35, 10], trap: 30, bomb: 55, lose: 0.30, magic: 46 },
    black:   { count: [0, 35, 45, 20],  trap: 40, bomb: 75, lose: 0.35, magic: 34 },
    rainbow: { count: [0, 20, 45, 35],  trap: 50, bomb: 95, lose: 0.40, magic: 22 }
};
export const FUMBLE_LOSE = 0.3;                                 // 不幸（3d6 が全部 1）のとき、中身がなくなる確率に足す分
export const WORK_SEC = { key: 1, scout: 2, magic: 1.5 };       // 手を動かしている秒数（この間に敵の攻撃を受けると、中断する）
export const ALARM_RANGE = 40;                                  // 警報が届く距離
const VENOM_RANKS = ['gold', 'black', 'rainbow'];               // 毒針が猛毒になる箱
const HARD_LOCKS = ['silver', 'gold', 'black', 'rainbow'];      // 「難しい鍵開け」が要る箱
const SCOUT_NEED = { easy: 5, hard: 30, trap: 10 };             // スカウトのレベル（jobs.json の unlocks: 簡単な鍵開け 5・難しい鍵開け 30・罠の解除 10）

const rankOf = (chest) => (CHEST_LOCKS[chest.rank] ? chest.rank : 'wood');   // ランクのない宝箱（元からの箱）は、木と同じ
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function pickWeighted(entries, rnd) {
    let r = rnd() * entries.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of entries) { if (r < w) return k; r -= w; }
    return entries[entries.length - 1][0];
}

/** 箱につく装置（種類は重ならない）。[{ type }] */
export function rollDevices(rank, rnd = Math.random) {
    const t = CHEST_LOCKS[rank] ?? CHEST_LOCKS.wood, out = [];
    let pool = Object.entries(DEVICES).filter(([k]) => k !== 'bomb' || t.bomb > 0).map(([k, d]) => [k, d.weight]);
    for (let n = Number(pickWeighted(t.count.map((w, i) => [i, w]), rnd)); n > 0; n--) {
        const type = pickWeighted(pool, rnd);
        out.push({ type });
        pool = pool.filter(([k]) => k !== type);
    }
    return out;
}

/** 解除の判定（スカウト）: 挑戦値 + 3d6 が難易度以上で成功。全部 6 は奇跡（必ず成功）、全部 1 は不幸（必ず失敗） */
export function scoutTry(challenge, diff, rnd = Math.random) {
    const r = rollDice(3, 6, rnd);
    return { ok: r.total === 18 || (!r.fumble && challenge + r.total >= diff), miracle: r.total === 18, fumble: !!r.fumble };
}
/** スカウトの成功率（%。画面の表示用）。3d6 の 216 通りを数える */
export function scoutChance(challenge, diff) {
    let n = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) {
        const s = a + b + c;
        if (s === 18 || (s !== 3 && challenge + s >= diff)) n++;
    }
    return Math.round(n / 216 * 100);
}
/** 魔法の成功率（%）: 箱のランクごとの固定値 + 知力の補正（10 を超えた分だけ 1% ずつ） */
export const magicChance = (rank, intel) => clamp((CHEST_LOCKS[rank] ?? CHEST_LOCKS.wood).magic + (intel - 10), 5, 95);
export function magicTry(rank, intel, rnd = Math.random) {
    const r = rollDice(3, 6, rnd);
    return { ok: r.total === 18 || (!r.fumble && rnd() * 100 < magicChance(rank, intel)), miracle: r.total === 18, fumble: !!r.fumble };
}

export const chestLockMethods = {
    chestDevices(chest) { return (chest.devices ??= rollDevices(rankOf(chest))); },

    // E キー: 装置がなければ、そのまま開ける。あれば、選ぶ画面を出す。ミミックにも装置があるように見える（見た目で見分けられないように）。見破ったミミックは、すぐ戦う
    tryOpenChest(chest) {
        if (this.askTheft?.(chest)) return;   // 人の宝箱: 開ける前に、確かめる（js/game/theft.js）
        if ((chest.isMimic && chest.inspected) || !this.chestDevices(chest).length) { this.openChest(chest); return; }
        this.openShopMenu('chest', { live: true, chest });
    },

    // スカウト系が調べて、わかったときの表示
    chestInspectText(chest) {
        const L = this.chestDevices(chest);
        return L.length ? `調べた：${L.map((d) => DEVICES[d.type].name).join('・')}がある` : '調べた：ただの宝箱だ。安全だ';
    },

    // 調べるのに失敗した（罠の発動）: 鍵のほかの装置が 1 つ作動する。なければ false
    chestInspectFail(chest) {
        const d = this.chestDevices(chest).find((x) => x.type !== 'lock');
        if (!d) return false;
        this.addPopup('調べに失敗した！', '#ef4444');
        this.triggerDevice(chest, d);
        return true;
    },

    // 今、相手にする装置: 鍵が先、そのあと、ほかの装置を順に
    chestTargets(chest) {
        const L = this.chestDevices(chest);
        return { lock: L.find((d) => d.type === 'lock') ?? null, trap: L.find((d) => d.type !== 'lock') ?? null };
    },

    chestTitle(m) { return m.work ? `${m.work.label}…` : '宝箱に、仕掛けがある'; },
    chestInfo(m) {
        const { chest } = m, L = this.chestDevices(chest);
        const names = L.map((d) => (d.type === 'lock' || chest.inspected ? DEVICES[d.type].name : '何かの仕掛け'));   // 鍵は見れば分かる。ほかは、調べて分かったときだけ
        return `<div style="color:#94a3b8;flex:none">${names.join('・') || '仕掛けは、もうない'}</div>`;
    },

    // 選ぶ画面の項目（this.shopMenu.chest があるとき。interact.js の shopMenuChoices から）
    chestChoices(m) {
        const quit = { label: 'やめる', act: () => this.closeShopMenu() };
        if (m.work) return [quit];
        const { lock, trap } = this.chestTargets(m.chest), out = [];
        if (lock) {
            const n = this.itemCount('key');
            out.push({ icon: 'key', label: n > 0 ? `鍵を使う（所持 ${n}）` : '鍵を使う（持っていない）', act: () => { if (this.itemCount('key') > 0) this.chestWork(m, 'key', lock, '鍵を回している'); else m.note = '鍵を持っていません'; } });
            out.push(...this.scoutChoice(m, lock), ...this.magicChoice(m, lock, 'unlock'));
        }
        if (trap) out.push(...this.scoutChoice(m, trap), ...this.magicChoice(m, trap, 'trap'));
        out.push({ label: !lock && !trap ? '開ける' : lock ? '無理に開ける（鍵がかかっていて、開かない）' : '無理に開ける（仕掛けが作動する）', act: () => { if (lock) m.note = '鍵がかかっていて、開きません'; else this.forceChest(m.chest); } });
        return [...out, quit];
    },

    scoutChoice(m, d) {
        const lv = scoutLevel(this);
        if (lv <= 0) return [];
        const isLock = d.type === 'lock', need = !isLock ? SCOUT_NEED.trap : HARD_LOCKS.includes(rankOf(m.chest)) ? SCOUT_NEED.hard : SCOUT_NEED.easy;
        const what = isLock ? '鍵を開ける' : '仕掛けを外す';
        if (lv < need) return [{ label: `${what}（スカウト Lv${need} から）`, act: () => { m.note = `スカウトのレベルが足りません（Lv${need} から）`; } }];
        if (d.scoutFailed) return [{ label: `${what}（失敗した）`, act: () => { m.note = '同じ方法では、もう開けられません'; } }];
        return [{ label: `${what}　成功 ${scoutChance(this.scoutChallenge(), this.chestDiff(m.chest))}%`, act: () => this.chestWork(m, 'scout', d, isLock ? '鍵を開けている' : '仕掛けを外している') }];
    },
    scoutChallenge() { return scoutLevel(this) + (this.effAbilities?.().dex ?? 0); },
    chestDiff(chest) { return MIMIC_RANKS[rankOf(chest)].diff; },

    magicChoice(m, d, id) {
        const sp = this.items?.[id];
        if (!sp || !this.isSpellLearned(id)) return [];
        if (d.magicFailed) return [{ icon: id, label: `${sp.name}（失敗した）`, act: () => { m.note = '同じ方法では、もう開けられません'; } }];
        const mp = this.spellCost(sp);
        return [{ icon: id, label: `${sp.name}　MP ${mp}　成功 ${magicChance(rankOf(m.chest), this.effAbilities().intel)}%`, act: () => {
            if (this.player.status?.silence?.t > 0) m.note = '沈黙していて、魔法が使えません';
            else if (this.player.mp < mp) m.note = 'MP が足りません';
            else this.chestWork(m, 'magic', d, `${sp.name}を唱えている`, id);
        } }];
    },

    // 手を動かし始める（終わると chestWorkDone）。ミミックなら、手を出した時点で襲われる
    chestWork(m, how, device, label, spellId = null) {
        if (m.chest.isMimic) { this.closeShopMenu(); this.openChest(m.chest); return; }
        m.work = { how, device, label, spellId, t: WORK_SEC[how] };
        m.index = 0; m.note = '';
    },

    // 毎フレーム（js/game/updateObjects.js の updateChests から）
    updateChestMenu(dt) {
        const m = this.shopMenu;
        if (!m?.chest) return;
        if (m.chest.isOpen || !this.chests.includes(m.chest)) { this.closeShopMenu(); return; }   // 箱が消えた（敵が落とした箱の寿命など）
        if (!m.work) return;
        m.work.t -= dt;
        if (m.work.t <= 0) this.chestWorkDone(m);
    },

    // 敵の攻撃を受けた（js/game/combat.js の playerTakeDamage から）: 手が止まって、画面が閉じる
    interruptChestMenu() {
        if (!this.shopMenu?.chest) return;
        this.closeShopMenu();
        this.addPopup('攻撃されて、手が止まった！', '#fbbf24');
    },

    chestWorkDone(m, rnd = Math.random) {
        const { how, device, spellId } = m.work, { chest } = m;
        m.work = null; m.index = 0;
        if (how === 'key') { if (this.removeItem('key', 1)) this.clearDevice(m, device, '鍵が開いた'); this.renderShopMenu(); return; }
        let r;
        if (how === 'magic') {
            const sp = this.items[spellId], mp = this.spellCost(sp);
            if (this.player.mp < mp) { m.note = 'MP が足りません'; this.renderShopMenu(); return; }
            this.player.mp -= mp;
            this.spellEffects?.selfCast(sp.style, chest.x, chest.z, { color: sp.color, scale: sp.scale ?? 1, speed: sp.speed ?? 1 });
            this.sound.playSelfSpell?.(sp.sound);
            r = magicTry(rankOf(chest), this.effAbilities().intel, rnd);
        } else r = scoutTry(this.scoutChallenge(), this.chestDiff(chest), rnd);
        if (r.ok) this.clearDevice(m, device, `${r.miracle ? '奇跡！ ' : ''}${device.type === 'lock' ? '鍵が開いた' : '仕掛けを外した'}`);
        else {
            device[how === 'magic' ? 'magicFailed' : 'scoutFailed'] = true;
            m.note = r.fumble ? '不幸！ 大失敗だ' : '失敗した';
            this.triggerDevice(chest, device, r.fumble ? FUMBLE_LOSE : 0, rnd);
        }
        this.renderShopMenu();   // 閉じていれば、何もしない
    },

    clearDevice(m, device, note) {
        m.chest.devices = m.chest.devices.filter((d) => d !== device);
        this.sound.playDoorOpen?.();
        m.note = note;
        if (!m.chest.devices.length) { this.closeShopMenu(); this.addPopup(`${note}！`, '#4ade80'); this.openChest(m.chest); }   // 全部なくなれば、そのまま開く
    },

    // 無理に開ける（鍵がないときだけ）: 残っている装置が、すべて作動してから、開く
    forceChest(chest) {
        this.closeShopMenu();
        if (!chest.isMimic) {
            for (const d of [...this.chestDevices(chest)]) {
                this.triggerDevice(chest, d);
                if (chest.isOpen || this.player.hp <= 0 || this.player.dying) return;   // 中身がなくなった・倒れた
            }
        }
        this.openChest(chest);
    },

    // 装置が作動する。そのあと、ランクごとの確率で、中身がなくなる（箱は空になって開く）。鍵の作動は「固まる」（同じ方法では開けられない。鍵アイテムなら開く）
    triggerDevice(chest, device, extraLose = 0, rnd = Math.random) {
        const t = CHEST_LOCKS[rankOf(chest)], p = this.player;
        const hurt = (dmg) => { p.isInvincible = false; this.playerTakeDamage(dmg, new THREE.Vector3(0, 0, 0)); };   // 直前の被弾の無敵時間があっても、装置は当たる
        if (device.type !== 'lock') chest.devices = chest.devices.filter((d) => d !== device);
        switch (device.type) {
            case 'lock': this.addPopup('鍵が固まった！', '#fbbf24'); break;
            case 'trap': this.addPopup(`罠が作動！ -${t.trap}`, '#ef4444'); hurt(t.trap); break;
            case 'needle': {
                const venom = VENOM_RANKS.includes(rankOf(chest));
                this.addPopup('毒針が飛び出した！', '#a3e635');
                this.applyPlayerStatus(venom ? 'venom' : 'poison', venom ? { t: 12, dps: 6 } : { t: 6, dps: 3 });   // 敵の毒・猛毒と同じ値（enemyBehavior.js）
                break;
            }
            case 'bomb':
                this.particles.spawnBurst(chest.x, (chest.floorY ?? 0) + 0.8, chest.z, 0xf97316, 40, 7.0);
                this.sound.playBigExplosion?.();
                this.addPopup(`爆発した！ -${t.bomb}`, '#ef4444'); hurt(t.bomb);
                break;
            case 'alarm': this.addPopup(this.chestAlarm(chest) ? '警報が鳴った！ 敵が来る！' : '警報が鳴った！', '#ef4444'); break;
        }
        if (p.hp <= 0 || p.dying) return;
        if (rnd() < t.lose + extraLose) { chest.lost = true; if (this.shopMenu?.chest === chest) this.closeShopMenu(); this.openChest(chest); }
        else if (!chest.devices.length && this.shopMenu?.chest === chest) { this.closeShopMenu(); this.openChest(chest); }
    },

    // 警報: 近くの敵が、こちらに気づいて追ってくる。気づいた数を返す（固定砲台・ボスは除く）
    chestAlarm(chest, range = ALARM_RANGE) {
        this.sound.playMimicGrowl?.();   // 警報の専用の音は、まだない（仮）
        let n = 0;
        for (const e of this.monsters ?? []) {
            if (!e.active || e.isBoss || e.profile?.turret || Math.hypot(e.x - chest.x, e.z - chest.z) > range) continue;
            e.state = 'chase'; e.lostTimer = 0; e.provokedTimer = 8;   // 攻撃されたときと同じ（monsterStatus.js の takeDamage）
            n++;
        }
        return n;
    }
};
