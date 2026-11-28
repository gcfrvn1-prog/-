import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  GROUND_Y,
  MAPS,
  type FighterState,
  type GameEvent,
  type GameState,
  type MapId,
  type Platform,
} from './types.ts';
import { soundFX } from './sound.ts';

export const MAP_BACKDROPS: Record<MapId, string> = {
  italy: '/src/assets/images/cs_town_italy_backdrop_1795840167699.jpg',
  dust: '/src/assets/images/cs_town_dust_backdrop_1795840170582.jpg',
};

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  rot: number;
  vRot: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export class ArenaFX {
  private particles: Particle[] = Array.from({ length: 140 }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 4,
    color: '#FF6B1A',
    life: 0,
    maxLife: 1,
    gravity: 600,
    rot: 0,
    vRot: 0,
  }));
  private texts: FloatingText[] = [];
  shake = 0;
  hitstop = 0;

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    maxLife: number,
    gravity = 580
  ): void {
    for (const p of this.particles) {
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.color = color;
        p.life = maxLife;
        p.maxLife = maxLife;
        p.gravity = gravity;
        p.rot = Math.random() * Math.PI * 2;
        p.vRot = (Math.random() - 0.5) * 14;
        return;
      }
    }
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    this.texts.push({
      x,
      y,
      vy: -56,
      text,
      color,
      life: 0.78,
      maxLife: 0.78,
      scale,
    });
    if (this.texts.length > 20) this.texts.shift();
  }

  consumeEvents(events: GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'swing': {
          soundFX.playSwing();
          break;
        }
        case 'throw': {
          soundFX.playThrow();
          break;
        }
        case 'jump': {
          soundFX.playJump();
          for (let i = 0; i < 6; i++) {
            this.spawnParticle(
              (ev.x ?? 0) + (Math.random() - 0.5) * 24,
              ev.y ?? GROUND_Y,
              (Math.random() - 0.5) * 90,
              -30 - Math.random() * 50,
              3 + Math.random() * 3,
              '#E2D4BA',
              0.28,
              120
            );
          }
          break;
        }
        case 'land': {
          for (let i = 0; i < 5; i++) {
            this.spawnParticle(
              (ev.x ?? 0) + (Math.random() - 0.5) * 28,
              ev.y ?? GROUND_Y,
              (Math.random() - 0.5) * 110,
              -20 - Math.random() * 40,
              3 + Math.random() * 2,
              '#D4C3A3',
              0.24,
              80
            );
          }
          break;
        }
        case 'hit': {
          const heavy = Boolean(ev.heavy);
          soundFX.playHit(heavy);
          this.shake = Math.max(this.shake, heavy ? 11 : 5.5);
          if (heavy) this.hitstop = 0.055;
          const count = heavy ? 20 : 11;
          for (let i = 0; i < count; i++) {
            const isLeaf = i % 4 === 0;
            this.spawnParticle(
              ev.x ?? 480,
              ev.y ?? 360,
              (Math.random() - 0.5) * (heavy ? 420 : 280),
              -100 - Math.random() * (heavy ? 260 : 180),
              heavy ? 6 + Math.random() * 4 : 4 + Math.random() * 3,
              isLeaf ? '#22C55E' : i % 2 === 0 ? '#FF6B1A' : '#FDBA74',
              heavy ? 0.52 : 0.38,
              640
            );
          }
          this.spawnText(
            ev.x ?? 480,
            (ev.y ?? 350) - 18,
            heavy ? `КРИТ -${ev.dmg ?? 0}` : `-${ev.dmg ?? 0}`,
            heavy ? '#FBBF24' : '#FF7A2F',
            heavy ? 1.25 : 1
          );
          break;
        }
        case 'block': {
          soundFX.playBlock();
          this.shake = Math.max(this.shake, 3);
          for (let i = 0; i < 8; i++) {
            this.spawnParticle(
              ev.x ?? 480,
              ev.y ?? 360,
              (Math.random() - 0.5) * 240,
              (Math.random() - 0.5) * 220,
              3.5,
              '#60A5FA',
              0.26,
              150
            );
          }
          this.spawnText(ev.x ?? 480, (ev.y ?? 350) - 18, 'БЛОК!', '#93C5FD', 0.95);
          break;
        }
        case 'pickup': {
          soundFX.playPickup();
          for (let i = 0; i < 16; i++) {
            this.spawnParticle(
              ev.x ?? 480,
              ev.y ?? 360,
              (Math.random() - 0.5) * 260,
              -90 - Math.random() * 200,
              5,
              i % 2 === 0 ? '#FACC15' : '#22C55E',
              0.5,
              360
            );
          }
          this.spawnText(ev.x ?? 480, (ev.y ?? 350) - 20, '+22 HP · +35% УЛЬТА', '#FACC15', 1.05);
          break;
        }
        case 'ult': {
          soundFX.playUlt();
          this.shake = Math.max(this.shake, 9);
          for (let i = 0; i < 18; i++) {
            this.spawnParticle(
              ev.x ?? 480,
              ev.y ?? 360,
              (Math.random() - 0.5) * 320,
              (Math.random() - 0.5) * 260,
              5.5,
              '#FACC15',
              0.42,
              120
            );
          }
          this.spawnText(ev.x ?? 480, (ev.y ?? 330) - 24, 'УРОЖАЙ!', '#FDE047', 1.25);
          break;
        }
        case 'round_start': {
          soundFX.playRoundStart();
          break;
        }
        case 'round_end': {
          soundFX.playRoundEnd();
          break;
        }
      }
    }
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 28);
    if (this.hitstop > 0) {
      this.hitstop = Math.max(0, this.hitstop - dt);
    }

    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.y += t.vy * dt;
      t.vy *= 0.94;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
      }
    }
  }

  renderFX(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.72);
      ctx.restore();
    }

    for (const t of this.texts) {
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(17 * t.scale)}px "Oswald", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}

