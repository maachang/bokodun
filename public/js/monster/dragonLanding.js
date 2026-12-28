// 飛ぶ竜のボスの、急降下と地上での戦い（近接の職でも戦えるように、ときどき地上へ降りる）。
//   air（飛びながらブレス。動きは flying_ranged のまま）→ wind（予備動作: 少し舞い上がり、止まって狙う）→ dive（狙った方向へ急降下）
//   → ground（地上を歩いて噛みつく。近接が届く。ブレスは吐かない）→ climb（飛び立つ）→ air
//   数値は profile.landing（enemyBehavior.js の deriveLanding。すべて仮）。
import { diveHeight } from '/js/enemyBehavior.js';

const LOW = 0.1;   // 降りたときの、足元からの高さ

// 竜を 1 コマ動かす。空中（air）で、いつもの飛ぶ動きに任せるときは false、ここで動かしたときは true を返す
export function updateDragonLanding(m, t) {
    const { colliders, dirX, dirZ, dist, dt, player } = t;
    const L = m.profile.landing;
    const st = m.landing ??= { state: 'air', timer: L.first, from: 0, dir: null, speed: 0 };
    st.timer -= dt;
    if (st.state === 'air') {
        if (st.timer > 0 || dist > L.range) return false;
        next(m, st, 'wind', L.windup);
    }
    m.shootTimer = Math.max(m.shootTimer, 0.6);   // 降りている間は、ブレスを吐かない（飛び立ってから吐く）
    const canMove = m.knockback.lengthSq() < 0.1;
    // プレイヤーの足元の高さ（この竜の床から見た）。プレイヤーが高い所にいれば、その高さまでしか降りない
    const low = Math.max(0, (player.floorY ?? m.floorY) - m.floorY) + LOW;
    const hover = m.profile.flightHeight + Math.sin(m.aiTimer * 3.5) * 0.4;   // flying_ranged の飛ぶ高さと同じ式
    const reach = m.radius + (player.radius ?? 0.4);

    if (st.state === 'wind') {
        m.baseY = st.from + L.rise * (1 - Math.max(0, st.timer) / L.windup);
        if (st.timer <= 0) {
            next(m, st, 'dive', L.dive);
            st.dir = { x: dirX, z: dirZ };   // 方向は、ここで決まる（途中で曲がらないので、横へよければ、よけられる）
            st.speed = Math.min(L.maxSpeed, Math.max(0, dist - reach * 0.8) / L.dive);
        }
    } else if (st.state === 'dive') {
        m.baseY = diveHeight(st.from, low, 1 - Math.max(0, st.timer) / L.dive);
        if (canMove) moveBy(m, st.dir.x * st.speed * dt, st.dir.z * st.speed * dt, colliders);
        if (st.timer <= 0) next(m, st, 'ground', L.stay);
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

function moveBy(m, vx, vz, colliders) {
    if (!m.checkWallCollision(m.x + vx, m.z, colliders)) m.x += vx;
    if (!m.checkWallCollision(m.x, m.z + vz, colliders)) m.z += vz;
}
