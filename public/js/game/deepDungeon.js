// 入るたびに作り直す、深いダンジョン（最終ダンジョンなど）。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   マップ ID は deep_<名前>_<階 2 桁>（例: deep_final_03）。JSON のファイルはなく、入るたびに、形・罠・敵・宝箱を作る（js/game/floorGen.js）。中身の表は public/data/deepDungeons.json
//   決まったこと（docs/places-ledger-spec.md 8 章）: 30 階。10・20・30 階は固定（未実装）、ほかの階は入るたびに作り直す。数値は、すべて草案・仮
import { generateFloor } from '/js/game/floorGen.js';

const DEEP_ID = /^deep_([a-z]+)_(\d{2})$/;
export const deepId = (key, floor) => `deep_${key}_${String(floor).padStart(2, '0')}`;
export const isDeepMap = (mapId) => DEEP_ID.test(mapId ?? '');

/** 階を作るための指定（つながる階・敵の表など）。ない階なら null */
export function deepFloorSpec(defs, mapId) {
    const m = DEEP_ID.exec(mapId ?? ''), D = m && defs?.[m[1]], floor = Number(m?.[2]);
    if (!D || floor < 1 || floor > Math.min(D.built, D.floors)) return null;
    const band = D.bands.find((b) => floor <= b.to);
    if (!band) return null;
    return {
        id: mapId, name: `${D.name}　地下 ${floor} 階`, kinds: D.kinds, band, outside: D.outside,
        up: floor > 1 ? deepId(m[1], floor - 1) : null, down: floor < Math.min(D.built, D.floors) ? deepId(m[1], floor + 1) : null
    };
}

export const deepDungeonMethods = {
    // 階を、新しく作る（覚えない。上り下りのたびに、別の形になる）。params.kind があれば、その型で作る（テスト用のメニュー）
    async makeDeepFloor(mapId, params = {}) {
        this.deepDefs ??= await (await fetch('/data/deepDungeons.json')).json();
        const spec = deepFloorSpec(this.deepDefs, mapId);
        if (!spec) throw new Error(`ない階: ${mapId}`);
        return generateFloor(params?.seed ?? Math.floor(Math.random() * 2 ** 32), { ...spec, kind: params?.kind });
    }
};
