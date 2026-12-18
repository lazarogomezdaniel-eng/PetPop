import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Crown, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import type { Locale } from '../engine/types';
import { PRO_MESSAGES } from '../i18n/proMessages';
import { pushBackHandler } from '../lib/capacitorBridge';

export type LegalDoc = 'privacy' | 'terms' | null;

interface ProModalProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  priceLabel: string;
  isPro: boolean;
  busyAction: 'buy' | 'restore' | null;
  onPurchase: () => void;
  onRestore: () => void;
  initialDoc?: LegalDoc;
  notice?: string | null;
  storeLabel?: string | null;
}

export const ProModal: React.FC<ProModalProps> = ({
  open,
  onClose,
  locale,
  priceLabel,
  isPro,
  busyAction,
  onPurchase,
  onRestore,
  initialDoc = null,
  notice = null,
  storeLabel = null,
}) => {
  const [legalDoc, setLegalDoc] = useState<LegalDoc>(initialDoc);

  useEffect(() => {
    if (open) {
      setLegalDoc(initialDoc ?? null);
    } else {
      setLegalDoc(null);
    }
  }, [open, initialDoc]);

  useEffect(() => {
    if (!open) return;

    const handleBack = () => {
      if (legalDoc !== null && !initialDoc) {
        setLegalDoc(null);
      } else {
        onClose();
      }
      return true;
    };

    const removeNativeBack = pushBackHandler(handleBack);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      removeNativeBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, legalDoc, initialDoc, onClose]);

  if (!open) return null;

  const p = PRO_MESSAGES[locale];
  const activeSections = legalDoc === 'privacy' ? p.privacySections : p.termsSections;
  const activeTitle = legalDoc === 'privacy' ? p.privacyTitle : p.termsTitle;

  const handleLegalBack = () => {
    if (initialDoc) {
      onClose();
    } else {
      setLegalDoc(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md bg-[#141822] text-[#f0f2f8] rounded-2xl border border-[#2b334b] shadow-2xl p-5 sm:p-6 max-h-[88dvh] flex flex-col">
        <button
          type="button"
          onClick={onClose}
          aria-label={p.close}
          className="absolute top-4 right-4 p-2 rounded-lg bg-[#1b2030] border border-[#2b334b] text-[#9aa2b8] hover:text-white hover:border-[#5fa4f9] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {legalDoc !== null ? (
          <>
            <div className="flex items-center gap-2 pr-10">
              <button
                type="button"
                onClick={handleLegalBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[#07090e] bg-[#5fa4f9] hover:bg-[#7bb5ff] transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{p.back}</span>
              </button>
              <h2 id="pro-modal-title" className="text-sm sm:text-base font-bold text-white truncate">
                {activeTitle}
              </h2>
            </div>

            <div className="mt-4 overflow-y-auto overscroll-contain pr-1 space-y-4 text-sm text-[#c7cee0] leading-relaxed">
              {activeSections.map((section) => (
                <section key={section.heading}>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#5fa4f9]">
                    {section.heading}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#c7cee0]">{section.body}</p>
                </section>
              ))}
            </div>

            <div className="mt-4 pt-3.5 border-t border-[#2b334b] flex items-center gap-2">
              <button
                type="button"
                onClick={handleLegalBack}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#1b2030] border border-[#2b334b] hover:border-[#5fa4f9] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#5fa4f9]" />
                <span>{p.back}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-4 rounded-xl bg-[#0b0d13] border border-[#2b334b] hover:border-[#9aa2b8] text-[#9aa2b8] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {p.close}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3 pr-10">
              <span className="w-10 h-10 rounded-xl bg-[#5a3c14] border border-[#f59f33]/70 text-[#f59f33] flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 id="pro-modal-title" className="text-lg font-bold text-white flex items-center gap-2">
                  <span>{p.title}</span>
                  {storeLabel && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#1b2030] border border-[#2b334b] text-[#9aa2b8]">
                      {storeLabel}
                    </span>
                  )}
                </h2>
                <p className="text-xs text-[#f59f33] font-medium">{p.oneTime}</p>
              </div>
            </div>

            <p className="mt-3 text-xs sm:text-sm text-[#c7cee0] leading-relaxed">{p.subtitle}</p>

            <ul className="mt-4 space-y-2.5 text-xs sm:text-[13px] text-[#f0f2f8] overflow-y-auto overscroll-contain pr-1">
              {p.features.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5">
                  <span className="mt-0.5 w-4 h-4 rounded-full bg-[#1e5236] border border-[#1fd88a]/60 text-[#1fd88a] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                  <span className="leading-snug">{feat}</span>
                </li>
              ))}
            </ul>

            {notice && (
              <div className="mt-3.5 px-3 py-2 rounded-xl bg-[#1f3b60]/50 border border-[#5fa4f9]/60 text-[11px] text-[#dcebff] leading-snug">
                {notice}
              </div>
            )}

            <div className="mt-5 space-y-2">
              {isPro ? (
                <div className="w-full py-3 px-4 rounded-xl bg-[#1e5236] border border-[#1fd88a] text-white text-sm font-bold flex items-center justify-center gap-2">
                  <Check className="w-4 h-4 text-[#1fd88a]" />
                  <span>{p.badgePro}</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={onPurchase}
                  className="w-full py-3 px-4 rounded-xl bg-[#f59f33] hover:bg-[#ffa93d] text-[#07090e] text-sm font-extrabold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-lg"
                >
                  {busyAction === 'buy' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{p.buying}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {p.buyCta} · {priceLabel}
                      </span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={onRestore}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1b2030] border border-[#2b334b] hover:border-[#5fa4f9] text-[#c7cee0] hover:text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {busyAction === 'restore' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{p.restoring}</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 text-[#5fa4f9]" />
                    <span>{p.restoreCta}</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 pt-3 border-t border-[#2b334b] flex items-center justify-center gap-4 text-[11px] text-[#9aa2b8]">
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="hover:text-[#5fa4f9] underline underline-offset-2 cursor-pointer"
              >
                {p.privacyLink}
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="hover:text-[#5fa4f9] underline underline-offset-2 cursor-pointer"
              >
                {p.termsLink}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
