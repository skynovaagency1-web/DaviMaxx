"use client";

import { img as relayImg } from "@/lib/img";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { adSchedule, type AdBreak } from "@davimax/core/ads";
import { getPlan } from "@davimax/core/plans";
import type { Title } from "@davimax/core/types";
import { BuyButtons } from "./BuyButtons";
import { usePlan } from "./PlanProvider";
import { KeyArt } from "./KeyArt";
import { readProgress, readSettings, saveProgress } from "@/lib/tvLibrary";
import { HEARTBEAT_SEC, VIDEO_PLAY_EVENT, sendHeartbeat } from "@/lib/usage";
import { VastAd } from "./VastAd";

/**
 * Video player (HLS or MP4) with ad breaks for the free tier.
 * With a VAST tag (VAST_TAG_URL, set on the server) each break in `adSchedule`
 * plays real ads through the Google IMA SDK. Without a tag, or when no ad comes
 * back (ad blocker, empty inventory), the break shows the house promo instead.
 */
export function Player({
  title,
  subtitle,
  src,
  unlockedBy = "plan",
  durationMin,
  episode,
  nextHref,
  vastTag,
}: {
  title: Title;
  subtitle?: string;
  /** Video address, decided on the server. Null when the viewer may not play this title. */
  src: string | null;
  /** A rented or bought title plays without ads. */
  unlockedBy?: "plan" | "purchase";
  /** Runtime of what is playing, used to place ad breaks before the video loads. */
  durationMin?: number;
  /** Season and episode being played, for Continue watching. */
  episode?: { s: number; e: number };
  /** Next episode, played automatically when "Autoplay next episode" is on. */
  nextHref?: string;
  /** VAST ad tag from the ad network. Empty = house promo only. */
  vastTag?: string;
}) {
  const router = useRouter();
  const { plan: viewerPlan } = usePlan();
  // Rentals and purchases play ad-free, like a paid plan.
  const plan = unlockedBy === "purchase" && viewerPlan === "free" ? "standard" : viewerPlan;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [breaks, setBreaks] = useState<AdBreak[]>([]);
  const [ad, setAd] = useState<AdBreak | null>(null);
  const [remaining, setRemaining] = useState(0);
  // "vast" while the ad network's ad plays, "house" for our own promo countdown.
  const [adSource, setAdSource] = useState<"vast" | "house">("house");
  const allowed = src !== null;
  const [watching, setWatching] = useState(false);

  // Watch-time heartbeat (ads excluded), the same pool logic as music listens.
  useEffect(() => {
    if (!watching || ad) return;
    const id = setInterval(() => sendHeartbeat("video", episode ? `${title.id}:s${episode.s}e${episode.e}` : title.id), HEARTBEAT_SEC * 1000);
    return () => clearInterval(id);
  }, [watching, ad, title.id, episode?.s, episode?.e]); // eslint-disable-line react-hooks/exhaustive-deps
  const backHref = `/title/${title.slug}`;

  // Show the top bar on mouse move / tap, hide it after 3s of inactivity.
  const [chrome, setChrome] = useState(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function wake() {
    setChrome(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setChrome(false), 3000);
  }
  useEffect(() => {
    wake();
    // Lock page scroll while the full-screen player is open.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      clearTimeout(hideTimer.current);
    };
  }, []);

  // Attach the HLS stream.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    let destroy: (() => void) | undefined;
    const isHls = /\.m3u8($|\?)/.test(src);
    if (!isHls || video.canPlayType("application/vnd.apple.mpegurl")) {
      // Progressive MP4, or HLS on Safari/iOS which plays it natively.
      video.src = src;
    } else {
      import("hls.js").then(({ default: Hls }) => {
        if (!Hls.isSupported()) return;
        const { quality, dataSaver } = readSettings();
        const maxH = dataSaver ? 480 : quality === "720p" ? 720 : quality === "1080p" ? 1080 : Infinity;
        const hls = new Hls({ capLevelToPlayerSize: quality === "auto" && !dataSaver });
        hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
          if (maxH === Infinity) return;
          const ok = data.levels.map((l, k) => (l.height <= maxH ? k : -1)).filter((k) => k >= 0);
          if (ok.length) hls.autoLevelCapping = Math.max(...ok);
        });
        hls.loadSource(src);
        hls.attachMedia(video);
        destroy = () => hls.destroy();
      });
    }
    return () => destroy?.();
  }, [src, allowed]);

  // Build the ad schedule once the duration is known (or from catalogue runtime).
  useEffect(() => {
    const fallback = (durationMin ?? title.durationMin ?? title.seasons?.[0]?.episodes[0]?.durationMin ?? 45) * 60;
    const list = adSchedule(plan, fallback);
    setBreaks(list);
    const preroll = list.find((b) => b.at === 0);
    if (preroll && allowed) startAd(preroll);
    else setAd(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, title.id, src, allowed]);

  function startAd(b: AdBreak) {
    videoRef.current?.pause();
    setAd(b);
    setAdSource(vastTag ? "vast" : "house");
    setRemaining(b.durationSec);
    setBreaks((list) => list.filter((x) => x !== b));
  }

  function endAd() {
    setAd(null);
    videoRef.current?.play().catch(() => {});
  }

  // House promo countdown (real ads end themselves).
  useEffect(() => {
    if (!ad || adSource === "vast") return;
    if (remaining <= 0) {
      endAd();
      return;
    }
    const id = setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => clearTimeout(id);
  }, [ad, adSource, remaining]);

  // Resume where the viewer stopped, and apply their subtitle choice.
  const lastSave = useRef(0);
  function onLoadedMetadata() {
    const v = videoRef.current;
    if (!v) return;
    const p = readProgress()[title.id];
    if (p && p.s === episode?.s && p.e === episode?.e && p.pos < v.duration - 10) v.currentTime = p.pos;
    const { subtitles, subtitleLang } = readSettings();
    for (const tr of Array.from(v.textTracks)) {
      tr.mode = subtitles && (!tr.language || tr.language.startsWith(subtitleLang)) ? "showing" : "disabled";
    }
  }
  function save() {
    const v = videoRef.current;
    if (!v || ad || !Number.isFinite(v.duration)) return;
    saveProgress({ titleId: title.id, s: episode?.s, e: episode?.e, pos: v.currentTime, dur: v.duration });
  }
  useEffect(() => () => save(), []); // eslint-disable-line react-hooks/exhaustive-deps
  function onEnded() {
    save();
    if (nextHref && readSettings().autoplayNext) router.push(nextHref);
  }

  function onTimeUpdate() {
    const t = videoRef.current?.currentTime ?? 0;
    if (Date.now() - lastSave.current > 5000) {
      lastSave.current = Date.now();
      save();
    }
    const next = breaks.find((b) => b.at > 0 && t >= b.at);
    if (next) startAd(next);
  }

  if (!allowed) {
    const needed = getPlan(title.minPlan);
    return (
      <div className="fixed inset-0 z-[60] overflow-hidden bg-black">
        <KeyArt title={title} variant="backdrop" className="absolute inset-0 opacity-60" />
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-ink-950/70 p-6 text-center">
          <p className="text-sm label">{needed.name} title</p>
          <h1 className="font-display mt-2 text-3xl font-bold">{title.name}</h1>
          <p className="mt-2 max-w-md text-mist">
            {title.ppv
              ? `Rent or buy this ${title.kind === "series" ? "series" : "film"}, or watch it with ${needed.name}.`
              : `Upgrade to ${needed.name} to watch this ${title.kind === "series" ? "series" : "film"} in ${needed.maxQuality}, with no ads.`}
          </p>
          {title.ppv && <div className="mt-6"><BuyButtons title={title} /></div>}
          <Link href="/plans" className={title.ppv ? "mt-4 text-sm text-mist underline hover:text-white" : "brand-gradient mt-6 rounded-2xl px-6 py-3 font-semibold text-on-accent"}>
            See plans
          </Link>
        </div>
        <div className="absolute top-4 left-4 sm:top-6 sm:left-6">
          <BackButton href={backHref} />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black" onMouseMove={wake} onTouchStart={wake}>
      <video
        ref={videoRef}
        className="h-full w-full object-contain"
        controls={!ad}
        playsInline
        autoPlay={!ad}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={onLoadedMetadata}
        onPlay={() => {
          setWatching(true);
          // Pause the Davimaxx Music mini-player while the film plays.
          window.dispatchEvent(new Event(VIDEO_PLAY_EVENT));
        }}
        onPause={() => {
          setWatching(false);
          save();
        }}
        onEnded={() => {
          setWatching(false);
          onEnded();
        }}
        poster={relayImg(title.artwork.backdrop)}
      />
        {ad && adSource === "vast" && vastTag && (
          <VastAd tag={vastTag} video={videoRef.current} onDone={endAd} onFail={() => setAdSource("house")} />
        )}
        {ad && adSource === "house" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-ink-800 to-ink-950 p-6 text-center">
            <span className="absolute top-5 right-5 z-10 rounded-md bg-amber px-2 py-0.5 text-xs font-bold text-on-accent">
              AD · {remaining}s
            </span>
            <p className="text-sm text-mist">Your show starts after this short break</p>
            <h2 className="font-display mt-3 text-2xl font-bold sm:text-4xl">
              Skip the ads with <span className="text-brand">Davimaxx Standard</span>
            </h2>
            <p className="mt-2 text-mist">Full HD, two screens, downloads. Cancel anytime.</p>
            <Link href="/plans" className="mt-6 rounded-2xl bg-white px-5 py-2.5 font-semibold text-on-accent">
              Upgrade now
            </Link>
          </div>
        )}
      {/* Top bar: back button and title, fades out while the film plays. */}
      <div
        className={`absolute inset-x-0 top-0 flex items-start gap-4 bg-gradient-to-b from-black/80 to-transparent p-4 pb-16 transition-opacity duration-500 sm:p-6 ${
          chrome || ad ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <BackButton href={backHref} />
        <div className="min-w-0 pt-1">
          <h1 className="font-display truncate text-lg font-bold sm:text-2xl">{title.name}</h1>
          <p className="truncate text-sm text-mist">
            {subtitle ? `${subtitle} · ` : ""}
            {unlockedBy === "purchase" ? "Rented or bought" : getPlan(plan).name}
            {getPlan(plan).ads && " · with ads"}
          </p>
        </div>
      </div>
    </div>
  );
}

function BackButton({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="Back"
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black/50 text-white ring-1 ring-white/20 backdrop-blur hover:bg-black/70 "
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </Link>
  );
}
