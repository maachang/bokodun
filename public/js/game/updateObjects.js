// 扉・宝箱・案内の表示・マップの端・ポータルの毎フレームの更新。GameEngine のメソッド（this は GameEngine。game.js が、クラスの定義のあとで、GameEngine.prototype へ組み込む）。
// 元は public/js/game/updateWorld.js（長すぎて、編集の誤りが増えるため分割した）
import { clampToWorld, edgeCrossing } from '/js/world.js';
import { MIMIC_RESPAWN_RATE } from '/js/game/mimic.js';

export const updateObjectMethods = {
    updateDoors(dt) {
        if (this.doors && this.doors.length > 0) {
            for (const d of this.doors) {
                const distToPlayer = Math.hypot(this.player.x - d.x, this.player.z - d.z);
                // Open door when approaching within 2.4 units, close when far away (>3.2 units)
                // 扉が自分の前側（向いている側）にあるときだけ開く。後ろ向きに近づいたり、後ろ移動（S / ↓）中は開かない
                const inFront = (d.x - this.player.x) * -Math.sin(this.player.angle) + (d.z - this.player.z) * -Math.cos(this.player.angle) > 0;
                if (!d.isOpen && this.gateBarred?.(d)) {   // 封印の扉: ボスを倒すまで、開かない（js/game/deepDungeon.js）
                    // 閉まったまま。案内は、画面下の帯（updateGuidance の gateNotice）
                } else if (distToPlayer < 2.4 && !d.isOpen && inFront && !this.keys.backward && d.link?.nextMap && this.shopClosed?.(d.link)) {   // 営業時間外の店: 扉は閉まったまま
                    // 閉まったまま。案内は、画面下の帯（updateGuidance の closedDoorNotice）に、近くにいる間、出し続ける
                } else if (distToPlayer < 2.4 && !d.isOpen && inFront && !this.keys.backward) {
                    d.isOpen = true;
                    d.targetY = d.openY;
                    this.sound.playDoorOpen();
                    this.addPopup('扉が開いた！', '#fef08a');
                    // Disable collider while door is open
                    d.collider.disabled = true;
                } else if (!d.isOpen && this.guardAtDoor?.(d)) {   // 守衛が通る（js/game/theft.js）
                    d.isOpen = true; d.targetY = d.openY; d.collider.disabled = true;
                    this.sound.playDoorOpen();
                } else if (distToPlayer > 3.4 && d.isOpen && !this.guardAtDoor?.(d)) {
                    d.isOpen = false;
                    this.sound?.playDoorClose?.();
                    d.targetY = d.baseY;
                    d.collider.disabled = false;
                }

                // Smooth slide animation (raising up into the ceiling)
                d.mesh.position.y += (d.targetY - d.mesh.position.y) * 8 * dt;

                // 行き先つきの扉: 開いた扉のマスの中へ入ったら移動
                if (d.link.nextMap && d.isOpen && !this.keys.backward &&   // 後ろ移動で扉の中へ入っても移動しない
                    
                    Math.abs(this.player.x - d.x) < d.half && Math.abs(this.player.z - d.z) < d.half) {
                    this.sound.playLevelClear();
                    this.addPopup(d.link.message ?? '次のエリアへ', '#fef08a');
                    this.enterMap(d.link.nextMap, d.link);
                    return true;
                }
            }
        }
        return false;
    },

    updateChests(dt) {
        let nearChestInteractable = false;
        this.updateChestMenu(dt);   // 装置を外している間の時間（js/game/chestLock.js）
        if (this.chests && this.chests.length > 0) {
            for (const ch of this.chests) {
                // Smooth opening/closing lid rotation
                ch.currentLidAngle += (ch.targetLidAngle - ch.currentLidAngle) * 8 * dt;
                ch.lidPivot.rotation.x = ch.currentLidAngle;
                if (ch.sprite && ch.openLook) {   // 画像の宝箱: 開けたら「開いた画像」に入れ替える（閉じたときは戻す）
                    const look = ch.isOpen ? ch.openLook : ch.closedLook;
                    if (ch.sprite.material.map !== look.map) {
                        ch.sprite.material.map = look.map;
                        ch.sprite.material.needsUpdate = true;
                        ch.sprite.scale.set(look.w, look.h, 1);
                    }
                }

                // Handle Respawn timer if open
                if (ch.isOpen && !ch.isDestroyed) {
                    if (this.chestRefillDue(ch, dt)) {
                        // Reclose lid and refill treasure!
                        ch.isOpen = false;
                        ch.targetLidAngle = 0;
                        ch.respawnTimer = 0;
                        ch.inspected = false; ch.inspectTried = false;   // 調べた結果は、リポップで消える
                        ch.devices = null; ch.lost = false;   // 装置は、リポップのたびに決め直す
                        if (ch.sprite && !ch.fixedMimic) ch.isMimic = !ch.placed && Math.random() < MIMIC_RESPAWN_RATE;   // 画像の宝箱: リポップのたびに、一定の確率でミミックになる（見た目は同じ。ユーザー指示 2026-12-08。確率は草案）。位置の決まった置き箱（placed）は化けない
                        if (!ch.group.visible) {
                            ch.group.visible = true; // Make visible again if mimic was defeated
                        }
                        if (ch.collider) {
                            ch.collider.disabled = false;
                        }
                    }
                }

                // Check distance to prompt player interaction
                const distToChest = Math.hypot(this.player.x - ch.x, this.player.z - ch.z);
                if (distToChest < ch.radius + 0.8 && !ch.isOpen && ch.group.visible && this.sameFloorAs(ch.floorY)) {
                    nearChestInteractable = true;
                }
            }
        }
        return { nearChestInteractable };
    },

    updateGuidance(nearChestInteractable) {
        let activeSignMessage = null;
        let activeSignIcon = '📜';
        if (nearChestInteractable) {
            activeSignMessage = '【Eキー】宝箱を開ける';
        } else if ((activeSignMessage = this.nearbyNpcSpeech()) !== null) {
            activeSignIcon = '💬';
        } else if ((activeSignMessage = this.closedDoorNotice?.() ?? null) !== null) {   // 営業時間外の店の扉の近く（js/game/life.js）
            activeSignIcon = '🚪';
        } else if ((activeSignMessage = this.gateNotice?.() ?? null) !== null) {   // 封印の扉（js/game/deepDungeon.js）
            activeSignIcon = '🔒';
        } else if ((activeSignMessage = this.spotNotice?.() ?? null) !== null) {   // 転送の魔法陣・癒やしの泉
            activeSignIcon = '✨';
        } else if (this.signposts && this.signposts.length > 0) {
            for (const s of this.signposts) {
                const distToSign = Math.hypot(this.player.x - s.x, this.player.z - s.z);
                const triggerDist = s.radius || 2.4;
                if (distToSign < triggerDist) {
                    activeSignMessage = s.message;
                    break;
                }
            }
        }
        this.updateSignpostBanner(activeSignMessage, activeSignIcon, activeSignIcon === '💬');   // 村人のセリフは、1 文字ずつ出す
        this.updateCompass();
        this.updateClockHud?.();
    },

    updateWorldEdge(dt) {
        const worldMap = this.currentMapData;
        if (this.world && worldMap?.layout && !this.nav.busy && this.world.grid?.some(r => r.includes(this.currentMapId))) {
            const ts = worldMap.tileSize || 4;
            const W = worldMap.layout[0].length * ts, D = worldMap.layout.length * ts;
            const cl = clampToWorld(this.world, this.currentMapId, this.player.x, this.player.z, W, D, this.player.radius);
            this.player.x = cl.x; this.player.z = cl.z;
            const cross = edgeCrossing(this.world, this.currentMapId, this.player.x, this.player.z, W, D);
            if (cross && cross.mapId) {
                this.loadMap(cross.mapId, { keepStack: true, edgeBlend: true, spawn: { x: cross.x / ts - 0.5, z: cross.z / ts - 0.5, angle: this.player.angle } });
                return true;
            }
        }
        // 端の移動のあと、空・霧・光の色を、数秒かけて、新しいマップの色にする
        if (this.envBlend) {
            this.envBlend.t += dt;
            const k = Math.min(1, this.envBlend.t / this.envBlend.dur);
            this.applyEnvBlend(k);
            if (k >= 1) this.envBlend = null;
        }
        return false;
    },

    updatePortals(dt) {
        for (const portal of this.portals) {
            if (portal.mesh) portal.mesh.rotation.y += dt * 2;
            const reached = portal.halfSize
                ? Math.abs(this.player.x - portal.x) < portal.halfSize && Math.abs(this.player.z - portal.z) < portal.halfSize   // 門のマス（四角）
                : Math.hypot(this.player.x - portal.x, this.player.z - portal.z) < portal.radius;                                  // 筒のポータル（円）
            if (reached) {
                if (portal.link.type === 'stairs') this.sound.playStairs?.(portal.link.direction === 'down' ? 'down' : 'up');   // 階段: 足音が上る・下りる（audioUi.js）
                else this.sound.playLevelClear();
                this.addPopup(portal.link.message ?? 'ステージクリア！次のエリアへ', portal.link.color ?? '#38bdf8');
                this.enterMap(portal.link.nextMap, portal.link);
                return true;
            }
        }
        return false;
    },
};
