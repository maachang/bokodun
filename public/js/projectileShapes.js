import * as THREE from '/js/three.module.js';

// 飛び道具（魔法）の、特別な形。projectile.js の buildMeshMagic から呼ぶ（関数が長くなりすぎないように分けた）。p は Projectile、v は呪文の visual、hex は色の文字列を数値にする関数

// 前方へ伸びるジグザグの雷: 先頭から後ろへ長い折れ線が、またたく
export function buildLightning(p, v, hex) {
    const N = 14, L = 4.5;
    const mk = (color, opacity) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 3), 3));
        const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending }));
        line.frustumCulled = false;
        p.mesh.add(line);
        return g;
    };
    const geos = [mk(hex(v.core, '#ffffff'), 1), mk(hex(v.aura, '#facc15'), 0.8), mk(hex(v.aura, '#facc15'), 0.8)];
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    p.mesh.add(head);
    const regen = () => geos.forEach((g, gi) => {
        const a = g.attributes.position.array, off = gi === 0 ? 0 : 0.1;
        for (let i = 0; i <= N; i++) {
            const k = i / N, j = (i === 0 ? 0 : 1) * (0.1 + k * 0.28);   // 先頭は軸の上。後ろほど、ふれる
            a[i * 3] = (Math.random() - 0.5) * 2 * j + (gi === 1 ? off : gi === 2 ? -off : 0);
            a[i * 3 + 1] = (Math.random() - 0.5) * 2 * j;
            a[i * 3 + 2] = -0.3 + k * L;   // -Z が前。先頭が前、後ろへ伸びる
        }
        g.attributes.position.needsUpdate = true;
    });
    regen();
    let acc = 0;
    p.flicker = (dt) => { acc += dt; if (acc > 0.035) { acc = 0; regen(); } };
    p.mesh.rotation.y = Math.atan2(-p.dirX, -p.dirZ);
    p.noSpin = true;
    p.color = hex(v.aura, '#facc15'); p.trailColor = hex(v.trail, '#fef08a');
    if (v.size) p.mesh.scale.setScalar(v.size);
}

// 風の刃の連なり「((((」: 進む向きにふくらんだ、平たい弧が、後ろへ重なる
export function buildArcs(p, v, hex) {
    // 斬撃波：先の尖った三日月形の刃が、斜めに傾いて飛んでいく（後ろに薄い残像）
    const R = 1.1, a = Math.PI * 0.42, R2 = 2.2;
    const ex = R * Math.cos(a), ey = R * Math.sin(a);
    const cx2 = ex - Math.sqrt(R2 * R2 - ey * ey);          // 内側の弧の中心（膨らみが浅い）
    const b = Math.asin(ey / R2);
    const sh = new THREE.Shape();
    for (let i = 0; i <= 16; i++) { const t = -a + (2 * a * i) / 16; i ? sh.lineTo(R * Math.cos(t), R * Math.sin(t)) : sh.moveTo(R * Math.cos(t), R * Math.sin(t)); }
    for (let i = 16; i >= 0; i--) { const t = -b + (2 * b * i) / 16; sh.lineTo(cx2 + R2 * Math.cos(t), R2 * Math.sin(t)); }
    for (let i = 0; i < 3; i++) {
        const geo = new THREE.ShapeGeometry(sh);
        geo.rotateY(Math.PI / 2);                            // 膨らみが進む向き（-Z）
        geo.rotateZ(Math.PI / 2);                            // 刃が左右に広がる（地面と平行な面）
        const mat = i === 0 ? new THREE.MeshBasicMaterial({ color: hex(v.core, '#ffffff'), side: THREE.DoubleSide })
            : new THREE.MeshBasicMaterial({ color: hex(v.aura, '#86efac'), transparent: true, opacity: 0.6 - i * 0.2, side: THREE.DoubleSide });
        const m = new THREE.Mesh(geo, mat);
        m.position.z = i * 0.5;
        m.scale.setScalar(1 - i * 0.12);
        p.mesh.add(m);
    }
    p.mesh.rotation.order = 'YXZ';
    p.mesh.rotation.y = Math.atan2(-p.dirX, -p.dirZ);
    p.mesh.rotation.z = 0.5;                                 // 斜めに傾ける
    p.noSpin = true;
    if (v.size) p.mesh.scale.setScalar(v.size);
}

