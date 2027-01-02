// スタミナ・村人・操作で使う物（宝箱・扉など）・店のメニュー。GameEngine のメソッド（this は GameEngine。game.js が、クラスの定義のあとで、GameEngine.prototype へ組み込む）。
// 元は game.js の GameEngine のメソッド。移しただけで、動きは同じ（game.js が長すぎて、編集の誤りが増えるため分割した）
import * as THREE from '/js/three.module.js';
import { Monster } from '/js/entities.js';
import { SHOP_PAGE_SIZE } from '/js/game/constants.js';
import { iconTag } from '/js/game/itemDefs.js';
import { talkDuration } from '/js/audio/audioTalk.js';
import { inspectChest, mimicDef as mimicDefFor, mimicBite } from '/js/game/mimic.js';

export const interactMethods = {
    // 壁（colliders）の判定範囲（プレイヤーの半径ぶん外側へ広げた矩形）の中に (x, z) があるか
    // 崖（ちょうど 2 段高い所）をよじ登る: 崖に向かって前を押し続けて CLIMB_HOLD_SEC 秒で始まり、CLIMB_SEC 秒かかる。
    //   ①ジャンプして崖の縁に手をかける ②手で体を引き上げる ③足をひっかけて、よっこいしょと上がる ④縁の上に立つ。
    //   登っている間は歩けない。敵の攻撃で、ダメージを受けると、中断して下に落ちる（落下のダメージは、なし）。3 段以上の崖は、登れない
    // ---- スタミナ（character-spec 8.2e）。持久力・レベルは冒険者の値。重量比は、重さがつながるまで仮の固定値（loadRatio） ----
    staminaMul() { const r = this.loadRatio(), d = this.staminaDef; return r <= 1 ? d.loadMulUnder.base + d.loadMulUnder.slope * r : Math.min(d.loadMulOver.max, 1 + (r - 1) * d.loadMulOver.slope); },

    staminaCost(kind, weaponWeight = 0) {
        const d = this.staminaDef; if (!d) return 0;
        const base = kind === 'dash' ? d.dashCost : weaponWeight * d.attackCoef;
        return base * (this.gearStaminaRate?.(kind) ?? 1) * (this.accRate?.('staminaUse') ?? 1) * this.staminaMul() / (1 + (this.player.abilities?.end ?? 14) * d.enduranceDivisor);
    },

    // 消費する。足りないとき（切れている・0 になる）は、false（ダッシュなどを止める）
    useStamina(amount) {
        const p = this.player;
        if (!this.staminaDef || p.staminaExhausted) return !this.staminaDef;
        const veil = p.buffs?.staminaCostRate;   // エナジーヴェール: 消費が減る
        p.stamina = Math.max(0, p.stamina - amount * (veil?.t > 0 ? veil.rate : 1));
        p.staminaPause = Math.max(p.staminaPause ?? 0, this.staminaDef.regenPause);   // 敵に回復を止められている間は、短くしない
        if (p.stamina <= 0) p.staminaExhausted = true;
        return true;
    },

    updateStamina(dt) {
        const p = this.player, d = this.staminaDef; if (!d) return;
        this.updateAccessoryRegen(dt);   // アクセサリの回復（珊瑚など）
        this.updateCurseGear?.(dt);   // 呪いの武器・防具（js/game/curseGear.js）
        for (const b of Object.values(p.buffs ?? {})) if (b.t > 0) b.t -= dt;   // 補助魔法の効果の残り時間
        if (p.staminaPause > 0) { p.staminaPause -= dt; return; }
        const ratio = this.loadRatio(), regen = ((p.abilities?.end ?? 14) * d.regenEnd + (p.level ?? 1) * d.regenLevel) / (ratio > 1 ? this.staminaMul() : 1);   // 重量比が 1 を超えるときは、倍率 m で割る
        const boost = p.buffs?.staminaRegenRate;   // 疲労回復の香: 自然回復が増える
        p.stamina = Math.min(p.maxStamina, p.stamina + regen * (boost?.t > 0 ? boost.rate : 1) * dt);
        if (p.staminaExhausted && p.stamina >= p.maxStamina * d.resumeRatio) p.staminaExhausted = false;
    },

    updateNpcs(dt) {
        for (const n of this.npcs ?? []) {
            n.floorY = this.getFloorHeight(n.x, n.z, this.levelOfFloorY(n.floorY));
            n.update(dt, (x, z, r) => this.isNpcBlocked(n, x, z, r));
        }
    },

    // 近くの村人のセリフ（いなければ null）。話し始めた（人かセリフが変わった）ときに、話し声の効果音（1 文字ごとのピッ）を鳴らす。話し終わったら止める
    nearbyNpcSpeech() {
        let found = null, foundNpc = null, foundHead = '';
        for (const n of this.npcs ?? []) {
            const brief = this.forcedBrief?.(n) ?? this.storyBrief?.(n);
            if (brief) n.currentLine = brief;   // 強制依頼の依頼主は、依頼の話をする（js/game/forcedQuest.js）。会いに行く相手・魔女のイベントは js/game/parley.js
            const s = n.speechFor(this.player, this.heroTalk?.(n) ?? this.rumorTalk?.(n));   // パブの噂は js/game/rumor.js。離れた村人のセリフも、ここでリセットされる
            if (s !== null && found === null) { foundNpc = n; foundHead = s; found = n.shopId ? `${s}\n${this.shops?.[n.shopId]?.coach ? '【Eキー】馬車の受付' : n.shopId === 'coach_road' ? '【Eキー】御者と話す' : this.shops?.[n.shopId]?.routes ? '【Eキー】乗船の受付' : this.shops?.[n.shopId]?.deck ? '【Eキー】船頭と話す' : this.shops?.[n.shopId]?.inn ? '【Eキー】宿泊の受付' : this.shops?.[n.shopId]?.smith ? '【Eキー】鍛冶屋のメニュー' : (this.shops?.[n.shopId]?.guild || this.shops?.[n.shopId]?.merchantGuild) ? '【Eキー】ギルドのメニュー' : this.shops?.[n.shopId]?.training ? '【Eキー】訓練所のメニュー' : '【Eキー】取引メニューを表示'}` : s; }   // 店主には、最下行に操作の案内を添える
        }
        if (foundNpc) {
            this.questOnMeet?.(foundNpc);   // 会いに行く依頼（visit）: 話しかけられる距離に入った
            if (this._talkNpc !== foundNpc || this._talkLine !== foundNpc.currentLine) {
                this._talkNpc?.release?.();   // 別の人に話しかけたなら、前の人は、また動ける
                this._talkNpc = foundNpc; this._talkLine = foundNpc.currentLine;
                this.sound?.playTalk?.(foundNpc.currentLine, foundNpc.name);
                foundNpc.hold?.(talkDuration(foundHead));   // 話している間（セリフが出ている間）は、立ち止まる
            }
        } else if (this._talkNpc) {
            this._talkNpc.release?.();   // 離れたら、また動ける
            this._talkNpc = null; this._talkLine = null;
            this.sound?.stopTalk?.();
        }
        return found;
    },

    // Player interaction with nearest Chest or Door (triggered by pressing E)
    interactNearestObject() {
        // 0. 店主に話しかける（売買のメニューを開く）
        for (const n of this.npcs ?? []) {
            if (n.shopId && Math.hypot(this.player.x - n.x, this.player.z - n.z) <= (n.speechRadius ?? 3)) {
                this.openShopMenu(n.shopId);
                return true;
            }
        }
        // 0a. ギルドの依頼の掲示板（近くにあれば、依頼の一覧のメニューを開く。js/game/quest.js）
        if (this.nearQuestBoard()) { this.openShopMenu('quest_board'); return true; }
        const spot = this.nearSpot?.();   // 転送の魔法陣・癒やしの泉（js/game/deepDungeon.js）
        if (spot) { this.openShopMenu(spot.shopId); return true; }
        // 0b. 話しかけた住民が、襲撃者（ambush）だった: 正体を現して、襲いかかる
        for (const n of this.npcs ?? []) {
            if (n.ambush && Math.hypot(this.player.x - n.x, this.player.z - n.z) <= 3.0) {
                this.revealAmbusher(n);
                return true;
            }
        }
        // 1. Check Treasure Chests
        if (this.chests && this.chests.length > 0) {
            for (const ch of this.chests) {
                if (ch.isOpen || !ch.group.visible) continue;
                const dist = Math.hypot(this.player.x - ch.x, this.player.z - ch.z);
                if (dist <= ch.radius + 1.2 && this.sameFloorAs(ch.floorY)) {
                    if (this.inspectChestFirst(ch)) return true;   // スカウト系: 開ける前に、1 回だけ調べる（次に押すと開ける）
                    this.tryOpenChest(ch);   // 装置（鍵・罠）があれば、選ぶ画面を出す（js/game/chestLock.js）
                    return true;
                }
            }
        }
        // 2. 採取ポイント（草・きのこ・鉱石など。js/game/gather.js）
        if (this.tryGather()) return true;
        return false;
    },

    // 宝箱を、開ける前に調べる（スカウト系の職業だけ。1 つの宝箱につき 1 回。調べたら、次に押すと開ける）。true なら、この押下は「調べた」ので、開けない
    //   わかった: ミミックか、安全かが分かる（ミミックと分かれば、奇襲を受けない）／ わからなかった: 何も起きない（次は、そのまま開ける）／ 失敗: 罠の発動（ミミックなら、奇襲を受けて開く）
    inspectChestFirst(chest) {
        if (chest.inspectTried) return false;
        const r = inspectChest(this, chest.rank);
        if (!r) return false;   // スカウト系でない: 判定できない（そのまま開ける）
        chest.inspectTried = true;
        if (r.kind === 'know') {
            chest.inspected = true;
            this.addPopup(chest.isMimic ? '調べた：ミミックだ！ 内容がわかった' : this.chestInspectText(chest), chest.isMimic ? '#facc15' : '#4ade80');
            return true;
        }
        if (r.kind === 'fail' && chest.isMimic) {   // 失敗＝罠の発動
            this.addPopup('調べに失敗した！', '#ef4444');
            this.openChest(chest);
            return true;
        }
        if (r.kind === 'fail' && this.chestInspectFail(chest)) return true;   // ミミックでない箱の失敗: 罠などの装置が作動する（なければ、下の表示）
        this.addPopup('よく分からなかった…', '#94a3b8');
        return true;
    },

    // Open chest or trigger Mimic encounter
    openChest(chest) {
        if (chest.isOpen) return;
        chest.isOpen = true;
        this.deepChestOpened?.(chest);   // 深いダンジョン: 開けた数を覚える（js/game/deepDungeon.js）
        this.placedChestOpened?.(chest);   // 置いてある宝箱: 開けた時刻を覚える（js/game/placedChest.js）
        chest.targetLidAngle = -Math.PI * 0.55; // Flip lid wide open!
        chest.respawnTimer = 0;
        this.theftOpened?.(chest);   // 人の宝箱: 見られていれば、守衛が来る（js/game/theft.js）
        if (chest.lost) { this.sound.playChestOpen(); this.addPopup('中身は、壊れてしまった…', '#94a3b8'); return; }   // 装置が作動して、中身がなくなった（js/game/chestLock.js）
        if (chest.enemyDrop || (chest.rankLoot && !chest.isMimic)) { this.openEnemyChest(chest); return; }   // 敵が落とした宝箱と、置いてある宝箱・作り直す階の宝箱（箱のランクの中身。js/game/enemyChest.js）

        if (chest.isMimic) {
            // MIMIC TRAP!
            this.sound.playMimicGrowl();

            // 調べて内容がわかっていれば（chest.inspected）、奇襲は受けない。調べていない・わからなかった・失敗・スカウト系でない、は、奇襲される（ユーザー指示 2026-12-08。数値は草案）
            if (chest.inspected) {
                this.addPopup('ミミックだと分かっていた！ 構えて戦える', '#facc15');
            } else {
                this.sound.playHurt();
                this.flashDamageScreen();
                const biteDamage = mimicBite(chest.rank);
                this.playerTakeDamage(biteDamage, new THREE.Vector3(0, 0, 0));
                this.particles.spawnBurst(chest.x, 1.2, chest.z, 0xdc2626, 20, 5.0);
                this.addPopup(`ガブッ！ミミックの奇襲！ -${biteDamage}`, '#ef4444');
            }

            // Hide stationary chest object & disable solid collider so mimic and player can move freely
            chest.group.visible = false;
            if (chest.collider) {
                chest.collider.disabled = true;
            }

            const mimicDef = (this.enemyDefinitions && this.enemyDefinitions.mimic) ? this.enemyDefinitions.mimic : {
                name: '人喰い箱ミミック',
                maxHp: 75,
                speed: 2.2,
                attackPower: 18,
                exp: 80,
                radius: 0.95
            };
            const scaled = mimicDefFor(mimicDef, chest.rank);   // 化けた宝箱のランクで、強さを変える（虹色は S ランクの相当。草案）
            const m = new Monster('mimic', chest.x, chest.z, this.textures, scaled);
            // On mimic defeat: gives high rewards
            m.exp = scaled.exp || 80;
            this.monsters.push(m);
            this.scene.add(m.sprite);
            this.notifyEnemyEngaged(m);

        } else {
            // NORMAL TREASURE CHEST!
            this.sound.playChestOpen();
            this.sound.playItemGet();

            // Gold / sparkles burst out of chest
            this.particles.spawnBurst(chest.x, 0.8, chest.z, 0xfbbf24, 22, 4.0);

            // Roll loot from lootTable
            const lootItem = chest.lootTable[Math.floor(Math.random() * chest.lootTable.length)];
            if (lootItem.type === 'gold') {
                const roll = Math.floor(Math.random() * (lootItem.max - lootItem.min + 1)) + lootItem.min, amount = this.chestGold?.(roll) ?? roll;
                this.player.gold = (this.player.gold || 0) + amount;
                this.addPopup(`宝箱発見！ ${amount}G 入手！`, '#facc15');
            } else if (lootItem.type === 'heal_potion') {
                const healAmt = lootItem.heal || 40;
                this.player.hp = Math.min(this.player.maxHp, this.player.hp + healAmt);
                this.particles.spawnBurst(this.player.x, 1.0, this.player.z, 0x22c55e, 14, 3.0);
                this.addPopup(`宝箱発見！ HP薬で+${healAmt}回復！`, '#22c55e');
            } else if (lootItem.type === 'spell') {   // 魔法の取得（lootTable の { type: 'spell', spellId }）。すでに覚えていれば、何も起きない
                const r = this.learnSpell(lootItem.spellId);
                this.particles.spawnBurst(this.player.x, 1.0, this.player.z, 0xa78bfa, 14, 3.0);
                this.addPopup(r.ok ? `宝箱発見！ ${r.message}！` : `宝箱発見！ ${r.message}`, '#a78bfa');
            } else if (lootItem.type === 'mp_potion') {
                const healAmt = lootItem.heal || 30;
                this.player.mp = Math.min(this.player.maxMp, this.player.mp + healAmt);
                this.particles.spawnBurst(this.player.x, 1.0, this.player.z, 0x38bdf8, 14, 3.0);
                this.addPopup(`宝箱発見！ MP薬で+${healAmt}回復！`, '#38bdf8');
            }
        }
    },

    // 店のメニュー（「買う」「売る」→「販売一覧」）。品揃え・価格は shops.json のダミー。買う・売るは js/game/inventory.js・gear.js・sell.js
    //   extra: 追加の状態。live: true なら、開いている間も時間が進む（宝箱の装置の画面。js/game/chestLock.js）
    openShopMenu(shopId, extra = {}) {
        if (this.beingChased?.() && !extra.chest && !extra.loot) { this.addPopup('守衛に追われていて、それどころではない！', '#f87171'); return; }   // js/game/theft.js
        this.shopMenu = { ...extra, shopId, screen: 'top', index: 0, note: '', ...this.guildVisit?.(shopId), ...this.parleyStart?.(shopId) };   // 冒険者ギルドの受付: 強制依頼・直接依頼が来ることがある（js/game/directQuest.js）
        for (const k of Object.keys(this.keys)) this.keys[k] = false;   // 押しっぱなしの移動キーを止める
        // 選ぶメニューは、画面の中央（#shopMenu）、相手の言葉・結果は、一番下の会話の枠（#talk。js/playUi.js と同じ場所）に出す（ユーザー決定 2026-12-29）
        //   時間が進む画面（宝箱の装置）だけは、近づく敵が見えるように、これまでどおり、会話の枠に全部出す
        this.shopTalkEl = document.getElementById('talk');
        this.shopMenuEl = this.shopMenu.live ? this.shopTalkEl : document.getElementById('shopMenu');
        this.shopTalkEl.style.display = this.shopMenuEl.style.display = 'flex';
        const stack = document.getElementById('bottomStack')?.classList;
        stack?.add('talking'); stack?.toggle('shopping', !this.shopMenu.live);
        this.ui?.setPaused();
        this.renderShopMenu();
    },

    closeShopMenu() {
        this.shopMenu = null;
        for (const el of [this.shopMenuEl, this.shopTalkEl]) if (el) { el.style.display = 'none'; el.innerHTML = ''; }
        document.getElementById('bottomStack')?.classList.remove('talking', 'shopping');
        this.ui?.setPaused();
    },

    // 画面ごとの選択肢（label, 選んだときの動き）
    shopMenuChoices() {
        const m = this.shopMenu, shop = this.shops?.[m.shopId] ?? {};
        if (m.chest) return this.chestChoices(m);   // 宝箱の装置（js/game/chestLock.js）
        if (m.loot) return this.theftChoices(m);   // 人の宝箱を開ける前の確認（js/game/theft.js）
        if (shop.training) return this.trainingChoices(m);   // 職業訓練所（js/game/training.js）
        if (shop.board) return this.questBoardChoices(m);   // 依頼の掲示板（js/game/quest.js）
        if (shop.parley && ['top', 'fight', 'reveal'].includes(m.screen)) return this.parleyChoices(m, shop);   // 話せる相手（沼城のノーライフキング。js/game/parley.js）。取引は、下の 'buy' 画面
        if (shop.merchantGuild) return this.merchantGuildChoices(m);   // 商人ギルドの受付（js/game/guild.js）
        if (shop.guild) return this.guildChoices(m);   // 冒険者ギルドの受付（セーブ。js/game/guild.js）
        if (shop.deck) return this.shipDeckChoices();   // 襲われた船の船頭（js/game/shipRaid.js）
        if (shop.warp) return this.warpChoices(m);   // 転送の魔法陣（js/game/deepDungeon.js）
        if (shop.smith) return this.smithChoices(m);   // 鍛冶屋の強化（js/game/smith.js）
        if (m.screen === 'weight') return this.equipShopChoices(m);   // 武器・防具の、重さを選ぶ画面（js/game/equipShop.js）
        if (m.screen === 'buy') {
            // 販売一覧は 1 画面に SHOP_PAGE_SIZE 件ずつ。多いときはページ送り（←→ か「次のページ」）
            const all = this.shopGoods(m, shop), pages = Math.max(1, Math.ceil(all.length / SHOP_PAGE_SIZE));
            m.page = Math.min(m.page ?? 0, pages - 1);
            const goods = all.slice(m.page * SHOP_PAGE_SIZE, (m.page + 1) * SHOP_PAGE_SIZE)
                .map(g => g.equipId
                    ? { icon: g.equipId, label: `${this.equipDefOf(g.equipId).def.name}　重さ ${this.equipDefOf(g.equipId).range[0]}〜${this.equipDefOf(g.equipId).range[1]}${this.isOwned(g.equipId) ? '（持っている）' : ''}`, act: () => { m.screen = 'weight'; m.good = g; m.weight = this.jobBuyWeight(g.equipId); m.index = 0; m.note = ''; } }   // 武器・防具は、重さを選んで買う（equipShop.js）
                    : g.spellId
                    ? { icon: g.spellId, label: `${g.name}　${g.price}G${this.isSpellLearned(g.spellId) ? '（覚えた）' : this.spellBuyBlock(g, shop) ? `（${shop.groupNames?.[g.requires.group] ?? '特定'}の職業のみ）` : ''}`, act: () => { m.note = this.buySpell(g, shop).message; } }   // 魔法は、買って覚える
                    : g.accessoryId ? this.accessoryGood(m, g)
                    : g.itemId
                        ? { icon: g.itemId, label: `${g.name}　${this.shopPrice?.(g.price) ?? g.price}G（所持 ${this.itemCount(g.itemId)}）`, act: () => { m.note = this.buyItem(g).message; } }   // 道具は、買って持ち物に入れる
                        : { label: `${g.name}　${g.price}G`, act: () => { m.note = `（ダミー）${g.name}の購入は準備中です`; } });
            const turn = (d) => () => { m.page += d; m.index = 0; m.note = ''; };
            if (m.page > 0) goods.push({ label: '◀ 前のページ', act: turn(-1) });
            if (m.page < pages - 1) goods.push({ label: '次のページ ▶', act: turn(1) });
            return [...goods, { label: 'もどる', act: () => { m.screen = 'top'; m.index = 0; m.note = ''; } }];
        }
        if (m.screen === 'identify') return this.identifyChoices(m);   // 鑑定（js/game/unidentified.js）
        if (m.screen === 'sell' || m.screen === 'sellQty') return this.sellChoices(m, shop);   // 売る（js/game/sell.js）
        if (m.screen === 'rumor' || m.screen === 'rumorInfo') return this.rumorChoices(m);   // パブの情報（js/game/rumor.js）
        if (shop.inn) {   // 宿屋: 泊まる（HP・MP・スタミナの全回復。宿代は、場所で変わる）
            const price = this.innPrice(shop);
            return [{ label: shop.restLabel ?? `泊まる　${price}G`, act: () => { const r = this.stayAtInn(shop); m.note = r.message; } },
                ...(this.rumorEntry?.(m) ?? []),
                { label: 'やめる', act: () => this.closeShopMenu() }];
        }
        if (shop.raid) return this.coachRoadChoices();   // 襲われた馬車の御者（js/game/coachRaid.js）
        if (shop.coach) return this.coachChoices(m, shop);   // 街道の馬車（js/game/coach.js）
        if (shop.routes) {   // 渡し場: 行き先と船賃の一覧（選ぶと、船賃を払って乗船）
            const g = this.player.gold ?? 0;
            return [...(this.escortChoices?.(m.shopId, shop.routes) ?? []), ...shop.routes.map(r => ({ label: `${r.name}　${r.price}G`, act: () => { m.note = this.boardFerry(r) ? '' : `お金が足りません（船賃 ${r.price}G・所持 ${g}G）`; } })),
                { label: 'やめる', act: () => this.closeShopMenu() }];
        }
        return [
            { label: '買う', act: () => { m.screen = 'buy'; m.special = false; m.page = 0; m.index = 0; m.note = ''; } },
            { label: '売る', act: () => { m.screen = 'sell'; m.index = 0; m.note = ''; } },
            ...(shop.identify ? [{ label: `鑑定する（未鑑定の品 ${this.unknownList().length} 個）`, act: () => { m.screen = 'identify'; m.index = 0; m.note = ''; } }] : []),
            ...(this.curseChoices?.(m, shop) ?? []),   // 神殿の解呪（js/game/curse.js）
            ...this.specialChoices(m, shop),   // 商人の特別品（js/game/merchantShop.js）
            { label: 'やめる', act: () => this.closeShopMenu() }
        ];
    },

    // 下の会話の枠に出す、相手の名前と言葉。操作の結果（m.note）があれば、それを、なければ、あいさつを出す
    shopSpeech(m, shop, title) {
        const place = shop.name ?? '店', who = (this.npcs ?? []).find((n) => n.shopId === m.shopId)?.name ?? place;
        const greet = !['top', 'reveal', 'fight'].includes(m.screen) ? '' : shop.training ? '何をする？' : String(title ?? '').startsWith(`${place}　`) ? title.slice(place.length + 1) : title === place ? '' : title;
        return { who, text: m.note || greet || (m.screen === 'rumor' ? 'どこの話が聞きたい？' : m.screen === 'rumorInfo' ? '噂帳に書いておきな。いつでも読み返せる。' : shop.inn ? '休んでいきますか？' : shop.smith ? this.smithSpeech(m) : shop.board && m.screen === 'detail' ? 'この依頼を受けますか？' : 'どれにしますか？') };
    },

    renderShopMenu() {
        const m = this.shopMenu;
        if (!m) return;
        const shop = this.shops?.[m.shopId] ?? {};
        const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const baseTitle = m.chest ? this.chestTitle(m) : m.loot ? this.theftTitle() : shop.training ? this.trainingTitle(m) : shop.board ? this.questBoardTitle(m) : shop.guild ? this.guildTitle(m) : shop.merchantGuild ? { top: this.heroGreet?.('merchantGuild') ?? '商人ギルド　いらっしゃいませ', sell: '素材を売る', sellQty: '素材を売る（個数）' }[m.screen] : { top: shop.title ?? (shop.raid ? this.coachRoadTitle() : shop.deck ? this.shipDeckTitle() : shop.routes ? 'どの船に乗船しますか？' : `${shop.name ?? '店'}　いらっしゃい！`), weight: '重さを選ぶ', buy: `${m.special ? '特別品' : '販売一覧'}（${(m.page ?? 0) + 1}/${Math.max(1, Math.ceil(this.shopGoods(m, shop).length / SHOP_PAGE_SIZE))}）`, sell: '売却（持ち物）', sellQty: '売却（個数）', identify: '鑑定する', rumor: '情報を買う', rumorInfo: '情報' }[m.screen];
        const title = (shop.parley && this.parleyTitle(m, shop)) || (shop.smith && this.smithTitle(m)) || baseTitle;   // 話せる相手は、top・fight の見出しが違う（js/game/parley.js）
        const choices = this.shopMenuChoices();
        const body = m.chest ? this.chestInfo(m) : shop.board ? this.questBoardInfo(m) : shop.guild ? this.guildInfo(m) : shop.smith ? this.smithInfo(m) : (m.screen === 'sell' || m.screen === 'sellQty') ? this.sellInfo(m, shop) : m.screen === 'weight' ? this.equipShopInfo(m) : m.screen === 'identify' ? this.identifyInfo() : m.screen === 'rumorInfo' ? this.rumorHtml(m.rumor, true) : '';
        const speechTop = ['top', 'reveal', 'fight'].includes(m.screen) && !shop.training;   // この画面の見出しは、相手の言葉。中央には、店の名前を出す
        const head = `<div class="who" style="flex:none">${esc(m.live ? title : speechTop ? shop.name ?? '店' : shop.training ? String(title).replace(/^何をする？/, shop.name) : title)}　<span style="color:#64748b;font-size:11px;font-weight:normal">↑↓ 選ぶ　Enter/E 決定　Esc 閉じる</span></div>`;
        const list = choices.map((c, i) => `<div data-i="${i}" style="padding:1px 10px;cursor:pointer;flex:none;${i === m.index ? 'background:#1e3a5f;border-radius:4px' : ''}">${i === m.index ? '▶ ' : '　'}${c.icon ? iconTag(this, c.icon, 20) : ''}${esc(c.label)}</div>`).join('');
        if (m.live) this.shopMenuEl.innerHTML = head + body + list + (m.note ? `<div style="color:#fbbf24;flex:none">${esc(m.note)}</div>` : '');
        else {
            const s = this.shopSpeech(m, shop, title);
            this.shopMenuEl.innerHTML = `${head}<div class="info">${body}</div><div class="list">${list}</div>`;
            this.shopTalkEl.innerHTML = `<div class="who">${esc(s.who)}</div><div style="white-space:pre-line;${m.note ? 'color:#fbbf24' : ''}">${esc(s.text)}</div>`;
        }
        this.shopMenuEl.querySelector(`[data-i="${m.index}"]`)?.scrollIntoView({ block: 'nearest' });
        // 宝箱の装置の画面: 新しいメッセージが出たときだけ、最下部のメッセージまでスクロールして見せる（枠が小さく、隠れるため）
        if (m.live && m.note && m.note !== m.noteShown) this.shopMenuEl.lastElementChild?.scrollIntoView({ block: 'nearest' });
        m.noteShown = m.note;
        if (!m.live) this.updateUI?.();   // メニューの間はゲームが止まり、左のパネル（GOLD・HP など）も止まるので、ここで書き直す
        this.shopMenuEl.querySelectorAll('[data-i]').forEach(d => {
            d.onclick = () => { m.index = Number(d.dataset.i); this.sound?.playUiSelect?.(); this.shopMenuChoices()[m.index].act(); this.renderShopMenu(); };
        });
    },

    shopMenuKey(e) {
        const m = this.shopMenu, n = this.shopMenuChoices().length;
        if (m.live && e.repeat && ['Enter', 'KeyE', 'Space'].includes(e.code)) { e.preventDefault(); return; }   // E の押しっぱなしで、鍵や MP を使わない
        if (e.code === 'ArrowUp' || e.code === 'KeyW') { m.index = (m.index + n - 1) % n; this.sound?.playUiMove?.(); }
        else if (e.code === 'ArrowDown' || e.code === 'KeyS') { m.index = (m.index + 1) % n; this.sound?.playUiMove?.(); }
        else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && (m.screen === 'weight' || m.screen === 'craftMake')) {   // 重さを 1 ずつ変える（買う・作る）
            const [lo, hi] = this.equipDefOf(m.good.equipId).range;
            m.weight = Math.max(lo, Math.min(hi, m.weight + (e.code === 'ArrowLeft' ? -1 : 1))); m.note = '';
        }
        else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && (m.screen === 'storeQty' || m.screen === 'takeQty')) this.guildQtyStep(m, e.code === 'ArrowLeft' ? -1 : 1);   // 預かりの個数（js/game/guildStorage.js）
        else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && m.screen === 'sellQty') {   // 売る個数を 1 ずつ変える
            m.qty = Math.max(1, Math.min(this.itemCount(m.sellId), (m.qty ?? 1) + (e.code === 'ArrowLeft' ? -1 : 1))); m.note = '';
        }
        else if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && m.screen === 'buy') {
            const all = this.shopGoods(m, this.shops?.[m.shopId]), pages = Math.ceil(all.length / SHOP_PAGE_SIZE);
            m.page = Math.max(0, Math.min(pages - 1, (m.page ?? 0) + (e.code === 'ArrowLeft' ? -1 : 1)));
            m.index = 0; m.note = '';
        }
        else if (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Space') { this.sound?.playUiSelect?.(); this.shopMenuChoices()[m.index].act(); }
        else if (e.code === 'Escape') { this.sound?.playUiCancel?.(); if (m.screen === 'top') this.closeShopMenu(); else if (m.screen === 'sellQty' || m.screen === 'storeQty' || m.screen === 'takeQty') { m.screen = { sellQty: 'sell', storeQty: 'store', takeQty: 'take' }[m.screen]; m.index = 0; m.note = ''; } else { m.screen = this.shops?.[m.shopId]?.smith ? this.smithBack(m) : 'top'; m.index = 0; m.note = ''; } }
        else return;
        e.preventDefault();
        this.renderShopMenu();
    },
};
