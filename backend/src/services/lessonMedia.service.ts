import { getJson as getCached, setJson } from "./cache.service";

/**
 * Finds a real, related picture for a lesson from Wikipedia (images are hosted
 * on Wikimedia Commons, which serves them freely with a CC BY-SA licence).
 * Never throws: any network / parse failure resolves to null.
 */

export type LessonImage = {
  url: string;
  width?: number;
  height?: number;
  caption: string;
  sourceUrl: string;
  credit: string;
};

const IMAGE_TTL_SECONDS = 30 * 24 * 60 * 60;
const NO_IMAGE_TTL_SECONDS = 7 * 24 * 60 * 60;
const TARGET_WIDTH = 960;
const MIN_WIDTH = 200;
const MAX_ORIGINAL_WIDTH = 1600;
const HEADERS = {
  "User-Agent": "SkillStreakAI/1.0 (educational project)",
  Accept: "application/json",
};

type WikiImage = { source: string; width: number; height: number };
type WikiSummary = {
  type?: string;
  title?: string;
  description?: string;
  originalimage?: WikiImage;
  thumbnail?: WikiImage;
  content_urls?: { desktop?: { page?: string } };
};

/** Set when a request fails for a transient reason (timeout, 5xx, offline). */
type Ctx = { transientFailure: boolean };

async function getJson<T>(url: string, ctx: Ctx): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      if (res.status >= 500 || res.status === 429) ctx.transientFailure = true;
      return null;
    }
    return (await res.json()) as T;
  } catch {
    ctx.transientFailure = true;
    return null;
  }
}

function isPlaceholder(src: string): boolean {
  return /no[_ -]?image|placeholder|question[_ -]?book|ambox|edit-clear|wiki_letter/i.test(src);
}

/** Picks a ~960px rendition: widen the thumbnail via Wikimedia's /{n}px- path. */
function pickImage(s: WikiSummary): { url: string; width: number; height: number } | null {
  const orig = s.originalimage;
  const thumb = s.thumbnail;
  const ref = orig ?? thumb;
  if (!ref || !ref.source || isPlaceholder(ref.source)) return null;
  if (ref.width < MIN_WIDTH) return null;

  const aspect = ref.height / ref.width;

  if (orig && orig.width <= MAX_ORIGINAL_WIDTH && !/\.svg$/i.test(orig.source)) {
    return { url: orig.source, width: orig.width, height: orig.height };
  }
  // Thumbnail URLs look like .../thumb/a/ab/File.png/320px-File.png
  if (thumb && /\/\d+px-[^/]+$/.test(thumb.source)) {
    const width = orig ? Math.min(TARGET_WIDTH, orig.width) : TARGET_WIDTH;
    return {
      url: thumb.source.replace(/\/\d+px-([^/]+)$/, `/${width}px-$1`),
      width,
      height: Math.round(width * aspect),
    };
  }
  if (orig && orig.width <= MAX_ORIGINAL_WIDTH) {
    return { url: orig.source, width: orig.width, height: orig.height };
  }
  if (thumb && thumb.width >= MIN_WIDTH) {
    return { url: thumb.source, width: thumb.width, height: thumb.height };
  }
  return null;
}

// Articles that are never a good lesson picture: people, media, places,
// organisations. Their lead image is a portrait, a poster or a logo.
const OFF_TOPIC_DESCRIPTION =
  /\b(born|died|politician|actor|actress|singer|rapper|musician|footballer|cricketer|athlete|businessman|businesswoman|entrepreneur|author|novelist|poet|journalist|film|movie|album|song|single by|band|novel|video game|television|tv series|episode|character|city|town|village|county|district|state of|country in|river|mountain|company|corporation|brand|football club|university in)\b/i;

const STOP = new Set(
  "a an and the of in on for to with by from vs versus how what why is are your you basics essentials introduction intro using use part".split(" ")
);
function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9+#. ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
  );
}
/** A search hit is only used if it shares a real word with the lesson. */
function relevant(candidate: string, wanted: string): boolean {
  // A single shared word is usually just the domain name ("blockchain"),
  // so longer topics need two to count as a match.
  const want = words(wanted);
  const need = want.size >= 3 ? 2 : 1;
  let hits = 0;
  for (const w of words(candidate)) if (want.has(w) && ++hits >= need) return true;
  return false;
}

async function imageFromArticle(title: string, ctx: Ctx, wanted?: string): Promise<LessonImage | null> {
  const s = await getJson<WikiSummary>(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`,
    ctx
  );
  if (!s || s.type === "disambiguation") return null;
  if (s.description && OFF_TOPIC_DESCRIPTION.test(s.description)) return null;
  if (wanted && !relevant(`${s.title ?? title} ${s.description ?? ""}`, wanted)) return null;
  const img = pickImage(s);
  if (!img) return null;
  const name = s.title ?? title;
  return {
    ...img,
    caption: s.description ? `${name} — ${s.description}` : name,
    sourceUrl:
      s.content_urls?.desktop?.page ??
      `https://en.wikipedia.org/wiki/${encodeURIComponent(name.replace(/ /g, "_"))}`,
    credit: "Wikipedia · CC BY-SA",
  };
}

async function searchTitles(query: string, ctx: Ctx): Promise<string[]> {
  const data = await getJson<{ query?: { search?: { title: string }[] } }>(
    `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&format=json&srlimit=3`,
    ctx
  );
  return data?.query?.search?.map((r) => r.title) ?? [];
}

async function findImage(articleTitle: string, fallbackQuery: string, ctx: Ctx): Promise<LessonImage | null> {
  const title = articleTitle.trim();
  if (title) {
    const direct = await imageFromArticle(title, ctx);
    if (direct) return direct;
  }
  // Search hits are a guess, so they must match the lesson's own words and
  // pass the off-topic filter. No picture beats an unrelated one.
  const wanted = `${title} ${fallbackQuery}`;
  const tried = new Set([title.toLowerCase()]);
  for (const query of [title, fallbackQuery].filter(Boolean)) {
    for (const candidate of await searchTitles(query, ctx)) {
      if (tried.has(candidate.toLowerCase())) continue;
      tried.add(candidate.toLowerCase());
      if (!relevant(candidate, wanted)) continue;
      const img = await imageFromArticle(candidate, ctx, wanted);
      if (img) return img;
    }
  }
  return null;
}

export async function getLessonImage(
  articleTitle: string,
  fallbackQuery: string
): Promise<LessonImage | null> {
  try {
    const key = `lesson-image:v3:${(articleTitle || fallbackQuery).trim().toLowerCase()}`;
    const hit = await getCached<{ image: LessonImage | null }>(key);
    if (hit) return hit.image;
    const ctx: Ctx = { transientFailure: false };
    const image = await findImage(articleTitle, fallbackQuery, ctx);
    // Cache hits and genuine "nothing relevant" answers (wrapped, since a bare
    // null reads as a miss); skip caching when Wikipedia was just unreachable.
    if (image || !ctx.transientFailure) {
      await setJson(key, { image }, image ? IMAGE_TTL_SECONDS : NO_IMAGE_TTL_SECONDS);
    }
    return image;
  } catch {
    return null;
  }
}
