// ボスごとの専用の攻撃（enemies.json の attacks）。1 つずつ、予備動作（wind）→ 攻撃 → 隙（rest）の順に出す。
//   kind: slam（狙った時点のプレイヤーの足元を叩く。赤い輪）/ stomp（自分のまわりを踏む。赤い輪が、自分に付いてくる）/ rock（岩を投げる。shape: 'axe' なら斧、'needle' なら針、'ice' なら氷、'orb' なら魔法弾。count 個を、spread 度ずつ開いて投げる。向きは、投げる瞬間に決まる）
//     line（正面の、細長い帯を打つ。向きは、予備動作の始めに決まる）/ charge（まっすぐ突進。向きは、走り出す lock 秒前に決まる。壁に当たると、大きな隙）
//     fan（正面の扇を、なぎ払う。向きは、予備動作の始めに決まる。背後は当たらない。breath: 'fire'（炎）・'ice'（冷気）を吐く。heads の口元〔絵の幅・高さに対する位置〕に、たまる。壁の向こうには届かない）/ summon（手下を呼ぶ。床の予告はない）
//       minions: 呼ぶ手下の種類の一覧（順に呼ぶ）。これがあるときは、呼んでも max を超えない間だけ使う / once: 戦いで 1 回だけ
//     combo（steps の攻撃を、続けて出す。予備動作は、1 つ目が windup 秒、2 つ目からは stepWindup 秒。1 つごとに狙い直す。隙は、全部終わってから）
//   seq: 0 から始まる順番。同じボスの seq の攻撃は、この順に使う（アークメイジの 炎 → 氷 → 雷） / element: 予備動作で、頭の上に、その属性の色の玉を出す
//     devour（魂喰い。生きている手下を全部吸い取って、1 体につき最大 HP の heal 倍を回復する。予備動作の間に手下がいなくなると失敗し、failRest 秒の隙〔受けるダメージ failVulnerable 倍〕。手下がいるときだけ使う）
//   more: { n, gap } は、slam の輪を、まわりに n 個増やす（中心から gap 離す） / pool: { t, dps } は、輪の跡に、沼が残る（js/game/bossPools.js） / homing・life・speed: 追ってくる弾の、曲がる速さ（ラジアン/秒）・消えるまでの秒
//     doom（死の宣告。js/game/bossDoom.js） / parry（受け流しの構え。js/monster/bossParry.js）/ shout: 呼ぶときに、攻撃の名前を叫ぶ（summon だけ）
//   eggs（summon だけ。アント女王の産卵）: 手下の代わりに、卵を count 個産む。踏むと割れ、割らないと、かえって手下になる（js/game/bossEggs.js） / fall: 'acid'（ボスの手元から飛んでくる蟻酸）
//   back: 真後ろの、この角度（度）の中にプレイヤーがいるときだけ使い、後ろへ向けて打つ。quick: 前の攻撃の直後でも、間を置かずに使える / boomerang: 投げた物が、この距離で折り返して、手元へ戻る。戻るまで、隙が続く
//   shadow: true（slam だけ。影渡り）: 輪の代わりに、プレイヤーの背後の床に黒い影を出し、ボスは姿を消して（攻撃も受けない）、影から現れて打つ
//   grab: true（charge だけ。吸血の牙）: 当たると、そこで止まる。外すと、missRest 秒の隙（missVulnerable 倍） / drain: 与えたダメージの、この割合を回復する
//   delay: 戦いの始めから、この秒数は使わない（ゴブリンキングの召喚）
//   hold: { t, tick, break }（slam だけ。巻きつき。js/game/krakenRaid.js） / miss: { sec, vulnerable, weapon（知らせに出す武器の名前）・note（知らせの文を丸ごと替える） }（line・fan だけ。オーガキング・ゴブリンキングの振り下ろし）: 当たらなければ、武器が床に刺さって、sec 秒の隙。combo の途中では、刺さらない / inner: stomp の輪の、内側の安全な半径（地割れ） / stepWindup は、配列なら、2 つ目からの秒を 1 つずつ書く
//   step: true は、combo の中だけで使う / fall: 'arrows' は、予備動作の終わりに、輪の中へ矢が降ってくる / rally: { t, rate } は、手下を t 秒、rate 倍に強める
//   敵の stagger: { sec, vulnerable }: 呼んだ手下が全滅すると、攻撃の合間に、sec 秒ひるむ（受けるダメージが増える）
//   repeat: { below, windup } 突進だけ。HP がこの割合より少ないと、壁に当たらなければ、windup 秒で向き直って、もう 1 回走る
//   front: 自分の正面の、この角度（度）の中にプレイヤーがいるときだけ使う（盾持ち用）
//   open・wallOpen: 隙の間（wallOpen は、壁に当たったとき）、盾持ちの正面の守りがなくなる / wallFlip: 壁に当たると、ひっくり返る
//   盾持ち（profile.guard）は、攻撃の間は、向きを変えない（js/monster/monsterSenses.js）
//   phase: 'air'・'ground'（飛ぶ竜だけ。なければ ground）: 飛んでいる間・地上にいる間だけ使う（js/monster/dragonLanding.js。急降下そのものは landing.strike） / fall: 'icicle'（つらら）・'fireball'（火球）も、輪の中へ降ってくる / pool.kind: 'fire'（燃える床）・'poison'（毒の霧）
//   needWard: { rest, vulnerable }（stomp だけ。ゴールデンドラゴンの裁きの光）: 結界（js/monster/ward.js）を張っている間だけ使う。予備動作の間に結界を破られると、失敗して、rest 秒の隙。使えるときに結界がなければ、先に張り直す。張れたら、ほかの攻撃より先に使う
//   group: seq の順番を、別に数える組の名前（空中と地上で、別々に順番を回す） / revived: true は、立ち上がったあとだけ使う（js/monster/bossRevive.js） / from: 投げる高さ（rock だけ。飛んでいる竜が、体の下から出す） / drain は、line（吸命の牙）でも使える
//     drink（薬を飲む。森の魔女）: 予備動作を終えると、最大 HP の heal 倍を回復する。その間に、最大 HP の break 倍のダメージを受けると、瓶が割れて失敗し、failRest 秒の隙（failVulnerable 倍）
//     repair: true（drink だけ。ダイヤモンドゴーレムの自己修復）: 瓶は出さない。open なら、予備動作の間も、正面の守りが開く。バリアを張っている間は使わない（殴って止められないため）
//     stopBy: 'fire'（drink だけ。キングヒドラの首の再生）: 予備動作の間に、この属性の魔法が当たると、量に関係なく失敗する / notes: { start, broken, done }: 知らせの文を替える
//   rays: { n, gap }（line だけ。五つ首の炎）: 同じ帯を、gap 度ずつ開いて n 本、扇の形に出す（帯と帯の間は、安全）
//   fall: 'hands'（床から出る骨の手）・'bottle_poison'・'bottle_fire'・'bottle_ice'（ボスの手元から飛んでくる薬の瓶）/ inflict は、一覧（配列）にもできる
//   pull（stomp だけ。デーモンロードの奈落の引力）: 予備動作の間、プレイヤーを、この速さ（毎秒）で引き寄せる。動かすのは、ゲーム側（bossPullHook）。miss を付けると、範囲の外へ逃げられたとき、大きな隙
//   leap: true（slam だけ。スライムエンペラーののしかかり）: 予備動作の終わりに、輪の中心へ跳んで、落ちる（js/monster/bossLeapSplit.js） / flat: 隙の間、体が潰れて広がる
//     split（分裂。1 回だけ）: pieces { type, count, scale } に分かれて、t 秒、姿を消す（攻撃も受けない）。全部倒すと failRest 秒の隙（failVulnerable 倍）。残すと、1 体につき最大 HP の heal 倍を回復して戻る（js/game/bossSplit.js）
//   below: HP がこの割合より少ないときだけ使う / first: 使えるようになったら、次の攻撃で、必ず 1 回使う
//   数値は enemies.json の attacks（docs/enemy-spec.md「ボスの専用の攻撃」。すべて仮）。当てる処理は、ゲーム側（js/game/bossAttack.js）が bossAttackHook に入れる
import * as THREE from '/js/three.module.js';
import { makeHeld, makeFalling, makeBottle, makeVortex } from '/js/projectileShapes.js';
import { startGuard, updateGuard } from '/js/monster/bossParry.js';
import { leapSpot, leapMove, startSplit, updateSplit } from '/js/monster/bossLeapSplit.js';

