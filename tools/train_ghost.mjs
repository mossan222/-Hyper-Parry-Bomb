#!/usr/bin/env node
/**
 * ============================================================================
 * HYPER PARRY BOMB — ゴーストAI 12パラメータ 高速自己対戦・進化計算トレーナー
 * ============================================================================
 *
 * 【安全ガード（オンライン汚染・ローカルデータ保護）】
 * - 完全ローカル独立実行（Firebase SDK・ネットワーク通信は一切使用しない）
 * - shareEnabled は常に false に強制固定
 * - uploadOwnCloudGhost() 等のクラウド同期メソッドはすべて無害なダミー化
 * - ブラウザの localStorage (hyper_parry_bomb_ghost_v1) には一切アクセスしない
 * - index.html 本体は一切変更しない
 *
 * 使い方:
 *   node tools/train_ghost.mjs [--pop 16] [--gen 20] [--seed 20261206] [--bench 400]
 */

// ============================================================================
// 1. オンライン汚染防止の自動安全ガード
// ============================================================================
const SAFETY_GUARD = Object.freeze({
  shareEnabled: false,
  firebaseDisabled: true,
  networkAccessAllowed: false,
  localStorageAccessAllowed: false,
});

/**
 * クラウド同期を完全に遮断するダミー GhostAIManager ガード
 * トレーニング中に外部通信やローカルデータ破壊が起きないことを保証する。
 */
class SafeOfflineGhostGuard {
  constructor() {
    this.shareEnabled = false;
    this.net = null;
    this.storageKey = null;
  }

  setShareEnabled() {
    this.shareEnabled = false;
    return Promise.resolve(false);
  }

  uploadOwnCloudGhost() {
    // 安全ガード: Firebase (rooms/_ghosts) への書き込みを完全無効化
    return Promise.resolve(false);
  }

  deleteOwnCloudGhost() {
    return Promise.resolve(false);
  }

  syncOwnCloudGhost() {
    return Promise.resolve(false);
  }

  fetchGlobalGhosts() {
    return Promise.resolve([]);
  }

  save() {
    // 安全ガード: localStorage への書き込みを完全無効化
  }
}

const offlineGuard = new SafeOfflineGhostGuard();
offlineGuard.setShareEnabled(true); // 強制的に false のままになることを確認
if (offlineGuard.shareEnabled !== false || SAFETY_GUARD.shareEnabled !== false) {
  throw new Error('安全ガード異常: shareEnabled が false に固定されていません。実行を中断します。');
}

// ============================================================================
// 2. 定数・12パラメータ定義・既存プリセット（index.html L9495-9524 と同一）
// ============================================================================
const PARAM_KEYS = Object.freeze([
  'retreatBias',
  'aggroBias',
  'strafeFreq',
  'centerBias',
  'justGreed',
  'whiffRate',
  'speedComposure',
  'dashUsage',
  'cdEscapeRate',
  'justDodgeGreed',
  'itemGreed',
  'passTendency',
]);

/** 既存の公式ベンチマーク・プリセット4体 */
const GHOST_PRESET_PROFILES = [
  {
    id: 'preset_breaker',
    name: 'ブレイカー',
    isPreset: true,
    retreatBias: 0.22, aggroBias: 0.86, strafeFreq: 0.55, centerBias: 0.60,
    justGreed: 0.68, whiffRate: 0.14, speedComposure: 0.72,
    dashUsage: 0.48, cdEscapeRate: 0.62, justDodgeGreed: 0.35,
    itemGreed: 0.45, passTendency: 0.30,
  },
  {
    id: 'preset_phantom',
    name: 'ファントム',
    isPreset: true,
    retreatBias: 0.80, aggroBias: 0.34, strafeFreq: 0.76, centerBias: 0.65,
    justGreed: 0.42, whiffRate: 0.09, speedComposure: 0.78,
    dashUsage: 0.86, cdEscapeRate: 0.88, justDodgeGreed: 0.80,
    itemGreed: 0.55, passTendency: 0.50,
  },
  {
    id: 'preset_sniper',
    name: 'スナイパー',
    isPreset: true,
    retreatBias: 0.48, aggroBias: 0.58, strafeFreq: 0.34, centerBias: 0.74,
    justGreed: 0.88, whiffRate: 0.12, speedComposure: 0.86,
    dashUsage: 0.42, cdEscapeRate: 0.55, justDodgeGreed: 0.65,
    itemGreed: 0.38, passTendency: 0.25,
  },
  {
    id: 'preset_trickster',
    name: 'トリックスター',
    isPreset: true,
    retreatBias: 0.52, aggroBias: 0.68, strafeFreq: 0.88, centerBias: 0.48,
    justGreed: 0.52, whiffRate: 0.16, speedComposure: 0.66,
    dashUsage: 0.70, cdEscapeRate: 0.72, justDodgeGreed: 0.55,
    itemGreed: 0.92, passTendency: 0.78,
  },
];

/** 1v1 アイテム戦で使用する本家準拠アイテム定義 */
const VERSUS_ITEMS = {
  fake_drop:   { id: 'fake_drop',   cat: 'shot' },
  overdrive:   { id: 'overdrive',   cat: 'shot' },
  stealth:     { id: 'stealth',     cat: 'shot' },
  blink_shot:  { id: 'blink_shot',  cat: 'shot' },
  wide_parry:  { id: 'wide_parry',  cat: 'buff' },
  barrier:     { id: 'barrier',     cat: 'buff' },
  zero_cd:     { id: 'zero_cd',     cat: 'buff' },
  target_swap: { id: 'target_swap', cat: 'instant' },
  double_bomb: { id: 'double_bomb', cat: 'instant' },
};
const ITEM_KEYS = Object.keys(VERSUS_ITEMS);

// ============================================================================
// 3. 決定論的乱数生成器（Mulberry32）およびパラメータ補助関数
// ============================================================================
function createRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampParam(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0.05, Math.min(0.95, Math.round(n * 1000) / 1000));
}

function gaussian(rng) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function cloneParams(profile) {
  const out = {};
  for (const k of PARAM_KEYS) out[k] = clampParam(profile[k]);
  return out;
}

function randomParams(rng) {
  const out = {};
  for (const k of PARAM_KEYS) {
    out[k] = clampParam(0.05 + rng() * 0.90);
  }
  return out;
}

