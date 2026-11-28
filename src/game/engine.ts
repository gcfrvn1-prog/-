import {
  ARENA_WIDTH,
  FIGHTER_H,
  FIGHTER_W,
  GROUND_Y,
  MAPS,
  type CarrotProjectile,
  type FighterState,
  type GameEvent,
  type GameState,
  type MapId,
  type PlayerId,
  type PlayerInput,
} from './types.ts';

const GRAVITY = 1580;
const MOVE_SPEED = 320;
const BLOCK_MOVE_SPEED = 140;
const JUMP_VELOCITY = -680;
const MELEE_WINDUP = 0.08;
const MELEE_DURATION = 0.28;
const MELEE_COOLDOWN = 0.36;
const MELEE_RANGE = 82;
const MELEE_DAMAGE = 14;
const THROW_COOLDOWN = 1.05;
const THROW_DAMAGE = 11;
const ULT_DAMAGE = 26;
const ROUND_TIME = 60;

export function emptyInput(): PlayerInput {
  return {
    left: false,
    right: false,
    jump: false,
    attack: false,
    throwCarrot: false,
    block: false,
    ult: false,
  };
}

function createFighter(id: PlayerId, prevStats?: { damageDealt: number; carrotHits: number }): FighterState {
  const isP1 = id === 1;
  return {
    id,
    name: isP1 ? 'Беркут' : 'Феникс',
    role: isP1 ? 'Спецназ (КТ)' : 'Повстанец (Т)',
    x: isP1 ? 210 : ARENA_WIDTH - 210,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    dir: isP1 ? 1 : -1,
    hp: 100,
    maxHp: 100,
    ult: 0,
    onGround: true,
    isBlocking: false,
    blockStamina: 100,
    attackTimer: 0,
    attackDuration: MELEE_DURATION,
    attackHitDone: false,
    isUltSwing: false,
    attackCooldown: 0,
    throwCooldown: 0,
    throwMaxCooldown: THROW_COOLDOWN,
    hitFlash: 0,
    stunTimer: 0,
    dashCooldown: 0,
    squashX: 1,
    squashY: 1,
    walkCycle: 0,
    damageDealt: prevStats?.damageDealt ?? 0,
    carrotHits: prevStats?.carrotHits ?? 0,
  };
}

export function createInitialGameState(mapId: MapId): GameState {
  return {
    mapId,
    phase: 'INTRO',
    phaseTimer: 1.4,
    round: 1,
    maxRounds: 3,
    roundTimer: ROUND_TIME,
    scores: [0, 0],
    fighters: [createFighter(1), createFighter(2)],
    projectiles: [],
    pickup: {
      active: false,
      x: ARENA_WIDTH / 2,
      y: 0,
      vy: 0,
      bobPhase: 0,
    },
    pickupSpawnTimer: 9,
    nextProjectileId: 1,
    matchWinner: 0,
    roundWinner: 0,
    lastEvents: [{ type: 'round_start' }],
  };
}

function resetRound(state: GameState): void {
  const f1Prev = { damageDealt: state.fighters[0].damageDealt, carrotHits: state.fighters[0].carrotHits };
  const f2Prev = { damageDealt: state.fighters[1].damageDealt, carrotHits: state.fighters[1].carrotHits };
  state.fighters = [createFighter(1, f1Prev), createFighter(2, f2Prev)];
  state.projectiles = [];
  state.pickup = { active: false, x: ARENA_WIDTH / 2, y: 0, vy: 0, bobPhase: 0 };
  state.pickupSpawnTimer = 8;
  state.roundTimer = ROUND_TIME;
  state.roundWinner = 0;
  state.phase = 'INTRO';
  state.phaseTimer = 1.3;
  state.lastEvents.push({ type: 'round_start' });
}

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function resolveHit(
  attacker: FighterState,
  defender: FighterState,
  rawDamage: number,
  knockbackX: number,
  knockbackY: number,
  heavy: boolean,
  events: GameEvent[]
): void {
  const isBlocked = defender.isBlocking && defender.blockStamina > 5;
  const finalDmg = isBlocked ? Math.max(2, Math.round(rawDamage * 0.25)) : rawDamage;

  defender.hp = Math.max(0, defender.hp - finalDmg);
  defender.hitFlash = isBlocked ? 0.12 : 0.22;
  defender.vx = knockbackX * (isBlocked ? 0.35 : 1);
  if (!isBlocked) {
    defender.vy = Math.min(defender.vy, knockbackY);
    defender.stunTimer = heavy ? 0.24 : 0.12;
    defender.squashX = 1.24;
    defender.squashY = 0.8;
  } else {
    defender.blockStamina = Math.max(0, defender.blockStamina - 22);
  }

  attacker.damageDealt += finalDmg;
  attacker.carrotHits += 1;
  attacker.ult = Math.min(100, attacker.ult + (heavy ? 12 : 20));
  defender.ult = Math.min(100, defender.ult + 14);

  events.push({
    type: isBlocked ? 'block' : 'hit',
    x: defender.x,
    y: defender.y - FIGHTER_H * 0.62,
    dmg: finalDmg,
    heavy: heavy && !isBlocked,
    playerId: attacker.id,
  });
}

