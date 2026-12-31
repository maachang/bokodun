// 倒れたボスが、1 回だけ立ち上がる（enemies.json の revive。ドラゴンエンペラー・ノーライフキング 2 体。docs/enemy-spec.md）
//   revive: { hp: 戻る HP の割合, sec: 立ち上がるまでの秒（この間は、攻撃を受けず、何もしない）, text: 知らせの文, dark: true なら、紫に光る（なければ金色） }
//   attacks の revived: true は、立ち上がったあとだけ使う（monster/bossAttacks.js）
import { endBossAttack } from '/js/monster/bossAttacks.js';

const LIE = 0.35;   // sec のうち、倒れたままでいる割合

// HP が 0 になったとき（takeDamage）に呼ぶ。立ち上がるなら true
export function tryRevive(m) {
    const R = m.profile?.revive;
    if (!R || m.revived) return false;
    m.revived = true;
    m.hp = Math.round(m.maxHp * R.hp);
    m.reviveT = R.sec;
    m.reviveFrom = m.baseY;
    m.clearSlam();
    endBossAttack(m);
    m.untouchable = true;
    m.burnTimer = m.pendingBurn = m.slowTimer = m.stunTimer = 0;
    m.knockback.set(0, 0, 0);
    if (m.profile.landing) m.landing = { state: 'ground', timer: m.profile.landing.stay, from: 0 };   // 地上で立ち上がり、そのまま地上で戦う
    m.bossNoteHook?.(m, 'revive');
    return true;
}

// 立ち上がるまでの動き: 地面に落ちて横倒し → 金色に光りながら起き上がる
export function updateRevive(m, dt) {
    const sec = m.profile.revive.sec;
    m.reviveT -= dt;
    const k = Math.min(1, 1 - Math.max(0, m.reviveT) / sec), fall = Math.min(1, k / (LIE / 2)), rise = Math.max(0, (k - LIE) / (1 - LIE));
    m.baseY = m.reviveFrom * (1 - fall * fall);
    m.spriteMat.rotation = Math.PI / 2 * fall * fall * (1 - rise * rise);
    const f = rise * (0.5 + 0.5 * Math.sin(k * 60));
    m.spriteMat.opacity = 1; m.sprite.visible = true;
    if (m.profile.revive.dark) m.spriteMat.color.setRGB(1 + 0.8 * f, 1 + 0.1 * f, 1 + 1.3 * f); else m.spriteMat.color.setRGB(1 + 1.2 * f, 1 + 0.9 * f, 1 + 0.1 * f);
    m.sprite.scale.set(m.baseScaleX, m.baseScaleY, 1);
    m.sprite.position.set(m.x, m.baseY + m.floorY, m.z);
    if (m.reviveT > 0) return;
    m.reviveT = 0; m.baseY = 0; m.spriteMat.rotation = 0; m.untouchable = false;
    m.bossNoteHook?.(m, 'revived');
}