function paramDistance(a, b) {
  let sum = 0;
  for (const k of PARAM_KEYS) {
    const d = (a[k] || 0) - (b[k] || 0);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

// ============================================================================
// 4. 高速ヘッドレス物理＆ゴーストAIシミュレータ（index.html 忠実再現）
// ============================================================================
const ARENA_W = 1280;
const ARENA_H = 720;
const DT = 1 / 60;
const MAX_MATCH_SEC = 45; // 異常長期戦の上限（引き分け防止のため終了時は残機・速度等で判定）

/**
 * 2体のゴーストAIによる 1v1 高速シミュレーションを1試合実行する
 *
 * @param {object} profileA - ファイターAの12パラメータ
 * @param {object} profileB - ファイターBの12パラメータ
 * @param {object} opts - { rng, itemsEnabled, firstTargetIndex, skill }
 * @returns {object} { winner: 'A'|'B'|'DRAW', rallies, parriesA, justA, parriesB, justB, dodgesA, dodgesB, duration }
 */
function simulateDuel(profileA, profileB, opts) {
  const rng = opts.rng;
  const itemsEnabled = !!opts.itemsEnabled;
  const skill = opts.skill ?? 0.70;
  const mode = itemsEnabled ? 'versus' : 'duel';

  const makeFighter = (id, x, y, profile) => ({
    id,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: 20,
    parryRadius: 86,
    justRadius: 48,
    maxCooldown: 0.6,
    alive: true,
    lives: 1,
    invulnTimer: 0,
    dodgeInvulnTimer: 0,
    cooldown: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashVx: 0,
    dashVy: 0,
    heldItem: null,
    wideParryTimer: 0,
    barrierTimer: 0,
    zeroCdTimer: 0,
    zeroCdUses: 0,
    skill,
    aim: 0,
    aiStrafeAngle: rng() * Math.PI * 2,
    aiStrafeTimer: 0.5 + rng(),
    aiSideDir: rng() < 0.5 ? 1 : -1,
    ghostProfile: profile,
    // 統計カウンタ
    parries: 0,
    justParries: 0,
    whiffs: 0,
    justDodges: 0,
    itemsPicked: 0,
  });

  const cx = ARENA_W / 2;
  const cy = ARENA_H / 2;
  const dxDuel = Math.min(300, ARENA_W * 0.25);

  const fA = makeFighter('A', cx - dxDuel, cy, profileA);
  const fB = makeFighter('B', cx + dxDuel, cy, profileB);
  const fighters = [fA, fB];

  const firstTarget = opts.firstTargetIndex === 0 ? fA : opts.firstTargetIndex === 1 ? fB : (rng() < 0.5 ? fA : fB);

  const createBomb = (target, initSpeed = 280) => {
    const angle = rng() * Math.PI * 2;
    return {
      x: cx,
      y: cy,
      vx: Math.cos(angle) * initSpeed,
      vy: Math.sin(angle) * initSpeed,
      speed: initSpeed,
      radius: 15,
      targetId: target.id,
      lastHitterId: null,
      hitGraceTimer: 0,
      hitCount: 0,
      fakeDropArmed: false,
      fakeDropTimer: 0,
      fakeDropOwnerId: null,
      stealthActive: false,
      overdriveActive: false,
      blinkTimer: 0,
      blinkOwnerId: null,
      chaseTime: 0,
      turnRate: 5.5,
      curveBoostTimer: 0,
      lostTargetTimer: 0,
      isPass: false,
    };
  };

  const bombs = [createBomb(firstTarget, 280)];
  const items = [];
  let itemSpawnTimer = itemsEnabled ? (2.5 + rng() * 2.5) : 9999;
  let rallies = 0;

  const getParryRadius = (f) => f.parryRadius * (f.wideParryTimer > 0 ? 1.4 : 1.0);
  const getJustRadius = (f) => f.justRadius * (f.wideParryTimer > 0 ? 1.4 : 1.0);
  const canBombThreaten = (b, f) => !!(b && f && f.alive && b.targetId === f.id);

  const moveFighter = (f) => {
    f.x += f.vx * DT;
    f.y += f.vy * DT;
    const margin = f.radius + 16;
    if (f.x < margin) f.x = margin;
    else if (f.x > ARENA_W - margin) f.x = ARENA_W - margin;
    if (f.y < margin) f.y = margin;
    else if (f.y > ARENA_H - margin) f.y = ARENA_H - margin;
  };

  const executeDash = (f, dirAngle) => {
    if (!f.alive || f.dashCooldown > 0) return;
    let isJustDodge = false;
    const dodgedBombs = [];
    const justDodgeBase = Math.max(115, getParryRadius(f) * 1.28);
    for (let i = 0; i < bombs.length; i++) {
      const b = bombs[i];
      if (b.targetId !== f.id) continue;
      const d = Math.hypot(b.x - f.x, b.y - f.y);
      const speedBonus = Math.min(45, b.speed * 0.045);
      if (d <= justDodgeBase + b.radius + speedBonus) {
        isJustDodge = true;
        dodgedBombs.push(b);
      }
    }
    if (isJustDodge) {
      f.justDodges++;
      for (let i = 0; i < dodgedBombs.length; i++) {
        dodgedBombs[i].lostTargetTimer = 0.5;
      }
      f.dodgeInvulnTimer = 0.38;
    }
    const dashSpeed = isJustDodge ? 1120 : 1050;
    f.dashTimer = 0.16;
    f.dashCooldown = isJustDodge ? 2.2 : 3.0;
    f.dashVx = Math.cos(dirAngle) * dashSpeed;
    f.dashVy = Math.sin(dirAngle) * dashSpeed;
  };

  const executeParry = (f, isJust, b) => {
    f.parries++;
    if (isJust) f.justParries++;
    rallies++;

    let usedShotItem = null;
    if (itemsEnabled && f.heldItem) {
      usedShotItem = f.heldItem;
      f.heldItem = null;
    }

    const baseBoost = isJust ? 115 : 68;
    const isOverdrive = usedShotItem === 'overdrive';
    const speedBoost = isOverdrive ? baseBoost * 3 : baseBoost;
    const maxSpdCap = isOverdrive ? 1680 : 1450;
    b.speed = Math.min(maxSpdCap, b.speed + speedBoost);

    const nextTarget = f.id === 'A' ? fB : fA;
    b.targetId = nextTarget.id;
    b.lostTargetTimer = 0;
    b.lastHitterId = f.id;
    b.hitGraceTimer = 0.28;
    b.hitCount++;

    b.fakeDropTimer = 0;
    b.fakeDropArmed = false;
    b.fakeDropOwnerId = null;
    b.stealthActive = false;
    b.overdriveActive = false;
    b.blinkTimer = 0;
    b.blinkOwnerId = null;
    b.chaseTime = 0;

    if (usedShotItem === 'fake_drop') {
      b.fakeDropArmed = true;
      b.fakeDropOwnerId = f.id;
    } else if (usedShotItem === 'overdrive') {
      b.overdriveActive = true;
    } else if (usedShotItem === 'stealth') {
      b.stealthActive = true;
    } else if (usedShotItem === 'blink_shot') {
      b.blinkTimer = 0.09;
      b.blinkOwnerId = f.id;
    }

    const launchAngle = Math.atan2(nextTarget.y - b.y, nextTarget.x - b.x) + (rng() - 0.5) * 0.45;
    b.vx = Math.cos(launchAngle) * b.speed;
    b.vy = Math.sin(launchAngle) * b.speed;
  };

  const tryParryWhiffOrHit = (f) => {
    if (!f.alive || f.cooldown > 0 || bombs.length === 0) return;
    const pRad = getParryRadius(f);
    const jRad = getJustRadius(f);
    let chosenBomb = null;
    let chosenDist = Infinity;
    for (let i = 0; i < bombs.length; i++) {
      const b = bombs[i];
      if (!canBombThreaten(b, f)) continue;
      const d = Math.hypot(b.x - f.x, b.y - f.y);
      if (d <= pRad + b.radius && d < chosenDist) {
        chosenDist = d;
        chosenBomb = b;
      }
    }
    if (chosenBomb) {
      const isJust = chosenDist <= jRad + chosenBomb.radius;
      executeParry(f, isJust, chosenBomb);
    } else {
      if (f.zeroCdTimer > 0) {
        f.zeroCdUses++;
        f.cooldown = 0;
        if (f.zeroCdUses >= 20) {
          f.zeroCdTimer = 0;
          f.zeroCdUses = 0;
        }
        return;
      }
      f.whiffs++;
      f.cooldown = f.maxCooldown;
    }
  };

  /**
   * index.html L17909-18121 の updateGhostCPU を1v1環境で忠実に再現
   */
  const updateGhostCPU = (cpu) => {
    const g = cpu.ghostProfile;
    if (cpu.dashTimer > 0) {
      cpu.vx = cpu.dashVx;
      cpu.vy = cpu.dashVy;
      moveFighter(cpu);
      return;
    }

    cpu.aiStrafeTimer -= DT;
    if (cpu.aiStrafeTimer <= 0) {
      const baseInt = 1.15 - g.strafeFreq * 0.78;
      cpu.aiStrafeTimer = Math.max(0.22, baseInt * (0.65 + rng() * 0.7));
      cpu.aiStrafeAngle = rng() * Math.PI * 2;
      cpu.aiSideDir = rng() < 0.5 ? 1 : -1;
    }
    const sideDir = cpu.aiSideDir || 1;
    const speed = 255 + cpu.skill * 68;
    let tx = Math.cos(cpu.aiStrafeAngle);
    let ty = Math.sin(cpu.aiStrafeAngle);

    const threats = [];
    for (let i = 0; i < bombs.length; i++) {
      if (canBombThreaten(bombs[i], cpu)) threats.push(bombs[i]);
    }
    if (threats.length > 1) {
      threats.sort((a, c) => Math.hypot(a.x - cpu.x, a.y - cpu.y) - Math.hypot(c.x - cpu.x, c.y - cpu.y));
    }
    const activeB = threats[0] || bombs[0] || null;
    const canDash = cpu.dashCooldown <= 0;
    const nearWall = cpu.x < 85 || cpu.x > ARENA_W - 85 || cpu.y < 85 || cpu.y > ARENA_H - 85;

    if (activeB) {
      const dx = activeB.x - cpu.x;
      const dy = activeB.y - cpu.y;
      const dist = Math.hypot(dx, dy) || 1;
      const isTargeted = threats.length > 0;
      const cpuPRad = getParryRadius(cpu);
      const cpuJRad = getJustRadius(cpu);

      const pressure = Math.min(
        1,
        Math.max(0, (activeB.speed - 520) / 900) * 0.55 + (threats.length >= 2 ? 0.35 : 0)
      );
      const nerves = pressure * (1 - g.speedComposure);

      if (isTargeted) {
        const bx = dx / dist;
        const by = dy / dist;
        const perpX = -by * sideDir;
        const perpY = bx * sideDir;
        const radialPush = (0.48 - g.retreatBias) * 1.45;
        const strafeW = 0.55 + g.strafeFreq * 0.55;
        tx = bx * radialPush + perpX * strafeW;
        ty = by * radialPush + perpY * strafeW;

        // 回避（DASH / JUST DODGE）判断
        if (canDash) {
          const justDodgeReach = Math.max(115, cpuPRad * 1.28) + activeB.radius + Math.min(45, activeB.speed * 0.045);
          let dashAngle = null;

          if (cpu.cooldown > 0 && dist < cpuPRad * 1.45 + activeB.radius) {
            if (rng() < (0.35 + g.cdEscapeRate * 0.65) * Math.min(1, DT * 16)) {
              const toCx = cx - cpu.x;
              const toCy = cy - cpu.y;
              const cLen = Math.hypot(toCx, toCy) || 1;
              dashAngle = Math.atan2(perpY * 0.75 + (toCy / cLen) * 0.55, perpX * 0.75 + (toCx / cLen) * 0.55);
            }
          } else if (
            (threats.length >= 2 && Math.hypot(threats[1].x - cpu.x, threats[1].y - cpu.y) < 230) ||
            (nearWall && dist < 175)
          ) {
            if (rng() < (g.cdEscapeRate * 0.7 + g.dashUsage * 0.3) * Math.min(1, DT * 8)) {
              dashAngle = Math.atan2(cy - cpu.y, cx - cpu.x);
            }
          } else if (
            (activeB.speed > 640 || activeB.fakeDropTimer > 0) &&
            dist <= justDodgeReach &&
            dist > cpu.radius + activeB.radius + 10
          ) {
            const jdProb = (g.justDodgeGreed * 0.65 + g.dashUsage * 0.35) * (activeB.fakeDropTimer > 0 ? 1.25 : 0.75);
            if (rng() < jdProb * Math.min(1, DT * 10)) {
              dashAngle = Math.atan2(perpY * 0.8 + by * 0.35, perpX * 0.8 + bx * 0.35);
            }
          }

          if (dashAngle !== null) {
            executeDash(cpu, dashAngle);
            return;
          }
        }

        // パリィ判断
        if (cpu.cooldown <= 0) {
          const hitCount = activeB.hitCount || 0;
          if (hitCount > 0 && dist > cpuPRad + activeB.radius + 8 && dist < cpuPRad + activeB.radius + 58) {
            const fakeBait = activeB.fakeDropTimer > 0 ? 2.8 : 1.0;
            const whiffProb = (g.whiffRate * 0.45 + nerves * 0.35) * fakeBait;
            if (rng() < whiffProb * DT * 2.2) {
              tryParryWhiffOrHit(cpu);
            }
          } else if (dist <= cpuPRad + activeB.radius) {
            if (hitCount === 0) {
              if (dist <= cpuPRad * 0.76 + activeB.radius || rng() < DT * 24) {
                const isJust = dist <= cpuJRad + activeB.radius && rng() < (0.15 + g.justGreed * 0.45);
                executeParry(cpu, isJust, activeB);
              }
            } else {
              const wantJust = g.justGreed > 0.35 && rng() < (g.justGreed * (1 - nerves * 0.45));
              const inJustZone = dist <= cpuJRad + activeB.radius;
              const dangerClose = dist <= cpu.radius + activeB.radius + Math.max(16, activeB.speed * 0.032);
              const shouldSwing =
                dangerClose ||
                inJustZone ||
                (!wantJust && dist <= cpuPRad * (0.72 + nerves * 0.22) + activeB.radius);

              if (shouldSwing) {
                const baseRate = 20 + g.speedComposure * 14;
                const speedPenalty = Math.max(0, (activeB.speed - (460 + g.speedComposure * 180)) / 1350);
                const successChance = Math.min(0.97, Math.max(0.22, (0.58 + g.speedComposure * 0.32) - speedPenalty));
                if (rng() < successChance * (DT * baseRate)) {
                  const isJust = inJustZone && rng() < Math.min(0.92, 0.25 + g.justGreed * 0.65);
                  executeParry(cpu, isJust, activeB);
                }
              }
            }
          }
        }
      } else {
        // 非ターゲット時: アイテム回収 vs 敵へ詰めて圧かけ vs 中央維持
        let chasedItem = false;
        if (mode === 'versus' && items.length > 0 && g.itemGreed > 0.22) {
          let nearIt = null;
          let nearD = 9999;
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const d = Math.hypot(it.x - cpu.x, it.y - cpu.y);
            if (d < nearD) {
              nearD = d;
              nearIt = it;
            }
          }
          if (nearIt && nearD < 220 + g.itemGreed * 340) {
            tx = (nearIt.x - cpu.x) / (nearD || 1);
            ty = (nearIt.y - cpu.y) / (nearD || 1);
            chasedItem = true;
          }
        }

        if (!chasedItem) {
          const focusEnemy = cpu.id === 'A' ? fB : fA;
          if (focusEnemy.alive && g.aggroBias > 0.52) {
            const ex = focusEnemy.x - cpu.x;
            const ey = focusEnemy.y - cpu.y;
            const ed = Math.hypot(ex, ey) || 1;
            const idealDist = 270 - g.aggroBias * 110;
            if (ed > idealDist) {
              tx = (ex / ed) * 0.8 + Math.cos(cpu.aiStrafeAngle) * 0.35;
              ty = (ey / ed) * 0.8 + Math.sin(cpu.aiStrafeAngle) * 0.35;
            } else {
              tx = (-ey / ed) * sideDir * 0.85;
              ty = (ex / ed) * sideDir * 0.85;
            }
          } else {
            const toCx = cx - cpu.x;
            const toCy = cy - cpu.y;
            const cDist = Math.hypot(toCx, toCy) || 1;
            if (cDist > 260 - g.centerBias * 130) {
              tx = (toCx / cDist) * (0.6 + g.centerBias * 0.5) + Math.cos(cpu.aiStrafeAngle) * 0.3;
              ty = (toCy / cDist) * (0.6 + g.centerBias * 0.5) + Math.sin(cpu.aiStrafeAngle) * 0.3;
            }
          }
        }
      }
    }

    // 壁際からの押し戻し
    const wallPad = 105 + g.centerBias * 35;
    if (cpu.x < wallPad) tx += ((wallPad - cpu.x) / wallPad) * 2.2;
    else if (cpu.x > ARENA_W - wallPad) tx -= ((cpu.x - (ARENA_W - wallPad)) / wallPad) * 2.2;
    if (cpu.y < wallPad) ty += ((wallPad - cpu.y) / wallPad) * 2.2;
    else if (cpu.y > ARENA_H - wallPad) ty -= ((cpu.y - (ARENA_H - wallPad)) / wallPad) * 2.2;

    const len = Math.hypot(tx, ty) || 1;
    cpu.vx = (tx / len) * speed;
    cpu.vy = (ty / len) * speed;
    moveFighter(cpu);
  };

  const updateItems = () => {
    if (!itemsEnabled) return;
    itemSpawnTimer -= DT;
    if (itemSpawnTimer <= 0) {
      if (items.length < 3) {
        const padX = 140;
        const padY = 115;
        let bestX = cx;
        let bestY = cy;
        for (let attempt = 0; attempt < 10; attempt++) {
          const ix = padX + rng() * (ARENA_W - padX * 2);
          const iy = padY + rng() * (ARENA_H - padY * 2);
          const tooClose =
            Math.hypot(fA.x - ix, fA.y - iy) < 105 ||
            Math.hypot(fB.x - ix, fB.y - iy) < 105 ||
            items.some((it) => Math.hypot(it.x - ix, it.y - iy) < 120);
          if (!tooClose) {
            bestX = ix;
            bestY = iy;
            break;
          }
        }
        const pool = bombs.length >= 2 ? ITEM_KEYS.filter((k) => k !== 'double_bomb') : ITEM_KEYS;
        const itemType = pool[Math.floor(rng() * pool.length)];
        items.push({ type: itemType, x: bestX, y: bestY, radius: 19, life: 18 });
      }
      itemSpawnTimer = 6.0 + rng() * 4.0;
    }

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.life -= DT;
      if (it.life <= 0) {
        items.splice(i, 1);
        continue;
      }
      const def = VERSUS_ITEMS[it.type];
      for (let j = 0; j < fighters.length; j++) {
        const f = fighters[j];
        if (!f.alive) continue;
        if (def.cat === 'shot' && f.heldItem) continue;
        if (Math.hypot(f.x - it.x, f.y - it.y) <= f.radius + it.radius + 8) {
          items.splice(i, 1);
          f.itemsPicked++;
          if (def.cat === 'shot') {
            f.heldItem = def.id;
          } else if (def.id === 'wide_parry') {
            f.wideParryTimer = 8.0;
          } else if (def.id === 'barrier') {
            f.barrierTimer = 10.0;
          } else if (def.id === 'zero_cd') {
            f.zeroCdTimer = 8.0;
            f.zeroCdUses = 0;
            f.cooldown = 0;
          } else if (def.id === 'target_swap') {
            const other = f.id === 'A' ? fB : fA;
            for (let k = 0; k < bombs.length; k++) {
              if (bombs[k].targetId === f.id) {
                bombs[k].targetId = other.id;
                bombs[k].chaseTime = 0;
              }
            }
          } else if (def.id === 'double_bomb' && bombs.length < 5) {
            const other = f.id === 'A' ? fB : fA;
            bombs.push(createBomb(other, 300));
          }
          break;
        }
      }
    }
  };

  let elapsed = 0;
  let winner = 'DRAW';
  const maxSteps = Math.round(MAX_MATCH_SEC / DT);

  for (let step = 0; step < maxSteps; step++) {
    elapsed += DT;

    // タイマー更新＆AI行動（更新順序の偏りをなくすためステップごとに先後を交互化）
    const order = (step & 1) === 0 ? [fA, fB] : [fB, fA];
    for (let i = 0; i < 2; i++) {
      const f = order[i];
      if (f.cooldown > 0) f.cooldown = Math.max(0, f.cooldown - DT);
      if (f.wideParryTimer > 0) f.wideParryTimer = Math.max(0, f.wideParryTimer - DT);
      if (f.barrierTimer > 0) f.barrierTimer = Math.max(0, f.barrierTimer - DT);
      if (f.zeroCdTimer > 0) {
        f.zeroCdTimer = Math.max(0, f.zeroCdTimer - DT);
        if (f.zeroCdTimer <= 0) f.zeroCdUses = 0;
      }
      if (f.dodgeInvulnTimer > 0) f.dodgeInvulnTimer = Math.max(0, f.dodgeInvulnTimer - DT);
      if (f.dashCooldown > 0) f.dashCooldown = Math.max(0, f.dashCooldown - DT);
      if (f.dashTimer > 0) f.dashTimer = Math.max(0, f.dashTimer - DT);
      updateGhostCPU(f);
    }

    updateItems();

    // ボム物理更新
    for (let bi = 0; bi < bombs.length; bi++) {
      const b = bombs[bi];
      const target = b.targetId === 'A' ? fA : fB;
      const isTargetLost = b.lostTargetTimer > 0;
      if (isTargetLost) {
        b.lostTargetTimer = Math.max(0, b.lostTargetTimer - DT);
      }

      // BLINK SHOT ワープ
      if (!isTargetLost && b.blinkTimer > 0 && target.alive) {
        b.blinkTimer -= DT;
        if (b.blinkTimer <= 0) {
          b.blinkTimer = 0;
          const angFromTarget = Math.atan2(b.y - target.y, b.x - target.x);
          const warpDist = getParryRadius(target) + b.radius + 115;
          const m = b.radius + 14;
          b.x = Math.max(m, Math.min(ARENA_W - m, target.x + Math.cos(angFromTarget) * warpDist));
          b.y = Math.max(m, Math.min(ARENA_H - m, target.y + Math.sin(angFromTarget) * warpDist));
          const toTargetAng = Math.atan2(target.y - b.y, target.x - b.x);
          b.vx = Math.cos(toTargetAng) * b.speed;
          b.vy = Math.sin(toTargetAng) * b.speed;
        }
      }

      if (target.alive && !isTargetLost) {
        if (!(b.fakeDropTimer > 0)) {
          b.chaseTime += DT;
          if (b.chaseTime >= 3.0) {
            b.speed = Math.min(1450, b.speed + 125 * DT);
          }
        }

        const desiredAngle = Math.atan2(target.y - b.y, target.x - b.x);
        const currentAngle = Math.atan2(b.vy, b.vx);
        const diff = Math.atan2(Math.sin(desiredAngle - currentAngle), Math.cos(desiredAngle - currentAngle));
        const turnMult = b.curveBoostTimer > 0 ? 0.55 : 1.0;
        if (b.curveBoostTimer > 0) b.curveBoostTimer -= DT;
        const chaseTurnBonus = b.chaseTime > 3.0 ? Math.min(4.5, (b.chaseTime - 3.0) * 1.1) : 0;
        const maxTurn = (b.turnRate + chaseTurnBonus + b.speed * 0.0045) * turnMult * DT;
        const newAngle = currentAngle + Math.max(-maxTurn, Math.min(maxTurn, diff));
        b.vx = Math.cos(newAngle) * b.speed;
        b.vy = Math.sin(newAngle) * b.speed;

        const distToTarget = Math.hypot(target.x - b.x, target.y - b.y);
        const tParryRad = getParryRadius(target);

        if (b.stealthActive && distToTarget <= tParryRad + b.radius + 110) {
          b.stealthActive = false;
        }
        if (b.fakeDropArmed && target.id !== b.fakeDropOwnerId) {
          if (distToTarget <= tParryRad + b.radius + 54) {
            b.fakeDropArmed = false;
            b.fakeDropTimer = 0.4;
          }
        }
      }

      const speedMult = b.fakeDropTimer > 0 ? 0.1 : 1.0;
      if (b.fakeDropTimer > 0) b.fakeDropTimer = Math.max(0, b.fakeDropTimer - DT);

      b.x += b.vx * speedMult * DT;
      b.y += b.vy * speedMult * DT;

      const m = b.radius + 8;
      if (b.x < m) { b.x = m; b.vx = Math.abs(b.vx); }
      if (b.x > ARENA_W - m) { b.x = ARENA_W - m; b.vx = -Math.abs(b.vx); }
      if (b.y < m) { b.y = m; b.vy = Math.abs(b.vy); }
      if (b.y > ARENA_H - m) { b.y = ARENA_H - m; b.vy = -Math.abs(b.vy); }

      if (b.hitGraceTimer > 0) b.hitGraceTimer = Math.max(0, b.hitGraceTimer - DT);

      // 直撃判定
      if (target.alive && target.dodgeInvulnTimer <= 0 && target.invulnTimer <= 0) {
        const dist = Math.hypot(b.x - target.x, b.y - target.y);
        if (dist <= b.radius + target.radius - 3) {
          if (target.barrierTimer > 0) {
            target.barrierTimer = 0;
            executeParry(target, false, b);
          } else {
            target.alive = false;
            winner = target.id === 'A' ? 'B' : 'A';
            break;
          }
        }
      }
    }

    if (winner !== 'DRAW') break;
  }

  return {
    winner,
    rallies,
    duration: elapsed,
    parriesA: fA.parries,
    justA: fA.justParries,
    whiffsA: fA.whiffs,
    dodgesA: fA.justDodges,
    parriesB: fB.parries,
    justB: fB.justParries,
    whiffsB: fB.whiffs,
    dodgesB: fB.justDodges,
  };
}