function updateFighter(
  fighter: FighterState,
  opponent: FighterState,
  input: PlayerInput,
  prevJump: boolean,
  prevAttack: boolean,
  prevThrow: boolean,
  prevUlt: boolean,
  dt: number,
  state: GameState,
  events: GameEvent[]
): void {
  const platforms = MAPS[state.mapId].platforms;

  // Cooldowns & recovery
  fighter.attackCooldown = Math.max(0, fighter.attackCooldown - dt);
  fighter.throwCooldown = Math.max(0, fighter.throwCooldown - dt);
  fighter.hitFlash = Math.max(0, fighter.hitFlash - dt);
  fighter.stunTimer = Math.max(0, fighter.stunTimer - dt);
  fighter.dashCooldown = Math.max(0, fighter.dashCooldown - dt);
  fighter.squashX += (1 - fighter.squashX) * Math.min(1, dt * 14);
  fighter.squashY += (1 - fighter.squashY) * Math.min(1, dt * 14);

  // Stamina regeneration
  if (!input.block) {
    fighter.blockStamina = Math.min(100, fighter.blockStamina + dt * 26);
  } else {
    fighter.blockStamina = Math.max(0, fighter.blockStamina - dt * 12);
  }

  const canAct = state.phase === 'FIGHT' && fighter.stunTimer <= 0;
  fighter.isBlocking = canAct && input.block && fighter.blockStamina > 2 && fighter.attackTimer <= 0;

  // Horizontal movement
  let targetVx = 0;
  if (canAct) {
    const speed = fighter.isBlocking ? BLOCK_MOVE_SPEED : MOVE_SPEED;
    if (input.left) {
      targetVx -= speed;
      if (fighter.attackTimer <= 0) fighter.dir = -1;
    }
    if (input.right) {
      targetVx += speed;
      if (fighter.attackTimer <= 0) fighter.dir = 1;
    }
  }

  // Smooth acceleration / knockback decay
  const accel = fighter.stunTimer > 0 ? 5 : fighter.onGround ? 18 : 11;
  fighter.vx += (targetVx - fighter.vx) * Math.min(1, dt * accel);

  if (Math.abs(fighter.vx) > 25 && fighter.onGround) {
    fighter.walkCycle += dt * 11;
  } else {
    fighter.walkCycle = 0;
  }

  // Jump (edge-triggered or held on landing)
  const jumpTriggered = input.jump && !prevJump;
  if (canAct && jumpTriggered && fighter.onGround && !fighter.isBlocking) {
    fighter.vy = JUMP_VELOCITY;
    fighter.onGround = false;
    fighter.squashX = 0.82;
    fighter.squashY = 1.24;
    events.push({ type: 'jump', x: fighter.x, y: fighter.y });
  }

  // Ult "Урожай" (Super Carrot Lunge + 3-Carrot Fan)
  const ultTriggered = input.ult && !prevUlt;
  if (canAct && ultTriggered && fighter.ult >= 100 && fighter.attackTimer <= 0) {
    fighter.ult = 0;
    fighter.isBlocking = false;
    fighter.dir = opponent.x >= fighter.x ? 1 : -1;
    fighter.vx = fighter.dir * 520;
    fighter.vy = -180;
    fighter.onGround = false;
    fighter.attackTimer = 0.34;
    fighter.attackDuration = 0.34;
    fighter.attackHitDone = false;
    fighter.isUltSwing = true;
    fighter.attackCooldown = 0.45;
    fighter.squashX = 1.25;
    fighter.squashY = 0.82;
    events.push({ type: 'ult', x: fighter.x, y: fighter.y - 36, playerId: fighter.id });

    // Launch 3 golden carrots in a tight fan!
    const angles = [-0.14, 0, 0.14];
    for (const a of angles) {
      const baseSpeed = 590;
      const proj: CarrotProjectile = {
        id: state.nextProjectileId++,
        ownerId: fighter.id,
        x: fighter.x + fighter.dir * 28,
        y: fighter.y - FIGHTER_H * 0.56,
        vx: Math.cos(a) * baseSpeed * fighter.dir,
        vy: Math.sin(a) * baseSpeed - 65,
        angle: 0,
        spin: fighter.dir * 18,
        bounces: 1,
        isSuper: true,
        life: 2.4,
      };
      state.projectiles.push(proj);
    }
  }

  // Melee Carrot Swing
  const attackTriggered = input.attack && !prevAttack;
  if (canAct && attackTriggered && fighter.attackCooldown <= 0 && fighter.attackTimer <= 0) {
    fighter.isBlocking = false;
    fighter.attackTimer = MELEE_DURATION;
    fighter.attackDuration = MELEE_DURATION;
    fighter.attackHitDone = false;
    fighter.isUltSwing = false;
    fighter.attackCooldown = MELEE_COOLDOWN;
    fighter.vx += fighter.dir * 95;
    events.push({ type: 'swing', x: fighter.x + fighter.dir * 32, y: fighter.y - 42, playerId: fighter.id });
  }

  // Carrot Throw
  const throwTriggered = input.throwCarrot && !prevThrow;
  if (canAct && throwTriggered && fighter.throwCooldown <= 0 && !fighter.isBlocking) {
    fighter.throwCooldown = THROW_COOLDOWN;
    fighter.attackTimer = 0.16;
    fighter.attackDuration = 0.16;
    fighter.attackHitDone = true;
    fighter.isUltSwing = false;
    const proj: CarrotProjectile = {
      id: state.nextProjectileId++,
      ownerId: fighter.id,
      x: fighter.x + fighter.dir * 28,
      y: fighter.y - FIGHTER_H * 0.58,
      vx: fighter.dir * 520,
      vy: -135,
      angle: 0,
      spin: fighter.dir * 16,
      bounces: 1,
      isSuper: false,
      life: 2.2,
    };
    state.projectiles.push(proj);
    events.push({ type: 'throw', x: proj.x, y: proj.y, playerId: fighter.id });
  }

  // Process active melee hit window (after windup)
  if (fighter.attackTimer > 0) {
    const elapsed = fighter.attackDuration - fighter.attackTimer;
    if (!fighter.attackHitDone && elapsed >= MELEE_WINDUP) {
      fighter.attackHitDone = true;
      const hitCenterX = fighter.x + fighter.dir * (MELEE_RANGE * 0.55);
      const hitCenterY = fighter.y - FIGHTER_H * 0.5;
      const oppCenterY = opponent.y - FIGHTER_H * 0.5;
      const dx = Math.abs(opponent.x - hitCenterX);
      const dy = Math.abs(oppCenterY - hitCenterY);
      if (dx <= MELEE_RANGE * 0.72 && dy <= 58) {
        const dmg = fighter.isUltSwing ? ULT_DAMAGE : MELEE_DAMAGE;
        const kbX = fighter.dir * (fighter.isUltSwing ? 430 : 270);
        const kbY = fighter.isUltSwing ? -340 : -190;
        resolveHit(fighter, opponent, dmg, kbX, kbY, fighter.isUltSwing, events);
      }
    }
    fighter.attackTimer = Math.max(0, fighter.attackTimer - dt);
  }

  // Physics integration + one-way CS crate/ledge platforms
  const prevY = fighter.y;
  fighter.vy += GRAVITY * dt;
  fighter.x += fighter.vx * dt;
  fighter.y += fighter.vy * dt;

  fighter.x = clamp(fighter.x, 34, ARENA_WIDTH - 34);
  fighter.onGround = false;

  // Check one-way platform landing when falling
  if (fighter.vy >= 0) {
    for (const p of platforms) {
      const withinX = fighter.x + FIGHTER_W * 0.34 > p.x && fighter.x - FIGHTER_W * 0.34 < p.x + p.w;
      if (withinX && prevY <= p.y + 6 && fighter.y >= p.y) {
        if (fighter.vy > 240) {
          fighter.squashX = 1.18;
          fighter.squashY = 0.84;
          events.push({ type: 'land', x: fighter.x, y: p.y });
        }
        fighter.y = p.y;
        fighter.vy = 0;
        fighter.onGround = true;
        break;
      }
    }
  }

  // Ground collision
  if (fighter.y >= GROUND_Y) {
    if (fighter.vy > 260) {
      fighter.squashX = 1.2;
      fighter.squashY = 0.82;
      events.push({ type: 'land', x: fighter.x, y: GROUND_Y });
    }
    fighter.y = GROUND_Y;
    fighter.vy = 0;
    fighter.onGround = true;
  }
}

