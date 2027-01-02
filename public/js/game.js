import { showSoundHint } from '/js/soundHint.js';
import * as THREE from '/js/three.module.js';
import { RetroTextureGenerator } from '/js/textures.js';
import { Monster, Projectile } from '/js/entities.js';
import { Npc } from '/js/npc.js';
import { MapNavigator, stairsFacing, STAIRS_DIRS } from '/js/mapNavigator.js';
import { fetchMap } from '/js/mapFormat.js';
import { worldNeighbor, edgeCrossing, clampToWorld } from '/js/world.js';
import { groundStepOk, bridgeLayerLevel } from '/js/enemyBehavior.js';
import { SoundFX } from '/js/audio.js';
import { SDAssetManager } from '/js/sdAssetManager.js';
import { ParticleSystem } from '/js/particles.js';
import { SlashEffectSystem } from '/js/slashEffect.js';
import { StrikeEffectSystem } from '/js/strikeEffect.js';
import { SpellEffectSystem } from '/js/spellEffect.js';
import { tileBuilders } from '/js/game/tiles.js';
import { updateTrapMethods } from '/js/game/updateTraps.js';
import { updateObjectMethods } from '/js/game/updateObjects.js';
import { updateFlowMethods } from '/js/game/updateFlow.js';
import { updatePlayerMethods } from '/js/game/updatePlayer.js';
import { equipmentMethods } from '/js/game/equipment.js';
import { saveLoadMethods } from '/js/game/saveLoad.js';
import { characterMethods } from '/js/game/character.js';
import { gearMethods } from '/js/game/gear.js';
import { accessoryMethods } from '/js/game/accessory.js';
import { theftMethods } from '/js/game/theft.js';
import { wantedMethods } from '/js/game/wanted.js';
import { curseMethods } from '/js/game/curse.js';
import { elementGuardMethods } from '/js/game/elementGuard.js';
import { elementAttackMethods } from '/js/game/elementAttack.js';
import { searchMethods } from '/js/game/search.js';
import { jobMethods } from '/js/game/jobs.js';
import { inventoryMethods } from '/js/game/inventory.js';
import { trainingMethods } from '/js/game/training.js';
import { equipShopMethods } from '/js/game/equipShop.js';
import { buildItems } from '/js/game/itemDefs.js';
import { combatMethods } from '/js/game/combat.js';
import { hudMethods } from '/js/game/hud.js';
import { interactMethods } from '/js/game/interact.js';
import { travelMethods } from '/js/game/travel.js';
import { coachMethods } from '/js/game/coach.js';
import { coachRaidMethods } from '/js/game/coachRaid.js';
import { coachVisualMethods } from '/js/game/coachVisual.js';
import { shipRaidMethods } from '/js/game/shipRaid.js';
import { shipEscortMethods } from '/js/game/shipEscort.js';
import { krakenEscortMethods } from '/js/game/krakenEscort.js';
import { krakenRaidMethods } from '/js/game/krakenRaid.js';
import { shipVisualMethods } from '/js/game/shipVisual.js';
import { controlsMethods } from '/js/game/controls.js';
import { textureSetupMethods } from '/js/game/textureSetup.js';
import { mapTerrainMethods } from '/js/game/mapTerrain.js';
import { mapVisualMethods } from '/js/game/mapVisuals.js';
import { mapNeighborMethods } from '/js/game/mapNeighbors.js';
import { renderSupportMethods } from '/js/game/renderSupport.js';
import { movementMethods } from '/js/game/movement.js';
import { bgmMethods } from '/js/game/bgm.js';
import { ambienceMethods } from '/js/game/ambience.js';
import { innMethods } from '/js/game/inn.js';
import { sellMethods } from '/js/game/sell.js';
import { smithMethods } from '/js/game/smith.js';
import { supportJobMethods } from '/js/game/supportJobs.js';
import { highJobMethods } from '/js/game/highJobs.js';
import { qualityMethods } from '/js/game/quality.js';
import { unidentifiedMethods } from '/js/game/unidentified.js';
import { merchantShopMethods } from '/js/game/merchantShop.js';
import { craftMethods } from '/js/game/craft.js';
import { bossPoolMethods } from '/js/game/bossPools.js';
import { bossEggMethods } from '/js/game/bossEggs.js';
import { bossSplitMethods } from '/js/game/bossSplit.js';
import { bossDoomMethods } from '/js/game/bossDoom.js';
import { bossGearMethods } from '/js/game/bossGear.js';
import { curseGearMethods } from '/js/game/curseGear.js';
import { clockMethods } from '/js/game/clock.js';
import { timeLightMethods } from '/js/game/timeLight.js';
import { weatherFxMethods } from '/js/game/weatherFx.js';
import { skyFxMethods } from '/js/game/skyFx.js';
import { groundFxMethods } from '/js/game/groundFx.js';
import { bossBarMethods } from '/js/game/bossBar.js';
import { guildMethods } from '/js/game/guild.js';
import { questMethods } from '/js/game/quest.js';
import { forcedQuestMethods } from '/js/game/forcedQuest.js';
import { directQuestMethods } from '/js/game/directQuest.js';
import { jobGearMethods } from '/js/game/jobGear.js';
import { questSpellMethods } from '/js/game/questSpell.js';
import { guildRankMethods } from '/js/game/guildRank.js';
import { enemyVariantMethods } from '/js/game/enemyVariant.js';
import { dropMethods } from '/js/game/drops.js';
import { dropItemMethods } from '/js/game/dropItems.js';
import { enemyChestMethods } from '/js/game/enemyChest.js';
import { chestLockMethods } from '/js/game/chestLock.js';
import { gatherMethods } from '/js/game/gather.js';
import { wildMethods } from '/js/game/wildSpawn.js';
import { foeCarryMethods } from '/js/game/foeCarry.js';
import { placedChestMethods } from '/js/game/placedChest.js';
import { autoUseMethods } from '/js/game/autoUse.js';
import { guildStorageMethods } from '/js/game/guildStorage.js';
import { parleyMethods } from '/js/game/parley.js';
import { lifeMethods } from '/js/game/life.js';
import { trialHeroMethods } from '/js/game/trialHero.js';
import { enemyDefenseMethods } from '/js/game/enemyDefense.js';
import { bossAttackMethods } from '/js/game/bossAttack.js';
import { deepBossMethods } from '/js/game/deepBoss.js';
import { endingMethods } from '/js/game/ending.js';
import { heroTalkMethods } from '/js/game/heroTalk.js';
import { rumorMethods } from '/js/game/rumor.js';
import { conquestMethods } from '/js/game/conquest.js';
import { deepTrapMethods } from '/js/game/deepTraps.js';
import { deepDungeonMethods } from '/js/game/deepDungeon.js';
import { TREE_SHADOWS, TREE_SHADOW_OPACITY, DEV_RUN_SPEED_SCALE, CLIMB_RISE, CLIMB_SEC, CLIMB_HOLD_SEC, compassDirection, NEIGHBOR_TERRAIN_RANGE, NEIGHBOR_OBJECT_RANGE, NEIGHBOR_PLANT_RANGE, CULL_CHUNK, FOOTSTEP_STRIDE, effectPower, HIT_FEEDBACK, SHOP_PAGE_SIZE } from '/js/game/constants.js';
import { mapLoadMethods } from '/js/game/mapLoad.js';
import { stateInitMethods } from '/js/game/stateInit.js';
export { TREE_SHADOWS, TREE_SHADOW_OPACITY, DEV_RUN_SPEED_SCALE, CLIMB_RISE, CLIMB_SEC, CLIMB_HOLD_SEC, COMPASS_NAMES, compassDirection, NEIGHBOR_TERRAIN_RANGE, NEIGHBOR_OBJECT_RANGE, NEIGHBOR_PLANT_RANGE, CULL_CHUNK } from '/js/game/constants.js';   // 設定・定数は /js/game/constants.js（従来どおり game.js からも読める）

