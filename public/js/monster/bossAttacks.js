// ボスごとの専用の攻撃（enemies.json の attacks）。1 つずつ、予備動作（wind）→ 攻撃 → 隙（rest）の順に出す。
//   kind: slam（狙った時点のプレイヤーの足元を叩く。赤い輪）/ stomp（自分のまわりを踏む。赤い輪が、自分に付いてくる）/ rock（岩を投げる。向きは、投げる瞬間に決まる）
//   数値は enemies.json の attacks（docs/enemy-spec.md「ボスの専用の攻撃」。すべて仮）。当てる処理は、ゲーム側（js/game/bossAttack.js）が bossAttackHook に入れる
import * as THREE from '/js/three.module.js';
import { makeRock } from '/js/projectileShapes.js';

export const ATTACK_GAP = 1.5;          // 攻撃が終わってから、次の攻撃を始めるまでの、最低の間（秒）
export const ENRAGE_COOL_SCALE = 0.7;   // 怒り（HP が半分未満）のときの、同じ攻撃を次に使うまでの時間の倍率。予備動作は短くしない

// ボスを 1 コマ動かす。攻撃の途中（歩かない）は true、何もしていない（ふつうに歩く）ときは false を返す
export function updateBossAttack(m, { dt, dist, dirX, dirZ, player, scene }) {
    const st = m.bossAtk ??= { state: 'idle', timer: 0, gap: ATTACK_GAP, cools: {}, atk: null, pos: null };
    for (const k of Object.keys(st.cools)) st.cools[k] -= dt;
    if (st.state === 'idle') {
        st.gap -= dt;
        if (m.state !== 'chase' || st.gap > 0) return false;
        const ready = m.profile.attacks.filter((a) => !(st.cools[a.id] > 0) && dist >= (a.min ?? 0) && dist <= a.range);
        if (!ready.length) return false;
        start(m, st, ready[Math.floor(Math.random() * ready.length)], player, scene);
    }
    const a = st.atk;
    st.timer -= dt;
    if (st.state === 'wind') {
        pose(m, a, 1 - Math.max(0, st.timer) / a.windup);
        if (a.kind !== 'slam') st.pos = { x: m.x, z: m.z };
        if (m.slamMesh && a.kind !== 'slam') { m.slamMesh.position.x = m.x; m.slamMesh.position.z = m.z; }
        if (st.timer <= 0) {
            m.bossAttackHook?.(m, a, st.pos, { x: dirX, z: dirZ }, dist);
            m.clearSlam();
            st.state = 'rest'; st.timer = a.rest;
            m.damageTakenScale = a.vulnerable ?? 1;   // 隙の間は、受けるダメージが増える（叩きつけ）
        }
    } else {
        m.baseY = 0;
        m.sprite.scale.set(m.baseScaleX * 1.05, m.baseScaleY * 0.92, 1);   // 隙: うなだれる
        if (st.timer <= 0) endBossAttack(m);
    }
    m.sprite.position.set(m.x + (m.shakeX || 0), m.baseY + m.floorY, m.z);
    return true;
}

// 攻撃をやめて、ふつうの状態に戻す（隙の終わり・マップの移動）
export function endBossAttack(m) {
    const st = m.bossAtk;
    if (!st || st.state === 'idle') return;
    st.state = 'idle'; st.gap = ATTACK_GAP; st.atk = null;
    m.damageTakenScale = 1; m.baseY = 0;
    m.sprite.scale.set(m.baseScaleX, m.baseScaleY, 1);
}

function start(m, st, a, player, scene) {
    st.state = 'wind'; st.timer = a.windup; st.atk = a;
    st.cools[a.id] = a.cool * (m.enraged ? ENRAGE_COOL_SCALE : 1);
    st.pos = a.kind === 'slam' ? { x: player.x, z: player.z } : { x: m.x, z: m.z };
    m.clearSlam();
    if (!scene) return;
    let mesh;
    if (a.kind === 'rock') {
        mesh = makeRock(a.radius);   // 頭の上に、岩を持ち上げる（輪が出ないので、これが予告になる）
        mesh.position.set(m.x, m.floorY + m.baseScaleY + a.radius * 0.6, m.z);
    } else {
        mesh = new THREE.Mesh(new THREE.RingGeometry(a.radius * 0.92, a.radius, 48), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
        // 内側の床も、薄く赤くする（殴れる距離まで近づくと、輪だけでは、足元の後ろや、ボスの奥に隠れて見えない）
        mesh.add(new THREE.Mesh(new THREE.CircleGeometry(a.radius * 0.92, 48), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })));
        mesh.renderOrder = mesh.children[0].renderOrder = -1;   // ボスの絵より先に描く（あとに描くと、絵の透明な部分に、四角く隠される）
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(st.pos.x, (a.kind === 'slam' ? (player.floorY ?? m.floorY) : m.floorY) + 0.08, st.pos.z);
    }
    scene.add(mesh); m.slamMesh = mesh;   // 倒れたとき・マップを移るときに、clearSlam が消す
}

// 予備動作の姿勢。k: 0（始め）〜 1（攻撃の瞬間）
function pose(m, a, k) {
    if (m.slamMesh && a.kind !== 'rock') m.slamMesh.material.opacity = 0.35 + 0.35 * Math.abs(Math.sin(m.aiTimer * 14));
    m.baseY = 0;
    if (a.kind === 'slam') {   // 体を反らして、伸び上がる
        m.sprite.scale.set(m.baseScaleX * (1 - 0.08 * k), m.baseScaleY * (1 + 0.15 * k), 1);
    } else if (a.kind === 'stomp') {   // 沈み込んで、最後に小さく跳ぶ
        const hop = k > 0.8 ? Math.sin((k - 0.8) / 0.2 * Math.PI) : 0;
        m.sprite.scale.set(m.baseScaleX * (1 + 0.1 * k), m.baseScaleY * (1 - 0.18 * k * (1 - hop)), 1);
        m.baseY = hop * 0.7;
    } else {   // 岩: 止まって、力をためて震える
        m.shakeX = Math.sin(m.aiTimer * 45) * 0.06 * k;
        m.sprite.scale.set(m.baseScaleX * (1 - 0.05 * k), m.baseScaleY * (1 + 0.05 * k), 1);
    }
}