export const ATTACK_GAP = 1.5;          // 攻撃が終わってから、次の攻撃を始めるまでの、最低の間（秒）
const SHADOW_HIDE = 0.25, SHADOW_BEHIND = 1;   // 影渡り: 予備動作を始めてから、姿を消すまでの秒・影の中心の、背後への距離
const FOLLOW = new Set(['stomp', 'rock', 'charge', 'summon', 'fan', 'line', 'devour', 'doom', 'parry', 'drink', 'split']);   // 予告が、ボスに付いて動く攻撃（扇・帯は、向きは変えない。場所を固定すると、殴って押しただけで、背後に回った扱いになる）
export const BREATH_COLORS = { holy: { orb: [0xffffff, 0xfde047], puff: [0xfffbeb, 0xfde68a, 0xfacc15] }, fire: { orb: [0xfff1a8, 0xff7a1a], puff: [0xff4d00, 0xff8a1f, 0xffc14d] }, poison: { orb: [0xf0fdc4, 0x65a30d], puff: [0xa3e635, 0x65a30d, 0x4d7c0f] }, ice: { orb: [0xffffff, 0x67d4ff], puff: [0xe0f7ff, 0x8fdcff, 0x4fb3f0] }, thunder: { orb: [0xffffff, 0xfacc15], puff: [0xfffbd0, 0xfde047, 0xfacc15] }, dark: { orb: [0xe9d5ff, 0x7e22ce], puff: [0xc084fc, 0x9333ea, 0x581c87] } };   // 口元・頭の上にたまる玉（芯・まわり）と、粒の色
export const ENRAGE_COOL_SCALE = 0.7;   // 怒り（HP が半分未満）のときの、同じ攻撃を次に使うまでの時間の倍率。予備動作は短くしない

