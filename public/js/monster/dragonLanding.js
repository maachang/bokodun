// 飛ぶ竜のボスの、急降下と地上での戦い（近接の職でも戦えるように、ときどき地上へ降りる）。
//   air（飛びながらブレス。動きは flying_ranged のまま）→ wind（予備動作: 少し舞い上がり、止まって狙う）→ dive（狙った方向へ急降下）
//   → ground（地上を歩いて噛みつく。近接が届く。ブレスは吐かない）→ climb（飛び立つ）→ air
//   landing.strike があれば、急降下は、床に赤い輪を出す攻撃になる: { name, radius, mult, knock, rest, miss: { sec, vulnerable, note }, again }
//     輪は、予備動作の始めの、プレイヤーの足元に出て、動かない。外すと、miss の隙。again: { below, windup, name, mult, ... } HP がこの割合より少ないと、続けてもう 1 回（2 回とも、again の値になる）
//     again.n: 続ける回数（既定 1。ドラゴンエンペラーは 2 = 三連） / late: { below, shadow: true, ... } HP がこの割合より少ないと、値がこれに替わる。shadow: 影の急降下（ダークドラゴン）: 姿を消し、プレイヤーの背後の床の影から現れて打つ
//   地上・空中での攻撃は、attacks の phase（monster/bossAttacks.js）。攻撃と隙の間も、timer は進む
//   数値は profile.landing（enemyBehavior.js の deriveLanding。すべて仮）。
import { diveHeight } from '/js/enemyBehavior.js';
import { ringMesh, restAfterDive, behindPlayer } from '/js/monster/bossAttacks.js';

const HIDE = 0.25;   // 影の急降下: 予備動作を始めてから、姿を消すまでの秒
const LOW = 0.1;   // 降りたときの、足元からの高さ

// 竜を 1 コマ動かす。空中（air）で、いつもの飛ぶ動きに任せるときは false、ここで動かしたときは true を返す
export function updateDragonLanding(m, t) {
    const { colliders, dirX, dirZ, dist, dt, player } = t;
    const L = m.profile.landing;
    const st = m.landing ??= { state: 'air', timer: L.first, from: 0, dir: null, speed: 0 };
    st.timer -= dt;
    if (st.state === 'air') {
        if (st.timer > 0 || dist > L.range) return false;
        const S = L.strike, late = (x) => x && m.hp < m.maxHp * x.below;
        st.again = late(S?.again) ? S.again.n ?? 1 : 0;   // 続けて、あと何回降りるか
        st.a = S && { id: 'dive', kind: 'slam', ...S, ...(st.again ? S.again : late(S.late) ? S.late : {}) };
        wind(m, st, t, st.again ? L.windup : st.a?.windup ?? L.windup, L.rise);
    }
    m.shootTimer = Math.max(m.shootTimer, 0.6);   // 降りている間は、ブレスを吐かない（飛び立ってから吐く）
    const canMove = m.knockback.lengthSq() < 0.1;
    // プレイヤーの足元の高さ（この竜の床から見た）。プレイヤーが高い所にいれば、その高さまでしか降りない
    const low = Math.max(0, (player.floorY ?? m.floorY) - m.floorY) + LOW;
    const hover = m.profile.flightHeight + Math.sin(m.aiTimer * 3.5) * 0.4;   // flying_ranged の飛ぶ高さと同じ式
    const reach = m.radius + (player.radius ?? 0.4);

    if (st.state === 'wind') {
        m.baseY = st.from + st.rise * (1 - Math.max(0, st.timer) / st.wind);
        if (m.slamMesh) m.slamMesh.material.opacity = 0.35 + 0.35 * Math.abs(Math.sin(m.aiTimer * 14));
        if (st.a?.shadow && st.wind - st.timer > HIDE) m.cloaked = m.untouchable = true;   // 影に沈む
        if (st.timer <= 0 && st.a?.shadow) emerge(m, st, t, low, reach);
        else if (st.timer <= 0) {
            next(m, st, 'dive', L.dive);
            if (st.at) aim(m, st, L.dive, reach * 0.8);
            else {
                st.dir = { x: dirX, z: dirZ };   // 方向は、ここで決まる（途中で曲がらないので、横へよければ、よけられる）
                st.speed = Math.min(L.maxSpeed, Math.max(0, dist - reach * 0.8) / L.dive);
            }
        }
    } else if (st.state === 'dive') {
        m.baseY = diveHeight(st.from, low, 1 - Math.max(0, st.timer) / L.dive);
        if (canMove) moveBy(m, st.dir.x * st.speed * dt, st.dir.z * st.speed * dt, colliders);
        if (st.timer <= 0) { if (st.at) strike(m, st, t); else next(m, st, 'ground', L.stay); }
    } else if (st.state === 'ground') {
        m.baseY = low;
        if (canMove && dist > reach * 0.8) moveBy(m, dirX * m.speed * dt, dirZ * m.speed * dt, colliders);
        if (st.timer <= 0) next(m, st, 'climb', L.climb);
    } else {
        m.baseY = diveHeight(st.from, hover, 1 - Math.max(0, st.timer) / L.climb);
        if (st.timer <= 0) next(m, st, 'air', L.every * (0.9 + Math.random() * 0.2));
    }
    return true;
}