function updateProjectiles(state: GameState, dt: number, events: GameEvent[]): void {
  const platforms = MAPS[state.mapId].platforms;
  const remaining: CarrotProjectile[] = [];

  for (const p of state.projectiles) {
    p.life -= dt;
    if (p.life <= 0) continue;

    const prevY = p.y;
    p.vy += GRAVITY * 0.42 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;

    if (p.x < -30 || p.x > ARENA_WIDTH + 30) continue;

    // Platform bounce
    let bounced = false;
    if (p.vy > 0) {
      for (const plat of platforms) {
        if (p.x >= plat.x && p.x <= plat.x + plat.w && prevY <= plat.y + 8 && p.y >= plat.y) {
          if (p.bounces > 0) {
            p.y = plat.y;
            p.vy = -Math.abs(p.vy) * 0.65;
            p.vx *= 0.85;
            p.bounces -= 1;
            bounced = true;
          } else {
            p.life = 0;
          }
          break;
        }
      }
    }

    // Ground bounce
    if (!bounced && p.y >= GROUND_Y - 6) {
      if (p.bounces > 0) {
        p.y = GROUND_Y - 6;
        p.vy = -Math.abs(p.vy) * 0.62;
        p.vx *= 0.84;
        p.bounces -= 1;
      } else {
        continue;
      }
    }

    if (p.life <= 0) continue;

    // Check fighter collision
    const target = p.ownerId === 1 ? state.fighters[1] : state.fighters[0];
    const attacker = p.ownerId === 1 ? state.fighters[0] : state.fighters[1];
    const targetTop = target.y - FIGHTER_H;
    const hitX = Math.abs(p.x - target.x) < FIGHTER_W * 0.56;
    const hitY = p.y >= targetTop && p.y <= target.y - 4;

    if (hitX && hitY) {
      // Check parry / reflect if blocking
      if (target.isBlocking && target.blockStamina > 10 && !p.isSuper) {
        p.ownerId = target.id;
        p.vx = -p.vx * 1.15;
        p.vy = -140;
        p.spin = -p.spin;
        p.bounces = 1;
        target.blockStamina = Math.max(0, target.blockStamina - 15);
        target.ult = Math.min(100, target.ult + 12);
        events.push({ type: 'block', x: p.x, y: p.y, playerId: target.id });
        remaining.push(p);
        continue;
      }

      const dmg = p.isSuper ? 12 : THROW_DAMAGE;
      const dir = p.vx >= 0 ? 1 : -1;
      resolveHit(attacker, target, dmg, dir * 210, -150, p.isSuper, events);
      continue;
    }

    remaining.push(p);
  }

  state.projectiles = remaining;
}

