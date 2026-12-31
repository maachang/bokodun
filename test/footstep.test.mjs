import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyGameModules } from './helpers/game.mjs';

const projectRoot = process.cwd();

async function loadSoundFX() {
    const dir = copyGameModules('footstep-');   // public/js 全体の一時コピー（import は一時コピーの絶対パスに読み替え済み）
    return (await import(path.join(dir, 'audio.js'))).SoundFX;
}

// Web Audio の最小モック（生成されたノードの数だけ数える）
function fakeCtx() {
    const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, value: 0 });
    const node = () => ({ connect() {}, start() {}, stop() {}, frequency: param(), gain: param(), Q: param() });
    const ctx = { currentTime: 0, sampleRate: 8000, destination: {}, started: 0 };
    ctx.createBuffer = (_c, n) => ({ getChannelData: () => new Float32Array(n) });
    ctx.createBufferSource = () => { const n = node(); const s = n.start; n.start = () => { ctx.started++; return s(); }; return n; };
    ctx.createBiquadFilter = node;
    ctx.createGain = node;
    ctx.createOscillator = () => { const n = node(); n.start = () => { ctx.started++; }; return n; };
    return ctx;
}

test('足音: 床の種類ごとに鳴らせる（未知の種類・未指定は石）', async () => {
    const SoundFX = await loadSoundFX();
    for (const floor of ['stone', 'cave', 'grass', 'sand', 'swamp', 'water', 'unknown', undefined]) {
        const s = new SoundFX();
        s.ctx = fakeCtx();
        s.playFootstep(floor);
        assert.ok(s.ctx.started >= 1, `${floor} で音が出ない`);
    }
});

test('足音: AudioContext 未初期化なら何もしない', async () => {
    const SoundFX = await loadSoundFX();
    assert.doesNotThrow(() => new SoundFX().playFootstep('stone'));
});

test('足音: 全マップの footstep は定義済みの種類、または無し（屋外は無音）', () => {
    const dir = path.join(projectRoot, 'public/data/maps');
    const expected = { dungeon: 'stone', final_00: 'stone', final_10: 'stone', final_20: 'stone', final_30: 'stone', cave: 'cave', cave_terrace: 'cave', volcano_cave: 'cave', volcano_cave_b2: 'cave', ice_cave: 'cave', spirit_cave: 'cave', island_ruin: 'cave', sea_cave: 'cave', first_cave: 'cave', waterside_cave: 'cave', old_well: 'cave', bandit_hut: 'cave', mine_cave: 'cave', bandit_fort: 'cave', graveyard: 'cave', magic_ruin: 'cave', academy_cellar: 'cave', pirate_den: 'cave', forest_ruin: 'cave', spider_nest: 'cave', desert_crypt: 'cave', sand_temple: 'cave', desert_bandit: 'cave', scorpion_nest: 'cave', holy_crypt: 'cave', cathedral_crypt: 'cave', lake_ruin: 'cave', beast_den: 'cave', wyvern_nest: 'cave', dragon_valley: 'cave', swamp_castle: 'cave', hermit_tower: 'cave', old_dragon_cave: 'cave', phantom_market: 'cave', witch_house: 'cave', ghost_castle: 'cave', snow_tower: 'cave', castle: 'stone', castle_f: 'stone', castle_a: 'stone', castle_b: 'stone', castle_g: 'stone', castle_j: 'stone', castle_k: 'stone', temple_b: 'stone', shop: 'stone', shop_a: 'stone', shop_d: 'stone', shop_b: 'stone', shop_c: 'stone', shop_e: 'stone', shop_f: 'stone', shop_g: 'stone', shop_h: 'stone', shop_i: 'stone', shop_j: 'stone', temple: 'stone', temple_2f: 'stone', temple_3f: 'stone', temple_town: 'stone', temple_village: 'stone', temple_kitchen: 'stone', temple_confession: 'stone', temple_sacristy: 'stone', castle_2f: 'stone', castle_3f: 'stone', castle_basement: 'stone', castle_k_basement: 'stone', castle_a_2f: 'stone', castle_a_watch: 'stone', castle_a_bell: 'stone', castle_a_icehouse: 'stone', castle_a_prison: 'stone', castle_b_2f: 'stone', castle_b_cellar: 'stone', castle_f_2f: 'stone', castle_f_mine: 'stone', castle_f_arena: 'stone', castle_g_2f: 'stone', castle_g_roots: 'stone', castle_j_2f: 'stone', castle_j_3f: 'stone', castle_j_lab: 'stone', castle_j_prison: 'stone', temple_village_bedroom: 'stone', temple_village_kitchen: 'stone', temple_town_dining: 'stone', temple_town_2f: 'stone', temple_refectory: 'stone', temple_chapter_house: 'stone', temple_library: 'stone', temple_treasury: 'stone', temple_treasury_b: 'stone', temple_infirmary: 'stone', temple_guesthouse: 'stone', temple_almonry: 'stone', temple_crypt: 'stone', castle_chapel: 'stone', castle_bakehouse: 'stone', castle_guardroom: 'stone', castle_smithy: 'stone', castle_4f: 'stone', castle_prison: 'stone', castle_guest_wing: 'stone', pyramid: 'stone' };
    for (const f of fs.readdirSync(dir)) {
        const id = f.replace('.json', '');
        const footstep = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')).environment?.footstep;
        assert.equal(footstep, (expected[id] ?? (id.startsWith('temple_') ? expected[id.replace(/_[a-k]$/, '')] : undefined) ?? expected[id.replace(/_rs_\d+$/, '')]), `${f}: ${footstep}`);
    }
});