// ボスを 1 コマ動かす。攻撃の途中（歩かない）は true、何もしていない（ふつうに歩く）ときは false を返す
export function updateBossAttack(m, t) {
    const { dt, dist, dirX, dirZ, player, scene } = t;
    const st = m.bossAtk ??= { state: 'idle', timer: 0, gap: ATTACK_GAP, cools: Object.fromEntries(m.profile.attacks.filter((a) => a.delay).map((a) => [a.id, a.delay])), used: {}, atk: null, pos: null, dir: null };
    st.walls = t.colliders;
    if (st.state === 'idle') renewWard(m, st, dist);
    for (const k of Object.keys(st.cools)) st.cools[k] -= dt;
    watchMinions(m, st);
    if (st.state !== 'idle' && m.landing) m.landing.timer -= dt;   // 飛ぶ竜: 攻撃の間も、空中・地上にいる時間は進む
    if (st.state === 'idle') {
        st.gap -= dt;
        if (st.stagger) {   // 手下を失って、ひるむ
            const g = st.stagger;
            st.stagger = null; rest(m, st, g.sec, g.vulnerable);
            m.bossAttackHook?.(m, { id: 'stagger', kind: 'stagger', text: g.text }, { x: m.x, z: m.z }, { x: dirX, z: dirZ }, dist);
            return true;
        }
        if (m.state !== 'chase' || m.blinkState === 'wind' || m.wardState === 'warn') return false;   // 瞬間移動・結界の予兆の間は、始めない
        const next = choose(m, st, dist, Math.atan2(dirX, dirZ), st.gap > 0);
        if (!next) return false;
        st.dir = next.back ? { x: -Math.sin(m.facing), z: -Math.cos(m.facing) } : { x: dirX, z: dirZ };
        if (next.back) { /* 後ろへ打つので、体の向きは変えない */ } else if (next.kind === 'line' || next.kind === 'fan' || next.kind === 'parry') m.facing = Math.atan2(dirX, dirZ);   // 体の正面を、攻撃の向きにそろえる
        start(m, st, next, player, scene);
    }
    const a = st.atk;
    st.timer -= dt;
    if (st.state === 'wind') {
        pose(m, a, 1 - Math.max(0, st.timer) / st.windup);
        if (a.kind === 'charge' && st.timer > a.lock) { st.dir = { x: dirX, z: dirZ }; m.facing = Math.atan2(dirX, dirZ); }   // 突進は、走り出す少し前まで、狙い続ける
        if (a.shadow && st.windup - st.timer > SHADOW_HIDE) m.cloaked = m.untouchable = true;   // 影に沈む
        if (FOLLOW.has(a.kind)) st.pos = { x: m.x, z: m.z };
        if (a.leap) leapMove(m, st);
        if (a.pull) m.bossPullHook?.(m, a, dt);
        if (m.slamMesh && FOLLOW.has(a.kind)) {
            m.slamMesh.position.x = m.x; m.slamMesh.position.z = m.z;
            if (a.kind === 'charge') m.slamMesh.rotation.y = Math.atan2(st.dir.x, st.dir.z);
        }
        if (a.kind === 'devour' && !(m.minionCountHook?.(m) > 0)) {   // 手下がいなくなった: 失敗
            m.clearSlam();
            m.bossAttackHook?.(m, { ...a, phase: 'fail' }, st.pos, st.dir, dist);
            rest(m, st, a.failRest, a.failVulnerable);
        } else if (a.kind === 'drink' && (st.hp0 - m.hp >= m.maxHp * a.break || (a.stopBy && m.lastElement === a.stopBy))) {   // 殴られて、瓶が割れた: 失敗
            m.clearSlam();
            m.bossNoteHook?.(m, a.repair ? 'repairBroken' : 'drinkBroken');
            rest(m, st, a.failRest, a.failVulnerable, a.open);
        } else if (a.needWard && m.wardState !== 'up') {   // 結界を破られた: 失敗
            m.clearSlam();
            m.bossNoteHook?.(m, 'wardBroken');
            rest(m, st, a.needWard.rest, a.needWard.vulnerable);
        } else if (st.timer <= 0 && a.kind === 'parry') startGuard(st, a);
        else if (st.timer <= 0 && a.kind === 'split') startSplit(m, st, a);
        else if (st.timer <= 0) {
            m.clearSlam();
            if (a.shadow) { reveal(m); m.x = st.pos.x; m.z = st.pos.z; m.facing = Math.atan2(player.x - m.x, player.z - m.z); }
            if (a.kind === 'charge') { st.state = 'dash'; st.left = a.dash; st.hit = false; }
            else {
                const hit = m.bossAttackHook?.(m, a, st.pos, a.kind === 'rock' ? { x: dirX, z: dirZ } : st.dir, dist);
                if (nextStep(m, st, player, scene, dirX, dirZ)) { /* 続けて出す */ } else if (a.miss && hit === false) { m.bossNoteHook?.(m, 'stuck'); rest(m, st, a.miss.sec, a.miss.vulnerable); } else rest(m, st, a.rest, a.vulnerable, a.open);
            }
        }
    } else if (st.state === 'dash') {
        dash(m, st, a, t);
    } else if (st.state === 'split') {
        const end = updateSplit(m, st, a);
        if (end) rest(m, st, end.sec, end.vulnerable);
    } else if (st.state === 'guard') {
        pose(m, a, 0);
        const end = updateGuard(m, st, a, { x: dirX, z: dirZ }, dist);
        if (end) rest(m, st, end.sec, end.vulnerable);
    } else {
        if (m.thrown?.active) st.timer = Math.max(st.timer, a.rest);   // 投げた物が戻るまで、動けない
        m.baseY = m.standY ?? 0;
        m.sprite.scale.set(m.baseScaleX * (a?.flat ? 1.35 : 1.05), m.baseScaleY * (a?.flat ? 0.6 : 0.92), 1);   // 隙: うなだれる（flat は、潰れて広がる）
        if (m.flipped) m.spriteMat.rotation = Math.PI + Math.sin(m.aiTimer * 14) * 0.06;   // ひっくり返って、もがく
        if (st.timer <= 0) endBossAttack(m);
    }
    m.sprite.position.set(m.x + (m.shakeX || 0), m.baseY + m.floorY, m.z);
    return true;
}