// 岩（ボスの岩投げ。頭の上に持ち上げた岩と、飛んでいる岩で、同じ形を使う）
export function makeRock(radius) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), new THREE.MeshLambertMaterial({ color: 0x9a8262, flatShading: true }));
    rock.scale.set(1.1, 0.9, 1);
    return rock;
}

// 斧（山賊のボスの斧投げ）。柄は縦、刃は横（+X）。平たい面が、飛ぶ向き（±Z）を向くので、狙われた人から、斧の形が見える。立体で作る（1 枚の画像は、動くと、いつもこちらを向いて見えるため）
export function makeAxe(size) {
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a34, emissive: 0x2a180c, flatShading: true });
    const steel = () => new THREE.MeshLambertMaterial({ color: 0xd5dce6, emissive: 0x7c8794, flatShading: true, side: THREE.DoubleSide });
    const axe = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.08, size * 0.1, size * 2.4, 6), wood);
    const sh = new THREE.Shape();   // 刃の横顔（付け根が細く、先が弧に広がる）
    sh.moveTo(0, -0.22); sh.lineTo(0.55, -0.62); sh.quadraticCurveTo(0.95, 0, 0.55, 0.62); sh.lineTo(0, 0.22);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: false, curveSegments: 6 });
    geo.translate(0, 0, -0.07); geo.scale(size, size, size);
    const blade = new THREE.Mesh(geo, steel());
    blade.position.y = size * 0.85;
    const pick = new THREE.Mesh(new THREE.ConeGeometry(size * 0.16, size * 0.5, 5), steel());   // 刃の反対側の、とがり
    pick.rotation.z = Math.PI / 2; pick.position.set(-size * 0.3, size * 0.85, 0);
    axe.add(blade, pick);
    return axe;
}

// 毒針（キマイラの尾）: +z へとがった、太めの針。根元に、毒の色の節
export function makeNeedle(size) {
    const geo = new THREE.ConeGeometry(size * 0.42, size * 3.4, 6);
    geo.rotateX(Math.PI / 2);
    const needle = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xc4a5ff, emissive: 0x7441d6, flatShading: true }));
    const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.55, 0), new THREE.MeshLambertMaterial({ color: 0xa3e635, emissive: 0x4d7c0f, flatShading: true }));
    knot.position.z = -size * 1.5;
    needle.add(knot);
    return needle;
}

// 投げナイフ（山賊のリーダー）: 刃先が上（+Y）。斧と同じく、平たい面が、飛ぶ向き（±Z）を向いたまま回るので、狙われた人から、形が見える（刃先を前にすると、正面からは細い線にしか見えない）。見やすいように、当たりの大きさより長い
export function makeKnife(size) {
    const steel = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, emissive: 0x94a3b8, flatShading: true }), leather = new THREE.MeshLambertMaterial({ color: 0xa8622e, emissive: 0x4a2a14, flatShading: true });
    const geo = new THREE.ConeGeometry(size * 0.3, size * 2.8, 4);
    geo.scale(1, 1, 0.35);
    const knife = new THREE.Mesh(geo, steel);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(size * 0.95, size * 0.22, size * 0.3), steel), grip = new THREE.Mesh(new THREE.BoxGeometry(size * 0.28, size * 1.0, size * 0.28), leather);
    guard.position.y = -size * 1.45; grip.position.y = -size * 2.0;
    knife.add(guard, grip);
    return knife;
}

