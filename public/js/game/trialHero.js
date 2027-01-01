// お試しの冒険者（開発用）: 高いレベルの冒険者に一時的に入れ替えて、最終ダンジョンなどを試す。GameEngine のメソッド（this は GameEngine）。
//   ユーザー了承 2026-12-25。職業ごとの能力値・装備・薬は public/data/trialHero.json（草案・仮）。画面は js/trialUi.js。
//   セーブデータには残さない: 試している間は saveCharacter（saveLoad.js）が断る。元の冒険者は this.trial に控え、endTrial で戻す（控えも復元も、セーブと同じ形を使う）。
import { isDeepMap } from '/js/game/deepDungeon.js';

export const TRIAL_SAVE_MESSAGE = 'お試しの冒険者は、セーブできません。「現在位置」の画面で、元の冒険者に戻してください。';
const clone = (v) => JSON.parse(JSON.stringify(v));

export const trialHeroMethods = {
    async loadTrialDefs() { return (this.trialDefs ??= await (await fetch('/data/trialHero.json')).json()); },

    // 職業 id の、お試しの冒険者のデータ（セーブデータと同じ形）
    trialSaveData(id) {
        const D = this.trialDefs, J = D.jobs[id], slots = Array.from({ length: 9 }, (_, i) => J.stock[i] ?? null);
        const at = (item) => (item ? slots.indexOf(item) : null);
        const ids = [...J.stock.filter((x) => this.items[x].kind === 'weapon'), ...Object.values(J.equip)];
        const levels = { [id]: D.level };
        for (const r of this.rules.jobs[id].requires ?? []) levels[r.job] = r.level;   // 上位職の条件の基本職
        return {
            profile: { name: `お試し（${this.jobName(id)}）`, race: 'human' }, abilities: { ...J.abilities }, jobs: { primary: id, sub: null, levels, expStock: 0 },
            gold: D.gold, inventory: { ...D.inventory, ...J.inventory }, owned: this.trialWeights(ids, J.abilities.str, this.jobStyle(id) && !this.jobStyle(id).weapons), equipment: { ...J.equip }, accessories: [], plus: {}, autoUse: {},
            magics: J.stock.filter((x) => this.items[x].kind === 'spell'), stock: { slots, melee: at(J.melee), focus: at(J.focus), magic: at(J.magic) },
            quest: { current: null, done: [], events: Object.keys(this.deepDefs?.final?.seal ?? {}).map((m) => `clear_${m}`) }   // 最終ダンジョンの封印は、解けている
        };
    },

    // 装備の重さ: その筋力で持てる最大（武器屋の初期値と同じ決め方）
    //   light: シーフ系は、武器を、得意になる重さ（筋力の半分）までにする
    trialWeights(ids, str, light = false) {
        const p = this.player, ab = p.abilities, eq = p.equip;
        p.abilities = { ...ab, str }; p.equip = { ...eq, accessory: null };
        try { return Object.fromEntries(ids.map((x) => { const w = this.defaultBuyWeight(x), e = this.equipDefOf(x); return [x, light && e.kind === 'weapon' ? Math.max(e.range[0], Math.min(w, Math.floor(str * this.rules.combat.lightWeaponMaxRatio))) : w]; })); } finally { p.abilities = ab; p.equip = eq; }
    },

    // 始める・別の職業に替える（元の冒険者の控えは、最初の 1 回だけ取る）。{ ok, message }
    async startTrial(id) {
        await this.loadTrialDefs(); await this.loadDeepDefs();
        const p = this.player;
        if (!this.trialDefs.jobs[id]) return { ok: false, message: 'この職業は、試せません' };
        if (p.dying || p.isFalling || this.nav.busy || this.shipRaid || this.coachRaid) return { ok: false, message: '今は、入れ替えられません' };
        if (!this.trial) {
            const ts = this.currentTileSize || 4;
            this.stashDrops(this.currentMapId);   // 足元の落とし物は、元の冒険者の分として覚えておく
            this.trial = {
                data: clone(this.buildSaveData()), name: this.characterName, guildLastId: this.guildLastId, status: clone(p.status ?? {}), buffs: clone(p.buffs ?? {}),
                drops: this.dropStore, chests: this.chestStore, deepTrip: this.deepTrip ? clone(this.deepTrip) : null,
                mapId: this.currentMapId, params: this.mapParams, stack: clone(this.nav.stack), spawn: { x: p.x / ts - 0.5, z: p.z / ts - 0.5, angle: p.angle }
            };
            this.dropStore = {}; this.chestStore = {};
        }
        this.applySaveData(this.trialSaveData(id));
        this.trialReset({}, {});
        return { ok: true, message: `お試しの${this.jobName(id)}（Lv.${p.level}）になりました` };
    },

    // 元の冒険者に戻し、始めた場所へ帰る。{ ok, message }
    async endTrial() {
        const t = this.trial, p = this.player;
        if (!t) return { ok: false, message: 'お試し中ではありません' };
        if (p.dying || this.nav.busy) return { ok: false, message: '今は、戻せません' };
        while (this.dropItems?.length) this.removeDrop(this.dropItems.length - 1);   // お試し中に落とした物は、残さない
        this.chests = (this.chests ?? []).filter((c) => !c.enemyDrop);
        this.applySaveData(t.data);
        Object.assign(this, { characterName: t.name, guildLastId: t.guildLastId, dropStore: t.drops, chestStore: t.chests, deepTrip: t.deepTrip, trial: null });
        this.trialReset(t.status, t.buffs);
        this.nav.stack = t.stack;
        await this.loadMap(t.mapId, { keepStack: true, params: t.params, ...(isDeepMap(t.mapId) ? {} : { spawn: t.spawn }) });   // 入るたびに変わる階は、作り直しになるので、入口から
        return { ok: true, message: '元の冒険者に戻りました' };
    },

    // 入れ替えのあとの後始末（状態異常・補助効果・落下・画面の表示）
    trialReset(status, buffs) {
        const p = this.player;
        Object.assign(p, { status, buffs, stamina: p.maxStamina, staminaExhausted: false, fallDepth: 0, fallVelocityY: 0, pitch: 0 });
        this.updateEquipHud(); this.updateUI?.(); this.questChanged?.();
    }
};