// 呼んだ手下が、いなくなったかを見張る（profile.stagger がある敵だけ）
function watchMinions(m, st) {
    if (!m.profile.stagger) return;
    const n = m.minionCountHook?.(m) ?? 0;
    if (n > 0) st.hadMinions = true;
    else if (st.hadMinions) { st.hadMinions = false; st.stagger = m.profile.stagger; }
}

// 結界が要る攻撃（needWard）を使えるのに、結界がなければ、すぐに張り直しを始める（予兆の 1.5 秒は、いつもどおり）
function renewWard(m, st, dist) {
    if (m.wardState !== 'cool' || m.state !== 'chase') return;
    const a = m.profile.attacks.find((x) => x.needWard);
    if (a && !(st.cools[a.id] > 0) && m.hp < m.maxHp * a.below && (!m.profile.landing || phaseOf(m, dist) === (a.phase ?? 'ground'))) m.wardTimer = 0;
}

// 影から出て、姿を見せる
function reveal(m) { m.cloaked = m.untouchable = m.splitApart = false; }

// 影の中心: プレイヤーの背後。壁の中なら、壁の手前（プレイヤーに近いほう）へ寄せる
export function behindPlayer(m, player, colliders) {
    const a = player.angle ?? 0;
    for (const d of [SHADOW_BEHIND, SHADOW_BEHIND / 2]) {
        const x = player.x + Math.sin(a) * d, z = player.z + Math.cos(a) * d;
        if (!m.checkWallCollision(x, z, colliders ?? [])) return { x, z };
    }
    return { x: player.x, z: player.z };
}

// 攻撃をやめて、ふつうの状態に戻す（隙の終わり・マップの移動）
export function endBossAttack(m) {
    const st = m.bossAtk;
    if (!st || st.state === 'idle') return;
    if (st.atk?.shadow || st.state === 'split') reveal(m);
    st.state = 'idle'; st.gap = ATTACK_GAP; st.atk = null; st.combo = null;
    m.damageTakenScale = 1; m.baseY = m.standY ?? 0; m.guardDown = false;
    flipBoss(m, false);
    m.sprite.scale.set(m.baseScaleX, m.baseScaleY, 1);
}