function drawCarrotWeapon(
  ctx: CanvasRenderingContext2D,
  length: number,
  width: number,
  isGolden = false
): void {
  // Carrot body pointing along +X axis from grip (0,0) to tip (length, 0)
  const grad = ctx.createLinearGradient(0, -width, length, width);
  if (isGolden) {
    grad.addColorStop(0, '#FDE047');
    grad.addColorStop(1, '#EA580C');
  } else {
    grad.addColorStop(0, '#FB923C');
    grad.addColorStop(1, '#EA580C');
  }

  // Green leafy top at handle end (-X side)
  ctx.save();
  ctx.strokeStyle = '#16A34A';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(-14, -7);
  ctx.moveTo(-2, 0);
  ctx.lineTo(-16, 0);
  ctx.moveTo(-2, 0);
  ctx.lineTo(-13, 7);
  ctx.stroke();

  // Carrot cone
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#7C2D12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -width * 0.55);
  ctx.quadraticCurveTo(length * 0.55, -width * 0.42, length, 0);
  ctx.quadraticCurveTo(length * 0.55, width * 0.42, 0, width * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crisp carrot ridges
  ctx.strokeStyle = 'rgba(254, 215, 170, 0.75)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(length * 0.25, -width * 0.22);
  ctx.lineTo(length * 0.25, width * 0.08);
  ctx.moveTo(length * 0.52, -width * 0.05);
  ctx.lineTo(length * 0.52, width * 0.22);
  ctx.stroke();
  ctx.restore();
}

function drawPlatform(ctx: CanvasRenderingContext2D, plat: Platform, mapId: MapId): void {
  ctx.save();
  if (plat.kind === 'crate') {
    // Classic CS wooden crate
    const base = mapId === 'italy' ? '#8C5B32' : '#9C6D3E';
    const trim = mapId === 'italy' ? '#633E1E' : '#6E4924';
    const plank = mapId === 'italy' ? '#A87344' : '#B5824F';

    // Drop shadow
    ctx.fillStyle = 'rgba(10, 14, 20, 0.35)';
    ctx.fillRect(plat.x + 6, plat.y + 6, plat.w, plat.h);

    // Main wood box
    ctx.fillStyle = base;
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

    // Inner bevel panel
    ctx.fillStyle = plank;
    ctx.fillRect(plat.x + 10, plat.y + 10, plat.w - 20, plat.h - 20);

    // Diagonal CS crate brace
    ctx.strokeStyle = trim;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(plat.x + 10, plat.y + 10);
    ctx.lineTo(plat.x + plat.w - 10, plat.y + plat.h - 10);
    ctx.stroke();

    // Outer frame
    ctx.strokeStyle = '#3D2512';
    ctx.lineWidth = 3;
    ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);

    // Stencil carrot/site mark
    ctx.fillStyle = 'rgba(255, 237, 213, 0.75)';
    ctx.font = '700 11px "Oswald", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(plat.label.toUpperCase(), plat.x + plat.w / 2, plat.y + plat.h - 14);
  } else {
    // Stone/Balcony ledge
    const stone = mapId === 'italy' ? '#C7B299' : '#D6B98E';
    const shadow = mapId === 'italy' ? '#7D6D5B' : '#8C7454';
    ctx.fillStyle = 'rgba(10, 14, 20, 0.35)';
    ctx.fillRect(plat.x + 4, plat.y + 6, plat.w, plat.h);
    ctx.fillStyle = stone;
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
    ctx.fillStyle = shadow;
    ctx.fillRect(plat.x, plat.y + plat.h - 6, plat.w, 6);
    ctx.strokeStyle = '#3B3026';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);
  }
  ctx.restore();
}