export class GameEngine {
    constructor() {
        this.container = document.getElementById('viewport');
        this.canvas = document.getElementById('gameCanvas');
        this.minimapCanvas = document.getElementById('minimapCanvas');
        this.minimapCtx = this.minimapCanvas.getContext('2d');

        this.sound = new SoundFX();
        this.sound.onAmbThunder = (power) => this.flashLightning?.(power);   // 嵐の雷の音と同時に、ぱっと明るくなる
        this.sdManager = new SDAssetManager();

        // Screen low-res retro setup
        this.internalWidth = 320;
        this.internalHeight = 240;

        // Player state
        this.initPlayerState();

        this.initWorldState();

        this.initThree();
        this.initTextures();
        this.strikeEffects = new StrikeEffectSystem(this.scene, this.textures.firePillar, this.camera);
        this.spellEffects = new SpellEffectSystem(this.scene, this.particles);   // 画像を使わない魔法の演出（spellEffect.js）
        this.initControls();
        for (const s of document.querySelectorAll('select.sel-scene')) s.selectedIndex = 0;   // テストモードの選択（時間帯・天気など）は、リロードのたびに初期値（ブラウザが、前の選択を復元するのを防ぐ。ゲームの状態は、自動に戻っている）
        showSoundHint();   // 最初の操作までの案内（音は、操作のあとに鳴り始める）
        this.initEffectTestEvents();
    }

