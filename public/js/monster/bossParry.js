// 受け流しの構え（海賊船長。enemies.json の attacks の kind: 'parry'）。合図（wind）→ 構え（guard）→ 斬り返し、または隙（rest）の順。
//   構えの a.hold 秒の間、正面（st.dir の側の半分）からの攻撃は、すべて防ぐ。近接で殴ると、すぐ斬り返す（a.mult 倍。a.reach より離れていれば届かない）。
//   魔法・矢は、弾くだけで、斬り返さない。背後からの攻撃は、ふつうに通る。何も殴られずに終わると、a.open 秒の隙（受けるダメージ a.vulnerable 倍）。
//   数値は仮（docs/enemy-spec.md「ボスの専用の攻撃」）

export function startGuard(st, a) { st.state = 'guard'; st.timer = a.hold; st.parried = false; }

// 構えの間の 1 コマ。続くなら null、終わるなら入る隙 { sec, vulnerable }
export function updateGuard(m, st, a, toPlayer, dist) {
    st.pos = { x: m.x, z: m.z };
    if (m.slamMesh) { m.slamMesh.position.x = m.x; m.slamMesh.position.z = m.z; }
    if (st.parried) {
        m.clearSlam();
        m.bossAttackHook?.(m, a, st.pos, toPlayer, dist);
        return { sec: a.rest, vulnerable: 1 };
    }
    if (st.timer > 0) return null;
    m.clearSlam();
    m.bossNoteHook?.(m, 'parryEnd');
    return { sec: a.open, vulnerable: a.vulnerable };
}

// 攻撃 k（{ x, z } は、押される向き。melee: 近接）を、構えで防ぐか。継続ダメージ（k なし）は、防がない
export function parryBlocks(m, k) {
    const st = m.bossAtk;
    if (st?.state !== 'guard' || !k || k.x * st.dir.x + k.z * st.dir.z >= 0) return false;
    if (k.melee) st.parried = true;
    return true;
}