// 氷のつぶて（フェンリル）: +z へとがった、六角の氷の結晶。横に、小さな結晶が付く
export function makeIce(size) {
    const mat = new THREE.MeshLambertMaterial({ color: 0xc8f1ff, emissive: 0x2f8fd0, flatShading: true });
    const geo = new THREE.OctahedronGeometry(size * 0.6, 0);
    geo.scale(1, 1, 2.6);
    const ice = new THREE.Mesh(geo, mat);
    const chip = new THREE.Mesh(new THREE.OctahedronGeometry(size * 0.4, 0), mat);
    chip.position.set(size * 0.35, size * 0.3, -size * 0.6);
    ice.add(chip);
    return ice;
}

// 降ってくる矢（ゴブリンエンペラーの矢の雨）: 輪の中に散らす。下向き。輪は寝かせてあるので、z が上。userData.fall: 地面に刺さったときの高さ
export function makeFallingArrows(radius, count = 9) {
    const out = [], wood = 0x8b5a2b, iron = 0xe4e4e7;
    for (let i = 0; i < count; i++) {
        const t = i * 2.4, r = radius * 0.85 * Math.sqrt((i + 0.5) / count);   // ひまわりの種の並び（かたよらない）
        const shaft = new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5), tip = new THREE.ConeGeometry(0.09, 0.22, 5);
        shaft.rotateX(Math.PI / 2); tip.rotateX(-Math.PI / 2);
        for (const [geo, color, z] of [[shaft, wood, 0.6], [tip, iron, 0.1]]) {
            const o = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, emissive: 0x3a2a1a }));
            o.position.set(Math.cos(t) * r, Math.sin(t) * r, 8); o.userData.fall = z; o.visible = false;
            out.push(o);
        }
    }
    return out;
}

// いくつかの形を、1 つにまとめる（片付けは、1 段目の子だけを見るので、部品を分けない）
function joinGeos(geos) {
    const pos = [];
    for (const g of geos) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); g.dispose(); if (n !== g) n.dispose(); }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); out.computeVertexNormals();
    return out;
}

// 骨の手（ノーライフキングの「死者の手」）: 床（z = 0）から、上（+z）へ伸びる腕と、曲がった 5 本の指
export function makeHand(size) {
    const geos = [], bone = (x, y, z, len, r, tilt, turn = 0) => {   // (x, y, z) を根元に、tilt だけ倒した骨
        const g = new THREE.CylinderGeometry(r * 0.75, r, len, 5);
        g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2); g.rotateX(tilt); g.rotateY(turn); g.translate(x, y, z); geos.push(g);
    };
    bone(-0.1, 0, 0, 1.1, 0.08, 0); bone(0.1, 0, 0, 1.1, 0.08, 0);
    const palm = new THREE.BoxGeometry(0.6, 0.2, 0.5); palm.translate(0, 0, 1.3); geos.push(palm);
    for (let i = 0; i < 4; i++) { const x = -0.24 + i * 0.16, turn = (i - 1.5) * 0.16; bone(x, 0, 1.5, 0.45, 0.075, 0.25, turn); bone(x + turn * 0.4, -0.11, 1.92, 0.4, 0.06, 1.1, turn); }
    bone(0.3, 0, 1.2, 0.5, 0.08, 0.3, 0.9);
    const geo = joinGeos(geos); geo.scale(size, size, size);
    return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xe7e2cf, emissive: 0x4a4636, flatShading: true }));
}

