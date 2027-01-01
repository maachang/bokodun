// スライムエンペラーの「のしかかり」（slam の leap）と「分裂」（kind: split）の動き。enemies.json の attacks（数値は仮。docs/enemy-spec.md）
//   分かれた体を出す・数える・合体させるのは、ゲーム側（js/game/bossSplit.js）

const LEAP_TIME = 0.5, LEAP_HIGH = 3.2, SHORT = 1.2;   // 跳んでいる秒数・高さ・プレイヤーの手前に落ちる距離（重ならないように）

// 落ちる場所: プレイヤーの少し手前。途中に壁があれば、その手前
export function leapSpot(m, player, colliders) {
    const dx = player.x - m.x, dz = player.z - m.z, d = Math.hypot(dx, dz), far = Math.max(0, d - SHORT);
    let at = { x: m.x, z: m.z };
    for (let s = 0.4; s < far + 0.4; s += 0.4) {
        const k = Math.min(s, far) / (d || 1), x = m.x + dx * k, z = m.z + dz * k;
        if (m.checkWallCollision(x, z, colliders ?? [])) break;
        at = { x, z };
    }
    return at;
}

// 予備動作の最後の LEAP_TIME 秒で、st.from から st.pos へ、弧を描いて跳ぶ
export function leapMove(m, st) {
    const k = Math.min(1, 1 - Math.max(0, st.timer) / LEAP_TIME);
    if (k <= 0) return;
    m.x = st.from.x + (st.pos.x - st.from.x) * k; m.z = st.from.z + (st.pos.z - st.from.z) * k;
    m.baseY = (m.standY ?? 0) + Math.sin(k * Math.PI) * LEAP_HIGH;
}

// 分裂を始める: 姿を消し、攻撃も受けない。かかっていた燃焼・鈍足・スタンは、消える
export function startSplit(m, st, a) {
    st.state = 'split'; st.timer = a.t;
    m.cloaked = m.untouchable = m.splitApart = true;
    m.burnTimer = m.pendingBurn = m.slowTimer = m.stunTimer = 0; m.knockback.set(0, 0, 0);
    m.shakeX = 0;
    m.bossAttackHook?.(m, { ...a, phase: 'start' }, st.pos, st.dir, 0);
}

// 分かれている間。全部倒された・時間が来たら、姿を現して、隙の長さを返す
export function updateSplit(m, st, a) {
    m.state = 'chase'; m.lostTimer = 0;   // 姿を消している間に、見失わない
    const left = m.splitCountHook?.(m) ?? 0;
    if (left > 0 && st.timer > 0) return null;
    m.cloaked = m.untouchable = m.splitApart = false;
    m.bossAttackHook?.(m, { ...a, phase: left ? 'merge' : 'fail' }, st.pos, st.dir, 0);
    return left ? { sec: a.rest, vulnerable: 1 } : { sec: a.failRest, vulnerable: a.failVulnerable };
}