function updatePickup(state: GameState, dt: number, events: GameEvent[]): void {
  if (state.phase !== 'FIGHT') return;

  if (!state.pickup.active) {
    state.pickupSpawnTimer -= dt;
    if (state.pickupSpawnTimer <= 0) {
      state.pickup = {
        active: true,
        x: ARENA_WIDTH / 2 + (Math.random() * 140 - 70),
        y: 30,
        vy: 60,
        bobPhase: 0,
      };
      state.pickupSpawnTimer = 14;
    }
    return;
  }

  const pk = state.pickup;
  pk.bobPhase += dt * 4;
  const platforms = MAPS[state.mapId].platforms;
  let landedY = GROUND_Y - 18;
  for (const plat of platforms) {
    if (pk.x >= plat.x + 10 && pk.x <= plat.x + plat.w - 10) {
      landedY = Math.min(landedY, plat.y - 18);
    }
  }

  if (pk.y < landedY) {
    pk.vy = Math.min(260, pk.vy + 280 * dt);
    pk.y = Math.min(landedY, pk.y + pk.vy * dt);
  }

  // Fighter pickup check
  for (const f of state.fighters) {
    const dx = Math.abs(f.x - pk.x);
    const dy = Math.abs(f.y - FIGHTER_H * 0.45 - pk.y);
    if (dx < 38 && dy < 44) {
      f.hp = Math.min(f.maxHp, f.hp + 22);
      f.ult = Math.min(100, f.ult + 35);
      pk.active = false;
      events.push({ type: 'pickup', x: pk.x, y: pk.y, playerId: f.id });
      break;
    }
  }
}