// 薬の瓶（森の魔女）: 丸い胴・細い首・栓。中身の色で、種類が分かる。立てた向き（+Y が上）
const BOTTLE = { bottle_poison: [0x84cc16, 0x3f6212], bottle_fire: [0xff8a1f, 0xb83a08], bottle_ice: [0x8fdcff, 0x2f8fd0], drink: [0x4ade80, 0x15803d] };
export function makeBottle(kind, size) {
    const [color, emissive] = BOTTLE[kind];
    const body = new THREE.SphereGeometry(size * 0.62, 10, 8), neck = new THREE.CylinderGeometry(size * 0.18, size * 0.24, size * 0.6, 8);
    neck.translate(0, size * 0.75, 0);
    const bottle = new THREE.Mesh(joinGeos([body, neck]), new THREE.MeshLambertMaterial({ color, emissive }));
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.22, size * 0.18, size * 0.28, 8), new THREE.MeshLambertMaterial({ color: 0xa8713c, emissive: 0x3a2412 }));
    cork.position.y = size * 1.15;
    bottle.add(cork);
    return bottle;
}

// 卵（アント女王の産卵。js/game/bossEggs.js）: 足元が y = 0。big は、強い手下の卵（赤銅色）
export function makeEgg(size, big = false) {
    const geo = new THREE.SphereGeometry(size, 12, 10), glow = big ? 0x5a2a10 : 0x4a4630;
    geo.scale(1, 1.35, 1); geo.translate(0, size * 1.3, 0);
    const egg = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: big ? 0xd08a4e : 0xf5edd6, emissive: glow }));
    egg.userData.glow = glow;
    return egg;
}

// 引き寄せる渦（デーモンロードの「奈落の引力」）: 黒紫のかけら。動かすのは js/monster/bossAttacks.js の swirl
export function makeVortex(radius, count = 18) {
    return Array.from({ length: count }, (_, i) => {
        const geo = new THREE.OctahedronGeometry(0.28, 0); geo.scale(1, 2.6, 0.7);
        const o = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: i % 3 ? 0x7e22ce : 0xc084fc, emissive: i % 3 ? 0x3b0764 : 0x6b21a8, flatShading: true }));
        o.userData.swirl = { radius: radius * 1.5, angle: i * 2.4, phase: (i * 0.618) % 1, high: (i % 4) * 0.5 };
        return o;
    });
}

// 三叉の槍（アーチデビルの槍投げ）: +z へ向く。柄と、3 本の穂先
export function makeTrident(size) {
    const geos = [], put = (g, x, z) => { g.rotateX(Math.PI / 2); g.translate(x, 0, z); geos.push(g); };
    const cross = new THREE.BoxGeometry(size * 1.5, size * 0.2, size * 0.2); cross.translate(0, 0, size * 1.2); geos.push(cross);
    for (const x of [-0.68, 0, 0.68]) { put(new THREE.CylinderGeometry(size * 0.09, size * 0.09, size * 0.8, 6), x * size, size * 1.6); put(new THREE.ConeGeometry(size * 0.22, size * (x ? 0.7 : 1), 5), x * size, size * (x ? 2.3 : 2.45)); }
    const pole = new THREE.CylinderGeometry(size * 0.09, size * 0.09, size * 3.4, 6); pole.rotateX(Math.PI / 2); pole.translate(0, 0, -size * 0.5);
    const spear = new THREE.Mesh(joinGeos(geos), new THREE.MeshLambertMaterial({ color: 0xd5dce6, emissive: 0x6b1a10, flatShading: true }));
    spear.add(new THREE.Mesh(pole, new THREE.MeshLambertMaterial({ color: 0x57413a, emissive: 0x241510, flatShading: true })));
    return spear;
}

