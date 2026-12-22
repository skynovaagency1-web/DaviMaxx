"use client";

import { useEffect, useRef } from "react";
import { readConsent } from "./CookieBanner";

/* Minimal typing for the parts of the Google IMA SDK used here. */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Ima = any;
declare global {
  interface Window {
    google?: { ima?: Ima };
  }
}

const IMA_SRC = "https://imasdk.googleapis.com/js/sdkloader/ima3.js";
let imaLoading: Promise<Ima> | null = null;

function loadIma(): Promise<Ima> {
  if (window.google?.ima) return Promise.resolve(window.google.ima);
  imaLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = IMA_SRC;
    s.async = true;
    s.onload = () => (window.google?.ima ? resolve(window.google.ima) : reject(new Error("IMA missing")));
    s.onerror = () => {
      imaLoading = null;
      reject(new Error("IMA blocked"));
    };
    document.head.appendChild(s);
  });
  return imaLoading;
}

/**
 * Adds the values an ad network needs to a VAST tag: a cache buster, the page,
 * and, without the viewer's consent, the flags for non-personalised, limited ads
 * (CNIL rule: no ad tracking before "Accepter").
 */
export function buildTagUrl(tag: string, pageUrl: string, consent: "accepted" | "refused" | null): string {
  let url: URL;
  try {
    url = new URL(tag);
  } catch {
    return tag;
  }
  url.searchParams.set("correlator", String(Date.now()));
  if (!url.searchParams.has("url")) url.searchParams.set("url", pageUrl);
  if (!url.searchParams.has("description_url")) url.searchParams.set("description_url", pageUrl);
  if (consent !== "accepted") {
    url.searchParams.set("npa", "1");
    url.searchParams.set("ltd", "1");
  }
  return url.toString();
}

/**
 * Plays one ad break from a VAST tag with the Google IMA SDK, over the film's
 * own <video>. Calls onDone when the ads finish and onFail when there is no ad,
 * the SDK is blocked (ad blockers) or nothing starts within 8 seconds, so the
 * player can fall back to the house promo or simply carry on.
 */
export function VastAd({
  tag,
  video,
  onDone,
  onFail,
}: {
  tag: string;
  video: HTMLVideoElement | null;
  onDone: () => void;
  onFail: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  const fail = useRef(onFail);
  done.current = onDone;
  fail.current = onFail;

  useEffect(() => {
    const box = boxRef.current;
    if (!box || !video) return;
    let manager: Ima | null = null;
    let loader: Ima | null = null;
    let finished = false;
    let started = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      (ok ? done : fail).current();
    };
    const timer = setTimeout(() => !started && finish(false), 8000);
    const onResize = () => manager?.resize(box.clientWidth, box.clientHeight, window.google!.ima!.ViewMode.NORMAL);

    loadIma()
      .then((ima) => {
        if (finished) return;
        ima.settings.setLocale(document.documentElement.lang || "fr");
        const container = new ima.AdDisplayContainer(box, video);
        container.initialize();
        loader = new ima.AdsLoader(container);
        loader.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, () => finish(false));
        loader.addEventListener(ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, (e: Ima) => {
          manager = e.getAdsManager(video);
          manager.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, () => finish(started));
          manager.addEventListener(ima.AdEvent.Type.STARTED, () => (started = true));
          manager.addEventListener(ima.AdEvent.Type.CONTENT_RESUME_REQUESTED, () => finish(true));
          manager.addEventListener(ima.AdEvent.Type.ALL_ADS_COMPLETED, () => finish(true));
          try {
            manager.init(box.clientWidth, box.clientHeight, ima.ViewMode.NORMAL);
            manager.start();
          } catch {
            finish(false);
          }
        });
        const req = new ima.AdsRequest();
        req.adTagUrl = buildTagUrl(tag, location.href, readConsent());
        req.linearAdSlotWidth = box.clientWidth;
        req.linearAdSlotHeight = box.clientHeight;
        req.setAdWillAutoPlay(true);
        req.setAdWillPlayMuted(false);
        loader.requestAds(req);
      })
      .catch(() => finish(false));

    window.addEventListener("resize", onResize);
    return () => {
      finished = true;
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      manager?.destroy();
      loader?.destroy();
    };
  }, [tag, video]);

  return <div ref={boxRef} className="absolute inset-0 z-10" aria-label="Publicité" />;
}
