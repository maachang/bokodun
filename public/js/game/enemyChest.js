// 敵が落とす宝箱。GameEngine のメソッド（this は GameEngine。game.js が GameEngine.prototype へ組み込む）。
//   落とす確率: public/data/combat.json の enemyChest（草案・仮 2026-12-23）。箱のランク: enemies.json の chestRank。
//   中身: docs/chest-spec.md 6-2 の表。お金・素材・道具・装備・アクセサリは、地面に画像で落ちる（js/game/dropItems.js。ユーザー了承 2026-12-28）。
//   鍵・罠などの装置は js/game/chestLock.js。素材には、箱のランクごとの確率で品質（+1〜+3）が付く（js/game/quality.js）。未実装: 宝箱から出る魔法（未決。魔法の割合は、ほかの 3 つに振り分ける）。
import { effectText } from '/js/game/accessory.js';
import { tilesNature } from '/js/game/tilesNature.js';
import { dropVisible, DROP_LIFE, goldDropId } from '/js/game/drops.js';
import { isDeepMap } from '/js/game/deepDungeon.js';
import { hasQuality, qualityId } from '/js/game/qualityId.js';
import { unknownDropId } from '/js/game/unidentified.js';

// 6-2 の表。gold: お金の幅、rolls: 抽選の回数、mix: 素材・消耗品・装備（魔法の分は除く）、grade: 装備の等級（A 未満・A・S・SS・SSS）、ranks: 素材の元の敵ランク（G=1 … SSS=10）、quality: 素材 1 個ごとに品質 +1・+2・+3 が付く確率（%。残りは +0）
export const CHEST_LOOT = {
    wood:    { gold: [20, 60],       rolls: [1, 1], mix: [70, 25, 5],  grade: [100, 0, 0, 0, 0],   ranks: [1, 2], quality: [0, 0, 0] },
    copper:  { gold: [50, 150],      rolls: [1, 2], mix: [60, 25, 10], grade: [100, 0, 0, 0, 0],   ranks: [2, 4], quality: [1, 0, 0] },
    iron:    { gold: [120, 400],     rolls: [2, 2], mix: [50, 20, 20], grade: [95, 5, 0, 0, 0],    ranks: [3, 5], quality: [10, 0, 0] },
    silver:  { gold: [300, 1000],    rolls: [2, 3], mix: [45, 15, 25], grade: [70, 25, 5, 0, 0],   ranks: [4, 6], quality: [20, 0, 0] },
    gold:    { gold: [800, 3000],    rolls: [3, 3], mix: [40, 10, 30], grade: [40, 40, 18, 2, 0],  ranks: [5, 7], quality: [40, 15, 0] },
    black:   { gold: [2000, 8000],   rolls: [3, 4], mix: [35, 5, 35],  grade: [0, 35, 40, 23, 2],  ranks: [6, 8], quality: [60, 30, 5] },
    rainbow: { gold: [5000, 20000],  rolls: [4, 4], mix: [30, 0, 40],  grade: [0, 10, 35, 45, 10], ranks: [7, 10], quality: [5, 80, 15] }
};
// 箱のランクごとの消耗品（表には「ランクが高いほど、よいもの」とだけある。品の並びは草案・仮）
export const CHEST_ITEMS = {
    wood:    ['herb', 'torch', 'antidote'],
    copper:  ['potion', 'mana_drop', 'stamina_herb', 'key', 'torch'],
    iron:    ['potion', 'mana_water', 'stamina_potion', 'venom_cure', 'paralysis_cure'],
    silver:  ['high_potion', 'mana_water', 'stamina_potion', 'return_stone', 'search_crystal'],
    gold:    ['high_potion', 'mana_spring', 'stamina_elixir', 'revive_potion', 'search_crystal'],
    black:   ['high_potion', 'mana_spring', 'stamina_elixir', 'revive_potion', 'rest_incense', 'search_crystal'],
    rainbow: ['high_potion', 'mana_spring', 'stamina_elixir', 'revive_potion', 'rest_incense', 'search_crystal']
};
const GRADES = ['', 'A', 'S', 'SS', 'SSS'];
const OPENED_LIFE = 3;   // 開けた箱が消えるまでの秒数（仮）