// 輪の中へ降ってくる物（enemies.json の attacks の fall）。矢・つらら（ホワイトドラゴン）・火球（レッドドラゴン）・光の柱（ゴールデンドラゴン）・結晶（ダイヤモンドゴーレム）
export function makeFalling(kind, radius) {
    if (kind === 'arrows') return makeFallingArrows(radius);
    if (kind === 'hands') return [0, 1, 2].map((i) => {   // 床から出る。真ん中は空ける（足元に出ると、画面をふさぐ）
        const h = makeHand(1), t = i * 2.1 + 0.5;
        h.position.set(Math.cos(t) * radius * 0.6, Math.sin(t) * radius * 0.6, -2.4); h.rotation.z = t; h.userData.rise = 2.4; h.visible = false;
        return h;
    });
    if (kind.startsWith('bottle')) { const b = makeBottle(kind, 0.5); b.userData.toss = true; b.visible = false; return [b]; }
    if (kind === 'acid') {   // 蟻酸（アント女王）: 手元から飛んでくる、黄緑のしずく
        const drop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), new THREE.MeshLambertMaterial({ color: 0xd9f99d, emissive: 0x4d7c0f }));
        drop.userData.toss = true; drop.visible = false;
        return [drop];
    }
    const out = [], add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, 8); o.userData.fall = z; o.visible = false; out.push(o); };
    if (kind === 'icicle') {
        for (let i = 0; i < 4; i++) {
            const t = i * 2.1, r = i ? radius * 0.6 : 0, h = i ? 1.7 : 2.6, geo = new THREE.ConeGeometry(h * 0.17, h, 6);
            geo.rotateX(-Math.PI / 2);   // 先が、下
            add(geo, new THREE.MeshLambertMaterial({ color: 0xc8f1ff, emissive: 0x2f8fd0, flatShading: true }), Math.cos(t) * r, Math.sin(t) * r, h / 2);
        }
    } else if (kind === 'crystal') {   // 結晶（ダイヤモンドゴーレム）: 両端のとがった、大きさの違う結晶
        for (let i = 0; i < 4; i++) {
            const t = i * 2.1 + 0.6, r = i ? radius * 0.6 : 0, h = i ? 0.8 : 1.3, geo = new THREE.OctahedronGeometry(h, 0);
            geo.scale(0.38, 0.38, 1); geo.rotateZ(i * 0.7);
            add(geo, new THREE.MeshLambertMaterial({ color: 0xf1f5f9, emissive: 0x5b7f9c, flatShading: true }), Math.cos(t) * r, Math.sin(t) * r, h);
        }
    } else if (kind === 'light') {
        for (let i = 0; i < 5; i++) for (const [r, color, opacity] of [[0.07, 0xffffff, 0.95], [0.16, 0xfde047, 0.4]]) {   // 細い柱を、輪に沿って 5 本。真ん中には落とさない（足元に落ちると、画面が真っ白になる）
            const t = i * Math.PI * 0.4, geo = new THREE.CylinderGeometry(radius * r, radius * r, 7, 10, 1, true);
            geo.rotateX(-Math.PI / 2);
            add(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), Math.cos(t) * radius * 0.75, Math.sin(t) * radius * 0.75, 3.5);
        }
    } else {
        add(new THREE.IcosahedronGeometry(0.55, 1), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }), 0, 0, 0.5);
        add(new THREE.IcosahedronGeometry(0.95, 1), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.6, depthWrite: false }), 0, 0, 0.5);
    }
    return out;
}

// 魔法弾（アークメイジ）: 紫に光る玉。明るい芯と、まわりの光
export function makeOrb(size) {
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.6, 1), new THREE.MeshBasicMaterial({ color: 0xf5e8ff }));
    orb.add(new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.5, depthWrite: false })));
    return orb;
}

// 粘液の弾（スライムエンペラー）: 青い、いびつなしずく。後ろに、小さなしずくが付く
export function makeSlimeBall(size) {
    const mat = new THREE.MeshLambertMaterial({ color: 0x3b9bff, emissive: 0x0f4fa8, transparent: true, opacity: 0.9 });
    const geo = new THREE.SphereGeometry(size, 10, 8);
    geo.scale(1.1, 0.9, 1.1);
    const ball = new THREE.Mesh(geo, mat);
    for (const [x, y, z, r] of [[0.3, 0.45, 0.45, 0.3], [-0.55, -0.2, -0.9, 0.5], [0.45, 0.25, -1.1, 0.35]]) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(size * r, 8, 6), z > 0 ? new THREE.MeshBasicMaterial({ color: 0xe0f2ff }) : mat);
        drop.position.set(x * size, y * size, z * size); ball.add(drop);
    }
    return ball;
}