export function stepGameState(
  state: GameState,
  inputs: [PlayerInput, PlayerInput],
  prevInputs: [PlayerInput, PlayerInput],
  rawDt: number
): void {
  const dt = Math.min(rawDt, 0.05);
  state.lastEvents = [];
  const events = state.lastEvents;

  if (state.phase === 'INTRO') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'FIGHT';
    }
    return;
  }

  if (state.phase === 'ROUND_END') {
    state.phaseTimer -= dt;
    // Keep physics settling gently
    updateFighter(state.fighters[0], state.fighters[1], emptyInput(), false, false, false, false, dt, state, events);
    updateFighter(state.fighters[1], state.fighters[0], emptyInput(), false, false, false, false, dt, state, events);
    if (state.phaseTimer <= 0) {
      const winsNeeded = 2;
      if (state.scores[0] >= winsNeeded || state.scores[1] >= winsNeeded || state.round >= state.maxRounds) {
        state.phase = 'MATCH_END';
        state.matchWinner = state.scores[0] > state.scores[1] ? 1 : state.scores[1] > state.scores[0] ? 2 : 0;
      } else {
        state.round += 1;
        resetRound(state);
      }
    }
    return;
  }

  if (state.phase === 'MATCH_END') {
    return;
  }

  // FIGHT phase
  state.roundTimer = Math.max(0, state.roundTimer - dt);

  updateFighter(
    state.fighters[0],
    state.fighters[1],
    inputs[0],
    prevInputs[0].jump,
    prevInputs[0].attack,
    prevInputs[0].throwCarrot,
    prevInputs[0].ult,
    dt,
    state,
    events
  );
  updateFighter(
    state.fighters[1],
    state.fighters[0],
    inputs[1],
    prevInputs[1].jump,
    prevInputs[1].attack,
    prevInputs[1].throwCarrot,
    prevInputs[1].ult,
    dt,
    state,
    events
  );

  // Soft fighter body push-apart so they don't overlap completely
  const f1 = state.fighters[0];
  const f2 = state.fighters[1];
  const dist = Math.abs(f1.x - f2.x);
  const dy = Math.abs(f1.y - f2.y);
  if (dist < 32 && dy < 54) {
    const push = (32 - dist) * 0.5;
    if (f1.x <= f2.x) {
      f1.x = clamp(f1.x - push, 34, ARENA_WIDTH - 34);
      f2.x = clamp(f2.x + push, 34, ARENA_WIDTH - 34);
    } else {
      f1.x = clamp(f1.x + push, 34, ARENA_WIDTH - 34);
      f2.x = clamp(f2.x - push, 34, ARENA_WIDTH - 34);
    }
  }

  updateProjectiles(state, dt, events);
  updatePickup(state, dt, events);

  // Check KO or time out
  if (f1.hp <= 0 || f2.hp <= 0 || state.roundTimer <= 0) {
    let winner: PlayerId | 0 = 0;
    if (f1.hp <= 0 && f2.hp <= 0) {
      winner = 0;
    } else if (f1.hp <= 0) {
      winner = 2;
    } else if (f2.hp <= 0) {
      winner = 1;
    } else if (f1.hp > f2.hp) {
      winner = 1;
    } else if (f2.hp > f1.hp) {
      winner = 2;
    }

    state.roundWinner = winner;
    if (winner === 1) state.scores[0] += 1;
    if (winner === 2) state.scores[1] += 1;
    state.phase = 'ROUND_END';
    state.phaseTimer = 2.0;
    events.push({ type: 'round_end', winner });
  }
}

