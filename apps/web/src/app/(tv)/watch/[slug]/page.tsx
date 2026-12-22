import { notFound, redirect } from "next/navigation";
import { getTitleBySlug, publicTitle, ratingAllowed, titleAccess } from "@davimax/core";
import { getParental } from "@/lib/parental";
import { Player } from "@/components/Player";
import { getEntitlements } from "@/lib/entitlements";

/**
 * The access check runs here, on the server: the video address is only sent to the
 * browser when the viewer's plan or a rental/purchase allows it.
 */
export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ s?: string; e?: string }>;
}) {
  const t = getTitleBySlug((await params).slug);
  if (!t) notFound();
  // Parental controls are checked on the server too, so the video address never reaches a blocked profile.
  if (!ratingAllowed(t.rating, (await getParental()).limit)) redirect(`/title/${t.slug}`);
  const { s, e } = await searchParams;
  const season = t.seasons?.find((x) => x.number === Number(s ?? 1));
  const episode = season?.episodes.find((x) => x.number === Number(e ?? 1));

  // The episode after this one (next in the season, or first of the next season).
  const eps = (t.seasons ?? []).flatMap((x) => x.episodes.map((ep) => ({ s: x.number, e: ep.number })));
  const at = season && episode ? eps.findIndex((x) => x.s === season.number && x.e === episode.number) : -1;
  const next = at >= 0 ? eps[at + 1] : undefined;

  const access = titleAccess(await getEntitlements(), t);
  const src = access === "locked" ? null : (episode?.streamUrl ?? t.streamUrl);

  return (
    <Player
      title={publicTitle(t)}
      subtitle={episode && season ? `S${season.number} E${episode.number} · ${episode.title}` : undefined}
      src={src}
      unlockedBy={access === "purchase" ? "purchase" : "plan"}
      durationMin={episode?.durationMin}
      episode={season && episode ? { s: season.number, e: episode.number } : undefined}
      vastTag={process.env.VAST_TAG_URL || undefined}
      nextHref={next ? `/watch/${t.slug}?s=${next.s}&e=${next.e}` : undefined}
    />
  );
}