// 闇弾（リッチ）: 黒紫の大きな玉。暗い芯を、紫の光と、とげが包む
export function makeDark(size) {
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.7, 1), new THREE.MeshBasicMaterial({ color: 0x1b0730 }));
    ball.add(new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), new THREE.MeshBasicMaterial({ color: 0x9333ea, transparent: true, opacity: 0.45, depthWrite: false })));
    ball.add(new THREE.Mesh(new THREE.OctahedronGeometry(size * 1.15, 0), new THREE.MeshBasicMaterial({ color: 0xc084fc, wireframe: true })));
    return ball;
}

// 血の刃（ヴァンパイアロード）: +z へ進む、赤い三日月の刃。立てて飛ばす
export function makeBloodBlade(size) {
    const geo = new THREE.TorusGeometry(size * 1.5, size * 0.28, 4, 14, Math.PI * 0.9);
    geo.rotateZ(-Math.PI * 0.45); geo.rotateY(-Math.PI / 2); geo.scale(0.5, 1, 1);
    const blade = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xdc2626, emissive: 0x8b0a14, flatShading: true }));
    blade.add(new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.4, 0), new THREE.MeshBasicMaterial({ color: 0xfca5a5 })));
    return blade;
}

// 燃える兜（デュラハンの首投げ）: 黒い鉄の兜。目のすき間が青く光り、上と後ろに、青い炎が立つ
export function makeHelm(size) {
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(size * 0.55, size * 0.65, size * 1.2, 8), new THREE.MeshLambertMaterial({ color: 0x3f4653, emissive: 0x14181f }));
    const add = (geo, color, x, y, z, opacity = 1) => { const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity === 1 })); o.position.set(x, y, z); helm.add(o); };
    add(new THREE.BoxGeometry(size * 1.36, size * 0.16, size * 1.36), 0x38bdf8, 0, size * 0.12, 0);
    for (const [x, z, h] of [[0, 0, 1.3], [0.32, 0.1, 0.9], [-0.3, -0.12, 1.0], [0.05, -0.34, 0.8], [-0.05, 0.34, 0.8]]) add(new THREE.ConeGeometry(size * 0.3, size * h, 6), 0x2563eb, x * size, size * (0.6 + h / 2), z * size, 0.75);
    add(new THREE.ConeGeometry(size * 0.2, size * 0.9, 6), 0xbae6fd, 0, size * 1.0, 0);
    return helm;
}

// ボスが投げる物（enemies.json の attacks の shape。なければ岩）
const THROWN = { axe: makeAxe, needle: makeNeedle, ice: makeIce, orb: makeOrb, dark: makeDark, helm: makeHelm, blood: makeBloodBlade, knife: makeKnife, trident: makeTrident, slime: makeSlimeBall };
export const makeThrown = (shape, radius) => (THROWN[shape] ?? makeRock)(radius);

// 投げる前に、頭の上に掲げる物。count 個を横に並べる。針は、先を斜め上へ向ける（まっすぐ向けると、正面からは点に見える）
export function makeHeld({ shape, radius, count = 1 }) {
    const held = makeThrown(shape, radius);
    if (shape === 'needle' || shape === 'ice' || shape === 'trident') { held.rotation.order = 'YXZ'; held.rotation.x = -1.1; }
    for (let i = 1; i < count; i++) {
        const one = makeThrown(shape, radius), side = (i % 2 ? 1 : -1) * Math.ceil(i / 2);
        one.position.x = side * radius * 2.2; one.rotation.y = side * 0.35;
        for (const c of [...one.children]) { c.position.applyEuler(one.rotation).add(one.position); held.add(c); }   // 片付け（clearSlam）は、1 段目の子だけを見るので、平らに並べる
        held.add(one);
    }
    return held;
}
