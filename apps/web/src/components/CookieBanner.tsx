"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CONSENT_COOKIE, CONSENT_MAX_AGE_DAYS, type ConsentChoice } from "@davimax/core/compliance";

const OPEN_EVENT = "davimax:cookie-settings";

export function readConsent(): ConsentChoice | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CONSENT_COOKIE}=(accepted|refused)`));
  return (m?.[1] as ConsentChoice | undefined) ?? null;
}

/**
 * Cookie banner (CNIL rules): "Refuser" is as easy as "Accepter", nothing optional is
 * loaded before a choice, the choice lasts 6 months and can be changed from the footer.
 */
export function CookieBanner() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(readConsent() === null);
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);

  const choose = (c: ConsentChoice) => {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${CONSENT_COOKIE}=${c}; Max-Age=${CONSENT_MAX_AGE_DAYS * 86400}; Path=/; SameSite=Lax${secure}`;
    setOpen(false);
  };

  if (!open) return null;
  return (
    <div role="dialog" aria-label="Cookies" lang="fr" className="fixed inset-x-3 bottom-3 z-[60] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:max-w-md">
      <div className="glass rounded-card p-5 text-sm text-white" data-theme="tv">
        <p className="font-semibold">Cookies</p>
        <p className="mt-1 text-mist">
          Davimaxx utilise des cookies nécessaires (session, contrôle parental). La formule gratuite affiche des publicités : elles ne sont personnalisées
          qu'avec votre accord. <Link href="/legal/cookies" className="underline">En savoir plus</Link>
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => choose("refused")} className="btn rounded-xl border border-white/25 px-4 py-2.5 font-semibold">Refuser</button>
          <button onClick={() => choose("accepted")} className="btn rounded-xl border border-white/25 px-4 py-2.5 font-semibold">Accepter</button>
        </div>
      </div>
    </div>
  );
}

/** Footer link that reopens the banner. */
export function CookieSettingsButton({ className = "underline" }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      Gérer les cookies
    </button>
  );
}
