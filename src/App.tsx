import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Globe,
  Smartphone,
  Swords,
  Users,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import {
  MAPS,
  type GameEvent,
  type GameMode,
  type GameState,
  type MapId,
  type PlayerId,
  type PlayerInput,
} from './game/types.ts';
import { MAP_BACKDROPS } from './game/renderer.ts';
import { GameArenaView } from './components/GameArenaView.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls.tsx';
import { useOnlineStatus } from './hooks/usePWAInstall.ts';

type ScreenState = 'TITLE' | 'ONLINE_LOBBY' | 'PLAYING';

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('TITLE');
  const [selectedMap, setSelectedMap] = useState<MapId>('italy');
  const [mode, setMode] = useState<GameMode>('local');

  // Online WebSocket state
  const wsRef = useRef<WebSocket | null>(null);
  const onlineStateRef = useRef<GameState | null>(null);
  const onlineEventsRef = useRef<GameEvent[]>([]);
  const [initialOnlineState, setInitialOnlineState] = useState<GameState | null>(null);
  const [roomCode, setRoomCode] = useState<string>('');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [myPlayerId, setMyPlayerId] = useState<PlayerId>(1);
  const [onlineStatus, setOnlineStatus] = useState<'idle' | 'connecting' | 'waiting' | 'connected'>('idle');
  const [onlineError, setOnlineError] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const isOnline = useOnlineStatus();
  const [matchSeq, setMatchSeq] = useState(0);
  const [opponentLeft, setOpponentLeft] = useState(false);
  const [rematchReady, setRematchReady] = useState<[boolean, boolean]>([false, false]);

  const closeSocket = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'leave_room' }));
      } catch {
        // ignore
      }
      wsRef.current.close();
      wsRef.current = null;
    }
    setOnlineStatus('idle');
    setRoomCode('');
    setOpponentLeft(false);
    setRematchReady([false, false]);
    onlineStateRef.current = null;
    onlineEventsRef.current = [];
  }, []);

  const connectAndSend = useCallback(
    (payload: Record<string, unknown>) => {
      setOnlineError('');
      setOpponentLeft(false);
      setRematchReady([false, false]);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(payload));
        return;
      }

      closeSocket();
      setOnlineStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify(payload));
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        const type = String(msg.type || '');

        if (type === 'room_created') {
          setRoomCode(String(msg.code || ''));
          setMyPlayerId(1);
          setOnlineStatus('waiting');
          return;
        }

        if (type === 'room_joined') {
          setRoomCode(String(msg.code || ''));
          setMyPlayerId((msg.playerId as PlayerId) || 2);
          if (msg.mapId === 'italy' || msg.mapId === 'dust') {
            setSelectedMap(msg.mapId);
          }
          setOnlineStatus('waiting');
          return;
        }

        if (type === 'match_start') {
          const state = msg.state as GameState;
          if (msg.mapId === 'italy' || msg.mapId === 'dust') {
            setSelectedMap(msg.mapId);
          }
          onlineStateRef.current = state;
          onlineEventsRef.current = state.lastEvents ? [...state.lastEvents] : [];
          setInitialOnlineState(state);
          setMatchSeq((n) => n + 1);
          setRematchReady([false, false]);
          setOpponentLeft(false);
          setOnlineStatus('connected');
          setMode('online');
          setScreen('PLAYING');
          return;
        }

        if (type === 'state') {
          const state = msg.state as GameState;
          onlineStateRef.current = state;
          if (state.lastEvents && state.lastEvents.length > 0) {
            onlineEventsRef.current.push(...state.lastEvents);
          }
          return;
        }

        if (type === 'rematch_status') {
          const ready = msg.ready as [boolean, boolean];
          if (Array.isArray(ready)) {
            setRematchReady([Boolean(ready[0]), Boolean(ready[1])]);
          }
          return;
        }

        if (type === 'opponent_left') {
          setOpponentLeft(true);
          return;
        }

        if (type === 'error') {
          setOnlineError(String(msg.message || 'Ошибка подключения'));
          setOnlineStatus('idle');
        }
      };

      ws.onerror = () => {
        setOnlineError('Не удалось подключиться к серверу. Проверьте интернет.');
        setOnlineStatus('idle');
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
      };
    },
    [closeSocket]
  );

  // Auto-join room from URL query ?room=XXXX
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode && /^\d{4,5}$/.test(inviteCode.trim())) {
      const clean = inviteCode.trim();
      setJoinCodeInput(clean);
      setScreen('ONLINE_LOBBY');
      connectAndSend({ type: 'join_room', code: clean });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [connectAndSend]);

  // Cleanup socket on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  const handleStartLocal = (targetMode: 'local' | 'bot') => {
    closeSocket();
    setMode(targetMode);
    setScreen('PLAYING');
  };

  const handleSendOnlineInput = useCallback((input: PlayerInput) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'input', input }));
    }
  }, []);

  const handleRequestOnlineRematch = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'rematch', mapId: selectedMap }));
    }
  }, [selectedMap]);

  const handleExitToMenu = useCallback(() => {
    closeSocket();
    setScreen('TITLE');
  }, [closeSocket]);

  const handleCopyInviteLink = async () => {
    const url = `${window.location.origin}/?room=${roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setOnlineError(`Ссылка для друга: ${url}`);
    }
  };

  if (screen === 'PLAYING') {
    return (
      <>
        <GameArenaView
          mode={mode}
          mapId={selectedMap}
          myPlayerId={myPlayerId}
          roomCode={roomCode}
          matchSeq={matchSeq}
          initialOnlineState={initialOnlineState}
          onlineStateRef={onlineStateRef}
          onlineEventsRef={onlineEventsRef}
          opponentLeft={opponentLeft}
          rematchReady={rematchReady}
          onSendOnlineInput={handleSendOnlineInput}
          onRequestOnlineRematch={handleRequestOnlineRematch}
          onExitToMenu={handleExitToMenu}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col justify-between bg-[#11161F] text-slate-100 overflow-x-hidden">
      {/* Live CS Town Key-Art Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src={MAP_BACKDROPS[selectedMap]}
          alt={MAPS[selectedMap].title}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-55 transition-opacity duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#11161F]/80 via-[#11161F]/55 to-[#11161F]/95" />
      </div>

      {/* Minimal Top Utility Bar (PWA Install only) */}
      <div className="relative z-10 flex items-center justify-between px-4 sm:px-8 pt-safe pt-3">
        <div className="text-xs font-semibold text-slate-300 tracking-wide">
          Бои на морковках · 2 игрока
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-4 sm:py-6">
        {screen === 'TITLE' ? (
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Left Column: Bespoke SVG Emblem & Title Lockup */}
            <div className="lg:col-span-6 flex flex-col items-center lg:items-start text-center lg:text-left">
              <div className="inline-flex items-center justify-center mb-3">
                <svg
                  viewBox="0 0 120 80"
                  className="w-24 h-16 drop-shadow-lg"
                  aria-hidden="true"
                >
                  {/* Crossed Tactical Carrots SVG Lockup */}
                  <g transform="translate(60 42) rotate(-36)">
                    <path d="M-8 -30 C-4 -42, 0 -44, 0 -30 C2 -42, 7 -42, 7 -30" fill="none" stroke="#22C55E" strokeWidth="5" strokeLinecap="round" />
                    <path d="M-11 -26 Q0 -30 11 -26 L3 28 Q0 34 -3 28 Z" fill="#FF6B1A" stroke="#7C2D12" strokeWidth="2.5" />
                  </g>
                  <g transform="translate(60 42) rotate(36)">
                    <path d="M-8 -30 C-4 -42, 0 -44, 0 -30 C2 -42, 7 -42, 7 -30" fill="none" stroke="#16A34A" strokeWidth="5" strokeLinecap="round" />
                    <path d="M-11 -26 Q0 -30 11 -26 L3 28 Q0 34 -3 28 Z" fill="#FB923C" stroke="#7C2D12" strokeWidth="2.5" />
                  </g>
                </svg>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.04] [text-wrap:balance]">
                МОРКОВНЫЙ ЗАМЕС
              </h1>
              <p className="mt-3 text-sm sm:text-base text-slate-300 max-w-md leading-relaxed">
                Спецназовец Беркут против повстанца Феникса в маленьком городке КС. Никакого огнестрела — только свежие морковки!
              </p>

              {/* Character VS Preview Strip */}
              <div className="mt-5 flex items-center gap-4 text-xs font-semibold text-slate-300">
                <span className="text-blue-400">КТ · Беркут</span>
                <span className="text-slate-500">против</span>
                <span className="text-amber-400">Т · Феникс</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>До 2 побед</span>
              </div>
            </div>

            {/* Right Column: Map Picker & Mode Actions */}
            <div className="lg:col-span-6 w-full max-w-md mx-auto lg:max-w-none rounded-2xl border border-slate-700/80 bg-[#171F2C]/92 p-4 sm:p-6 shadow-2xl">
              {/* Town Map Selector */}
              <div>
                <div className="text-xs font-bold text-slate-400 mb-2">
                  Выберите городок КС
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['italy', 'dust'] as MapId[]).map((id) => {
                    const m = MAPS[id];
                    const active = selectedMap === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedMap(id)}
                        className={`text-left rounded-xl border p-2.5 transition min-h-[64px] ${
                          active
                            ? 'border-[#FF6B1A] bg-[#FF6B1A]/15 text-white'
                            : 'border-slate-700/80 bg-[#121822]/80 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="font-display text-sm sm:text-base font-bold leading-tight">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                          {m.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Game Modes */}
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleStartLocal('local')}
                  className="w-full min-h-[54px] rounded-xl bg-[#FF6B1A] hover:bg-[#EA580C] active:scale-[0.99] text-white px-4 py-3 font-bold flex items-center justify-between transition shadow-lg shadow-orange-950/30"
                >
                  <span className="flex items-center gap-3">
                    <Smartphone className="w-5 h-5 shrink-0" />
                    <span className="text-left">
                      <span className="block text-sm sm:text-base leading-tight">Вдвоём на одном телефоне</span>
                      <span className="block text-[11px] font-medium text-orange-100/90">
                        Два набора кнопок на экране · работает офлайн
                      </span>
                    </span>
                  </span>
                  <Swords className="w-5 h-5 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => setScreen('ONLINE_LOBBY')}
                  className="w-full min-h-[54px] rounded-xl bg-[#222C3D] hover:bg-[#2A374C] border border-slate-600/80 active:scale-[0.99] text-white px-4 py-3 font-bold flex items-center justify-between transition"
                >
                  <span className="flex items-center gap-3">
                    <Globe className="w-5 h-5 text-sky-400 shrink-0" />
                    <span className="text-left">
                      <span className="block text-sm sm:text-base leading-tight">С другом по сети (2 телефона)</span>
                      <span className="block text-[11px] font-medium text-slate-400">
                        Создайте комнату и отправьте код или ссылку
                      </span>
                    </span>
                  </span>
                  <Users className="w-5 h-5 text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => handleStartLocal('bot')}
                  className="w-full min-h-[48px] rounded-xl bg-[#131924] hover:bg-[#1C2434] border border-slate-700/80 active:scale-[0.99] text-slate-200 px-4 py-2.5 font-semibold flex items-center justify-between transition"
                >
                  <span className="flex items-center gap-3">
                    <Bot className="w-5 h-5 text-amber-400 shrink-0" />
                    <span className="text-sm">Тренировка против бота</span>
                  </span>
                  <span className="text-xs text-slate-400">1 игрок</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ONLINE LOBBY (2 PHONES) */
          <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-[#171F2C]/95 p-5 sm:p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                closeSocket();
                setScreen('TITLE');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white min-h-[40px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Назад</span>
            </button>

            <h2 className="mt-2 font-display text-2xl font-bold text-white">
              Дуэль по сети (2 телефона)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Карта: {MAPS[selectedMap].title}
            </p>

            {!isOnline && (
              <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-950/50 px-3 py-2 text-xs font-medium text-amber-200">
                Нет интернета. Для сетевой дуэли нужна связь, но вы можете играть вдвоём на одном телефоне офлайн!
              </div>
            )}

            {onlineError && (
              <div className="mt-3 rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs font-medium text-red-200">
                {onlineError}
              </div>
            )}

            {onlineStatus === 'waiting' && roomCode ? (
              <div className="mt-5 rounded-xl border border-slate-700 bg-[#111722] p-5 text-center">
                <div className="text-xs font-semibold text-slate-400">
                  Код вашей комнаты
                </div>
                <div className="mt-1 font-mono-num text-4xl font-bold tracking-[0.18em] text-[#FF6B1A]">
                  {roomCode}
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Передайте код другу или отправьте ссылку-приглашение:
                </p>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="mt-4 w-full min-h-[46px] rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>Ссылка скопирована!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-300" />
                      <span>Скопировать ссылку другу</span>
                    </>
                  )}
                </button>
                <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-[#FF6B1A]" />
                  <span>Ожидаем второго игрока...</span>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                <button
                  type="button"
                  disabled={onlineStatus === 'connecting'}
                  onClick={() => connectAndSend({ type: 'create_room', mapId: selectedMap })}
                  className="w-full min-h-[48px] rounded-xl bg-[#FF6B1A] hover:bg-[#EA580C] disabled:opacity-60 text-white font-bold flex items-center justify-center gap-2 transition"
                >
                  {onlineStatus === 'connecting' ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Swords className="w-5 h-5" />
                  )}
                  <span>Создать комнату</span>
                </button>

                <div className="border-t border-slate-800 pt-4">
                  <label htmlFor="room-code-input" className="block text-xs font-semibold text-slate-400 mb-2">
                    Или введите код комнаты друга
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="room-code-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      placeholder="1234"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 min-h-[46px] rounded-lg border border-slate-700 bg-[#111722] px-3.5 text-center font-mono-num text-lg font-bold tracking-widest text-white placeholder:text-slate-600 focus:border-[#FF6B1A] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={joinCodeInput.length < 4 || onlineStatus === 'connecting'}
                      onClick={() => connectAndSend({ type: 'join_room', code: joinCodeInput })}
                      className="min-h-[46px] rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 px-5 text-sm font-bold text-white transition whitespace-nowrap"
                    >
                      Войти
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Single flat control hint line */}
      <footer className="relative z-10 px-4 pb-safe pb-3 text-center text-xs text-slate-400">
        Управление: Удар · Бросок моркови · Блок (отражает бросок) · Ульта «Урожай» при 100% заряда
      </footer>

      <OfflineIndicator />
    </div>
  );
}