/**
 * 2体の間で指定試合数のシリーズ戦を実行（先攻後攻・アイテム有無を公平に配分）
 */
function playSeries(profileA, profileB, gamesPerMode, rng, skill = 0.70) {
  let winsA = 0;
  let winsB = 0;
  let draws = 0;
  let pureWinsA = 0;
  let pureGames = 0;
  let itemWinsA = 0;
  let itemGames = 0;
  let totalRallies = 0;
  let totalParriesA = 0;
  let totalJustA = 0;
  let totalDodgesA = 0;

  for (const itemsEnabled of [false, true]) {
    const count = itemsEnabled ? gamesPerMode.item : gamesPerMode.pure;
    for (let i = 0; i < count; i++) {
      const res = simulateDuel(profileA, profileB, {
        rng,
        itemsEnabled,
        firstTargetIndex: i & 1, // 先攻・後攻を厳密に半々
        skill,
      });
      if (res.winner === 'A') {
        winsA++;
        if (itemsEnabled) itemWinsA++;
        else pureWinsA++;
      } else if (res.winner === 'B') {
        winsB++;
      } else {
        draws++;
      }
      if (itemsEnabled) itemGames++;
      else pureGames++;
      totalRallies += res.rallies;
      totalParriesA += res.parriesA;
      totalJustA += res.justA;
      totalDodgesA += res.dodgesA;
    }
  }

  const totalGames = pureGames + itemGames;
  return {
    totalGames,
    winsA,
    winsB,
    draws,
    winRateA: totalGames > 0 ? (winsA + draws * 0.5) / totalGames : 0,
    pureWinRateA: pureGames > 0 ? pureWinsA / pureGames : 0,
    itemWinRateA: itemGames > 0 ? itemWinsA / itemGames : 0,
    avgRally: totalGames > 0 ? totalRallies / totalGames : 0,
    totalParriesA,
    totalJustA,
    justRateA: totalParriesA > 0 ? totalJustA / totalParriesA : 0,
    avgDodgesA: totalGames > 0 ? totalDodgesA / totalGames : 0,
  };
}

