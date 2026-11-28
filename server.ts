import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { createInitialGameState, emptyInput, stepGameState } from './src/game/engine.ts';
import type { GameEvent, GameState, MapId, PlayerId, PlayerInput } from './src/game/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_ROOMS = 500;
const WS_MAX_PAYLOAD = 4096;
const MAX_MSGS_PER_SEC = 120;

interface RoomPlayer {
  ws: WebSocket;
  id: PlayerId;
  input: PlayerInput;
  prevInput: PlayerInput;
  pendingPulse: {
    jump: boolean;
    attack: boolean;
    throwCarrot: boolean;
    ult: boolean;
  };
  rematchReady: boolean;
}

interface Room {
  code: string;
  mapId: MapId;
  players: [RoomPlayer | null, RoomPlayer | null];
  state: GameState | null;
  pendingEvents: GameEvent[];
  tickCount: number;
  interval: ReturnType<typeof setInterval> | null;
  createdAt: number;
}

interface AliveWebSocket extends WebSocket {
  isAlive?: boolean;
  msgCount?: number;
  msgWindowStart?: number;
}

const rooms = new Map<string, Room>();

function emptyPulse() {
  return { jump: false, attack: false, throwCarrot: false, ult: false };
}

function generateRoomCode(): string {
  for (let i = 0; i < 40; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(10000 + Math.random() * 90000));
}

function safeSend(ws: WebSocket | null | undefined, payload: unknown): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: Room, payload: unknown): void {
  safeSend(room.players[0]?.ws, payload);
  safeSend(room.players[1]?.ws, payload);
}

function stopRoomLoop(room: Room): void {
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }
}

function effectiveInput(p: RoomPlayer): PlayerInput {
  return {
    left: p.input.left,
    right: p.input.right,
    block: p.input.block,
    jump: p.input.jump || p.pendingPulse.jump,
    attack: p.input.attack || p.pendingPulse.attack,
    throwCarrot: p.input.throwCarrot || p.pendingPulse.throwCarrot,
    ult: p.input.ult || p.pendingPulse.ult,
  };
}

function startRoomMatch(room: Room): void {
  stopRoomLoop(room);
  room.state = createInitialGameState(room.mapId);
  room.pendingEvents = [...room.state.lastEvents];
  room.tickCount = 0;
  if (room.players[0]) {
    room.players[0].input = emptyInput();
    room.players[0].prevInput = emptyInput();
    room.players[0].pendingPulse = emptyPulse();
    room.players[0].rematchReady = false;
  }
  if (room.players[1]) {
    room.players[1].input = emptyInput();
    room.players[1].prevInput = emptyInput();
    room.players[1].pendingPulse = emptyPulse();
    room.players[1].rematchReady = false;
  }

  broadcastRoom(room, {
    type: 'match_start',
    code: room.code,
    mapId: room.mapId,
    state: room.state,
  });

  const dt = 1 / 60;
  room.interval = setInterval(() => {
    if (!room.state) return;
    const p1 = room.players[0];
    const p2 = room.players[1];
    if (!p1 || !p2) {
      stopRoomLoop(room);
      return;
    }

    const eff1 = effectiveInput(p1);
    const eff2 = effectiveInput(p2);

    stepGameState(room.state, [eff1, eff2], [p1.prevInput, p2.prevInput], dt);

    p1.prevInput = eff1;
    p2.prevInput = eff2;
    p1.pendingPulse = emptyPulse();
    p2.pendingPulse = emptyPulse();

    if (room.state.lastEvents.length > 0) {
      room.pendingEvents.push(...room.state.lastEvents);
    }

    room.tickCount += 1;
    // Broadcast state at 30Hz (every 2 ticks) or immediately on critical events
    const hasCriticalEvent = room.pendingEvents.some(
      (e) =>
        e.type === 'hit' ||
        e.type === 'block' ||
        e.type === 'round_end' ||
        e.type === 'round_start' ||
        e.type === 'ult'
    );
    if (room.tickCount % 2 === 0 || hasCriticalEvent) {
      const snapshot: GameState = {
        ...room.state,
        lastEvents: room.pendingEvents,
      };
      broadcastRoom(room, { type: 'state', state: snapshot });
      room.pendingEvents = [];
    }
  }, 1000 / 60);
}

function removePlayerFromRoom(ws: WebSocket): void {
  for (const [code, room] of rooms.entries()) {
    const idx = room.players.findIndex((p) => p?.ws === ws);
    if (idx === -1) continue;

    room.players[idx] = null;
    stopRoomLoop(room);
    room.state = null;

    const other = room.players[idx === 0 ? 1 : 0];
    if (other) {
      safeSend(other.ws, { type: 'opponent_left' });
    } else {
      rooms.delete(code);
    }
  }
}

