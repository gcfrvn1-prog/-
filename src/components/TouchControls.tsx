import React, { useRef } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Shield, Zap } from 'lucide-react';
import type { PlayerId, PlayerInput } from '../game/types.ts';

type ActionKey = keyof PlayerInput;

interface PlayerTouchDeckProps {
  playerId: PlayerId;
  ultReady: boolean;
  throwCooldownRatio: number; // 0 = ready, 1 = cooling down
  rotated180?: boolean;
  compact?: boolean;
  onActionChange: (playerId: PlayerId, action: ActionKey, pressed: boolean) => void;
}

export const PlayerTouchDeck: React.FC<PlayerTouchDeckProps> = ({
  playerId,
  ultReady,
  throwCooldownRatio,
  rotated180 = false,
  compact = false,
  onActionChange,
}) => {
  const activePointers = useRef<Map<number, ActionKey>>(new Map());
  const isP1 = playerId === 1;
  const accentRing = isP1 ? 'border-blue-500/50' : 'border-amber-500/50';
  const primaryBg = isP1
    ? 'bg-blue-600/90 active:bg-blue-500 border-blue-400/60'
    : 'bg-amber-600/90 active:bg-amber-500 border-amber-400/60';

  const handleDown = (action: ActionKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    activePointers.current.set(e.pointerId, action);
    onActionChange(playerId, action, true);
  };

  const handleUp = (action: ActionKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (activePointers.current.has(e.pointerId)) {
      activePointers.current.delete(e.pointerId);
    }
    onActionChange(playerId, action, false);
  };

  const btnSize = compact
    ? 'h-11 w-[42px] sm:h-12 sm:w-12'
    : 'h-12 w-12 sm:h-14 sm:w-14';
  const attackSize = compact
    ? 'h-12 w-12 sm:h-14 sm:w-14'
    : 'h-14 w-14 sm:h-16 sm:w-16';

  return (
    <div
      className={`no-select flex items-center justify-between gap-1 w-full px-1.5 sm:px-3 py-1.5 sm:py-2 ${
        rotated180 ? 'rotate-180' : ''
      }`}
    >
      {/* Left Thumb: Movement + Jump */}
      <div className="flex items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          aria-label="Влево"
          onPointerDown={handleDown('left')}
          onPointerUp={handleUp('left')}
          onPointerCancel={handleUp('left')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnSize} flex items-center justify-center rounded-xl border ${accentRing} bg-[#1E2634]/90 text-slate-100 active:scale-95 active:bg-slate-700 transition-transform touch-none`}
        >
          <ArrowLeft className="w-6 h-6" />
        </button>

        <button
          type="button"
          aria-label="Прыжок"
          onPointerDown={handleDown('jump')}
          onPointerUp={handleUp('jump')}
          onPointerCancel={handleUp('jump')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnSize} flex items-center justify-center rounded-xl border ${accentRing} bg-[#1E2634]/90 text-slate-100 active:scale-95 active:bg-slate-700 transition-transform touch-none`}
        >
          <ArrowUp className="w-6 h-6" />
        </button>

        <button
          type="button"
          aria-label="Вправо"
          onPointerDown={handleDown('right')}
          onPointerUp={handleUp('right')}
          onPointerCancel={handleUp('right')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnSize} flex items-center justify-center rounded-xl border ${accentRing} bg-[#1E2634]/90 text-slate-100 active:scale-95 active:bg-slate-700 transition-transform touch-none`}
        >
          <ArrowRight className="w-6 h-6" />
        </button>
      </div>

      {/* Right Thumb: Carrot Combat Actions */}
      <div className="flex items-center gap-1 sm:gap-1.5">
        {/* Ult "Урожай" */}
        <button
          type="button"
          aria-label="Ульта Урожай"
          disabled={!ultReady}
          onPointerDown={handleDown('ult')}
          onPointerUp={handleUp('ult')}
          onPointerCancel={handleUp('ult')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnSize} relative flex flex-col items-center justify-center rounded-xl border transition-transform touch-none ${
            ultReady
              ? 'border-yellow-400 bg-yellow-500/90 text-slate-950 active:scale-95 shadow-lg shadow-yellow-500/25'
              : 'border-slate-700/70 bg-[#1A202B]/70 text-slate-500 opacity-65'
          }`}
        >
          <Zap className="w-4 h-4 sm:w-5 sm:h-5" />
          <span className="text-[9px] sm:text-[10px] font-bold leading-none mt-0.5">УЛЬТА</span>
        </button>

        {/* Block */}
        <button
          type="button"
          aria-label="Блок морковью"
          onPointerDown={handleDown('block')}
          onPointerUp={handleUp('block')}
          onPointerCancel={handleUp('block')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnSize} flex flex-col items-center justify-center rounded-xl border ${accentRing} bg-[#1E2634]/90 text-slate-100 active:scale-95 active:bg-slate-700 transition-transform touch-none`}
        >
          <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
          <span className="text-[9px] sm:text-[10px] font-bold leading-none mt-0.5">БЛОК</span>
        </button>

        {/* Throw Carrot */}
        <button
          type="button"
          aria-label="Бросок моркови"
          onPointerDown={handleDown('throwCarrot')}
          onPointerUp={handleUp('throwCarrot')}
          onPointerCancel={handleUp('throwCarrot')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnSize} relative overflow-hidden flex flex-col items-center justify-center rounded-xl border border-orange-500/50 bg-[#1E2634]/90 text-orange-300 active:scale-95 active:bg-orange-950/70 transition-transform touch-none`}
        >
          {throwCooldownRatio > 0 && (
            <div
              className="absolute inset-x-0 bottom-0 bg-orange-500/25 pointer-events-none"
              style={{ height: `${Math.round(throwCooldownRatio * 100)}%` }}
            />
          )}
          <CarrotMiniIcon className="w-4 h-4 sm:w-5 sm:h-5 relative z-10" />
          <span className="text-[9px] sm:text-[10px] font-bold leading-none mt-0.5 relative z-10">БРОСОК</span>
        </button>

        {/* Primary Melee Carrot Strike */}
        <button
          type="button"
          aria-label="Удар морковью"
          onPointerDown={handleDown('attack')}
          onPointerUp={handleUp('attack')}
          onPointerCancel={handleUp('attack')}
          onContextMenu={(e) => e.preventDefault()}
          className={`${attackSize} flex flex-col items-center justify-center rounded-2xl border-2 ${primaryBg} text-white shadow-lg active:scale-95 transition-transform touch-none`}
        >
          <CarrotMiniIcon className="w-6 h-6 sm:w-7 sm:h-7" />
          <span className="text-[10px] sm:text-[11px] font-extrabold leading-none mt-0.5 tracking-wide">УДАР</span>
        </button>
      </div>
    </div>
  );
};

export const CarrotMiniIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M17.5 3.5c-1.1 1-1.5 2.4-1.3 3.6M20.5 6.5c-1.2-.2-2.6.2-3.6 1.3M19 4l-2 2"
      stroke="#22C55E"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    <path
      d="M16.5 7.5c1.2 1.2 1 3.3-.6 4.9L6.8 20.7c-.8.7-2 .1-1.6-.9l3.7-9.1c.9-2.2 3.1-3.5 5.4-3.5.9 0 1.6.1 2.2.3Z"
      fill="#FF7A2F"
      stroke="#7C2D12"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path d="M10.5 11.5l1.6 1.6M8.2 15.2l1.2 1.2" stroke="#FED7AA" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