// ============================================================================
// 5. 進化計算エンジン（エリート保存 + BLX-α/一様交叉 + 適応的突然変異）
// ============================================================================
function crossover(parentA, parentB, rng) {
  const child = {};
  const useBlx = rng() < 0.7;
  for (const k of PARAM_KEYS) {
    if (useBlx) {
      const lo = Math.min(parentA[k], parentB[k]);
      const hi = Math.max(parentA[k], parentB[k]);
      const span = hi - lo;
      const alpha = 0.25;
      const val = (lo - span * alpha) + rng() * (span * (1 + 2 * alpha));
      child[k] = clampParam(val);
    } else {
      child[k] = clampParam(rng() < 0.5 ? parentA[k] : parentB[k]);
    }
  }
  return child;
}

function mutate(params, rng, sigma, mutRate) {
  const out = cloneParams(params);
  for (const k of PARAM_KEYS) {
    if (rng() < mutRate) {
      if (rng() < 0.08) {
        // 局所解脱出のためのランダム再探索
        out[k] = clampParam(0.05 + rng() * 0.90);
      } else {
        out[k] = clampParam(out[k] + gaussian(rng) * sigma);
      }
    }
  }
  return out;
}

function tournamentSelect(population, rng, k = 3) {
  let best = null;
  for (let i = 0; i < k; i++) {
    const cand = population[Math.floor(rng() * population.length)];
    if (!best || cand.fitness > best.fitness) best = cand;
  }
  return best;
}

