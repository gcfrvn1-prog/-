import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall.ts';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF6B1A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#EA580C] active:scale-[0.98] transition whitespace-nowrap shrink-0 min-h-[44px]"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Установить' : 'Установить приложение'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-600 bg-[#1E2633] px-3.5 py-2 text-sm font-semibold text-slate-100 hover:bg-[#283244] active:scale-[0.98] transition whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Download className="w-4 h-4 shrink-0 text-[#FF6B1A]" />
          <span>На экран телефона</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#1A222E] p-5 shadow-2xl text-slate-100">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-xl font-bold tracking-wide text-white">
                  Установка на iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Закрыть"
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-sm text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num font-bold text-[#FF6B1A]">1.</span>
                  <span>
                    Нажмите кнопку <strong className="inline-flex items-center gap-1 text-white"><Share className="w-3.5 h-3.5 inline" /> Поделиться</strong> в нижней или верхней панели Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num font-bold text-[#FF6B1A]">2.</span>
                  <span>
                    Пролистайте вниз и выберите <strong className="text-white">На экран «Домой»</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-num font-bold text-[#FF6B1A]">3.</span>
                  <span>Запускайте игру прямо с рабочего стола без браузерных рамок.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#FF6B1A] py-2.5 text-sm font-bold text-white hover:bg-[#EA580C] transition min-h-[44px]"
              >
                Понятно
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:right-auto z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-[#1B222D]/95 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg pointer-events-none">
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>Офлайн-режим: доступна игра на одном телефоне и против бота</span>
    </div>
  );
};