    async init() {
        await this.loadDefinitions();
        // 外の最初のマップ: 世界（world.json）の start。読めなければ、そのまま（currentMapId の既定）。ギルドから始められないときに使う
        try {
            this.world = await (await fetch('/data/world.json')).json();
            if (this.world.start) this.currentMapId = this.world.start;
        } catch { this.world = null; }
        await this.enterFirstMap();   // 最後にセーブしたギルドから始める（js/game/guild.js）
    }

    async loadDefinitions() {
        try {
            const [objRes, enemyRes, itemRes, classRes, playerRes, npcRes] = await Promise.all([
                fetch('/data/objects.json'),
                fetch('/data/enemies.json'),
                fetch('/data/items.json'),
                fetch('/data/weaponClasses.json'),
                fetch('/data/player.json'),
                fetch('/data/npcs.json')
            ]);
            const combat = await (await fetch('/data/combat.json')).json();
            this.staminaDef = combat.stamina;
            const [table, jobs, races] = await Promise.all(['damageTable', 'jobs', 'races'].map(async (n) => (await fetch(`/data/${n}.json`)).json()));
            this.setRules(combat, table.table, jobs.jobs, races.races, jobs.maxLevel);   // 戦闘・能力値の式（rules.js）に渡す定義
            this.objectDefinitions = await objRes.json();
            this.enemyDefinitions = await enemyRes.json();
            const [equipment, magic] = await Promise.all(['equipment', 'magic'].map(async (n) => (await fetch(`/data/${n}.json`)).json()));
            this.setGearDefs(equipment);   // 防具（鎧・兜・盾）の定義
            this.materialDefs = await (await fetch('/data/materials.json')).json();   // 敵の素材（ドロップ。js/game/drops.js）
            this.items = buildItems(await itemRes.json(), equipment, magic, this.materialDefs);   // 武器（equipment.json）・魔法（magic.json）を重ねる
            this.recipes = await (await fetch('/data/recipes.json')).json();   // 鍛冶屋の作成（js/game/craft.js）
            this.weaponClasses = await classRes.json();
            this.npcDefinitions = await npcRes.json();
            this.iconIds = new Set(Object.keys(await (await fetch('/data/icons.json')).json()).filter(k => !k.startsWith('_')));   // アイコンのあるアイテム ID（画像は /images/icons/<ID>.png）
            this.bgmDef = await (await fetch('/data/bgm.json')).json();   // BGM の曲データ（草案）
            this.sound.setBgmTracks(this.bgmDef);
            this.ambDef = await (await fetch('/data/ambience.json')).json();   // 環境音のデータ（草案）
            this.sound.setAmbienceTracks(this.ambDef);
            this.shops = await (await fetch('/data/shops.json')).json();   // 店の種類（店名・店主）。汎用の店マップが、入った店に応じて切り替える
            this.questDefs = await (await fetch('/data/quests.json')).json();   // 依頼（受注イベント）の定義（js/game/quest.js。保存データの読み込みの前に読む）
            // 初期装備（装備スロットの中身と選択中のスロット）
            const playerDef = await playerRes.json();
            this.player.stock = [...playerDef.stock];
            this.player.selMelee = playerDef.selMelee ?? null;
            this.player.selFocus = playerDef.selFocus ?? null;
            this.player.selMagic = playerDef.selMagic ?? null;
            this.applyCharacterDef(playerDef);   // 冒険者（種族・能力値・職業・レベル）。最大 HP・MP などは、ここから決まる
            this.recomputeStats(true);
            await this.loadCharacter();   // 保存済みの冒険者があれば、ストックを上書きする
        } catch (e) {
            console.error('Failed to load definitions:', e);
            this.objectDefinitions = this.objectDefinitions || {};
            this.enemyDefinitions = this.enemyDefinitions || {};
            this.items = this.items || {};
            this.weaponClasses = this.weaponClasses || {};
        }
        this.updateEquipHud();
        this.updateEffectTestHud();
    }