// 絵を、上下逆にする・戻す（足元が基準の絵なので、回す中心も、上端に替える）
export function flipBoss(m, on) {
    if (!!m.flipped === on) return;
    m.flipped = on;
    m.sprite.center.set(0.5, on ? 1 : 0);
    m.spriteMat.rotation = on ? Math.PI : 0;
}

// 飛ぶ竜が、いま使える攻撃の種類（'air'・'ground'）。急降下・飛び立つ途中と、その直前は null
function phaseOf(m, dist) {
    const L = m.landing;
    if (!L) return 'air';
    if (L.timer <= 0 && (L.state !== 'air' || dist <= m.profile.landing.range)) return null;
    return L.state === 'air' || L.state === 'ground' ? L.state : null;
}

// 次に出す攻撃を選ぶ（出せるものがなければ null）
function choose(m, st, dist, toPlayer, waiting) {
    const phase = m.profile.landing ? phaseOf(m, dist) : undefined;
    const usable = m.profile.attacks.filter((a) => !a.step && (phase === undefined || (a.phase ?? 'ground') === phase) && !(waiting && !a.quick) && !(a.once && st.used[a.id]) && !(a.minions && (m.minionCountHook?.(m) ?? 0) + a.count > a.max) && !(a.kind === 'devour' && !(m.minionCountHook?.(m) > 0)) && !(st.cools[a.id] > 0) && !(a.needWard && m.wardState !== 'up') && !(a.repair && m.wardState === 'up') && !(a.revived && !m.revived) && (a.below == null || m.hp < m.maxHp * a.below) && (a.seq == null || a.seq === ((a.group ? st.seqs?.[a.group] : st.seq) ?? 0)));
    const must = usable.find((a) => a.needWard || (a.first && !st.used[a.id]));   // 後半に入った合図の攻撃は、距離に関係なく、先に出す
    if (must) return must;
    const ready = usable.filter((a) => dist >= (a.min ?? 0) && dist <= a.range && (a.front == null || Math.cos(toPlayer - m.facing) >= Math.cos(a.front * Math.PI / 360)) && (a.back == null || -Math.cos(toPlayer - m.facing) >= Math.cos(a.back * Math.PI / 360)));
    return ready[Math.floor(Math.random() * ready.length)] ?? null;
}

// 隙に入る。隙の間は、受けるダメージが増える（vulnerable）。open: 正面の守りもなくなる
function rest(m, st, sec, vulnerable = 1, open = false) {
    st.state = 'rest'; st.timer = sec;
    m.damageTakenScale = vulnerable; m.guardDown = !!open;
}

// 急降下（js/monster/dragonLanding.js）で地面に降りたあとの隙。外すと、大きな隙
export function restAfterDive(m, a, hit) {
    const st = m.bossAtk;
    st.atk = a; m.standY = m.baseY;
    if (!hit) m.bossNoteHook?.(m, 'stuck');
    if (hit) rest(m, st, a.rest); else rest(m, st, a.miss.sec, a.miss.vulnerable);
}

// 突進: 決めた向きへ、まっすぐ走る。当たるのは 1 回だけ。壁に当たると止まり、大きな隙ができる
function dash(m, st, a, { dt, player, colliders, scene }) {
    const step = Math.min(st.left, a.speed * dt), nx = m.x + st.dir.x * step, nz = m.z + st.dir.z * step;
    if (m.checkWallCollision(nx, m.z, colliders) || m.checkWallCollision(m.x, nz, colliders) || m.checkWallCollision(nx, nz, colliders)) {
        m.bossWallHook?.(m, a);
        rest(m, st, a.wallRest, a.wallVulnerable, a.wallOpen);
        if (a.wallFlip) flipBoss(m, true);
        return;
    }
    m.x = nx; m.z = nz; st.left -= step;
    m.baseY = Math.abs(Math.sin(m.aiTimer * 16)) * 0.15;
    m.sprite.scale.set(m.baseScaleX * 1.1, m.baseScaleY * 0.92, 1);
    const dx = player.x - m.x, dz = player.z - m.z, d = Math.hypot(dx, dz);
    if (!st.hit && d < a.radius) {
        st.hit = true; m.bossAttackHook?.(m, a, { x: m.x, z: m.z }, st.dir, d);
        if (a.grab) { rest(m, st, a.rest, a.vulnerable); return; }
    }
    if (st.left > 1e-6) return;
    if (st.again) { st.again = false; m.baseY = 0; windUp(m, st, a, a.repeat.windup, player, scene); }   // 向き直って、もう 1 回
    else if (a.grab) { m.bossNoteHook?.(m, 'miss'); rest(m, st, a.missRest, a.missVulnerable); }
    else rest(m, st, a.rest, a.vulnerable);
}

