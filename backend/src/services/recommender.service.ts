/**
 * Phase 7 — Embedding-based topic recommender.
 *
 * Approach:
 * - Each topic gets an embedding from "title + summary" via Gemini.
 * - Embeddings are backfilled lazily: any not-yet-embedded topic is embedded
 *   the first time getRecommendations() runs (capped per call so a fresh DB
 *   doesn't block the request).
 * - User's "interest" embedding = mean of completed topic embeddings.
 *   If the user has completed nothing, fall back to the first topic of their
 *   preferred domains (Phase 5 already does this for "next topic").
 * - Top-K not-completed topics by 1 - cosine_distance.
 *
 * pgvector is enabled (Phase 1 migration) and the column is `vector(1536)`.
 */

import { prisma } from "../config/db";
import { embedText } from "./llm.service";
import { log } from "../utils/logger.util";

const BACKFILL_PER_CALL = 8;     // cap embeddings generated per request
const RECOMMEND_LIMIT_DEFAULT = 6;

function vectorLiteral(v: number[]): string {
  // pgvector accepts the literal '[1,2,3]' format.
  return "[" + v.join(",") + "]";
}

/**
 * Embed up to BACKFILL_PER_CALL topics that don't yet have an embedding.
 * Logs failures but doesn't throw — we want recommendations to still work
 * with whatever's already embedded.
 */