    initThree() {
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(65, 4 / 3, 0.1, 100);

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: false,
            powerPreference: 'high-performance'
        });
        this.renderer.setSize(this.internalWidth, this.internalHeight, false);

        // Lighting
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
        this.scene.add(this.ambientLight);

        this.dirLight = new THREE.DirectionalLight(0xffffff, 0.9);
        this.dirLight.position.set(10, 20, 10);
        this.scene.add(this.dirLight);

        this.particles = new ParticleSystem(this.scene);
        this.scene.add(this.camera); // カメラに固定した画面上のエフェクト（斬撃）を描画するため、カメラをシーンに入れる
        this.slashEffects = new SlashEffectSystem(this.camera);
    }

    // 建物などへの出入り: 行き先 nextMap へ移動する。扉・門のマスごとの指定は、マップの links（"列,行": { nextMap, message, params, back }）
    //   nextMap が '$back' なら、直前に入った場所の、link.back の位置へ戻る（建物の出口用）。params は行き先マップへ渡す値（店の種類など）
    enterMap(nextMap, link = {}) {
        // 移動中（マップの読み込み中）は何もしない。呼ばれるたびに戻る先を記録して、出口で別の場所へ飛ぶのを防ぐ
        const plan = this.nav.plan(this.currentMapId, nextMap, link, this.currentMapData?.nextMap);
        if (plan) this.loadMap(plan.mapId, plan.opts);
    }

    async loadMap(mapId, opts = {}) {
        if (this.nav.busy) return;   // 読み込み中は、次の移動を受け付けない
        this.nav.busy = true;
        this.loadingMap = true;   // 読み込み中は、更新・描画を止める（作りかけの画面や、前のマップの位置のままの画面が、一瞬映らない。前の画面のまま止まる）
        try {
            await this.loadMapBody(mapId, opts);
        } finally {
            this.nav.busy = false;
            this.loadingMap = false;
            this.clock?.getDelta();   // 止めていた間の時間を、捨てる（切り替え直後に、大きな時間が、一度に進まない）
        }
    }

    async loadMapBody(mapId, opts = {}) {
        if (!opts.keepStack) this.nav.clear();   // 画面の切り替えボタンなどで直接移動したら、戻る先の記録は捨てる
        this.mapParams = opts.params ?? {};
        const fromMapId = this.currentMapId;   // 移動前のマップ（出現位置の切り替えに使う）
        this.currentMapId = mapId;

        const loaded = await this.loadMapData(opts, mapId);
        if (!loaded) return;   // マップのデータが読めなかったら、読み込みを打ち切る
        const { prevEnv, mapData } = loaded;

        this.stashDrops(fromMapId);   // 落ちているドロップは、マップごとに覚える（js/game/dropItems.js）
        this.stashEnemyChests(fromMapId);   // 敵が落とした宝箱も、同じ（js/game/enemyChest.js）
        this.stashPlacedChests();   // 置いてある宝箱の装置と、調べた結果（js/game/placedChest.js）
        this.foeCarry = this.takeFoes(opts, mapData.tileSize);   // 端を越えたら、近くの敵を引き継ぐ（js/game/foeCarry.js）
        this.resetMapState();

        await this.resolveWeatherOuter(mapData);   // 街・町・村などの天気は、外のマップの延長（mapLoad.js）
        const { env } = this.applyEnvironment(mapData, prevEnv);
        this.bgmMapType = mapData.type;   // BGM の選曲に使う（屋外・屋内）
        this.bgmMapName = mapData.name;   // BGM の選曲に使う（世界のマップの地形名：北の雪山・砂地など）

        const rows = mapData.layout.length;
        const cols = mapData.layout[0].length;
        const tileSize = mapData.tileSize || 4;
        const wallH = mapData.wallHeight || 4;

        // Pre-build terrain lookup grid
        const { waterMap, holeFloorMap } = this.scanMapCells(rows, cols, mapData);

        // 1. Grid-based Floor Generation (carving holes for sunken water tiles and crumbling pitfall cavities)
        // 地面の種類: 既定は environment.floorType。マップの floorLayer（行ごとの文字列）と floorLegend（文字 → 地面の種類）で、マスごとに変えられる
        //   （広い世界で、草原・砂地・雪などが、同じマップの中に混ざる。物体（木・草）を置いても、地面は変わらない）
        await this.buildFloorAndGround(mapData, env, tileSize, rows, cols, waterMap, holeFloorMap, mapId);

        // Ceiling mesh if specified
        this.buildCeiling(env, wallH, cols, tileSize, rows);

        // Shared reusable materials & geometries
        await this.buildTileObjects(tileSize, wallH, rows, cols, mapData, waterMap);
        if (this.seaCells.length) this.buildSea(rows, cols, tileSize);
        if (mapData.coach) this.buildCoach(mapData, tileSize);   // 止まった馬車と倒木（js/game/coachVisual.js）
        if (mapData.ship) this.buildShips(mapData, tileSize);   // 船の手すり・帆柱（js/game/shipVisual.js）

        // 動かない部品（床・天井・壁・家具など）を、材質ごとに1つにまとめる（描画の回数を減らして、CPU の負荷を下げる）
        this.mergeStaticMeshes();
        this.buildGroundShadows(tileSize);   // 立て札・像・噴水などの丸い影と、建物・壁の足元の影（それぞれ 1 つの InstancedMesh）
        this.buildCullChunks();   // 木・草・花の板を、区画ごとにまとめる（遠い区画は、まとめて隠す。毎フレームの走査・判定を減らして、CPU の負荷を下げる）

        // 村人（NPC）: マップの npcs（{ id: npcs.json の ID, x, z: マスの位置 }）。マスの上の床や家具とは独立に置く
        const { shop } = this.spawnNpcs(mapData, tileSize);

        // Spawn player
        // 別のマップから来たときの出現位置は、マップの spawnFrom（{ 元のマップID: {x, z, angle} }）があればそれを使う
        this.placePlayer(opts, fromMapId, mapId, mapData, tileSize);
        this.spawnGatherPoints(mapData, tileSize);   // 採取ポイントの目印（js/game/gather.js）
        this.restoreDrops(mapId);   // このマップに覚えてあるドロップを置き直す
        this.currentTileSize = tileSize;
        this.restoreEnemyChests(mapId);

        // Check if player spawns inside a collider and push out safely
        for (const c of this.colliders) {
            const r = this.player.radius;
            if (this.player.x >= c.minX - r && this.player.x <= c.maxX + r &&
                this.player.z >= c.minZ - r && this.player.z <= c.maxZ + r) {
                this.player.x = c.maxX + r + 0.5;
            }
        }

        this.currentMapData = mapData;
        this.coachArrive(mapId);   // 馬車で行ける町の記録（js/game/coach.js）
        this.putFoes();
        document.getElementById('currentAreaName').innerText = (shop ? `${mapData.name}：${shop.name}` : mapData.name) || '';
    }

    update(dt) {
        if ((this.shopMenu && !this.shopMenu.live) || this.travelScene || this.uiPaused) return;   // 店のメニュー・移動の演出中はゲームの時間を止める
        // ヒットストップ中はゲームの時間を止める（描画は続く）
        if (this.hitStop > 0) {
            this.hitStop -= dt;
            return;
        }

        this.updateStamina(dt);

        // Player cooldown & invincibility
        if (this.player.attackCooldown > 0) this.player.attackCooldown -= dt;
        this.tickBumpCooldowns(dt);
        if (this.player.magicCooldown > 0) this.player.magicCooldown -= dt;
        if (this.player.invincibleTimer > 0) {
            this.player.invincibleTimer -= dt;
            if (this.player.invincibleTimer <= 0) this.player.isInvincible = false;
        }

        // MP auto-regeneration
        this.regenMp(dt);   // 量は、レベルで決まる（js/game/character.js）

        // Update Doors (proximity interaction & sliding open animation)
        if (this.updateDoors(dt)) return;   // 打ち切り（マップ移動など）

        // Update Prince of Persia Chompers (Steel Guillotine Clamp Traps)
        this.updateChompers(dt);

        // Update Prince of Persia Floor Spikes (Periodic rhythm: thrusts up and retracts like guillotines)
        this.updatePopSpikes(dt);

        // Update Crumbling Floor Tiles (Falling Floor / Pitfall)
        this.updateCrumblingFloors(dt);

        // Update Wall Dart Traps & Pressure Plates
        this.updateDartTraps(dt);

        this.updateEnemyChests(dt);   // Update Treasure Chests & Mimic Respawns（敵が落とした宝箱の寿命も）
        const { nearChestInteractable } = this.updateChests(dt);

        // Update Periodic Flamethrower / Fire Jets
        this.updateFireJets(dt);

        // Update Rail Buzzsaws (Sweeping / oscillating saw blade across corridor)
        this.updateBuzzsaws(dt); this.updateDeepTraps(dt); this.updateEnding(dt);   // 深いダンジョンの罠（js/game/deepTraps.js）・エンディング（js/game/ending.js）

        // Proximity check for Signposts and Chests (Display guidance banner while near, hide immediately when leaving)
        this.updateGuidance(nearChestInteractable);

        // Animate liquid surfaces (water, shallow water, lava, swamp)
        this.updateLiquidSurfaces(dt);

        // Turning via Q/E or arrows
        const { worldMoveX, worldMoveZ } = this.updatePlayerMovement(dt);

        // Calculate terrain special effects (Hazards, MP Regen, Spikes)
        const { playerFloorDepth } = this.updateTerrainEffects(dt, worldMoveX, worldMoveZ);

        // Apply knockback to player if any
        this.updateCameraAndKnockback(dt, playerFloorDepth);

        // 外のマップの端: 隣のマップがない端の外へは出られず、隣がある端の外へ出ると、隣のマップへ切り替わる
        if (this.updateWorldEdge(dt)) return;   // 打ち切り（マップ移動など）

        // Update Portal Animation & Check
        if (this.updatePortals(dt)) return;   // 打ち切り（マップ移動など）

        // Update Projectiles
        this.updateProjectiles(dt);
        this.updateBossPools(dt); this.updateBossEggs(dt); this.updateBossDoom(dt);   // 床に残る沼（js/game/bossPools.js）／死の宣告（js/game/bossDoom.js）

        // Update Particle System
        this.particles.update(dt);
        this.slashEffects.update(dt);
        this.strikeEffects.update(dt);
        this.spellEffects.update(dt);
        this.updateQuestExpire?.(dt); this.updateClock(dt);   // 依頼のキャンセル期限（js/game/quest.js）／ゲーム内の時間・天気（js/game/clock.js。歩いている間だけ進む）
        this.updateTimeOfDay(dt);   // 空・光・霧の、時間帯の色（js/game/timeLight.js）
        this.updateWeatherFx(dt);   // 天気の見た目（くもり・雨・雪・雷。js/game/weatherFx.js）
        this.updateLife(dt); this.updateBossBar(dt);   // 時間による、街の窓・屋台・人の変化（js/game/life.js）／ボスの HP バー（js/game/bossBar.js）
        this.updateSkyFx(dt); this.updateDrops(dt); this.updateGather(dt);   // 空の太陽・月・星（js/game/skyFx.js）／落ちたドロップ（js/game/dropItems.js）
        this.updateBgm(dt);   // BGM（場面・ボスで、曲を切り替える）
        this.updateAmbience(dt);   // 環境音（場面で、風・波・鳥・水滴などを切り替える）

        // Update Monsters and Ys-style "Bump Combat"
        this.updatePlayerStatus(dt); this.updateWild(dt); this.updateShipRaid(dt); this.updateCoachRaid(dt); this.updateTheft(dt); this.updateAutoUse(dt);   // 状態異常の経過／外のマップに湧く敵（js/game/wildSpawn.js）／道具の自動使用（js/game/autoUse.js）
        this.updateCombat(dt);

        // 村人（歩き回る）
        this.updateNpcs(dt);

        // Update Popups
        this.updatePopups(dt);

        // Update UI
        this.updateUI(dt);

        // Render Minimap
        this.renderMinimap();
    }

    /**
     * sdServerから取得したテクスチャをゲーム内の壁や床に差し替える
     */
    render() {
        this.renderer.render(this.scene, this.camera);
    }

    start() {
        // 描画の上限は 60fps（120Hz・144Hz の画面で、必要以上に回さない。CPU の負荷を下げる）
        const MIN_FRAME_MS = 1000 / 60 - 1;
        let last = 0;
        const loop = (now) => {
            requestAnimationFrame(loop);
            if (now - last < MIN_FRAME_MS) return;
            last = now;
            if (this.loadingMap) return;   // マップの読み込み中は、更新も描画もしない（前の画面のまま）
            const dt = Math.min(0.1, this.clock.getDelta());
            this.update(dt);
            if (!this.loadingMap) this.render();   // この更新で、マップの読み込みが始まったとき（端を越えたとき）は、作りかけの画面を描かない（読み込みの最初の部分は、同じフレームの中で、すぐ実行され、床の一部だけ作られる）
        };
        requestAnimationFrame(loop);
    }
}