function evaluateGeneration(population, gen, cfg, rng) {
  const n = population.length;
  const stats = population.map(() => ({
    rrWins: 0,
    rrGames: 0,
    benchWins: 0,
    benchGames: 0,
    benchPureWins: 0,
    benchPureGames: 0,
    benchItemWins: 0,
    benchItemGames: 0,
    rallies: 0,
    gamesForRally: 0,
    parries: 0,
    justParries: 0,
  }));

  // 1) 集団内 総当たり 1v1（各ペア: 純粋2戦 + アイテム2戦 = 4戦）
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (const itemsEnabled of [false, true]) {
        const pairGames = itemsEnabled ? cfg.rrItemGames : cfg.rrPureGames;
        for (let g = 0; g < pairGames; g++) {
          const res = simulateDuel(population[i].params, population[j].params, {
            rng,
            itemsEnabled,
            firstTargetIndex: g & 1,
            skill: 0.70,
          });
          stats[i].rrGames++;
          stats[j].rrGames++;
          if (res.winner === 'A') stats[i].rrWins++;
          else if (res.winner === 'B') stats[j].rrWins++;
          else {
            stats[i].rrWins += 0.5;
            stats[j].rrWins += 0.5;
          }
          stats[i].rallies += res.rallies;
          stats[j].rallies += res.rallies;
          stats[i].gamesForRally++;
          stats[j].gamesForRally++;
          stats[i].parries += res.parriesA;
          stats[i].justParries += res.justA;
          stats[j].parries += res.parriesB;
          stats[j].justParries += res.justB;
        }
      }
    }
  }

  // 2) 既存プリセット4体に対するベンチマーク 1v1
  for (let i = 0; i < n; i++) {
    for (let p = 0; p < GHOST_PRESET_PROFILES.length; p++) {
      const preset = GHOST_PRESET_PROFILES[p];
      const s = playSeries(
        population[i].params,
        preset,
        { pure: cfg.benchPureGames, item: cfg.benchItemGames },
        rng,
        0.70
      );
      stats[i].benchWins += s.winsA + s.draws * 0.5;
      stats[i].benchGames += s.totalGames;
      stats[i].benchPureWins += s.pureWinRateA * cfg.benchPureGames;
      stats[i].benchPureGames += cfg.benchPureGames;
      stats[i].benchItemWins += s.itemWinRateA * cfg.benchItemGames;
      stats[i].benchItemGames += cfg.benchItemGames;
      stats[i].rallies += s.avgRally * s.totalGames;
      stats[i].gamesForRally += s.totalGames;
      stats[i].parries += s.totalParriesA;
      stats[i].justParries += s.totalJustA;
    }
  }

  // 3) 適応度スコア計算（勝率最優先 + ジャスト率・ラリー安定性の軽微なボーナス）
  for (let i = 0; i < n; i++) {
    const st = stats[i];
    const rrWinRate = st.rrGames > 0 ? st.rrWins / st.rrGames : 0;
    const benchWinRate = st.benchGames > 0 ? st.benchWins / st.benchGames : 0;
    const avgRally = st.gamesForRally > 0 ? st.rallies / st.gamesForRally : 0;
    const justRate = st.parries > 0 ? st.justParries / st.parries : 0;
    const combinedWinRate = rrWinRate * 0.55 + benchWinRate * 0.45;
    const qualityBonus = justRate * 0.025 + Math.min(avgRally, 24) / 24 * 0.015;

    population[i].rrWinRate = rrWinRate;
    population[i].benchWinRate = benchWinRate;
    population[i].benchPureWinRate = st.benchPureGames > 0 ? st.benchPureWins / st.benchPureGames : 0;
    population[i].benchItemWinRate = st.benchItemGames > 0 ? st.benchItemWins / st.benchItemGames : 0;
    population[i].avgRally = avgRally;
    population[i].justRate = justRate;
    population[i].fitness = combinedWinRate + qualityBonus;
    population[i].gen = gen;
  }

  population.sort((a, b) => b.fitness - a.fitness);
  return population;
}