async function backfillMissing(): Promise<number> {
  const missing = await prisma.$queryRawUnsafe<Array<{ id: string; title: string; summary: string }>>(
    `SELECT "id", "title", "summary"
       FROM "topics"
       WHERE "embedding" IS NULL
       ORDER BY "created_at" ASC
       LIMIT ${BACKFILL_PER_CALL}`
  );
  if (!missing.length) return 0;

  let done = 0;
  for (const t of missing) {
    try {
      const v = await embedText(`${t.title}\n\n${t.summary}`);
      await prisma.$executeRawUnsafe(
        `UPDATE "topics" SET "embedding" = $1::vector WHERE "id" = $2`,
        vectorLiteral(v),
        t.id
      );
      done++;
    } catch (err) {
      log.warn("topic embedding failed", {
        topicId: t.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return done;
}

// At most one backfill at a time, and no more than once a minute.
let backfilling = false;
let lastBackfill = 0;
function scheduleBackfill() {
  if (backfilling || Date.now() - lastBackfill < 60_000) return;
  backfilling = true;
  lastBackfill = Date.now();
  backfillMissing()
    .then((filled) => {
      if (filled > 0) log.info("topic embeddings backfilled", { count: filled });
    })
    .catch((err) => log.warn("topic embedding backfill failed", { error: err instanceof Error ? err.message : String(err) }))
    .finally(() => {
      backfilling = false;
    });
}

type RecommendedTopic = {
  topicId: string;
  title: string;
  summary: string;
  phase: string;
  domain: { slug: string; name: string; color: string; icon: string };
  similarity: number;
  reason: "personalized" | "fallback_unstarted";
};

/** How many upcoming topics per in-progress domain are eligible. */
const FRONTIER_PER_DOMAIN = 3;

/**
 * The next `perDomain` unfinished topics, in roadmap order, for every roadmap
 * the learner has touched. Returned in roadmap order within each domain.
 */
async function nextInOrder(userId: string, perDomain: number): Promise<Array<{ id: string; roadmapId: string }>> {
  const touched = await prisma.userProgress.findMany({
    where: { userId },
    select: { topic: { select: { roadmapId: true } } },
  });
  const roadmapIds = [...new Set(touched.map((t) => t.topic.roadmapId))];
  if (roadmapIds.length === 0) return [];
  const open = await prisma.topic.findMany({
    where: { roadmapId: { in: roadmapIds }, progress: { none: { userId, status: "completed" } } },
    orderBy: [{ roadmapId: "asc" }, { orderIndex: "asc" }],
    select: { id: true, roadmapId: true },
  });
  const taken = new Map<string, number>();
  return open.filter((t) => {
    const n = taken.get(t.roadmapId) ?? 0;
    if (n >= perDomain) return false;
    taken.set(t.roadmapId, n + 1);
    return true;
  });
}

export async function getRecommendations(
  userId: string,
  limit = RECOMMEND_LIMIT_DEFAULT
): Promise<RecommendedTopic[]> {
  // Embed topics that don't have one yet in the background: it can mean
  // several AI calls (e.g. after new curriculum topics), and the learner
  // shouldn't wait for it. Recommendations use whatever is embedded now.
  scheduleBackfill();

  // Get user's completed topics with embeddings.
  const completed = await prisma.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT t."id"
       FROM "user_progress" p
       JOIN "topics" t ON t."id" = p."topic_id"
       WHERE p."user_id" = $1 AND p."status" = 'completed' AND t."embedding" IS NOT NULL`,
    userId
  );

  const completedIdsSql = completed.length
    ? completed.map((c) => `'${c.id}'`).join(",")
    : "''"; // matches nothing; keeps SQL valid

  let rows: Array<{
    id: string;
    title: string;
    summary: string;
    phase: string;
    similarity: number;
    domain_slug: string;
    domain_name: string;
    domain_color: string;
    domain_icon: string;
  }>;

  if (completed.length > 0) {
    // Only the next unfinished topics, in roadmap order, of the domains the
    // learner is studying: courses run from zero to advanced, so suggesting
    // whatever is most *similar* anywhere (the old behaviour) skipped ahead
    // to advanced topics and felt random. Similarity now only decides which
    // domain leads when several are in progress.
    const frontier = await nextInOrder(userId, FRONTIER_PER_DOMAIN);
    if (frontier.length > 0) {
      const ids = frontier.map((f) => `'${f.id}'`).join(",");
      rows = await prisma.$queryRawUnsafe(
        `WITH user_vec AS (
           SELECT AVG(t."embedding"::vector)::vector AS v
             FROM "user_progress" p
             JOIN "topics" t ON t."id" = p."topic_id"
            WHERE p."user_id" = $1 AND p."status" = 'completed' AND t."embedding" IS NOT NULL
         )
         SELECT t."id", t."title", t."summary", t."phase",
                d."slug" AS domain_slug, d."name" AS domain_name,
                d."color" AS domain_color, d."icon" AS domain_icon,
                COALESCE(1 - (t."embedding" <=> (SELECT v FROM user_vec)), 0) AS similarity
           FROM "topics" t
           JOIN "roadmaps" r ON r."id" = t."roadmap_id"
           JOIN "domains" d ON d."id" = r."domain_id"
          WHERE t."id" IN (${ids})`,
        userId
      );
      const byId = new Map(rows.map((r) => [r.id, r]));
      // Group by domain in roadmap order; domains whose next topic is closest
      // to what the learner has done lead; then take one from each in turn.
      const groups = new Map<string, typeof rows>();
      for (const f of frontier) {
        const r = byId.get(f.id);
        if (!r) continue;
        const g = groups.get(f.roadmapId) ?? [];
        g.push(r);
        groups.set(f.roadmapId, g);
      }
      const ordered = [...groups.values()].sort((a, b) => Number(b[0].similarity) - Number(a[0].similarity));
      const out: typeof rows = [];
      for (let i = 0; out.length < limit && ordered.some((g) => g[i]); i++) {
        for (const g of ordered) if (g[i] && out.length < limit) out.push(g[i]);
      }
      return out.map((r) => ({
        topicId: r.id,
        title: r.title,
        summary: r.summary,
        phase: r.phase,
        domain: { slug: r.domain_slug, name: r.domain_name, color: r.domain_color, icon: r.domain_icon },
        similarity: Number(r.similarity ?? 0),
        reason: "personalized" as const,
      }));
    }

    // Everything started is finished: suggest the closest topics elsewhere.
    rows = await prisma.$queryRawUnsafe(
      `WITH user_vec AS (
         SELECT AVG(t."embedding"::vector)::vector AS v
           FROM "user_progress" p
           JOIN "topics" t ON t."id" = p."topic_id"
          WHERE p."user_id" = $1 AND p."status" = 'completed' AND t."embedding" IS NOT NULL
       )
       SELECT t."id",
              t."title",
              t."summary",
              t."phase",
              d."slug" AS domain_slug,
              d."name" AS domain_name,
              d."color" AS domain_color,
              d."icon" AS domain_icon,
              1 - (t."embedding" <=> (SELECT v FROM user_vec)) AS similarity
         FROM "topics" t
         JOIN "roadmaps" r ON r."id" = t."roadmap_id"
         JOIN "domains" d ON d."id" = r."domain_id"
        WHERE t."embedding" IS NOT NULL
          AND t."phase" = 'foundations'
          AND t."id" NOT IN (${completedIdsSql})
        ORDER BY t."embedding" <=> (SELECT v FROM user_vec) ASC
        LIMIT ${Number(limit) | 0}`,
      userId
    );
    return rows.map((r) => ({
      topicId: r.id,
      title: r.title,
      summary: r.summary,
      phase: r.phase,
      domain: { slug: r.domain_slug, name: r.domain_name, color: r.domain_color, icon: r.domain_icon },
      similarity: Number(r.similarity ?? 0),
      reason: "personalized",
    }));
  }

  // Cold start: user has no completed topics. Return the first not-started
  // foundations topics across curated domains.
  const cold = await prisma.topic.findMany({
    where: {
      phase: "foundations",
      progress: { none: { userId } },
    },
    orderBy: [{ roadmap: { domain: { orderIndex: "asc" } } }, { orderIndex: "asc" }],
    take: limit,
    select: {
      id: true,
      title: true,
      summary: true,
      phase: true,
      roadmap: {
        select: { domain: { select: { slug: true, name: true, color: true, icon: true } } },
      },
    },
  });
  return cold.map((t) => ({
    topicId: t.id,
    title: t.title,
    summary: t.summary,
    phase: t.phase,
    domain: t.roadmap.domain,
    similarity: 0,
    reason: "fallback_unstarted",
  }));
}
