// 船の見た目（船の上のマップ。マップの ship）。GameEngine のメソッド（this は GameEngine）。
//   甲板は、段差の仕組み（heights）で海から持ち上げ、船の横腹は、崖の面（cliffTexture）で出す。ここでは、手すり・帆柱・帆・へさきの棒を足す。
//   ship: [{ cols: [西の端, 東の端], mast: [[列, 行], …], sail: 帆の色, wood: 木の色, bow: [列, 行] }]。落ちないようにするのは、海のマスの当たり判定
import * as THREE from '/js/three.module.js';

const RAIL_H = 1.0, MAST_H = 15, MAST_R = 0.32;

export const shipVisualMethods = {
    buildShips(mapData, tileSize) {
        for (const s of mapData.ship ?? []) {
            const wood = new THREE.MeshLambertMaterial({ color: s.wood, map: this.textures?.woodWall ?? null });
            this.buildShipRails(mapData, tileSize, s, wood);
            for (const [c, r] of s.mast) this.buildMast((c + 0.5) * tileSize, (r + 0.5) * tileSize, this.shipDeckY(c, r), s, wood);
            const [bc, br] = s.bow, sprit = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, 8, 8), wood);   // へさきの棒（北へ、斜め上に伸びる）
            sprit.rotation.x = -Math.PI / 2 + 0.35;
            sprit.position.set((bc + 0.5) * tileSize, this.shipDeckY(bc, br) + 2, br * tileSize - 3.2);
            this.scene.add(sprit);
        }
    },

    shipDeckY(c, r) { return this.heightLevelAtTile(r, c) * this.heightStep; },

    // 海に面した縁の、手すり（下の板・支柱・上の横木）。渡し板につながる縁は、開けておく
    buildShipRails(mapData, ts, s, wood) {
        const sea = (r, c) => mapData.legend?.[mapData.layout[r]?.[c]] === 'sea';
        const add = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); m.position.set(x, y, z); this.addStatic(m); };
        mapData.layout.forEach((row, r) => {
            for (let c = s.cols[0]; c <= s.cols[1]; c++) {
                if (sea(r, c)) continue;
                const y = this.shipDeckY(c, r), cx = (c + 0.5) * ts, cz = (r + 0.5) * ts;
                for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                    if (!sea(r + dr, c + dc)) continue;
                    const alongX = dr !== 0, x = cx + dc * ts / 2, z = cz + dr * ts / 2;
                    add(alongX ? ts : 0.14, 0.4, alongX ? 0.14 : ts, x, y + 0.2, z);
                    add(alongX ? ts + 0.2 : 0.26, 0.14, alongX ? 0.26 : ts + 0.2, x, y + RAIL_H, z);
                    for (const k of [-0.5, 0, 0.5]) add(0.16, RAIL_H, 0.16, x + (alongX ? k * ts : 0), y + RAIL_H / 2, z + (alongX ? 0 : k * ts));
                }
            }
        });
    },

    // 帆柱と帆。帆は、頭の上（甲板から 6 より上）に張り、戦いの視界をふさがない
    buildMast(x, z, y, s, wood) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(MAST_R * 0.7, MAST_R, MAST_H, 10), wood);
        pole.position.set(x, y + MAST_H / 2, z);
        this.scene.add(pole);
        for (const [h, w] of [[13.6, 9], [6.2, 12]]) {
            const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, w, 6), wood);
            yard.rotation.z = Math.PI / 2;
            yard.position.set(x, y + h, z);
            this.scene.add(yard);
        }
        const geo = new THREE.PlaneGeometry(2, 7.2, 10, 8), p = geo.attributes.position;   // 上が狭く、下が広い、風をはらんだ帆
        for (let i = 0; i < p.count; i++) {
            const u = p.getX(i), v = p.getY(i) / 3.6;
            p.setXYZ(i, u * (5.1 - v * 0.8), p.getY(i), -1.6 * (1 - u * u) * (1 - v * v) - 0.2);
        }
        geo.computeVertexNormals();
        const sail = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: s.sail, side: THREE.DoubleSide }));
        sail.position.set(x, y + 9.9, z);
        this.scene.add(sail);
        const R = MAST_R + 0.1;
        this.colliders.push({ minX: x - R, maxX: x + R, minZ: z - R, maxZ: z + R });
    },
};
