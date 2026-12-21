"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "compass-install-dismissed-at";

/** Pages where an install prompt gets in the way, e.g. the QR report form people use once. */
function isQuietPage(pathname: string | null) {
  return Boolean(pathname && /^\/r(\/|$)/.test(pathname));
}
const SNOOZE_DAYS = 14;

function isStandalone() {
  if (typeof window === "undefined") {
    return false;
  }
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) ||
    (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return at > 0 && Date.now() - at < SNOOZE_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/**
 * Registers the service worker and offers "install the app" to anyone not
 * already running it as an installed app. Chrome/Edge/Android use the native
 * prompt; iOS Safari gets short Share → Add to Home Screen instructions.
 */
export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<"hidden" | "native" | "ios">("hidden");
  const pathname = usePathname();
  const quiet = isQuietPage(pathname);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    if (isStandalone() || recentlyDismissed()) {
      return;
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
      setMode("native");
    };
    const onInstalled = () => setMode("hidden");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isIos()) {
      timer = setTimeout(() => setMode("ios"), 3000);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, []);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // private mode: just hide for this visit
    }
    setMode("hidden");
  };

  if (mode === "hidden" || quiet) {
    return null;
  }

  return (
    <div className="install-prompt" role="dialog" aria-label="Install Compass">
      <img src="/icons/icon-192.png" alt="" width={44} height={44} />
      <div className="install-prompt-text">
        <strong>Get the Compass app</strong>
        {mode === "ios" ? (
          <span>
            Tap <ShareGlyph /> Share, then <b>Add to Home Screen</b>.
          </span>
        ) : (
          <span>One tap to your tasks. No app store needed.</span>
        )}
      </div>
      <div className="install-prompt-actions">
        {mode === "native" && deferred ? (
          <button
            type="button"
            className="install-prompt-primary"
            onClick={async () => {
              await deferred.prompt();
              const choice = await deferred.userChoice.catch(() => null);
              if (choice?.outcome !== "accepted") {
                dismiss();
              } else {
                setMode("hidden");
              }
              setDeferred(null);
            }}
          >
            Install
          </button>
        ) : null}
        <button type="button" className="install-prompt-close" onClick={dismiss} aria-label="Not now">
          Not now
        </button>
      </div>
    </div>
  );
}

function ShareGlyph() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      style={{ verticalAlign: "-3px" }}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v12" />
      <path d="M8 7l4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}