function next(m, st, state, time) {
    st.state = state;
    st.timer = time;
    st.from = m.baseY;
}

// 予備動作に入る。strike があれば、狙う場所を決めて、床に輪を出す
function wind(m, st, { player, scene, colliders }, sec, rise) {
    next(m, st, 'wind', sec);
    st.wind = sec; st.rise = rise; st.at = null;
    if (!st.a) return;
    st.at = st.a.shadow ? behindPlayer(m, player, colliders) : { x: player.x, z: player.z };
    if (st.a.shadow) m.bossNoteHook?.(m, 'shadow');
    m.clearSlam();
    if (!scene) return;
    m.slamMesh = ringMesh(st.a, st.at);
    m.slamMesh.position.set(st.at.x, (player.floorY ?? m.floorY) + 0.08, st.at.z);
    scene.add(m.slamMesh);
}

// 輪の中心の、short だけ手前に、ちょうど着く向きと速さ（中心まで行くと、プレイヤーと重なる）
function aim(m, st, sec, short) {
    const dx = st.at.x - m.x, dz = st.at.z - m.z, d = Math.hypot(dx, dz) || 1;
    st.dir = { x: dx / d, z: dz / d }; st.speed = Math.max(0, d - short) / sec;
    m.facing = Math.atan2(dx, dz);
}

// 影から現れて、すぐに打つ。プレイヤーと重ならない所に立つ（影の奥から順に探す。どこも壁なら、元の場所に現れる）
function emerge(m, st, t, low, reach) {
    const { player, colliders } = t, back = player.angle ?? 0;
    m.cloaked = m.untouchable = false;
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
        const x = player.x + Math.sin(back + turn) * reach, z = player.z + Math.cos(back + turn) * reach;
        if (m.checkWallCollision(x, z, colliders)) continue;
        m.x = x; m.z = z;
        break;
    }
    m.facing = Math.atan2(player.x - m.x, player.z - m.z);
    m.baseY = low;
    strike(m, st, t);
}

// 地面に着いた: 輪の中にいれば当たる（壁に止められて、輪に届かなかったときは、当たらない）。続けてもう 1 回か、隙に入る
function strike(m, st, t) {
    const { player, dirX, dirZ } = t, a = st.a, L = m.profile.landing;
    const reached = a.shadow || Math.hypot(m.x - st.at.x, m.z - st.at.z) <= a.radius, d = Math.hypot(player.x - st.at.x, player.z - st.at.z);
    m.clearSlam();
    if (reached) m.bossAttackHook?.(m, a, st.at, { x: dirX, z: dirZ }, d);
    if (st.again) {
        st.again--;
        wind(m, st, t, a.windup, m.profile.flightHeight);
        return;
    }
    next(m, st, 'ground', L.stay);
    restAfterDive(m, a, reached && d <= a.radius);
}

function moveBy(m, vx, vz, colliders) {
    if (!m.checkWallCollision(m.x + vx, m.z, colliders)) m.x += vx;
    if (!m.checkWallCollision(m.x, m.z + vz, colliders)) m.z += vz;
}