function sanitizeInput(raw: unknown): PlayerInput {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    left: Boolean(obj.left),
    right: Boolean(obj.right),
    jump: Boolean(obj.jump),
    attack: Boolean(obj.attack),
    throwCarrot: Boolean(obj.throwCarrot),
    block: Boolean(obj.block),
    ult: Boolean(obj.ult),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Маршрут не найден' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: WS_MAX_PAYLOAD,
  });

  // Mobile-resilient WebSocket heartbeat (detects silent Wi-Fi/4G drops)
  const heartbeatInterval = setInterval(() => {
    for (const client of wss.clients) {
      const sock = client as AliveWebSocket;
      if (sock.isAlive === false) {
        removePlayerFromRoom(sock);
        sock.terminate();
        continue;
      }
      sock.isAlive = false;
      sock.ping();
    }
  }, 15_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AliveWebSocket;
    ws.isAlive = true;
    ws.msgCount = 0;
    ws.msgWindowStart = Date.now();

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    let currentRoomCode: string | null = null;
    let currentPlayerId: PlayerId | null = null;

    ws.on('message', (raw) => {
      // Rate-limit message flood per socket
      const now = Date.now();
      if (now - (ws.msgWindowStart ?? 0) > 1000) {
        ws.msgWindowStart = now;
        ws.msgCount = 0;
      }
      ws.msgCount = (ws.msgCount ?? 0) + 1;
      if (ws.msgCount > MAX_MSGS_PER_SEC) {
        ws.close(1008, 'Rate limit exceeded');
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'create_room') {
        removePlayerFromRoom(ws);
        if (rooms.size >= MAX_ROOMS) {
          safeSend(ws, { type: 'error', message: 'Сервер перегружен, попробуйте через минуту' });
          return;
        }
        const mapId: MapId = msg.mapId === 'dust' ? 'dust' : 'italy';
        const code = generateRoomCode();
        const player1: RoomPlayer = {
          ws,
          id: 1,
          input: emptyInput(),
          prevInput: emptyInput(),
          pendingPulse: emptyPulse(),
          rematchReady: false,
        };
        const room: Room = {
          code,
          mapId,
          players: [player1, null],
          state: null,
          pendingEvents: [],
          tickCount: 0,
          interval: null,
          createdAt: Date.now(),
        };
        rooms.set(code, room);
        currentRoomCode = code;
        currentPlayerId = 1;
        safeSend(ws, { type: 'room_created', code, playerId: 1, mapId });
        return;
      }

      if (type === 'join_room') {
        removePlayerFromRoom(ws);
        const code = String(msg.code || '').trim();
        if (!/^\d{4,5}$/.test(code)) {
          safeSend(ws, { type: 'error', message: 'Код комнаты должен состоять из 4–5 цифр' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'error', message: 'Комната с таким кодом не найдена' });
          return;
        }
        const emptySlot = room.players[0] === null ? 0 : room.players[1] === null ? 1 : -1;
        if (emptySlot === -1) {
          safeSend(ws, { type: 'error', message: 'Комната уже заполнена (2 из 2 игроков)' });
          return;
        }
        const pid: PlayerId = emptySlot === 0 ? 1 : 2;
        room.players[emptySlot] = {
          ws,
          id: pid,
          input: emptyInput(),
          prevInput: emptyInput(),
          pendingPulse: emptyPulse(),
          rematchReady: false,
        };
        currentRoomCode = code;
        currentPlayerId = pid;
        safeSend(ws, { type: 'room_joined', code, playerId: pid, mapId: room.mapId });

        if (room.players[0] && room.players[1]) {
          startRoomMatch(room);
        }
        return;
      }

      if (type === 'input' && currentRoomCode && currentPlayerId) {
        const room = rooms.get(currentRoomCode);
        if (!room) return;
        const player = room.players[currentPlayerId - 1];
        if (!player) return;
        const next = sanitizeInput(msg.input);
        if (next.jump && !player.input.jump) player.pendingPulse.jump = true;
        if (next.attack && !player.input.attack) player.pendingPulse.attack = true;
        if (next.throwCarrot && !player.input.throwCarrot) player.pendingPulse.throwCarrot = true;
        if (next.ult && !player.input.ult) player.pendingPulse.ult = true;
        player.input = next;
        return;
      }

      if (type === 'rematch' && currentRoomCode && currentPlayerId) {
        const room = rooms.get(currentRoomCode);
        if (!room) return;
        const player = room.players[currentPlayerId - 1];
        if (!player) return;
        player.rematchReady = true;
        if (msg.mapId === 'italy' || msg.mapId === 'dust') {
          room.mapId = msg.mapId;
        }
        broadcastRoom(room, {
          type: 'rematch_status',
          ready: [Boolean(room.players[0]?.rematchReady), Boolean(room.players[1]?.rematchReady)],
        });
        if (room.players[0]?.rematchReady && room.players[1]?.rematchReady) {
          startRoomMatch(room);
        }
        return;
      }

      if (type === 'leave_room') {
        removePlayerFromRoom(ws);
        currentRoomCode = null;
        currentPlayerId = null;
      }
    });

    ws.on('close', () => {
      removePlayerFromRoom(ws);
    });
  });

  // Periodic stale room cleanup (older than 2 hours with no active loop)
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (!room.interval && now - room.createdAt > 2 * 60 * 60 * 1000) {
        rooms.delete(code);
      }
    }
  }, 60_000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Carrot CS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