// 部品（public/js/game/*.js）のメソッドを、GameEngine に組み込む
Object.assign(GameEngine.prototype, curseGearMethods, supportJobMethods, highJobMethods, qualityMethods, unidentifiedMethods, merchantShopMethods, shipRaidMethods, shipEscortMethods, krakenEscortMethods, krakenRaidMethods, bossEggMethods, bossSplitMethods, shipVisualMethods, bossAttackMethods, bgmMethods, ambienceMethods, clockMethods, timeLightMethods, weatherFxMethods, skyFxMethods, groundFxMethods, bossBarMethods, guildMethods, guildStorageMethods, parleyMethods, guildRankMethods, forcedQuestMethods, directQuestMethods, questSpellMethods, enemyVariantMethods, dropMethods, dropItemMethods, enemyChestMethods, chestLockMethods, deepDungeonMethods, deepTrapMethods, conquestMethods, endingMethods, heroTalkMethods, rumorMethods, deepBossMethods, enemyDefenseMethods, trialHeroMethods, gatherMethods, placedChestMethods, wildMethods, foeCarryMethods, autoUseMethods, questMethods, lifeMethods, innMethods, sellMethods, smithMethods, craftMethods, bossGearMethods, bossPoolMethods, bossDoomMethods, updateTrapMethods, updateObjectMethods, updateFlowMethods, updatePlayerMethods, mapTerrainMethods, mapVisualMethods, mapNeighborMethods, renderSupportMethods, movementMethods, equipmentMethods, saveLoadMethods, characterMethods, gearMethods, jobGearMethods, accessoryMethods, elementGuardMethods, curseMethods, wantedMethods, theftMethods, elementAttackMethods, searchMethods, jobMethods, inventoryMethods, trainingMethods, equipShopMethods, combatMethods, hudMethods, interactMethods, travelMethods, coachMethods, coachRaidMethods, coachVisualMethods, controlsMethods, textureSetupMethods, mapLoadMethods, stateInitMethods);