function start(m, st, a, player, scene) {
    st.atk = a; st.used[a.id] = true;
    m.standY = m.profile.landing ? m.baseY : 0;   // 飛ぶ竜は、いまの高さのまま攻撃する
    st.cools[a.id] = a.cool * (m.enraged ? ENRAGE_COOL_SCALE : 1);
    st.again = !!a.repeat && m.hp < m.maxHp * a.repeat.below;
    if (a.seq != null) {
        const n = (a.seq + 1) % m.profile.attacks.filter((x) => x.seq != null && x.group === a.group).length;
        if (a.group) (st.seqs ??= {})[a.group] = n; else st.seq = n;
    }
    if (a.kind === 'combo') {
        st.combo = { a, i: 0 };
        m.bossAttackHook?.(m, a, { x: m.x, z: m.z }, st.dir, 0);   // 名前を知らせる
        nextStep(m, st, player, scene, st.dir.x, st.dir.z);
    } else windUp(m, st, a, a.windup, player, scene);
}

// 続けて出す攻撃（combo）の、次の 1 つに入る。全部終わっていれば、大きな隙に入る。combo でなければ false
function nextStep(m, st, player, scene, dirX, dirZ) {
    const c = st.combo;
    if (!c) return false;
    const a = m.profile.attacks.find((x) => x.id === c.a.steps[c.i]);
    c.i++;
    if (!a) { st.combo = null; rest(m, st, c.a.rest, c.a.vulnerable); return true; }
    st.atk = a; st.dir = { x: dirX, z: dirZ }; m.facing = Math.atan2(dirX, dirZ);
    windUp(m, st, a, c.i === 1 ? c.a.windup : c.a.stepWindup[c.i - 2] ?? c.a.stepWindup, player, scene);
    return true;
}

// 光る玉（明るい芯と、まわり）
function glowOrbs(colors) {
    return [[0.2, colors[0], 1], [0.42, colors[1], 0.55]].map(([r, color, opacity]) => new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 })));
}

// 予備動作（sec 秒）に入り、予告を出す
function windUp(m, st, a, sec, player, scene) {
    st.state = 'wind'; st.timer = st.windup = sec;
    st.pos = a.shadow ? behindPlayer(m, player, st.walls) : a.leap ? leapSpot(m, player, st.walls) : a.kind === 'slam' ? { x: player.x, z: player.z } : { x: m.x, z: m.z };
    if (a.more) {   // まわりの輪（等間隔。向きは毎回変わる）
        const t0 = Math.random() * Math.PI * 2;
        st.pos.more = Array.from({ length: a.more.n }, (_, i) => { const t = t0 + i * Math.PI * 2 / a.more.n; return { x: player.x + Math.cos(t) * a.more.gap, z: player.z + Math.sin(t) * a.more.gap }; });
    }
    m.clearSlam();
    if (a.kind === 'devour') m.bossAttackHook?.(m, { ...a, phase: 'start' }, st.pos, st.dir, 0);
    if (a.shadow) m.bossNoteHook?.(m, 'shadow');
    if (a.kind === 'parry') m.bossNoteHook?.(m, 'parry');
    if (a.needWard) m.bossNoteHook?.(m, 'needWard');
    if (a.pull) m.bossNoteHook?.(m, 'pull');
    if (a.kind === 'drink') { st.hp0 = m.hp; m.lastElement = null; m.guardDown = !!a.open; m.bossNoteHook?.(m, a.repair ? 'repair' : 'drink'); }
    if (a.leap) st.from = { x: m.x, z: m.z };
    if (a.kind === 'split') m.bossNoteHook?.(m, 'split');
    if (!scene || a.kind === 'summon' || a.kind === 'split') return;
    if (a.element) {   // 次に来る属性を、頭の上の玉の色で知らせる
        const [core, glow] = glowOrbs(BREATH_COLORS[a.element].orb);
        core.add(glow); scene.add(core); m.orbMesh = core;
        placeOrb(m, 0);
    }
    if (a.kind === 'devour' || a.kind === 'doom' || a.repair) return;
    let mesh;
    if (a.kind === 'drink') {   // 頭の上に掲げた、薬の瓶
        mesh = makeBottle('drink', 0.55);
        mesh.position.set(m.x, m.floorY + m.baseScaleY + 0.45, m.z);
    } else if (a.kind === 'rock') {
        mesh = makeHeld(a);   // 頭の上に、岩・斧・針・氷を持ち上げる（輪が出ないので、これが予告になる）
        mesh.rotation.y = Math.atan2(st.dir.x, st.dir.z);
        mesh.position.set(m.x, m.floorY + (a.from ?? m.baseScaleY) + a.radius * (a.shape === 'knife' ? 2.7 : 0.6), m.z);   // ナイフは縦に長いので、頭に重ならない高さへ
    } else if (a.kind === 'line' || a.kind === 'charge' || a.kind === 'fan' || a.kind === 'parry') {
        const geo = a.kind === 'fan' || a.kind === 'parry' ? fanShape(a) : bandShape(a.width, a.kind === 'line' ? a.length : a.dash);
        mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: a.kind === 'parry' ? 0x38bdf8 : 0xef4444, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
        mesh.rotation.y = Math.atan2(st.dir.x, st.dir.z);
        mesh.renderOrder = -1;
        for (const t of rayAngles(a)) if (t) { const ray = new THREE.Mesh(bandShape(a.width, a.length), mesh.material); ray.rotation.y = t; ray.renderOrder = -1; ray.userData.ray = true; mesh.add(ray); }
        mesh.position.set(m.x, m.floorY + 0.08, m.z);
        for (const [x, y] of a.heads ?? []) {   // 口元にたまる炎・冷気（pose が、大きくする）
            for (const orb of glowOrbs(BREATH_COLORS[a.breath].orb)) {
                orb.position.set(x * m.baseScaleX, y * m.baseScaleY + (m.standY ?? 0), 0.7); orb.scale.setScalar(0.1);
                mesh.add(orb);
            }
        }
    } else {
        mesh = ringMesh(a, st.pos);
        mesh.position.set(st.pos.x, (a.kind === 'slam' ? (player.floorY ?? m.floorY) : m.floorY) + 0.08, st.pos.z);
    }
    scene.add(mesh); m.slamMesh = mesh;   // 倒れたとき・マップを移るときに、clearSlam が消す
}