function drawFighter(ctx: CanvasRenderingContext2D, f: FighterState): void {
  const isCT = f.id === 1;
  ctx.save();
  ctx.translate(f.x, f.y);

  // Ground shadow
  if (f.y <= GROUND_Y) {
    const shadowScale = Math.max(0.45, 1 - (GROUND_Y - f.y) / 260);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 24 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.scale(f.dir * f.squashX, f.squashY);

  const legSwing = Math.sin(f.walkCycle) * 8;
  const hitGlow = f.hitFlash > 0;

  // Back leg
  ctx.fillStyle = isCT ? '#1E293B' : '#3F3F2E';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-12 - legSwing * 0.5, -24, 10, 22, 4);
  ctx.fill();
  ctx.stroke();

  // Front leg
  ctx.beginPath();
  ctx.roundRect(2 + legSwing * 0.5, -24, 10, 22, 4);
  ctx.fill();
  ctx.stroke();

  // Combat boots
  ctx.fillStyle = '#111827';
  ctx.fillRect(-13 - legSwing * 0.5, -6, 13, 6);
  ctx.fillRect(2 + legSwing * 0.5, -6, 13, 6);

  // Torso (Kevlar vest)
  const suitColor = hitGlow ? '#FFFFFF' : isCT ? '#253652' : '#4D593A';
  const vestColor = hitGlow ? '#FDBA74' : isCT ? '#1E293B' : '#363D2B';
  ctx.fillStyle = suitColor;
  ctx.beginPath();
  ctx.roundRect(-16, -54, 32, 32, 7);
  ctx.fill();
  ctx.stroke();

  // Tactical Kevlar plate & pouches
  ctx.fillStyle = vestColor;
  ctx.beginPath();
  ctx.roundRect(-13, -50, 26, 22, 4);
  ctx.fill();
  // Team accent stripe on vest
  ctx.fillStyle = isCT ? '#3B82F6' : '#F59E0B';
  ctx.fillRect(-10, -45, 20, 4);

  // Head
  ctx.fillStyle = hitGlow ? '#FFFFFF' : '#F1C7A5';
  ctx.beginPath();
  ctx.arc(0, -63, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (isCT) {
    // CT Tactical Helmet & Cyan Visor Goggles
    ctx.fillStyle = hitGlow ? '#FFFFFF' : '#1E293B';
    ctx.beginPath();
    ctx.arc(0, -65, 13.5, Math.PI * 0.95, Math.PI * 2.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Visor
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.roundRect(2, -67, 10, 6, 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // T Phoenix Balaclava & Red Headband
    ctx.fillStyle = hitGlow ? '#FFFFFF' : '#292524';
    ctx.beginPath();
    ctx.arc(0, -62, 12, -0.3, Math.PI + 0.3);
    ctx.fill();
    // Eye slit
    ctx.fillStyle = '#F1C7A5';
    ctx.fillRect(2, -66, 8, 4.5);
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(6, -65, 2.5, 2.5);
    // Red headband + trailing tails
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(-13, -71, 26, 5);
    ctx.beginPath();
    ctx.moveTo(-12, -69);
    ctx.lineTo(-22, -64);
    ctx.lineTo(-19, -59);
    ctx.closePath();
    ctx.fill();
  }

  // Weapon Arm + Tactical Carrot!
  let armAngle = -0.35;
  if (f.isBlocking) {
    armAngle = -1.35;
  } else if (f.attackTimer > 0) {
    const progress = 1 - f.attackTimer / f.attackDuration;
    if (progress < 0.28) {
      // Windup pull-back
      armAngle = -1.85;
    } else {
      // Crisp forward carrot bonk!
      const swingProg = (progress - 0.28) / 0.72;
      armAngle = -1.85 + swingProg * 2.55;
    }
  }

  ctx.save();
  ctx.translate(6, -42);
  ctx.rotate(armAngle);

  // Forearm
  ctx.fillStyle = suitColor;
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-2, -4, 15, 8, 3);
  ctx.fill();
  ctx.stroke();

  // Carrot held in hand
  ctx.translate(12, 0);
  drawCarrotWeapon(ctx, f.isUltSwing ? 54 : 42, f.isUltSwing ? 16 : 13, f.isUltSwing || f.ult >= 100);
  ctx.restore();

  // Swing slash arc trail
  if (f.attackTimer > 0 && f.attackTimer < f.attackDuration * 0.72) {
    const alpha = Math.min(1, (f.attackTimer / f.attackDuration) * 1.4);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = f.isUltSwing ? '#FACC15' : '#FF7A2F';
    ctx.lineWidth = f.isUltSwing ? 10 : 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(10, -40, f.isUltSwing ? 54 : 42, -1.1, 0.7);
    ctx.stroke();
    ctx.restore();
  }

  // Block shield aura
  if (f.isBlocking) {
    ctx.save();
    ctx.strokeStyle = isCT ? 'rgba(96, 165, 250, 0.85)' : 'rgba(251, 191, 36, 0.85)';
    ctx.fillStyle = isCT ? 'rgba(59, 130, 246, 0.16)' : 'rgba(245, 158, 11, 0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(14, -40, 28, -1.2, 1.2);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Crisp player label above head (P1 / P2)
  ctx.save();
  ctx.font = '700 11px "Oswald", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = isCT ? '#60A5FA' : '#FBBF24';
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.lineWidth = 3;
  const tag = isCT ? 'КТ · И1' : 'Т · И2';
  ctx.strokeText(tag, f.x, f.y - 86);
  ctx.fillText(tag, f.x, f.y - 86);
  ctx.restore();
}

export function renderArena(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  fx: ArenaFX,
  backdropImg: HTMLImageElement | null
): void {
  ctx.save();
  ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

  // Camera shake
  if (fx.shake > 0.2) {
    const sx = (Math.random() - 0.5) * fx.shake;
    const sy = (Math.random() - 0.5) * fx.shake;
    ctx.translate(sx, sy);
  }

  // 1. Town Backdrop
  if (backdropImg && backdropImg.complete && backdropImg.naturalWidth > 0) {
    ctx.drawImage(backdropImg, 0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    // Subtle dark-warm scrim so fighters & carrots pop sharply
    ctx.fillStyle = 'rgba(18, 22, 30, 0.18)';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, ARENA_HEIGHT);
    sky.addColorStop(0, state.mapId === 'italy' ? '#D99B66' : '#E3B478');
    sky.addColorStop(1, '#5A4634');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  }

  // 2. Cobblestone / Sandstone Floor Strip
  const floorColor = state.mapId === 'italy' ? '#57534E' : '#9A7B56';
  const floorTop = state.mapId === 'italy' ? '#78716C' : '#B8956A';
  ctx.fillStyle = floorColor;
  ctx.fillRect(0, GROUND_Y, ARENA_WIDTH, ARENA_HEIGHT - GROUND_Y);
  ctx.fillStyle = floorTop;
  ctx.fillRect(0, GROUND_Y, ARENA_WIDTH, 7);
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(ARENA_WIDTH, GROUND_Y);
  ctx.stroke();

  // Subtle tile joints on floor
  ctx.strokeStyle = 'rgba(20, 20, 20, 0.2)';
  ctx.lineWidth = 1.5;
  for (let x = 24; x < ARENA_WIDTH; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y + 7);
    ctx.lineTo(x - 18, ARENA_HEIGHT);
    ctx.stroke();
  }

  // 3. CS Town Platforms & Crates
  const platforms = MAPS[state.mapId].platforms;
  for (const plat of platforms) {
    drawPlatform(ctx, plat, state.mapId);
  }

  // 4. Golden Carrot Supply Pickup
  if (state.pickup.active) {
    const pk = state.pickup;
    const bobY = pk.y + Math.sin(pk.bobPhase) * 5;
    ctx.save();
    ctx.translate(pk.x, bobY);

    // Glow halo
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 28);
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(-0.55);
    ctx.translate(-16, 0);
    drawCarrotWeapon(ctx, 36, 13, true);
    ctx.restore();
  }

  // 5. Fighters
  drawFighter(ctx, state.fighters[0]);
  drawFighter(ctx, state.fighters[1]);

  // 6. Thrown Carrot Projectiles
  for (const proj of state.projectiles) {
    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.rotate(proj.angle);
    ctx.translate(-14, 0);
    drawCarrotWeapon(ctx, proj.isSuper ? 34 : 28, proj.isSuper ? 12 : 10, proj.isSuper);
    ctx.restore();
  }

  // 7. Particles & Damage Popups
  fx.renderFX(ctx);

  // 8. Center Round Announcements (non-blocking)
  if (state.phase === 'INTRO') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(ARENA_WIDTH / 2 - 170, ARENA_HEIGHT / 2 - 52, 340, 86, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 107, 26, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FACC15';
    ctx.font = '700 22px "Oswald", sans-serif';
    ctx.fillText(`РАУНД ${state.round} ИЗ ${state.maxRounds}`, ARENA_WIDTH / 2, ARENA_HEIGHT / 2 - 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 28px "Oswald", sans-serif';
    ctx.fillText('К БОЮ НА МОРКОВКАХ!', ARENA_WIDTH / 2, ARENA_HEIGHT / 2 + 20);
    ctx.restore();
  } else if (state.phase === 'ROUND_END') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
    ctx.beginPath();
    ctx.roundRect(ARENA_WIDTH / 2 - 175, ARENA_HEIGHT / 2 - 44, 350, 74, 14);
    ctx.fill();
    ctx.strokeStyle = state.roundWinner === 1 ? '#3B82F6' : state.roundWinner === 2 ? '#F59E0B' : '#94A3B8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 26px "Oswald", sans-serif';
    const msg =
      state.roundWinner === 1
        ? 'РАУНД ЗА СПЕЦНАЗОМ (КТ)!'
        : state.roundWinner === 2
        ? 'РАУНД ЗА ПОВСТАНЦАМИ (Т)!'
        : 'НИЧЬЯ В РАУНДЕ!';
    ctx.fillText(msg, ARENA_WIDTH / 2, ARENA_HEIGHT / 2 + 3);
    ctx.restore();
  }

  ctx.restore();
}
