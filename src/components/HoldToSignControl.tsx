import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, CheckCircle2, FileCheck2, Fingerprint, ShieldCheck, X } from 'lucide-react';

interface HoldToSignControlProps {
  label: string;
  busy?: boolean;
  busyLabel?: string;
  disabled?: boolean;
  holdMs?: number;
  checkboxText?: string;
  helperText?: string;
  onSign: () => void | Promise<void>;
}

export function HoldToSignControl({
  label,
  busy = false,
  busyLabel = 'در حال ثبت امضای دیجیتال...',
  disabled = false,
  holdMs = 2200,
  checkboxText = 'تمام مفاد، مبلغ، زمان‌بندی و شرایط این قرارداد را مطالعه کردم و تایید می‌کنم.',
  helperText = 'برای جلوگیری از امضای ناخواسته، پس از تایید مفاد، دکمه را ۲ ثانیه نگه دارید.',
  onSign,
}: HoldToSignControlProps) {
  const shouldReduceMotion = useReducedMotion();
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsPulse, setTermsPulse] = useState(false);
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0); // 0 to 1
  const [earlyReleaseHint, setEarlyReleaseHint] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const completedRef = useRef(false);
  const onSignRef = useRef(onSign);
  onSignRef.current = onSign;

  const stopHold = useCallback((reset = true) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    if (reset) {
      setProgress(0);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const triggerCompletion = useCallback(async () => {
    completedRef.current = true;
    stopHold(false);
    setProgress(1);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([18, 30, 24]);
      }
    } catch {}
    try {
      await onSignRef.current();
    } finally {
      setProgress(0);
      completedRef.current = false;
    }
  }, [stopHold]);

  const startHold = useCallback(() => {
    if (busy || disabled || completedRef.current) return;
    if (!termsAccepted) {
      setTermsPulse(true);
      setEarlyReleaseHint(false);
      setTimeout(() => setTermsPulse(false), 750);
      return;
    }

    setEarlyReleaseHint(false);
    setHolding(true);
    startTimeRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const ratio = Math.min(1, elapsed / holdMs);
      setProgress(ratio);
      if (ratio >= 1) {
        void triggerCompletion();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [busy, disabled, holdMs, termsAccepted, triggerCompletion]);

  const handleRelease = useCallback(() => {
    if (!holding || completedRef.current) return;
    const elapsed = performance.now() - startTimeRef.current;
    stopHold(true);
    if (elapsed > 120 && elapsed < holdMs) {
      setEarlyReleaseHint(true);
      setTimeout(() => setEarlyReleaseHint(false), 2600);
    }
  }, [holdMs, holding, stopHold]);

  const remainingSec = Math.max(0.1, ((1 - progress) * holdMs) / 1000).toFixed(1);

  return (
    <div className="space-y-2.5 w-full text-right">
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => {
          setTermsAccepted((prev) => !prev);
          setTermsPulse(false);
          setEarlyReleaseHint(false);
        }}
        className={`w-full p-3 rounded-2xl border text-right flex items-start gap-2.5 transition-all cursor-pointer disabled:opacity-60 ${
          termsAccepted
            ? 'bg-emerald-500/10 border-emerald-500/40 text-slate-900 dark:text-white'
            : termsPulse
            ? 'bg-amber-500/15 border-amber-500 text-slate-900 dark:text-white ring-2 ring-amber-500/35'
            : 'bg-slate-50 dark:bg-[#131924] border-slate-200/90 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:border-blue-500/40'
        }`}
      >
        <span
          aria-hidden="true"
          className={`w-5 h-5 mt-0.5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
            termsAccepted
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white dark:bg-[#0e1420] border-slate-300 dark:border-white/25 text-transparent'
          }`}
        >
          <Check size={13} strokeWidth={3} />
        </span>
        <span className="text-[11px] sm:text-xs font-bold leading-relaxed flex-1">
          {checkboxText}
        </span>
      </button>

      {termsPulse && !termsAccepted && (
        <p className="text-[11px] font-black text-amber-600 dark:text-amber-400 px-1 flex items-center gap-1.5">
          <FileCheck2 size={14} className="shrink-0" />
          <span>لطفاً ابتدا تیک مطالعه و تایید مفاد قرارداد را بزنید</span>
        </p>
      )}

      <button
        type="button"
        disabled={busy || disabled}
        onPointerDown={(e) => {
          if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
          try {
            e.currentTarget.setPointerCapture?.(e.pointerId);
          } catch {}
          startHold();
        }}
        onPointerUp={handleRelease}
        onPointerCancel={handleRelease}
        onPointerLeave={() => {
          if (holding) handleRelease();
        }}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            startHold();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            handleRelease();
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative w-full min-h-[52px] px-4 rounded-2xl overflow-hidden select-none touch-none font-black text-xs sm:text-[13px] flex items-center justify-center gap-2 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
          busy
            ? 'bg-emerald-700 text-white cursor-wait opacity-90'
            : !termsAccepted
            ? 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-300 border border-slate-300/80 dark:border-white/10 cursor-not-allowed'
            : holding
            ? 'bg-emerald-700 text-white scale-[0.985] shadow-lg shadow-emerald-600/30 border border-emerald-400/50'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/25 border border-emerald-400/35 cursor-pointer'
        }`}
      >
        {/* GPU-composited progress sweep */}
        <span
          aria-hidden="true"
          style={{
            transform: `scaleX(${holding || progress > 0 ? progress : 0})`,
            transformOrigin: 'right center',
          }}
          className={`pointer-events-none absolute inset-0 bg-gradient-to-l from-emerald-400/45 via-teal-400/35 to-emerald-300/45 ${
            shouldReduceMotion ? '' : 'transition-none'
          }`}
        />

        <span className="relative z-10 flex items-center justify-center gap-2 whitespace-nowrap">
          {busy ? (
            <>
              <span className="w-4 h-4 border-2 border-white/35 border-t-white rounded-full animate-spin shrink-0" />
              <span>{busyLabel}</span>
            </>
          ) : holding ? (
            <>
              <Fingerprint size={17} className="animate-pulse shrink-0" />
              <span className="tabular-nums">نگه دارید... ({remainingSec} ثانیه)</span>
            </>
          ) : progress >= 1 ? (
            <>
              <CheckCircle2 size={17} className="shrink-0" />
              <span>امضا ثبت شد!</span>
            </>
          ) : (
            <>
              <Fingerprint size={17} className="shrink-0" />
              <span>{label}</span>
            </>
          )}
        </span>
      </button>

      <p className={`text-[10.5px] font-bold px-1 leading-relaxed ${earlyReleaseHint ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {earlyReleaseHint
          ? 'دکمه را رها کردید! برای جلوگیری از امضای تصادفی، تا تکمیل نوار سبز نگه دارید.'
          : helperText}
      </p>
    </div>
  );
}