export interface BotBrain {
  decisionTimer: number;
  jumpTimer: number;
  strafeDir: -1 | 0 | 1;
}

export function createBotBrain(): BotBrain {
  return { decisionTimer: 0, jumpTimer: 0, strafeDir: -1 };
}

export function computeBotInput(state: GameState, brain: BotBrain, dt: number): PlayerInput {
  const out = emptyInput();
  if (state.phase !== 'FIGHT') return out;

  const bot = state.fighters[1];
  const player = state.fighters[0];
  const dx = player.x - bot.x;
  const absDx = Math.abs(dx);

  brain.decisionTimer -= dt;
  brain.jumpTimer -= dt;

  // React to incoming carrot projectile
  for (const p of state.projectiles) {
    if (p.ownerId === 1) continue;
    const distToProj = Math.abs(p.x - bot.x);
    const movingToward = (p.vx > 0 && p.x < bot.x) || (p.vx < 0 && p.x > bot.x);
    if (movingToward && distToProj < 120 && Math.abs(p.y - (bot.y - 40)) < 55) {
      if (bot.blockStamina > 25 && Math.random() < 0.72) {
        out.block = true;
        return out;
      } else if (bot.onGround) {
        out.jump = true;
      }
    }
  }

  // Grab Golden Carrot if active and closer or idle
  if (state.pickup.active && Math.abs(state.pickup.x - bot.x) < 220) {
    if (state.pickup.x < bot.x - 16) out.left = true;
    else if (state.pickup.x > bot.x + 16) out.right = true;
    if (state.pickup.y < bot.y - 60 && bot.onGround) out.jump = true;
  } else {
    // Engage player
    if (brain.decisionTimer <= 0) {
      brain.decisionTimer = 0.25 + Math.random() * 0.28;
      if (absDx > 85) {
        brain.strafeDir = dx > 0 ? 1 : -1;
      } else if (absDx < 52) {
        brain.strafeDir = Math.random() < 0.45 ? (dx > 0 ? -1 : 1) : 0;
      } else {
        brain.strafeDir = 0;
      }
    }

    if (brain.strafeDir < 0) out.left = true;
    if (brain.strafeDir > 0) out.right = true;

    // Jump onto platforms or over player occasionally
    if (brain.jumpTimer <= 0 && bot.onGround && (player.y < bot.y - 45 || Math.random() < 0.22)) {
      out.jump = true;
      brain.jumpTimer = 1.1 + Math.random() * 1.3;
    }
  }

  // Use Ult when charged and aligned
  if (bot.ult >= 100 && absDx < 260 && Math.abs(player.y - bot.y) < 70) {
    out.ult = true;
  }

  // Melee attack in range
  if (absDx < 78 && Math.abs(player.y - bot.y) < 55 && bot.attackCooldown <= 0) {
    out.attack = true;
  }

  // Throw carrot from range
  if (absDx > 150 && absDx < 540 && bot.throwCooldown <= 0 && Math.random() < 0.08) {
    out.throwCarrot = true;
  }

  // Brief block if player is winding up nearby
  if (absDx < 90 && player.attackTimer > 0.16 && bot.blockStamina > 20 && Math.random() < 0.45) {
    out.block = true;
  }

  return out;
}