// ============================================================================
// 6. CLI パース & メイン実行フロー
// ============================================================================
function parseArgs(argv) {
  const cfg = {
    popSize: 16,
    generations: 25,
    seed: 20261206,
    rrPureGames: 4,     // 集団内総当たり: 純粋1v1 4戦/ペア
    rrItemGames: 4,     // 集団内総当たり: アイテム1v1 4戦/ペア
    benchPureGames: 16, // 各プリセットとの純粋1v1 16戦
    benchItemGames: 16, // 各プリセットとのアイテム1v1 16戦
    finalBenchPerPreset: 250, // 最終検証: 各プリセットに対し純粋250 + アイテム250 = 500戦（計2000戦/個体）
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = argv[i + 1];
    if (a === '--pop' && next) { cfg.popSize = Math.max(8, parseInt(next, 10) || 16); i++; }
    else if (a === '--gen' && next) { cfg.generations = Math.max(5, parseInt(next, 10) || 20); i++; }
    else if (a === '--seed' && next) { cfg.seed = parseInt(next, 10) || 20261206; i++; }
    else if (a === '--bench' && next) { cfg.finalBenchPerPreset = Math.max(40, parseInt(next, 10) || 200); i++; }
  }
  return cfg;
}

function pct(v) {
  return `${(v * 100).toFixed(1)}%`;
}