interface HoldToSignModalProps {
  open: boolean;
  title: string;
  contractTitle?: string;
  contractId?: string;
  amount?: number;
  roleLabel?: string;
  deadlineText?: string;
  actionLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirmSign: () => void | Promise<void>;
}

export function HoldToSignModal({
  open,
  title,
  contractTitle,
  contractId,
  amount,
  roleLabel,
  deadlineText,
  actionLabel,
  busy = false,
  onCancel,
  onConfirmSign,
}: HoldToSignModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !busy && onCancel()}
          className="fixed inset-0 bg-black/80 backdrop-blur-md z-[650] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        >
          <motion.div
            initial={{ scale: 0.96, y: 12, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, y: 12, opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#0d121c] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4 relative shadow-2xl text-right"
          >
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="absolute top-4 left-4 w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-center text-slate-700 dark:text-white disabled:opacity-50"
            >
              <X size={18} />
            </button>

            <div className="flex items-center gap-3 pl-10">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck size={22} />
              </div>
              <div className="min-w-0">
                <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 block">
                  تایید هوشمند و امضای دیجیتال
                </span>
                <h3 className="text-base font-black text-slate-900 dark:text-white leading-snug">
                  {title}
                </h3>
              </div>
            </div>

            {(contractTitle || amount !== undefined) && (
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#131924] border border-slate-200/80 dark:border-white/[0.08] space-y-2 text-xs">
                {contractTitle && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">قرارداد:</span>
                    <span className="font-black text-slate-900 dark:text-white text-left">
                      {contractTitle}
                      {contractId ? ` (${contractId})` : ''}
                    </span>
                  </div>
                )}
                {amount !== undefined && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">مبلغ کل:</span>
                    <span className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {Number(amount || 0).toLocaleString()} تومان
                    </span>
                  </div>
                )}
                {roleLabel && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">نقش شما:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{roleLabel}</span>
                  </div>
                )}
                {deadlineText && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">مهلت تحویل:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{deadlineText}</span>
                  </div>
                )}
              </div>
            )}

            <HoldToSignControl
              label={`نگه دارید: ${actionLabel}`}
              busy={busy}
              onSign={onConfirmSign}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
