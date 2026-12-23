// Reads what a Reddit search result can tell us. Facts from docs/api-tests.md:
// results carry no date, so the age is estimated from the post ID.
import type { SearchResult } from "@/lib/integrations/firecrawl";

const DAY_MS = 24 * 60 * 60 * 1000;

// Post IDs are one base-36 counter that only goes up. This anchor is the
// newest ID seen on 8 Dec 2026 (end of that day, UTC).
//
// UPDATE IT ABOUT ONCE A MONTH: open reddit.com/r/all/new, copy the ID from
// the newest post's link (/comments/<id>/) and set both values below. The
// estimate drifts by roughly one day for every two weeks since the anchor.
const ANCHOR_ID = "1xlc6sq";
const ANCHOR_MS = Date.parse("2026-12-08T23:59:59Z");

// Measured: about 1.35 million new IDs a day. The two rates lean about 8% to
// the "newer" side, so a post is kept by mistake rather than dropped by mistake.
const IDS_PER_DAY_AFTER_ANCHOR = 1_250_000;
const IDS_PER_DAY_BEFORE_ANCHOR = 1_450_000;

/** The estimated time of a post, never later than `now`. */
export function estimatePostedAt(postId: string, now: number): number | null {
  if (!/^[a-z0-9]{1,9}$/.test(postId)) return null;
  const ahead = parseInt(postId, 36) - parseInt(ANCHOR_ID, 36);
  const rate =
    ahead >= 0 ? IDS_PER_DAY_AFTER_ANCHOR : IDS_PER_DAY_BEFORE_ANCHOR;
  // Reddit's first posts are from 2005. Very old IDs were given out slower, so
  // the straight line would put them too early to be a valid date.
  const estimate = ANCHOR_MS + (ahead / rate) * DAY_MS;
  return Math.min(now, Math.max(estimate, Date.parse("2005-06-01T00:00:00Z")));
}

export type RedditPost = { id: string; url: string };

/** The post behind a link, or null for subreddit pages, user pages and other sites. */
export function readPostUrl(link: string): RedditPost | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== "reddit.com" && !host.endsWith(".reddit.com")) return null;
  const match =
    /^\/(?:(r|user)\/([A-Za-z0-9_-]+)\/)?comments\/([a-z0-9]{1,9})(?:\/([^/]*))?/i.exec(
      url.pathname,
    );
  if (!match) return null;
  const [, kind, name, rawId, slug] = match;
  const id = rawId.toLowerCase();
  // One clean link per post: a link to one comment becomes a link to the post.
  const place = kind ? `/${kind.toLowerCase()}/${name}` : "";
  const tail = slug && slug !== "comment" ? `${slug}/` : "";
  return { id, url: `https://www.reddit.com${place}/comments/${id}/${tail}` };
}

/** Deleted by its author or removed by moderators: there is nothing to answer. */
export function isGone(result: SearchResult): boolean {
  const text = `${result.title}\n${result.description}`;
  return (
    /\[\s*(deleted|removed)\b[^\]]*\]/i.test(text) ||
    /removed by (the |reddit'?s? )?(moderators?|mods?|filters?)/i.test(text)
  );
}

/** "[For Hire]": the author offers their own work. */
export function isForHire(result: SearchResult, postUrl: string): boolean {
  return (
    /[[(]\s*for[\s-]*hire\s*[\])]/i.test(
      `${result.title}\n${result.description.slice(0, 80)}`,
    ) || /\/comments\/[a-z0-9]+\/for_?hire_/i.test(postUrl)
  );
}