const between = ([lo, hi], rnd) => lo + Math.floor(rnd() * (hi - lo + 1));
const pickOne = (list, rnd) => list[Math.floor(rnd() * list.length)];
function pickWeighted(weights, rnd) {
    let r = rnd() * weights.reduce((s, w) => s + w, 0);
    for (let i = 0; i < weights.length; i++) { if (r < weights[i]) return i; r -= weights[i]; }
    return weights.length - 1;
}

// 敵 m が宝箱を落とす確率（ボス・強い・レア・それ以外）。召喚された手下・ミミックは落とさない
export function chestChance(table, m) {
    if (!table || m.noChest || m.type === 'mimic') return 0;
    return m.isBoss ? table.boss : (table[m.variant] ?? table.normal);
}

export const enemyChestMethods = {
    // 倒した敵 m が、確率で宝箱を落とす。落としたら true
    rollEnemyChest(m, rnd = Math.random) {
        const rank = this.enemyDefinitions?.[m.type]?.chestRank;
        if (!CHEST_LOOT[rank] || !(rnd() < chestChance(this.rules?.combat?.enemyChest, m) * (1 + (this.highPerk?.('scoutmaster', 'chestRate') ?? 0) / 100) * (this.accRate?.('chestDrop') ?? 1))) return false;
        const at = this.enemyChestSpot(m), { x, z } = this.insideMap?.(at) ?? at;
        this.spawnEnemyChest(rank, x, z, 0);
        this.addPopup?.('宝箱が落ちた！', '#facc15');
        return true;
    },

    // 素材の画像が隠れないように、倒れた場所の少し奥（プレイヤーから見て向こう側）に置く。壁などに重なるなら、倒れた場所
    enemyChestSpot(m) {
        const dx = m.x - this.player.x, dz = m.z - this.player.z, d = Math.hypot(dx, dz) || 1;
        const x = m.x + (dx / d) * 1.2, z = m.z + (dz / d) * 1.2;
        const hit = this.colliders.some((c) => !c.disabled && x > c.minX - 0.5 && x < c.maxX + 0.5 && z > c.minZ - 0.5 && z < c.maxZ + 0.5);
        return hit ? { x: m.x, z: m.z } : { x, z };
    },

    spawnEnemyChest(rank, x, z, age) {
        const def = this.objectDefinitions?.[`treasure_chest_${rank}`];
        if (!def) return;
        const ts = this.currentTileSize || 4;
        tilesNature.chestImage.call(this, { c: Math.floor(x / ts), r: Math.floor(z / ts), wx: x, wz: z, objDef: { ...def, solid: false } });
        const ch = this.chests[this.chests.length - 1];
        ch.floorY = this.getFloorHeight(x, z, this.player.heightLevel);
        ch.group.position.y = ch.floorY;
        Object.assign(ch, { enemyDrop: true, rank, age, isDestroyed: true });   // isDestroyed: リポップしない。ミミックにはならないが、装置（鍵・罠。js/game/chestLock.js）は付く
        return ch;
    },

    // 毎フレーム: 開けていない箱は素材と同じ寿命（3 分・最後は点滅）。開けた箱は、少しして消える
    updateEnemyChests(dt) {
        for (let i = (this.chests?.length ?? 0) - 1; i >= 0; i--) {
            const ch = this.chests[i];
            if (!ch.enemyDrop) continue;
            ch.age += dt;
            if (ch.isOpen) { ch.openedTime = (ch.openedTime ?? 0) + dt; if (ch.openedTime >= OPENED_LIFE) this.removeEnemyChest(i); continue; }
            const vis = dropVisible(ch.age);
            if (vis === null) this.removeEnemyChest(i); else ch.group.visible = vis;
        }
    },

    removeEnemyChest(i) {
        const ch = this.chests[i];
        this.scene.remove(ch.group);
        ch.group.traverse((o) => { o.material?.dispose?.(); o.geometry?.dispose?.(); });
        this.chests.splice(i, 1);
    },

    // マップを出るとき・入るとき（素材のドロップと同じ。離れている間も、時間は進む）
    stashEnemyChests(mapId) {
        const L = (this.chests ?? []).filter((c) => c.enemyDrop && !c.isOpen);
        if (L.length && !isDeepMap(mapId)) (this.chestStore ??= {})[mapId] = [...(this.chestStore?.[mapId] ?? []), ...L.map(({ rank, x, z, age, devices, inspected, inspectTried }) => ({ rank, x, z, age, at: Date.now(), keep: { devices, inspected, inspectTried } }))];
    },

    restoreEnemyChests(mapId) {
        const L = this.chestStore?.[mapId];
        if (!L) return;
        delete this.chestStore[mapId];
        for (const c of L) {
            const age = c.age + (Date.now() - c.at) / 1000;
            if (age < DROP_LIFE) Object.assign(this.spawnEnemyChest(c.rank, c.x, c.z, age) ?? {}, c.keep);   // 装置と、調べた結果は、そのまま（出入りで決め直さない）
        }
    },

    // 箱のランクの素材（その範囲のランクの敵が落とす素材）
    chestMaterials(rank) {
        const [lo, hi] = CHEST_LOOT[rank].ranks, min = {};
        for (const [enemy, d] of Object.entries(this.materialDefs?.drops ?? {})) {
            const r = this.enemyDefinitions?.[enemy]?.rank;
            if (!r) continue;
            for (const id of [d.material, d.rare, ...(d.extra ?? []).map((x) => x.id)]) if (id) min[id] = Math.min(min[id] ?? r, r);
        }
        return Object.keys(min).filter((id) => min[id] >= lo && min[id] <= hi);
    },

    // 宝箱の素材に、品質を付ける（確率は箱のランクごと）。品質の付いた ID を返す
    rollQuality(id, chances, rnd = Math.random) {
        if (!id || !hasQuality(this.materialDefs?.materials?.[id]) || !chances.some((p) => p > 0)) return id;
        return qualityId(id, pickWeighted([100 - chances.reduce((s, p) => s + p, 0), ...chances], rnd));
    },

    openEnemyChest(chest, rnd = Math.random) {
        const loot = CHEST_LOOT[chest.rank], roll = between(loot.gold, rnd), gold = Math.round((this.chestGold?.(roll) ?? roll) * (chest.enemyDrop ? this.accRate?.('goldDrop') ?? 1 : 1)), ids = [];
        this.sound.playChestOpen();
        this.sound.playItemGet();
        this.particles.spawnBurst(chest.x, chest.floorY + 0.8, chest.z, 0xfbbf24, 22, 4.0);
        const unknown = (id) => id && unknownDropId(id);   // 装備・アクセサリは、未鑑定で出る
        for (let n = between(loot.rolls, rnd); n > 0; n--) {
            const kind = pickWeighted(loot.mix, rnd);
            ids.push(kind === 0 ? this.rollQuality(pickOne(this.chestMaterials(chest.rank), rnd), loot.quality, rnd) : kind === 1 ? pickOne(CHEST_ITEMS[chest.rank], rnd) : unknown(this.pickChestGear(GRADES[pickWeighted(loot.grade, rnd)], rnd)));
        }
        const spots = this.chestDropSpots(chest);
        [[goldDropId(gold), gold], ...ids.filter(Boolean).map((id) => [id, 1])].forEach(([id, n], i) => { const s = spots[i % spots.length]; this.spawnDropAt(id, n, s.x, s.z, 0); });
        this.addPopup('宝箱発見！', '#facc15');
        this.updateUI?.();
    },

    // 箱の中身を落とす場所: プレイヤーから見て、箱の左右に並べる（箱に隠れないように。5 つ目は奥）。開けた位置から拾える距離より遠くする。
    //   壁などに重なる所は除く（内側がだめなら、その先の外側も除く）。どこも無理なら箱の位置。数値は仮
    chestDropSpots(chest) {
        const dx = this.player.x - chest.x, dz = this.player.z - chest.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
        const at = (side, back) => ({ x: chest.x - uz * side - ux * back, z: chest.z + ux * side - uz * back });
        const ok = ({ x, z }) => !this.colliders.some((c) => !c.disabled && c !== chest.collider && x > c.minX - 0.4 && x < c.maxX + 0.4 && z > c.minZ - 0.4 && z < c.maxZ + 0.4);
        const L = ok(at(-1, 0.1)), Rt = ok(at(1, 0.1));
        const list = [L && at(-1, 0.1), Rt && at(1, 0.1), L && at(-1.9, 0.2), Rt && at(1.9, 0.2), at(0, 1.1)].filter((s) => s && ok(s));
        return list.length ? list : [{ x: chest.x, z: chest.z }];
    },

    // 装備・アクセサリを 1 つ選ぶ（ID。なければ null）。grade ''（A 未満）は、武器・防具と B のアクセサリ。A 以上は、そのランクのアクセサリ（武器・防具に等級がまだないため）
    //   noCurse: 呪いのアクセサリを除く（依頼の報酬）
    //   minSell: 売値がこれより安い武器・防具は選ばない（強制依頼・直接依頼の報酬。省略は 0＝全部）
    pickChestGear(grade, rnd, minSell = 0, noCurse = false) {
        const dark = grade === 'A' && !noCurse ? this.cursedGearIds?.() ?? [] : [];
        if (dark.length && rnd() < (this.rules?.combat?.curse?.gearShare ?? 0)) return pickOne(dark, rnd);   // 呪いの武器・防具（js/game/curseGear.js）
        const accs = this.accessoryList().filter((a) => a.rank === (grade || 'B') && !(noCurse && a.cursed)).map((a) => a.id);
        const gear = grade ? [] : [...Object.values(this.items).filter((i) => i.kind === 'weapon' && i.id !== 'fists').map((i) => i.id), ...Object.values(this.gearDefs).flatMap((k) => Object.keys(k))].filter((id) => !this.equipDefOf(id).def.boss && !this.equipDefOf(id).def.cursed && (!minSell || this.equipSellBase(id, this.defaultBuyWeight(id)) >= minSell));   // ボス専用の装備は、宝箱から出ない
        return pickOne([...gear, ...accs], rnd) ?? null;
    },

    // 装備・アクセサリを 1 つ選んで、すぐ渡す（強制依頼の報酬。js/game/forcedQuest.js）。画面に出す文字を返す
    giveChestGear(grade, rnd, minSell = 0) {
        const id = this.pickChestGear(grade, rnd, minSell, true);
        return id ? this.takeGear(id) : '';
    },

    // 装備・アクセサリを受け取る（拾ったとき・報酬・鑑定）。plus: 「+」の数。持っていれば、お金にする（「+」が今のものより大きければ、「+」だけを付け替える）。画面に出す文字を返す
    takeGear(id, plus = 0) {
        if (this.accessoryDef(id)) {
            const def = this.accessoryDef(id), name = def.name;
            if (this.player.accessories?.includes(id)) return this.chestSpare(name, 500);
            (this.player.accessories ??= []).push(id);
            return def.cursed ? `【呪い】${name}（${def.effects.map(effectText).join('、')}）` : name;
        }
        const def = this.equipDefOf(id).def, name = `${def.cursed ? '【呪い】' : ''}${def.name}${plus ? `+${plus}` : ''}`;
        if (this.isOwned(id) && plus > (this.player.plus?.[id] ?? 0)) { this.givePlus(id, plus); return `${name}（持っているものが、+${plus} になった）`; }
        if (this.isOwned(id)) return this.chestSpare(name, this.equipSellBase(id, this.defaultBuyWeight(id), plus));
        const weight = this.jobBuyWeight?.(id) ?? this.defaultBuyWeight(id);   // シーフ系の武器は、得意な重さ（js/game/jobGear.js）
        this.player.owned[id] = weight;
        if (plus) this.givePlus(id, plus);
        return `${name}（重さ ${weight}${def.cursed ? `。${this.gearEffectText(def)}` : ''}）`;
    },

    chestSpare(name, gold) {
        this.player.gold += gold;
        return `${name}は持っているので ${gold}G`;
    }
};
