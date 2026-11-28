import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Home,
  Volume2,
  VolumeX,
  Trophy,
  Gamepad2,
} from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type GameMode,
  type GameState,
  type MapId,
  type MatchPhase,
  type PlayerId,
  type PlayerInput,
} from '../game/types.ts';
import {
  computeBotInput,
  createBotBrain,
  createInitialGameState,
  emptyInput,
  stepGameState,
} from '../game/engine.ts';
import { ArenaFX, MAP_BACKDROPS, renderArena } from '../game/renderer.ts';
import { soundFX } from '../game/sound.ts';
import { PlayerTouchDeck } from './TouchControls.tsx';

interface HudSnapshot {
  phase: MatchPhase;
  round: number;
  maxRounds: number;
  roundTimer: number;
  scores: [number, number];
  matchWinner: PlayerId | 0;
  p1Hp: number;
  p1Ult: number;
  p1ThrowRatio: number;
  p1Dmg: number;
  p1Hits: number;
  p2Hp: number;
  p2Ult: number;
  p2ThrowRatio: number;
  p2Dmg: number;
  p2Hits: number;
}

function extractHud(s: GameState): HudSnapshot {
  return {
    phase: s.phase,
    round: s.round,
    maxRounds: s.maxRounds,
    roundTimer: Math.ceil(s.roundTimer),
    scores: [s.scores[0], s.scores[1]],
    matchWinner: s.matchWinner,
    p1Hp: s.fighters[0].hp,
    p1Ult: Math.floor(s.fighters[0].ult),
    p1ThrowRatio: s.fighters[0].throwCooldown / s.fighters[0].throwMaxCooldown,
    p1Dmg: s.fighters[0].damageDealt,
    p1Hits: s.fighters[0].carrotHits,
    p2Hp: s.fighters[1].hp,
    p2Ult: Math.floor(s.fighters[1].ult),
    p2ThrowRatio: s.fighters[1].throwCooldown / s.fighters[1].throwMaxCooldown,
    p2Dmg: s.fighters[1].damageDealt,
    p2Hits: s.fighters[1].carrotHits,
  };
}

interface GameArenaViewProps {
  mode: GameMode;
  mapId: MapId;
  myPlayerId?: PlayerId; // for online mode
  roomCode?: string;
  matchSeq?: number;
  initialOnlineState?: GameState | null;
  onlineStateRef?: React.MutableRefObject<GameState | null>;
  onlineEventsRef?: React.MutableRefObject<GameState['lastEvents']>;
  opponentLeft?: boolean;
  rematchReady?: [boolean, boolean];
  onSendOnlineInput?: (input: PlayerInput) => void;
  onRequestOnlineRematch?: () => void;
  onExitToMenu: () => void;
}

