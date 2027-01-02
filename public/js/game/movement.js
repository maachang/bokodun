// 高低差・当たり判定・プレイヤーの移動・よじ登り・落下。GameEngine のメソッド（this は GameEngine。game.js が、クラスの定義のあとで、GameEngine.prototype へ組み込む）。
// 元は game.js の GameEngine のメソッド。移しただけで、動きは同じ（game.js が長すぎて、編集の誤りが増えるため分割した）
import * as THREE from '/js/three.module.js';
import { bridgeLayerLevel, groundStepOk } from '/js/enemyBehavior.js';
import { CLIMB_HOLD_SEC, CLIMB_RISE, CLIMB_SEC, effectPower } from '/js/game/constants.js';

// ボスの専用の攻撃の、触れても体当たりを受けない状態: 予備動作・突進中（突進は、自分で当てる）・受け流しの構え・攻撃のあとの隙
const BOSS_BUSY = new Set(['wind', 'dash', 'guard', 'rest']);

export const movementMethods = {
    // マス (行 r, 列 c) の高さの段（起伏のないマップは 0。マップの外は 0）
    //   マップの外のマスは、いちばん近い端のマスの高さ（端を越えるとき、段差にならない。連続した高さの世界で、端の高さが 3 段以上でも、越えられる）
    heightLevelAtTile(r, c) {
        const hm = this.heightMap;
        if (!hm) return 0;
        const rr = Math.min(Math.max(r, 0), hm.length - 1);
        return hm[rr][Math.min(Math.max(c, 0), hm[rr].length - 1)] ?? 0;
    },

    // マス (行 r, 列 c) の、地形（地面・崖の面）の高さの段。吊橋のマスは、橋の下の谷の底（bridgeUnder）の高さ
    terrainLevelAtTile(r, c) {
        return this.bridgeCells?.has(`${r},${c}`) ? this.bridgeUnder : this.heightLevelAtTile(r, c);
    },

    // ワールド座標 (x, z) の高さの段。
    //   ref: 動く者の、今の高さの段（省略可）。吊橋のマスは、層が 2 つ（橋の上＝heights の値・橋の下＝bridgeUnder）で、ref に近いほうの層を返す
    heightLevelAt(x, z, ref) {
        if (!this.heightMap) return 0;
        const ts = this.mapData?.tileSize || 4;
        const r = Math.floor(z / ts), c = Math.floor(x / ts);
        const h = this.heightLevelAtTile(r, c);
        if (this.bridgeCells?.has(`${r},${c}`)) return bridgeLayerLevel(h, this.bridgeUnder, ref);
        return h;
    },

    // 床の高さ（ワールドの y）から、高さの段（吊橋の層を選ぶ ref に使う）
    levelOfFloorY(floorY) {
        return (floorY ?? 0) / (this.heightStep || 1);
    },

    // プレイヤーが、壁（木・岩・海などの当たり判定）に重なっていたら、近くの空いている所（中心から外へ 0.5 ずつ広げて探す）へ動かす
    pushPlayerOutOfWalls() {
        if (!this.isInsideWall(this.player.x, this.player.z)) return;
        const ts = this.mapData?.tileSize || 4;
        const maxX = (this.mapData?.layout?.[0]?.length ?? 0) * ts, maxZ = (this.mapData?.layout?.length ?? 0) * ts;
        for (let d = 0.5; d <= 20; d += 0.5) {
            for (let k = 0; k < 16; k++) {
                const a = k * Math.PI / 8;
                const x = this.player.x + Math.cos(a) * d, z = this.player.z + Math.sin(a) * d;
                if (x < 0 || z < 0 || x > maxX || z > maxZ) continue;
                if (!this.isInsideWall(x, z)) { this.player.x = x; this.player.z = z; return; }
            }
        }
    },

    tryStartClimb(dirX, dirZ) {
        const now = performance.now();
        const h = this.climbHold;
        if (!h || now - h.last > 150 || h.dirX !== dirX || h.dirZ !== dirZ) this.climbHold = { since: now, last: now, dirX, dirZ };
        else h.last = now;
        if (now - this.climbHold.since < CLIMB_HOLD_SEC * 1000) return;
        if (this.player.staminaExhausted) return;   // スタミナ切れは、登れない
        const cur = this.player.heightLevel ?? this.heightLevelAt(this.player.x, this.player.z);
        const r = this.player.radius;
        // 崖の縁（2 段高くなる所）を探し、その先の、上に立つ位置を決める
        let d = 0, found = false;
        for (; d <= 3; d += 0.1) {
            if (this.heightLevelAt(this.player.x + dirX * (r + d), this.player.z + dirZ * (r + d), cur) - cur === CLIMB_RISE) { found = true; break; }
        }
        if (!found) return;
        const tx = this.player.x + dirX * (r + d + r + 0.5), tz = this.player.z + dirZ * (r + d + r + 0.5);
        if (this.heightLevelAt(tx, tz, cur) - cur !== CLIMB_RISE || this.isInsideWall(tx, tz)) return;   // 上に立てない（壁・木・段が、続く）ときは、登らない
        this.player.climb = { t: 0, sx: this.player.x, sz: this.player.z, tx, tz, fromLv: cur, toLv: cur + CLIMB_RISE, fromY: cur * this.heightStep, toY: (cur + CLIMB_RISE) * this.heightStep };
        this.climbHold = null;
        this.useStamina(this.staminaDef?.climbCost ?? 15);   // 登りの消費（仮）
    },

    updateClimb(dt) {
        const c = this.player.climb;
        c.t += dt;
        const T = c.t, rise = c.toY - c.fromY;
        // 高さの進み方（0〜1）: ①0〜0.35 秒: ジャンプして縁に手をかける（0 → 0.55）②0.35〜1.0 秒: 腕で引き上げる（0.55 → 0.75。ゆっくり）③1.0〜1.6 秒: 足をひっかけて、体を縁の上へ（0.75 → 1.0）④1.6〜2.0 秒: 縁の上に立つ（前へ進む）
        const ease = (x) => x * x * (3 - 2 * x);
        let p;
        if (T < 0.35) p = 0.55 * (1 - (1 - T / 0.35) ** 2);
        else if (T < 1.0) p = 0.55 + 0.2 * ease((T - 0.35) / 0.65);
        else if (T < 1.6) p = 0.75 + 0.25 * ease((T - 1.0) / 0.6);
        else p = 1;
        const sway = (T > 0.35 && T < 1.6) ? Math.sin(T * 14) * 0.03 : 0;   // 腕で引き上げる間の、わずかな揺れ
        this.player.floorY = c.fromY + rise * p + sway;
        if (T >= 1.6) {   // 縁の上に立つ位置へ、なめらかに進む
            const k = Math.min(1, (T - 1.6) / (CLIMB_SEC - 1.6));
            this.player.x = c.sx + (c.tx - c.sx) * ease(k);
            this.player.z = c.sz + (c.tz - c.sz) * ease(k);
        }
        if (T >= CLIMB_SEC) {
            this.player.x = c.tx; this.player.z = c.tz;
            this.player.heightLevel = c.toLv;
            this.player.floorY = c.toY;
            this.player.climb = null;
        }
    },

    isInsideWall(x, z) {
        const r = this.player.radius;
        for (const c of this.colliders) {
            if (c.disabled) continue;
            if (x >= c.minX - r && x <= c.maxX + r && z >= c.minZ - r && z <= c.maxZ + r) return true;
        }
        return false;
    },

    // すでに壁の中にいる（めり込んだ）場合に、最も近い壁の外側の縁へ出す。通常の移動は壁に入る位置を事前に止めるので、
    // めり込みは押し戻しなど想定外の原因で起きる。放っておくと、どの方向へも動けなくなる
    depenetrateFromWalls() {
        const r = this.player.radius;
        const EPS = 0.001; // 判定は境界を含む（<=）ので、縁のわずかに外へ出す
        for (let i = 0; i <= this.colliders.length; i++) {
            const c = this.colliders.find(c => !c.disabled &&
                this.player.x >= c.minX - r && this.player.x <= c.maxX + r &&
                this.player.z >= c.minZ - r && this.player.z <= c.maxZ + r);
            if (!c) return;
            const exits = [
                { d: this.player.x - (c.minX - r), x: c.minX - r - EPS },
                { d: (c.maxX + r) - this.player.x, x: c.maxX + r + EPS },
                { d: this.player.z - (c.minZ - r), z: c.minZ - r - EPS },
                { d: (c.maxZ + r) - this.player.z, z: c.maxZ + r + EPS }
            ];
            const best = exits.reduce((a, b) => (b.d < a.d ? b : a));
            if (best.x !== undefined) this.player.x = best.x;
            else this.player.z = best.z;
        }
    },

    // 村人が、その位置に立てないか（壁・家具などの当たり判定、水、プレイヤー、ほかの村人）
    // その位置にある、高さのある床の高さ（なければ 0）
    //   refLevel: 動く者の今の高さの段（吊橋の層を選ぶ。省略は橋の上）
    getFloorHeight(x, z, refLevel) {
        let h = this.heightMap ? this.heightLevelAt(x, z, refLevel) * this.heightStep : 0;
        for (const t of this.raisedFloors ?? []) {
            if (x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ) h = Math.max(h, t.height);
        }
        return h;
    },

    isNpcBlocked(self, x, z, radius) {
        // 起伏のあるマップ: 村人も、崖（上り 2 段以上・下り 3 段以上）へは、進まない
        if (this.heightMap && self && !groundStepOk((px, pz) => this.heightLevelAt(px, pz, this.levelOfFloorY(self.floorY)), self.x, self.z, x, z)) return true;
        for (const c of this.colliders) {
            if (c.disabled) continue;
            if (x >= c.minX - radius && x <= c.maxX + radius && z >= c.minZ - radius && z <= c.maxZ + radius) return true;
        }
        for (const t of this.terrainGrid) {
            if (t.depth > 0 && x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ) return true;
        }
        if (Math.hypot(x - this.player.x, z - this.player.z) < radius + this.player.radius + 0.3) return true;
        for (const n of this.npcs) {
            if (n !== self && Math.hypot(x - n.x, z - n.z) < radius + n.radius + 0.2) return true;
        }
        return false;
    },

    movePlayer(dx, dz) {
        // マップの読み込み中は、動かない。読み込み中も、ゲームの時間は進み、新しい地形の高さが先に入るため、古い位置のまま動くと、
        //   段差を落下と判定して、落下ダメージを受けていた（マップ間の移動）
        if (this.nav?.busy) return;
        if (this.player.climb) return;   // 崖をよじ登っている間は、歩けない
        this._climbBump = null;
        if ((this.player.debugLift || 0) > 0) {   // デバッグで浮いている間（Shift+U）: 通れない所（壁・崖・敵）を無視して、そのまま進む。高さの記録は、そのマスに合わせる（降りたとき、落下にしない）
            this.player.x += dx; this.player.z += dz;
            if (this.heightMap) this.player.heightLevel = this.heightLevelAt(this.player.x, this.player.z, this.player.heightLevel);
            return;
        }
        this.depenetrateFromWalls();
        const prevX = this.player.x;
        const prevZ = this.player.z;
        const nextX = this.player.x + dx;
        const nextZ = this.player.z + dz;
        const r = this.player.radius;

        // X collision
        let canMoveX = true;
        for (const c of this.colliders) {
            if (c.disabled) continue;
            if (nextX >= c.minX - r && nextX <= c.maxX + r &&
                this.player.z >= c.minZ - r && this.player.z <= c.maxZ + r) {
                canMoveX = false;
                break;
            }
        }
        // 起伏: 2 段以上高い所へは、歩いて上れない（崖）。1 段までの段差は上れる。
        //   降りるのは、1 段は普通に、2 段は飛び降りて（ダメージ）降りられる。3 段以上の高さからは、降りられない（崖の縁で止まる）
        const climbOk = (x, z, dirX, dirZ) => {
            if (!this.heightMap) return true;
            const cur = this.player.heightLevel ?? this.heightLevelAt(this.player.x, this.player.z);
            const diff = this.heightLevelAt(x + dirX * r, z + dirZ * r, cur) - cur;   // 吊橋のマスは、今の高さに近い層（橋の上・橋の下）へ進む
            if (diff === CLIMB_RISE && this.isFloating()) return true;   // 浮遊中: 2 段の崖も、登る動作なしで進める（accessory.js）
            if (diff === CLIMB_RISE) this._climbBump = { dirX, dirZ };   // ちょうど 2 段高い崖: 前へ押し続けると、よじ登れる
            return diff <= 1 && diff >= -2;
        };
        if (canMoveX && !climbOk(nextX, this.player.z, Math.sign(dx), 0)) canMoveX = false;
        if (canMoveX) this.player.x = nextX;

        // Z collision
        let canMoveZ = true;
        for (const c of this.colliders) {
            if (c.disabled) continue;
            if (this.player.x >= c.minX - r && this.player.x <= c.maxX + r &&
                nextZ >= c.minZ - r && nextZ <= c.maxZ + r) {
                canMoveZ = false;
                break;
            }
        }
        if (canMoveZ && !climbOk(this.player.x, nextZ, 0, Math.sign(dz))) canMoveZ = false;
        if (canMoveZ) this.player.z = nextZ;
        // 起伏: 2 段以上低い所へ降りたら、落下（高さに応じたダメージ）
        if (this.heightMap) {
            const prev = this.player.heightLevel ?? this.heightLevelAt(this.player.x, this.player.z);
            const lv = this.heightLevelAt(this.player.x, this.player.z, prev);
            if (prev - lv >= 2) this.applyHeightFall(prev - lv);
            this.player.heightLevel = lv;
        }

        if (this._climbBump && !this.player.climb) this.tryStartClimb(this._climbBump.dirX, this._climbBump.dirZ);
        else if (!this._climbBump) this.climbHold = null;

        // 生きている敵は障害物（突き抜けられない）。敵に近づく方向の移動だけ、敵の円の縁まで押し戻して横へ滑らせる。
        // 突進の攻撃判定（距離 player.radius + m.radius 未満）が成立するよう、縁は攻撃判定の距離より内側（80%）にする。
        // すでに重なっている敵から離れる方向の移動は妨げない。倒れている最中（active=false）の敵は障害物にしない
        for (const m of [...this.monsters, ...(this.npcs ?? [])]) {
            if (!m.active) continue;
            const minDist = (r + m.radius) * 0.8;
            const cx = this.player.x - m.x;
            const cz = this.player.z - m.z;
            const d = Math.hypot(cx, cz);
            if (d >= minDist) continue;
            const prevD = Math.hypot(prevX - m.x, prevZ - m.z);
            if (d >= prevD) continue;
            // 押し戻した位置が壁に重なる場合は、押し戻さず動く前の位置に留まる（壁にめり込んで動けなくなるのを防ぐ）
            const pushedX = d > 0.0001 ? m.x + cx / d * minDist : prevX;
            const pushedZ = d > 0.0001 ? m.z + cz / d * minDist : prevZ;
            if (this.isInsideWall(pushedX, pushedZ)) {
                this.player.x = prevX;
                this.player.z = prevZ;
            } else {
                this.player.x = pushedX;
                this.player.z = pushedZ;
            }
        }
    },

    // この敵への突進攻撃になるか: 前進キーを押していて、敵が正面にいる。スタミナ切れは、攻撃できない（歩行・防御は可）。dx, dz, dist: プレイヤーから敵への向きと距離
    isChargingAt(dx, dz, dist) {
        const p = this.player;
        const dotFront = (-Math.sin(p.angle) * dx - Math.cos(p.angle) * dz) / (dist || 0.001);
        return !!this.keys.forward && !p.isFalling && !p.staminaExhausted && dotFront > 0.6;
    },

    // 触れている敵との判定を、いま行うか。自分の攻撃と、敵の体当たりは、別々の間隔で数える（1 つを共有すると、背中の敵の体当たりが間隔を使い切り、正面の敵へ攻撃が出なくなる）
    bumpReady(dx, dz, dist) {
        return (this.isChargingAt(dx, dz, dist) ? this.player.attackCooldown : (this.player.contactCooldown ?? 0)) <= 0;
    },

    // 急降下で襲う飛ぶ敵（flying_dive）が、急降下していない（頭上の旋回・上昇中）。この間は、触れても体当たりのダメージを受けない（docs/enemy-behavior-spec.md 5.7）
    isHoveringDiver(m) {
        if (m.profile?.landing?.strike && (m.landing?.state === 'wind' || m.landing?.state === 'dive')) return true;   // 床の輪で予告する急降下（竜）は、当たりは輪だけ
        return m.aiType === 'flying_dive' && m.diveState !== 'dive';
    },

    // 触れている敵との間隔を進める（自分の攻撃の間隔は、js/game.js）
    tickBumpCooldowns(dt) {
        const p = this.player;
        if (p.contactCooldown > 0) p.contactCooldown -= dt;
        if (p.bossCounterCooldown > 0) p.bossCounterCooldown -= dt;
    },

    // ボスを殴ったときの反撃を、いま受けるか（受けるなら、間隔を始める）。1 回ごとに最低 1 ダメージなので、速い武器ほど積み重なるのを防ぐ
    takesCounter(monster) {
        if (!monster.isBoss) return true;
        if (this.player.bossCounterCooldown > 0) return false;
        this.player.bossCounterCooldown = this.rules.combat.bumpCounter.bossInterval;
        return true;
    },

    resolveYsBump(monster, dx, dz, dist) {
        // 装備中の近接武器（未装備なら素手）のクラスが、突進攻撃のダメージ・間隔・ノックバック・スタン・エフェクトを決める
        const weapon = this.getBumpWeapon?.() ?? this.getMeleeItem();   // 杖で殴る職業は、杖（js/game/jobGear.js）
        const kind = (weapon && this.weaponClasses[weapon.weaponClass]) || null, cls = kind?.bump ?? kind;
        // Vector to monster
        const nx = dx / (dist || 0.001);
        const nz = dz / (dist || 0.001);

        // 攻撃は、前進キーを押して敵へ突進したときだけ出る（立ち止まっていると攻撃せず、敵に先に打たれる）。
        //   「半ずらし」（正面を外して無傷でクリティカル）は、2026-11-23 に、なしにした。クリティカルは、ダイス（rules.js の resolveAttack）で決まる
        const isCharging = this.isChargingAt(dx, dz, dist);
        if (!isCharging && (monster.standBy > 0 || this.isHoveringDiver(monster) || BOSS_BUSY.has(monster.bossAtk?.state))) return;   // 予告を見て離れるときや、隙に攻めるときに、体当たりで削られないように。間隔（contactCooldown）も使わない
        this.player[isCharging ? 'attackCooldown' : 'contactCooldown'] = cls ? cls.cooldown : 0.22; // Quick hit intervals for "bokosuka"

        // 武器クラスの効果（ノックバック・スタン・斬撃エフェクト）を、突進が当たった敵に適用する
        const applyWeaponEffects = (isDead, crit) => {
            if (!cls) return;
            if (cls.stun > 0 && !isDead) monster.stun(cls.stun);
            this.slashEffects.spawn(cls.range, cls.arcDeg, cls.effect, effectPower(crit, isDead));
        };
        const knockScale = cls ? cls.knockback : 1.0;
        const heavySound = cls ? cls.sound === 'heavy' : false;

        if (isCharging) this.useStamina(this.staminaCost('attack', this.weaponWeight(weapon)));   // 攻撃 1 回の消費（当たっても外れても）

        if (isCharging) {
            // Normal charge: Mutual damage (player takes half, enemy takes standard)。反撃の割合は combat.json の bumpCounter（ボスは小さい）
            const atk = this.rollWeaponAttack(weapon);   // ミス・1 ゾロ・クリティカルは、式（rules.js）で決まる
            let pDmg = atk.damage;
            // ブラックダイヤモンド: 突進が当たった（ミス・ファンブルでない）とき、通常攻撃をもう一度判定して足す（クリティカルなし。ミス・1 ゾロはある）
            let bonus = 0;
            if (atk.kind === 'normal' || atk.kind === 'crit') for (const e of this.accEffectsOf('chargeBonusRoll')) for (let i = 0; i < e.rolls; i++) bonus += this.rollWeaponAttack(weapon, { noCrit: true }).damage;
            pDmg = this.breakBonus?.(weapon, monster, pDmg + bonus) ?? pDmg + bonus;   // 体勢を崩した敵への上乗せ（js/game/bossGear.js）
            pDmg = this.weaponDealt?.(monster, pDmg, weapon) ?? pDmg;   // 属性の付くアクセサリ・敵の弱点（js/game/elementAttack.js）。0 = ふつうの武器が効かない敵
            const useless = pDmg <= 0 && atk.damage > 0;
            pDmg = this.wildDealt?.(monster, pDmg) ?? pDmg;   // 格上の外の敵には、通りにくい（js/game/wildSpawn.js）
            if (monster.isDashing) monster.dashHit = true;   // 突進が当たった（よけられていない）
            const mDmg = Math.floor(this.monsterAttackValue(monster) * this.rules.combat.bumpCounter[monster.isBoss ? 'boss' : 'normal'] * (monster.isDashing ? 1.5 : 1) * (monster.hitScale ?? 1));
            const crit = atk.kind === 'crit';

            this.sound.playAttack(heavySound);
            let isDead = false;
            if (atk.kind !== 'miss' && !useless) {   // ミスは、ダメージもクリティカルもない（相手の反撃は受ける）
                const hp0 = monster.hp;
                isDead = monster.takeDamage(pDmg, { x: nx, z: nz, melee: true, pierce: this.weaponEffect?.(weapon, 'pierceGuard')?.rate }, knockScale);
                this.leechHp?.(monster, hp0, weapon); this.cursedHit?.(weapon, monster, hp0);   // 呪いの装備（js/game/curse.js・curseGear.js）
                if (!monster.lastParried) { this.meleeHitEffects?.(weapon); applyWeaponEffects(isDead, crit); }
                this.playerHitFeedback({ crit, killed: isDead, heavy: heavySound });
            }
            if (this.takesCounter(monster)) this.playerTakeDamage(mDmg, new THREE.Vector3(-nx, 0, -nz), 1.0, monster);
            const label = atk.kind === 'miss' ? 'ミス!' : atk.kind === 'fumble' ? `ファンブル -${pDmg}` : crit ? `クリティカル! -${pDmg}` : `ボコッ! -${pDmg}`;
            const label2 = `${label}${bonus > 0 ? `（追加 +${bonus}）` : ''}${atk.kind === 'miss' ? '' : monster.hitNote ?? ''}`;
            if (useless) this.weaponUselessNotice(monster);
            else if (atk.kind === 'miss' || !this.defenseFeedback?.(monster, pDmg, false)) this.addPopup(label2, atk.kind === 'miss' ? '#94a3b8' : crit ? '#fbbf24' : '#ffffff', monster.x, monster.z);
            this.notifyEnemyEngaged(monster);

            if (isDead) this.onEnemyDefeated(monster);   // 経験値・ドロップ・宝箱・倒す依頼の数え・制覇の印（js/game/quest.js）
        } else {
            // Enemy hits player (player is standing still, stopped, or backing away)
            if (monster.isDashing) monster.dashHit = true;   // 突進が当たった（よけられていない）
            const mDmg = Math.max(1, Math.floor(this.monsterAttackValue(monster) * (monster.isDashing ? 1.5 : 1) * (monster.hitScale ?? 1)));   // 突進中は、威力が 1.5 倍。猫系の連続攻撃は、1 回が小さい
            this.playerTakeDamage(mDmg, new THREE.Vector3(-nx, 0, -nz), monster.isDashing ? 2.0 : 1.0, monster);   // 突進は、大きく吹き飛ばす
            this.notifyEnemyEngaged(monster);
        }
    },

    // 高い所から落ちたときのダメージ（levels: 落ちた段の数。1 段の段差は、落下にしない）
    applyHeightFall(levels) {
        if (this.nav?.busy) return;   // マップ間の移動中は、ダメージなし
        if (this.isFloating()) return;   // 浮遊中は、落下しない
        const dmg = Math.round((levels - 1) * this.fallDamagePerLevel);
        if (dmg <= 0) return;
        this.player.hp = Math.max(0, this.player.hp - dmg);
        this.sound.playHurt();
        this.flashDamageScreen();
        this.particles.spawnBurst(this.player.x, this.player.floorY ?? 0, this.player.z, 0xb08d58, 16, 4.0);
        this.addPopup(`高所から落下！ -${dmg}`, '#ef4444');
        if (this.player.hp <= 0) this.playerDie('崖から落ちて力尽きた…');   // 墓の画面 → 最後にセーブしたギルドで復活（js/game/guild.js）
    },

    // 地上の敵が、(x, z) へ進めないか: 崖（上り 2 段以上・下り 3 段以上）、毒沼・溶岩などのダメージ床
    monsterTerrainBlocked(m, x, z) {
        const outer = this.outerBlocked?.(m, x, z);   // 端の外側（隣のマップの部分。js/game/foeCarry.js）
        if (outer) return true;
        if (outer === undefined && this.heightMap && !groundStepOk((px, pz) => this.heightLevelAt(px, pz, this.levelOfFloorY(m.floorY)), m.x, m.z, x, z)) return true;
        for (const t of this.terrainGrid) {
            if (t.damagePerSec > 0 && x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ) return true;
        }
        return false;
    },

    // プレイヤーが、高さ floorY の物と、同じ床にいるか（高台の宝箱を、崖の下から開けない）。段差 1 段までは、同じ床（隣のマスの階段の 1 段目から、など）。2 段以上は、別の床
    sameFloorAs(floorY) {
        return Math.abs((this.player.floorY ?? 0) - (floorY ?? 0)) <= (this.heightStep ?? 1) * 1.1;
    },
};
