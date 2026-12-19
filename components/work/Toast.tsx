"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type ToastOptions = {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  celebrate?: boolean;
  durationMs?: number;
};

type ToastState = ToastOptions & { id: number };

const ToastContext = createContext<(options: ToastOptions) => void>(() => undefined);

export function useToast() {
  return useContext(ToastContext);
}

const CONFETTI_COLOURS = ["#f2b632", "#2f4372", "#1f8a5b", "#e4572e", "#7aa5ff"];

function Confetti({ seed }: { seed: number }) {
  return (
    <div className="confetti" aria-hidden="true" key={seed}>
      {Array.from({ length: 18 }).map((_, i) => {
        const angle = (i / 18) * Math.PI * 2;
        const distance = 70 + ((i * 37 + seed) % 50);
        return (
          <span
            key={i}
            style={
              {
                background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
                "--dx": `${Math.cos(angle) * distance}px`,
                "--dy": `${Math.sin(angle) * distance - 40}px`,
                "--rot": `${(i * 47) % 360}deg`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((options: ToastOptions) => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    const next = { ...options, id: Date.now() };
    setToast(next);
    timer.current = setTimeout(() => setToast(null), options.durationMs ?? 5000);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {toast ? (
          <div className="toast" key={toast.id}>
            {toast.celebrate ? <Confetti seed={toast.id % 97} /> : null}
            <span>{toast.message}</span>
            {toast.actionLabel && toast.onAction ? (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
              >
                {toast.actionLabel}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
