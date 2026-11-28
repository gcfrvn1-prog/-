export type MapId = 'italy' | 'dust';

export type GameMode = 'local' | 'bot' | 'online';

export type PlayerId = 1 | 2;

export type MatchPhase = 'INTRO' | 'FIGHT' | 'ROUND_END' | 'MATCH_END';

export interface PlayerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  attack: boolean;
  throwCarrot: boolean;
  block: boolean;
  ult: boolean;
}

export interface Platform {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'crate' | 'ledge';
  label: string;
}

export interface FighterState {
  id: PlayerId;
  name: string;
  role: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: 1 | -1;
  hp: number;
  maxHp: number;
  ult: number; // 0..100
  onGround: boolean;
  isBlocking: boolean;
  blockStamina: number; // 0..100
  attackTimer: number; // > 0 during swing animation
  attackDuration: number;
  attackHitDone: boolean;
  isUltSwing: boolean;
  attackCooldown: number;
  throwCooldown: number;
  throwMaxCooldown: number;
  hitFlash: number;
  stunTimer: number;
  dashCooldown: number;
  squashX: number;
  squashY: number;
  walkCycle: number;
  damageDealt: number;
  carrotHits: number;
}

export interface CarrotProjectile {
  id: number;
  ownerId: PlayerId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  bounces: number;
  isSuper: boolean;
  life: number;
}

export interface GoldenCarrotPickup {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  bobPhase: number;
}

export interface GameEvent {
  type: 'swing' | 'throw' | 'hit' | 'block' | 'jump' | 'land' | 'pickup' | 'ult' | 'round_start' | 'round_end';
  x?: number;
  y?: number;
  playerId?: PlayerId;
  dmg?: number;
  heavy?: boolean;
  winner?: PlayerId | 0;
}

export interface GameState {
  mapId: MapId;
  phase: MatchPhase;
  phaseTimer: number;
  round: number;
  maxRounds: number;
  roundTimer: number;
  scores: [number, number]; // [p1Wins, p2Wins]
  fighters: [FighterState, FighterState];
  projectiles: CarrotProjectile[];
  pickup: GoldenCarrotPickup;
  pickupSpawnTimer: number;
  nextProjectileId: number;
  matchWinner: PlayerId | 0;
  roundWinner: PlayerId | 0;
  lastEvents: GameEvent[];
}

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 500;
export const GROUND_Y = 434;
export const FIGHTER_W = 46;
export const FIGHTER_H = 74;

export const MAPS: Record<MapId, { id: MapId; title: string; subtitle: string; platforms: Platform[] }> = {
  italy: {
    id: 'italy',
    title: 'Итальянский дворик',
    subtitle: 'Улочка «Банан» · Фонтан и ящики',
    platforms: [
      { x: 105, y: 350, w: 130, h: 84, kind: 'crate', label: 'Ящик А' },
      { x: 390, y: 320, w: 180, h: 20, kind: 'ledge', label: 'Фонтан' },
      { x: 725, y: 350, w: 130, h: 84, kind: 'crate', label: 'Рынок' },
    ],
  },
  dust: {
    id: 'dust',
    title: 'Песчаная улочка',
    subtitle: 'Мид и Шорт · Двойные ящики',
    platforms: [
      { x: 85, y: 348, w: 138, h: 86, kind: 'crate', label: 'Ящики А' },
      { x: 412, y: 334, w: 136, h: 100, kind: 'crate', label: 'Мид' },
      { x: 735, y: 318, w: 145, h: 20, kind: 'ledge', label: 'Шорт' },
    ],
  },
};
