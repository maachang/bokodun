// お金の釣り合いのテスト（2026-12-30 の見直し。docs/user-decisions.md）。数値は仮なので、値そのものではなく、崩れてはいけない関係を確かめる
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../public/js/game/rules.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}.json`, import.meta.url), 'utf8'));
const combat = read('combat'), equipment = read('equipment'), items = read('items'), { materials } = read('materials'), { quests } = read('quests');

test('武器・防具は、いちばん軽い重さでも 0G にならない（最低 10G）', () => {
    for (const [list, kind] of [['weapons', 'weapon'], ['armors', 'armor'], ['helms', 'helm'], ['shields', 'shield']]) {
        assert.ok(equipment[list].length > 0, list);
        for (const e of equipment[list]) if (e.dice) assert.ok(R.equipmentPrice({ combat }, kind, 1, e.dice) >= 10, e.id);
    }
});

test('集める依頼の報酬は、集めた素材を売った額より高い（依頼を受けると損、にならない）', () => {
    let n = 0;
    for (const [id, q] of Object.entries(quests)) {
        const m = q.objective?.type === 'collect' && materials[q.objective.item];
        if (!m) continue;
        n++; assert.ok(q.reward.gold > m.price * q.objective.count, `${id}: 報酬 ${q.reward.gold}G・売ると ${m.price * q.objective.count}G`);
    }
    assert.ok(n > 20, '素材を集める依頼を数えている');
});

test('店に並ぶ道具の値段は、道具の定義と同じ', () => {
    const shops = read('shops'), all = Object.values(shops.shops ?? shops).flatMap((s) => s?.goods ?? []).filter((g) => g.itemId && g.price !== undefined && items[g.itemId]);
    assert.ok(all.length > 30);
    for (const g of all) assert.equal(g.price, items[g.itemId].price, g.itemId);
});

test('依頼の ID が重ならない（重なると、JSON の読み込みで片方が消えて、掲示板に出なくなる）', () => {
    const src = readFileSync(new URL('../public/data/quests.json', import.meta.url), 'utf8');
    const written = [...src.matchAll(/"([a-z0-9_]+)":\s*\{\s*"name":\s*"[^"]*",\s*"rank"/g)].map((m) => m[1]);
    assert.ok(written.length > 50);
    assert.deepEqual(written.filter((id, i) => written.indexOf(id) !== i), []);
    for (const id of ['aroma_herb_picking_b', 'clear_water_picking_b']) assert.deepEqual(quests[id].boards, ['guild_adv_b'], id);
});