// 床の赤い輪（slam・stomp・竜の急降下）。pos.more: まわりの輪の位置
export function ringMesh(a, pos) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(a.radius * 0.92, a.radius, 48), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
    // 内側の床も、薄く赤くする（殴れる距離まで近づくと、輪だけでは、足元の後ろや、ボスの奥に隠れて見えない）
    mesh.add(new THREE.Mesh(a.inner ? new THREE.RingGeometry(a.inner, a.radius * 0.92, 48) : new THREE.CircleGeometry(a.radius * 0.92, 48), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })));
    mesh.renderOrder = mesh.children[0].renderOrder = -1;   // ボスの絵より先に描く（あとに描くと、絵の透明な部分に、四角く隠される）
    if (a.inner) {   // 内側は安全: 塗らずに、境目の線だけを引く
        mesh.children[0].material.opacity = 0.45;
        const edge = new THREE.Mesh(new THREE.RingGeometry(a.inner, a.inner + 0.25, 48), mesh.material); edge.renderOrder = -1; mesh.add(edge);
    }
    if (a.pull) mesh.add(...makeVortex(a.radius));
    if (a.shadow) { mesh.material.color.set(0xdc2626); mesh.children[0].material.color.set(0x05000a); mesh.children[0].material.opacity = 0.85; }   // 黒い影。ふちだけ赤
    const fill = mesh.children[0], falling = (x, y) => { if (a.fall) for (const o of makeFalling(a.fall, a.radius)) { o.position.x += x; o.position.y += y; mesh.add(o); } };
    falling(0, 0);
    for (const o of pos.more ?? []) {   // まわりの輪（輪は寝かせてあるので、y が -z）
        for (const src of [mesh, fill]) {
            const c = new THREE.Mesh(src.geometry.clone(), src.material.clone());
            c.position.set(o.x - pos.x, -(o.z - pos.z), 0); c.renderOrder = -1; mesh.add(c);
        }
        falling(o.x - pos.x, -(o.z - pos.z));
    }
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
}

// 帯の、狙った向きからのずれ（ラジアン）。rays がなければ、まっすぐ 1 本だけ
export function rayAngles({ rays }) {
    return rays ? Array.from({ length: rays.n }, (_, i) => (i - (rays.n - 1) / 2) * rays.gap * Math.PI / 180) : [0];
}

// 予告の形（ボスの足元が原点で、+z へ向く。rotation.y で、狙った向きへ回す）。band: まっすぐな帯 / fan: 扇（arc は度）
function bandShape(width, len) {
    const geo = new THREE.PlaneGeometry(width, len);
    geo.rotateX(-Math.PI / 2); geo.translate(0, 0, len / 2);
    return geo;
}
function fanShape({ radius, arc }) {
    const r = arc * Math.PI / 180;
    const geo = new THREE.CircleGeometry(radius, 40, Math.PI * 1.5 - r / 2, r);
    geo.rotateX(-Math.PI / 2);
    return geo;
}