function main() {
  const startMs = Date.now();
  const cfg = parseArgs(process.argv);
  const rng = createRng(cfg.seed);

  console.log('========================================================================');
  console.log(' HYPER PARRY BOMB — Ghost AI 12パラメータ 高速自己対戦・進化計算');
  console.log('========================================================================');
  console.log(`[安全ガード] shareEnabled=${offlineGuard.shareEnabled} / Firebase通信=完全遮断 / localStorage=非アクセス`);
  console.log(`[設定] 個体数=${cfg.popSize}, 世代数=${cfg.generations}, Seed=${cfg.seed}`);
  console.log(`[1世代あたり試合数] 集団総当たり ${(cfg.popSize * (cfg.popSize - 1) / 2) * (cfg.rrPureGames + cfg.rrItemGames)} 戦 + プリセット戦 ${cfg.popSize * 4 * (cfg.benchPureGames + cfg.benchItemGames)} 戦`);
  console.log('');

  // 初期集団生成: 既存プリセット4体の変異種 + 完全ランダム個体で多様性を確保
  let population = [];
  for (let i = 0; i < GHOST_PRESET_PROFILES.length && population.length < cfg.popSize; i++) {
    population.push({
      id: `G0_P${i}`,
      params: mutate(GHOST_PRESET_PROFILES[i], rng, 0.14, 0.65),
      fitness: 0,
    });
  }
  while (population.length < cfg.popSize) {
    population.push({
      id: `G0_R${population.length}`,
      params: randomParams(rng),
      fitness: 0,
    });
  }

  const hallOfFame = [];
  const history = [];

  console.log('世代 | 最強Fitness | 総当たり勝率 | 対プリセット勝率(純粋/ｱｲﾃﾑ) | 平均ﾗﾘｰ | ｼﾞｬｽﾄ率 | 集団平均勝率');
  console.log('-----+-------------+--------------+-----------------------------+---------+---------+-------------');

  for (let gen = 1; gen <= cfg.generations; gen++) {
    evaluateGeneration(population, gen, cfg, rng);

    const best = population[0];
    const avgBenchWr = population.reduce((s, ind) => s + ind.benchWinRate, 0) / population.length;

    history.push({
      gen,
      bestFitness: best.fitness,
      bestRrWr: best.rrWinRate,
      bestBenchWr: best.benchWinRate,
      bestPureWr: best.benchPureWinRate,
      bestItemWr: best.benchItemWinRate,
      avgBenchWr,
      avgRally: best.avgRally,
      justRate: best.justRate,
    });

    // 殿堂入り候補を蓄積（上位2体）
    for (let k = 0; k < 2; k++) {
      hallOfFame.push({
        id: population[k].id,
        gen,
        params: cloneParams(population[k].params),
        trainFitness: population[k].fitness,
        trainBenchWr: population[k].benchWinRate,
      });
    }

    console.log(
      `${String(gen).padStart(4)} | ` +
      `${best.fitness.toFixed(4).padStart(11)} | ` +
      `${pct(best.rrWinRate).padStart(12)} | ` +
      `${pct(best.benchWinRate).padStart(7)} (${pct(best.benchPureWinRate)} / ${pct(best.benchItemWinRate)}) | ` +
      `${best.avgRally.toFixed(1).padStart(7)} | ` +
      `${pct(best.justRate).padStart(7)} | ` +
      `${pct(avgBenchWr).padStart(11)}`
    );

    if (gen === cfg.generations) break;

    // 次世代生成（エリート4体保持 + 交叉・適応的突然変異 + 新規移民1体）
    const progress = (gen - 1) / Math.max(1, cfg.generations - 1);
    const sigma = 0.14 * (1 - progress) + 0.035 * progress;
    const mutRate = 0.45 * (1 - progress) + 0.22 * progress;

    const nextPop = [];
    const eliteCount = 4;
    for (let e = 0; e < eliteCount; e++) {
      nextPop.push({
        id: `G${gen}_E${e}`,
        params: cloneParams(population[e].params),
        fitness: 0,
      });
    }

    // 局所最適に陥らないようランダム移民を1体投入
    nextPop.push({
      id: `G${gen}_IMM`,
      params: randomParams(rng),
      fitness: 0,
    });

    while (nextPop.length < cfg.popSize) {
      const p1 = tournamentSelect(population, rng, 3);
      const p2 = tournamentSelect(population, rng, 3);
      const child = mutate(crossover(p1.params, p2.params, rng), rng, sigma, mutRate);
      nextPop.push({
        id: `G${gen}_C${nextPop.length}`,
        params: child,
        fitness: 0,
      });
    }
    population = nextPop;
  }

  // ============================================================================
  // 7. 独立シードによる最終大規模ベンチマーク検証（過学習チェック）
  // ============================================================================
  console.log('\n========================================================================');
  console.log(` 最終厳密ベンチマーク検証（独立シード・各プリセット ${cfg.finalBenchPerPreset * 2} 戦 = 計 ${cfg.finalBenchPerPreset * 8} 戦/個体）`);
  console.log('========================================================================');

  // 最終世代の上位6体 + 殿堂入りのユニーク上位候補から最大8体を厳選して大規模評価
  const finalCandidates = [];
  const addCandidate = (cand) => {
    const tooClose = finalCandidates.some((c) => paramDistance(c.params, cand.params) < 0.12);
    if (!tooClose) finalCandidates.push(cand);
  };
  for (let i = 0; i < Math.min(6, population.length); i++) {
    addCandidate({ id: population[i].id, gen: cfg.generations, params: cloneParams(population[i].params) });
  }
  hallOfFame.sort((a, b) => b.trainFitness - a.trainFitness);
  for (const h of hallOfFame) {
    if (finalCandidates.length >= 10) break;
    addCandidate({ id: h.id, gen: h.gen, params: h.params });
  }

  const verifyRng = createRng((cfg.seed ^ 0x9e3779b9) >>> 0);
  const verified = [];

  for (const cand of finalCandidates) {
    const perPreset = {};
    let sumWin = 0;
    let sumPureWin = 0;
    let sumItemWin = 0;
    let sumRally = 0;
    let sumJust = 0;
    let sumDodge = 0;

    for (const preset of GHOST_PRESET_PROFILES) {
      const res = playSeries(
        cand.params,
        preset,
        { pure: cfg.finalBenchPerPreset, item: cfg.finalBenchPerPreset },
        verifyRng,
        0.70
      );
      perPreset[preset.id] = res;
      sumWin += res.winRateA;
      sumPureWin += res.pureWinRateA;
      sumItemWin += res.itemWinRateA;
      sumRally += res.avgRally;
      sumJust += res.justRateA;
      sumDodge += res.avgDodgesA;
    }

    const nP = GHOST_PRESET_PROFILES.length;
    verified.push({
      id: cand.id,
      gen: cand.gen,
      params: cand.params,
      overallWinRate: sumWin / nP,
      pureWinRate: sumPureWin / nP,
      itemWinRate: sumItemWin / nP,
      avgRally: sumRally / nP,
      justRate: sumJust / nP,
      avgDodges: sumDodge / nP,
      perPreset,
    });
  }

  verified.sort((a, b) => b.overallWinRate - a.overallWinRate || b.justRate - a.justRate);

  // 1位（絶対最強）と、スタイルが一定以上異なる上位2位を選出（すべて近い場合は単純2位）
  const champion1 = verified[0];
  let champion2 = verified.find((v, idx) => idx > 0 && paramDistance(v.params, champion1.params) >= 0.35);
  if (!champion2 && verified.length > 1) champion2 = verified[1];

  const printReport = (rankLabel, entry) => {
    console.log(`\n--- ${rankLabel} (${entry.id} / Gen ${entry.gen}) ---`);
    console.log(
      `総合勝率: ${pct(entry.overallWinRate)} ` +
      `(純粋1v1: ${pct(entry.pureWinRate)} / アイテム1v1: ${pct(entry.itemWinRate)}) | ` +
      `平均ラリー: ${entry.avgRally.toFixed(1)} | ジャスト率: ${pct(entry.justRate)} | 平均ジャスト回避: ${entry.avgDodges.toFixed(2)}回/試合`
    );
    for (const preset of GHOST_PRESET_PROFILES) {
      const r = entry.perPreset[preset.id];
      console.log(
        `  vs ${preset.name.padEnd(7, '　')}: 総合 ${pct(r.winRateA).padStart(6)} ` +
        `(純粋1v1 ${pct(r.pureWinRateA).padStart(6)} / アイテム1v1 ${pct(r.itemWinRateA).padStart(6)}) | ` +
        `平均ラリー ${r.avgRally.toFixed(1)}`
      );
    }
  };

  printReport('🏆 1位 最強個体（CHAMPION #1）', champion1);
  if (champion2) {
    printReport('🥈 2位 上位個体（CHAMPION #2）', champion2);
    // 1位 vs 2位 直接対決
    const h2h = playSeries(champion1.params, champion2.params, { pure: 200, item: 200 }, verifyRng, 0.70);
    console.log(`\n[直接対決 400戦] #1 vs #2: #1勝率 ${pct(h2h.winRateA)} (純粋 ${pct(h2h.pureWinRateA)} / アイテム ${pct(h2h.itemWinRateA)}) | 平均ラリー ${h2h.avgRally.toFixed(1)}`);
  }

  // 参考: 既存プリセット4体同士のベースライン総当たり勝率
  console.log('\n--- [参考] 既存プリセット4体同士の総当たり勝率（各ペア400戦） ---');
  for (let i = 0; i < GHOST_PRESET_PROFILES.length; i++) {
    let wSum = 0;
    let pSum = 0;
    let itSum = 0;
    for (let j = 0; j < GHOST_PRESET_PROFILES.length; j++) {
      if (i === j) continue;
      const r = playSeries(GHOST_PRESET_PROFILES[i], GHOST_PRESET_PROFILES[j], { pure: 200, item: 200 }, verifyRng, 0.70);
      wSum += r.winRateA;
      pSum += r.pureWinRateA;
      itSum += r.itemWinRateA;
    }
    console.log(
      `  ${GHOST_PRESET_PROFILES[i].name.padEnd(7, '　')}: 総合 ${pct(wSum / 3).padStart(6)} ` +
      `(純粋1v1 ${pct(pSum / 3).padStart(6)} / アイテム1v1 ${pct(itSum / 3).padStart(6)})`
    );
  }

  // ============================================================================
  // 8. GHOST_PRESET_PROFILES 追加用 JavaScript オブジェクト形式で出力
  // ============================================================================
  const formatPresetObj = (id, name, p) => [
    '  {',
    `    id: '${id}', name: '${name}', isPreset: true,`,
    `    retreatBias: ${p.retreatBias}, aggroBias: ${p.aggroBias}, strafeFreq: ${p.strafeFreq}, centerBias: ${p.centerBias},`,
    `    justGreed: ${p.justGreed}, whiffRate: ${p.whiffRate}, speedComposure: ${p.speedComposure},`,
    `    dashUsage: ${p.dashUsage}, cdEscapeRate: ${p.cdEscapeRate}, justDodgeGreed: ${p.justDodgeGreed},`,
    `    itemGreed: ${p.itemGreed}, passTendency: ${p.passTendency}`,
    '  }',
  ].join('\n');

  console.log('\n========================================================================');
  console.log(' GHOST_PRESET_PROFILES 追加用オブジェクト（コピー＆ペースト形式）');
  console.log('========================================================================');
  console.log(formatPresetObj('preset_overlord', 'オーバーロード', champion1.params) + ',');
  if (champion2) {
    console.log(formatPresetObj('preset_valkyrie', 'ヴァルキリー', champion2.params));
  }

  const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(2);
  console.log(`\n完了（所要時間: ${elapsedSec} 秒 / ネットワーク通信: 0 回 / index.html 変更: なし）`);
}

main();