export const GameArenaView: React.FC<GameArenaViewProps> = ({
  mode,
  mapId,
  myPlayerId = 1,
  roomCode,
  matchSeq = 0,
  initialOnlineState,
  onlineStateRef,
  onlineEventsRef,
  opponentLeft = false,
  rematchReady = [false, false],
  onSendOnlineInput,
  onRequestOnlineRematch,
  onExitToMenu,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropRef = useRef<HTMLImageElement | null>(null);
  const fxRef = useRef<ArenaFX>(new ArenaFX());
  const localStateRef = useRef<GameState>(
    mode === 'online' && initialOnlineState ? initialOnlineState : createInitialGameState(mapId)
  );
  const inputsRef = useRef<[PlayerInput, PlayerInput]>([emptyInput(), emptyInput()]);
  const prevInputsRef = useRef<[PlayerInput, PlayerInput]>([emptyInput(), emptyInput()]);
  const botBrainRef = useRef(createBotBrain());
  const pausedRef = useRef(false);
  const lastHudPhaseRef = useRef<MatchPhase>(localStateRef.current.phase);

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(() => soundFX.isMuted());
  const [flipTopPlayer, setFlipTopPlayer] = useState(true);
  const [showTouchOnDesktop, setShowTouchOnDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900 : true
  );
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : true
  );

  const [hud, setHud] = useState<HudSnapshot>(() => extractHud(localStateRef.current));

  // Reset FX and held inputs on new online rematch
  useEffect(() => {
    if (mode === 'online' && matchSeq > 0) {
      fxRef.current = new ArenaFX();
      inputsRef.current = [emptyInput(), emptyInput()];
      prevInputsRef.current = [emptyInput(), emptyInput()];
      if (initialOnlineState) {
        localStateRef.current = initialOnlineState;
        lastHudPhaseRef.current = initialOnlineState.phase;
        setHud(extractHud(initialOnlineState));
      }
    }
  }, [mode, matchSeq, initialOnlineState]);

  // Track viewport orientation for ergonomic 2-player local layout
  useEffect(() => {
    const onResize = () => {
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 900);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Load town backdrop image
  useEffect(() => {
    const img = new Image();
    img.src = MAP_BACKDROPS[mapId];
    backdropRef.current = img;
  }, [mapId]);

  const togglePause = useCallback(() => {
    if (mode === 'online') return; // online matches cannot freeze server
    pausedRef.current = !pausedRef.current;
    setPaused(pausedRef.current);
  }, [mode]);

  const toggleMute = useCallback(() => {
    const next = !soundFX.isMuted();
    soundFX.setMuted(next);
    setMuted(next);
  }, []);

  const handleRestartLocal = useCallback(() => {
    localStateRef.current = createInitialGameState(mapId);
    inputsRef.current = [emptyInput(), emptyInput()];
    prevInputsRef.current = [emptyInput(), emptyInput()];
    botBrainRef.current = createBotBrain();
    fxRef.current = new ArenaFX();
    pausedRef.current = false;
    setPaused(false);
    setHud(extractHud(localStateRef.current));
  }, [mapId]);

  const syncOnlineInput = useCallback(() => {
    if (mode === 'online' && onSendOnlineInput) {
      const idx = myPlayerId === 2 ? 1 : 0;
      onSendOnlineInput({ ...inputsRef.current[idx] });
    }
  }, [mode, myPlayerId, onSendOnlineInput]);

  const handleTouchAction = useCallback(
    (playerId: PlayerId, action: keyof PlayerInput, pressed: boolean) => {
      const targetIdx = mode === 'online' ? (myPlayerId === 2 ? 1 : 0) : playerId - 1;
      if (inputsRef.current[targetIdx][action] !== pressed) {
        inputsRef.current[targetIdx][action] = pressed;
        syncOnlineInput();
      }
    },
    [mode, myPlayerId, syncOnlineInput]
  );

  // Keyboard bindings
  useEffect(() => {
    const setKey = (code: string, pressed: boolean) => {
      const p1 = inputsRef.current[0];
      const p2 = inputsRef.current[1];
      let changedOnline = false;

      if (mode === 'local') {
        switch (code) {
          case 'KeyA': p1.left = pressed; break;
          case 'KeyD': p1.right = pressed; break;
          case 'KeyW': p1.jump = pressed; break;
          case 'KeyF': p1.attack = pressed; break;
          case 'KeyG': p1.throwCarrot = pressed; break;
          case 'KeyS': p1.block = pressed; break;
          case 'KeyE': p1.ult = pressed; break;
          case 'ArrowLeft': p2.left = pressed; break;
          case 'ArrowRight': p2.right = pressed; break;
          case 'ArrowUp': p2.jump = pressed; break;
          case 'KeyK': case 'Numpad1': p2.attack = pressed; break;
          case 'KeyL': case 'Numpad2': p2.throwCarrot = pressed; break;
          case 'ArrowDown': p2.block = pressed; break;
          case 'KeyO': case 'Numpad3': p2.ult = pressed; break;
        }
      } else {
        const target = mode === 'online' && myPlayerId === 2 ? p2 : p1;
        switch (code) {
          case 'KeyA': case 'ArrowLeft': target.left = pressed; changedOnline = true; break;
          case 'KeyD': case 'ArrowRight': target.right = pressed; changedOnline = true; break;
          case 'KeyW': case 'ArrowUp': case 'Space': target.jump = pressed; changedOnline = true; break;
          case 'KeyF': case 'KeyJ': case 'KeyZ': target.attack = pressed; changedOnline = true; break;
          case 'KeyG': case 'KeyK': case 'KeyX': target.throwCarrot = pressed; changedOnline = true; break;
          case 'KeyS': case 'ArrowDown': case 'ShiftLeft': target.block = pressed; changedOnline = true; break;
          case 'KeyE': case 'KeyL': case 'KeyC': target.ult = pressed; changedOnline = true; break;
        }
      }

      if (changedOnline) {
        syncOnlineInput();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        togglePause();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        setKey(e.code, true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      setKey(e.code, false);
    };

    const onBlur = () => {
      inputsRef.current = [emptyInput(), emptyInput()];
      syncOnlineInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [mode, myPlayerId, syncOnlineInput, togglePause]);

  // 60fps Canvas Game Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let hudTimer = 0;

    const frame = (now: number) => {
      const rawDt = Math.max(0, (now - lastTime) / 1000);
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      const fx = fxRef.current;

      if (mode === 'online') {
        // Consume queued events from server
        if (onlineEventsRef && onlineEventsRef.current.length > 0) {
          fx.consumeEvents(onlineEventsRef.current);
          onlineEventsRef.current = [];
        }
        if (onlineStateRef?.current) {
          localStateRef.current = onlineStateRef.current;
        }
        fx.update(dt);
      } else if (!pausedRef.current) {
        fx.update(dt);
        if (fx.hitstop <= 0) {
          if (mode === 'bot') {
            inputsRef.current[1] = computeBotInput(localStateRef.current, botBrainRef.current, dt);
          }

          stepGameState(
            localStateRef.current,
            inputsRef.current,
            prevInputsRef.current,
            dt
          );

          prevInputsRef.current = [
            { ...inputsRef.current[0] },
            { ...inputsRef.current[1] },
          ];

          if (localStateRef.current.lastEvents.length > 0) {
            fx.consumeEvents(localStateRef.current.lastEvents);
          }
        }
      }

      // Render canvas at crisp DPR
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.round(ARENA_WIDTH * dpr);
        const targetH = Math.round(ARENA_HEIGHT * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderArena(ctx, localStateRef.current, fx, backdropRef.current);
          ctx.restore();
        }
      }

      // Update React HUD at ~15Hz or immediately on phase change
      hudTimer += dt;
      if (hudTimer >= 0.066 || localStateRef.current.phase !== lastHudPhaseRef.current) {
        hudTimer = 0;
        lastHudPhaseRef.current = localStateRef.current.phase;
        setHud(extractHud(localStateRef.current));
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [mode, onlineEventsRef, onlineStateRef]);

  const activePlayerDeckId: PlayerId = mode === 'online' ? myPlayerId : 1;
  const activeUltReady =
    activePlayerDeckId === 1 ? hud.p1Ult >= 100 : hud.p2Ult >= 100;
  const activeThrowRatio =
    activePlayerDeckId === 1 ? hud.p1ThrowRatio : hud.p2ThrowRatio;

  return (
    <div className="h-[100dvh] w-full flex flex-col justify-between bg-[#11161F] text-slate-100 overflow-hidden no-select">
      {/* TOP PERIMETER HUD */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-2.5 sm:px-4 pt-safe pb-1.5 bg-[#161D28]/95 border-b border-slate-800 shrink-0">
        {/* Player 1 Status (CT) */}
        <div className="flex-1 min-w-0 max-w-[38%]">
          <div className="flex items-center justify-between gap-1 text-xs font-bold mb-1">
            <span className="truncate text-blue-400">
              КТ · Беркут{mode === 'online' && myPlayerId === 1 ? ' (Вы)' : ''}
            </span>
            <span className="font-mono-num text-slate-200 shrink-0">{hud.p1Hp} HP</span>
          </div>
          <div className="h-2.5 w-full rounded-sm bg-slate-800 overflow-hidden border border-slate-700">
            <div
              className="h-full bg-gradient-to-r from-blue-600 to-sky-400 transition-[width] duration-100"
              style={{ width: `${Math.max(0, hud.p1Hp)}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <div className="h-1.5 flex-1 rounded-sm bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-100 ${
                  hud.p1Ult >= 100 ? 'bg-yellow-400' : 'bg-orange-500'
                }`}
                style={{ width: `${hud.p1Ult}%` }}
              />
            </div>
            <div className="flex items-center gap-1 shrink-0" aria-label={`Счёт КТ: ${hud.scores[0]}`}>
              {[0, 1].map((idx) => (
                <span
                  key={idx}
                  className={`h-2 w-2 rounded-xs ${
                    hud.scores[0] > idx ? 'bg-blue-400' : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Center Timer & Controls */}
        <div className="flex flex-col items-center justify-center shrink-0 px-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
              className="h-8 w-8 flex items-center justify-center rounded-md bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <div className="flex flex-col items-center px-2">
              <span className="font-mono-num text-lg sm:text-xl font-bold leading-none text-white">
                {String(hud.roundTimer).padStart(2, '0')}
              </span>
              <span className="text-[10px] font-semibold text-slate-400 leading-none mt-0.5 whitespace-nowrap">
                Раунд {hud.round}/{hud.maxRounds}
              </span>
            </div>
            {mode !== 'online' ? (
              <button
                type="button"
                onClick={togglePause}
                aria-label="Пауза"
                className="h-8 w-8 flex items-center justify-center rounded-md bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700"
              >
                {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            ) : (
              <button
                type="button"
                onClick={onExitToMenu}
                aria-label="Выйти из матча"
                className="h-8 w-8 flex items-center justify-center rounded-md bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-700"
              >
                <Home className="w-4 h-4" />
              </button>
            )}
          </div>
          {mode === 'online' && roomCode && (
            <span className="text-[10px] font-mono-num text-slate-400 mt-0.5">
              Комната {roomCode}
            </span>
          )}
        </div>

        {/* Player 2 Status (T) */}
        <div className="flex-1 min-w-0 max-w-[38%]">
          <div className="flex items-center justify-between gap-1 text-xs font-bold mb-1">
            <span className="font-mono-num text-slate-200 shrink-0">{hud.p2Hp} HP</span>
            <span className="truncate text-amber-400 text-right">
              {mode === 'online' && myPlayerId === 2 ? '(Вы) ' : ''}Феникс · Т
            </span>
          </div>
          <div className="h-2.5 w-full rounded-sm bg-slate-800 overflow-hidden border border-slate-700 flex justify-end">
            <div
              className="h-full bg-gradient-to-l from-amber-500 to-orange-400 transition-[width] duration-100"
              style={{ width: `${Math.max(0, hud.p2Hp)}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <div className="flex items-center gap-1 shrink-0" aria-label={`Счёт Т: ${hud.scores[1]}`}>
              {[0, 1].map((idx) => (
                <span
                  key={idx}
                  className={`h-2 w-2 rounded-xs ${
                    hud.scores[1] > idx ? 'bg-amber-400' : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
            <div className="h-1.5 flex-1 rounded-sm bg-slate-800 overflow-hidden flex justify-end">
              <div
                className={`h-full transition-[width] duration-100 ${
                  hud.p2Ult >= 100 ? 'bg-yellow-400' : 'bg-orange-500'
                }`}
                style={{ width: `${hud.p2Ult}%` }}
              />
            </div>
          </div>
        </div>
      </header>

      {/* LOCAL 2P PORTRAIT TOP DECK (Player 2 controls rotated 180 deg for face-to-face play!) */}
      {mode === 'local' && isPortrait && showTouchOnDesktop && (
        <div className="relative bg-[#161D28] border-b border-slate-800 shrink-0">
          <div className="flex items-center justify-between px-3 pt-1 text-[11px] text-amber-400 font-semibold">
            <span>Повстанец (Т) · Игрок 2</span>
            <button
              type="button"
              onClick={() => setFlipTopPlayer((v) => !v)}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white px-2 py-0.5 rounded bg-slate-800"
            >
              <RotateCw className="w-3 h-3" />
              <span>{flipTopPlayer ? 'Лицом к лицу' : 'Обычный верх'}</span>
            </button>
          </div>
          <PlayerTouchDeck
            playerId={2}
            ultReady={hud.p2Ult >= 100}
            throwCooldownRatio={hud.p2ThrowRatio}
            rotated180={flipTopPlayer}
            compact
            onActionChange={handleTouchAction}
          />
        </div>
      )}

      {/* ISOLATED 60FPS ARENA VIEWPORT */}
      <main className="relative flex-1 min-h-0 flex items-center justify-center bg-[#0D1118] p-1 sm:p-2">
        <div className="relative w-full h-full max-w-[1160px] flex items-center justify-center">
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-full aspect-[960/500] w-auto h-auto rounded-lg border border-slate-800 shadow-2xl bg-[#1A202C]"
          />

          {/* Desktop subtle toggle for on-screen buttons */}
          {!isPortrait && (
            <div className="hidden md:flex items-center gap-3 absolute bottom-2 left-1/2 -translate-x-1/2 pointer-events-auto">
              <button
                type="button"
                onClick={() => setShowTouchOnDesktop((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900/80 border border-slate-700/80 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
              >
                <Gamepad2 className="w-3.5 h-3.5 text-[#FF6B1A]" />
                <span>{showTouchOnDesktop ? 'Скрыть экранные кнопки' : 'Показать экранные кнопки'}</span>
              </button>
            </div>
          )}
        </div>
      </main>

      {/* BOTTOM TOUCH CONTROLS */}
      {showTouchOnDesktop ? (
        mode === 'local' ? (
          isPortrait ? (
            <div className="bg-[#161D28] border-t border-slate-800 pb-safe shrink-0">
              <div className="px-3 pt-1 text-[11px] text-blue-400 font-semibold">
                Спецназ (КТ) · Игрок 1
              </div>
              <PlayerTouchDeck
                playerId={1}
                ultReady={hud.p1Ult >= 100}
                throwCooldownRatio={hud.p1ThrowRatio}
                compact
                onActionChange={handleTouchAction}
              />
            </div>
          ) : (
            /* Landscape / Wide 2-Player Side-by-Side Bottom Decks */
            <div className="grid grid-cols-2 divide-x divide-slate-800 bg-[#161D28] border-t border-slate-800 pb-safe shrink-0">
              <div>
                <div className="px-3 pt-1 text-[11px] text-blue-400 font-semibold">
                  Спецназ (КТ) · Игрок 1
                </div>
                <PlayerTouchDeck
                  playerId={1}
                  ultReady={hud.p1Ult >= 100}
                  throwCooldownRatio={hud.p1ThrowRatio}
                  compact
                  onActionChange={handleTouchAction}
                />
              </div>
              <div>
                <div className="px-3 pt-1 text-[11px] text-amber-400 font-semibold text-right">
                  Повстанец (Т) · Игрок 2
                </div>
                <PlayerTouchDeck
                  playerId={2}
                  ultReady={hud.p2Ult >= 100}
                  throwCooldownRatio={hud.p2ThrowRatio}
                  compact
                  onActionChange={handleTouchAction}
                />
              </div>
            </div>
          )
        ) : (
          /* Single-Phone (Online or Bot) Thumb Deck */
          <div className="bg-[#161D28] border-t border-slate-800 pb-safe shrink-0">
            <div className="max-w-3xl mx-auto">
              <PlayerTouchDeck
                playerId={activePlayerDeckId}
                ultReady={activeUltReady}
                throwCooldownRatio={activeThrowRatio}
                onActionChange={handleTouchAction}
              />
            </div>
          </div>
        )
      ) : (
        /* Keyboard Hint Strip on Desktop */
        <footer className="hidden md:flex items-center justify-center gap-6 px-4 py-2 bg-[#161D28] border-t border-slate-800 text-xs text-slate-400 shrink-0">
          {mode === 'local' ? (
            <>
              <span><strong className="text-blue-400">Игрок 1 (КТ):</strong> A/D шаг · W прыжок · F удар · G бросок · S блок · E ульта</span>
              <span aria-hidden="true">·</span>
              <span><strong className="text-amber-400">Игрок 2 (Т):</strong> ←/→ шаг · ↑ прыжок · K удар · L бросок · ↓ блок · O ульта</span>
            </>
          ) : (
            <span>A/D или ←/→ движение · W/↑/Пробел прыжок · F удар · G бросок · S блок · E ульта · Esc пауза</span>
          )}
        </footer>
      )}

      {/* PAUSE MODAL */}
      {paused && mode !== 'online' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-[#1A222E] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white tracking-wide">ПАУЗА</h2>
            <p className="mt-1 text-sm text-slate-400">Раунд {hud.round} из {hud.maxRounds}</p>
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="w-full min-h-[46px] rounded-lg bg-[#FF6B1A] text-white font-bold hover:bg-[#EA580C] transition flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                <span>Продолжить бой</span>
              </button>
              <button
                type="button"
                onClick={handleRestartLocal}
                className="w-full min-h-[46px] rounded-lg bg-slate-800 text-slate-100 font-semibold hover:bg-slate-700 transition flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Начать заново</span>
              </button>
              <button
                type="button"
                onClick={onExitToMenu}
                className="w-full min-h-[46px] rounded-lg border border-slate-700 text-slate-300 font-semibold hover:bg-slate-800 transition flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                <span>Главное меню</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MATCH OVER MODAL */}
      {hud.phase === 'MATCH_END' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#1A222E] p-6 shadow-2xl text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
              <Trophy className="w-7 h-7" />
            </div>
            <h2 className="mt-3 font-display text-2xl font-bold text-white tracking-wide">
              {hud.matchWinner === 1
                ? 'ПОБЕДА СПЕЦНАЗА (КТ)!'
                : hud.matchWinner === 2
                ? 'ПОБЕДА ПОВСТАНЦЕВ (Т)!'
                : 'БОЕВАЯ НИЧЬЯ!'}
            </h2>
            <p className="mt-1 text-sm text-slate-400 font-mono-num">
              Счёт по раундам: {hud.scores[0]} — {hud.scores[1]}
            </p>

            {/* Match Combat Summary */}
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#131821] p-3.5 border border-slate-800 text-left">
              <div>
                <div className="text-xs font-bold text-blue-400">КТ · Беркут</div>
                <div className="mt-1 text-xs text-slate-400">Урон: <span className="font-mono-num text-white font-semibold">{hud.p1Dmg}</span></div>
                <div className="text-xs text-slate-400">Удары: <span className="font-mono-num text-white font-semibold">{hud.p1Hits}</span></div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold text-amber-400">Т · Феникс</div>
                <div className="mt-1 text-xs text-slate-400">Урон: <span className="font-mono-num text-white font-semibold">{hud.p2Dmg}</span></div>
                <div className="text-xs text-slate-400">Удары: <span className="font-mono-num text-white font-semibold">{hud.p2Hits}</span></div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {mode === 'online' ? (
                <button
                  type="button"
                  onClick={onRequestOnlineRematch}
                  disabled={rematchReady[myPlayerId - 1]}
                  className="w-full min-h-[48px] rounded-lg bg-[#FF6B1A] text-white font-bold hover:bg-[#EA580C] disabled:opacity-60 transition flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {rematchReady[myPlayerId - 1]
                      ? `Ожидаем соперника (${(rematchReady[0] ? 1 : 0) + (rematchReady[1] ? 1 : 0)}/2)`
                      : 'Реванш'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRestartLocal}
                  className="w-full min-h-[48px] rounded-lg bg-[#FF6B1A] text-white font-bold hover:bg-[#EA580C] transition flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Сыграть ещё раз</span>
                </button>
              )}

              <button
                type="button"
                onClick={onExitToMenu}
                className="w-full min-h-[46px] rounded-lg border border-slate-700 text-slate-300 font-semibold hover:bg-slate-800 transition flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                <span>В главное меню</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OPPONENT DISCONNECTED MODAL (ONLINE) */}
      {mode === 'online' && opponentLeft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-xs rounded-2xl border border-slate-700 bg-[#1A222E] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-bold text-white">Соперник вышел из боя</h2>
            <p className="mt-2 text-sm text-slate-400">
              Связь со вторым игроком прервалась. Вы можете вернуться в меню и создать новую комнату.
            </p>
            <button
              type="button"
              onClick={onExitToMenu}
              className="mt-5 w-full min-h-[46px] rounded-lg bg-[#FF6B1A] text-white font-bold hover:bg-[#EA580C] transition"
            >
              Вернуться в меню
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