function placeOrb(m, k) {
    m.orbMesh.position.set(m.x, m.floorY + m.baseScaleY * 1.15 + 0.35, m.z);
    m.orbMesh.scale.setScalar(Math.max(0.2, k * (0.95 + 0.15 * Math.sin(m.aiTimer * 30))));
}

// 床から出る手（rise）・ボスの手元から飛んでくる瓶（toss）を動かす。輪は寝かせてあるので、z が上、y が -z
function moveProp(m, o) {
    const left = Math.max(0, m.bossAtk.timer), u = o.userData;
    if (u.rise) { o.position.z = -u.rise * Math.min(1, left / 0.35); o.visible = left < 0.35; return; }
    const k = Math.max(0, 1 - left / 0.65), c = m.slamMesh.position;   // k: 0（手元）〜 1（輪の中心）
    u.at ??= { x: o.position.x, y: o.position.y };
    o.position.set((m.x - c.x) * (1 - k) + u.at.x * k, (c.z - m.z) * (1 - k) + u.at.y * k, 1.8 * (1 - k) + 0.3 + Math.sin(k * Math.PI) * 2);
    o.rotation.x = k * 9; o.visible = left < 0.65;
}

// 引き寄せる渦のかけらを、外から中心へ、回しながら吸い込む（z が上）
function swirl(o, t) {
    const u = o.userData.swirl, k = (t * 0.8 + u.phase) % 1, r = u.radius * (1 - k * 0.85), a = u.angle + k * 3.5;
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.25 + u.high * (1 - k) + k * 1.2);
    o.rotation.set(t * 5 + u.phase * 6, t * 4, a); o.scale.setScalar(1.2 - 0.7 * k);
}

// 予備動作の姿勢。k: 0（始め）〜 1（攻撃の瞬間）
function pose(m, a, k) {
    // 体を、橙色に点滅させる（殴れる距離では、足元の予告が、視界の下に隠れるため）。被弾の色を優先する
    if (!(m.hitTimer > 0)) { const f = 0.5 + 0.5 * Math.sin(m.aiTimer * 18); if (a.kind === 'parry') m.spriteMat.color.setRGB(0.45 - 0.15 * f, 0.9 + 0.2 * f, 1.8 + 0.6 * f); else m.spriteMat.color.setRGB(1.3 + 0.7 * f, 1.0 + 0.1 * f, 0.55 - 0.25 * f); }   // 受け流しは、青
    if (m.slamMesh && a.kind !== 'rock' && a.kind !== 'drink') m.slamMesh.material.opacity = 0.35 + 0.35 * Math.abs(Math.sin(m.aiTimer * 14));
    if (m.orbMesh) placeOrb(m, k);
    if (a.fall) for (const o of m.slamMesh?.children ?? []) if (o.userData.rise || o.userData.toss) moveProp(m, o); else if (o.userData.fall != null) { o.position.z = o.userData.fall + Math.max(0, m.bossAtk.timer) * 9; o.visible = m.bossAtk.timer < 0.65; }   // 天井より下に入ってから見せる（輪は寝かせてあるので、z が上）
    if (a.pull) for (const o of m.slamMesh?.children ?? []) if (o.userData.swirl) swirl(o, m.aiTimer);
    if (a.heads) for (const orb of m.slamMesh?.children ?? []) if (!orb.userData.ray) orb.scale.setScalar(Math.max(0.1, k * (0.9 + 0.2 * Math.sin(m.aiTimer * 30))));
    m.baseY = m.standY ?? 0;
    if (a.kind === 'slam' || a.kind === 'line' || a.kind === 'fan') {   // 体を反らして、伸び上がる
        m.sprite.scale.set(m.baseScaleX * (1 - 0.08 * k), m.baseScaleY * (1 + 0.15 * k), 1);
    } else if (a.kind === 'stomp') {   // 沈み込んで、最後に小さく跳ぶ
        const hop = k > 0.8 ? Math.sin((k - 0.8) / 0.2 * Math.PI) : 0;
        m.sprite.scale.set(m.baseScaleX * (1 + 0.1 * k), m.baseScaleY * (1 - 0.18 * k * (1 - hop)), 1);
        m.baseY += hop * 0.7;
    } else {   // 岩・突進・口笛: 止まって、力をためて震える
        m.shakeX = Math.sin(m.aiTimer * 45) * (a.kind === 'split' ? 0.2 : 0.06) * k;
        m.sprite.scale.set(m.baseScaleX * (1 - 0.05 * k), m.baseScaleY * (1 + 0.05 * k), 1);
    }
}
