/**
 * Interview Prep — generated once a user has completed every topic in a
 * curated domain. The output is meant to make them stand out: real
 * questions a senior engineer would actually ask, plus system-design
 * scenarios, behavioral STAR prompts, signature differentiators, common
 * pitfalls, and a 7-day study plan.
 *
 * Generation is expensive (~2000 tokens), so we cache aggressively per
 * domain + level (30 days).
 */

import { prisma } from "../config/db";
import { ApiError } from "../middleware/error.middleware";
import { complete } from "./llm.service";
import { remember } from "./cache.service";
import { SkillLevel } from "../prompts/system.prompt";
import { log } from "../utils/logger.util";

const INTERVIEW_TTL_SECONDS = 30 * 24 * 60 * 60;

export type InterviewQuestion = {
  q: string;
  category: "concept" | "system-design" | "behavioral" | "code" | "trap";
  difficulty: "easy" | "medium" | "hard";
  answer: string;       // model answer, markdown
  whyAsked: string;     // what the interviewer is really checking
  starAnswer?: string;  // for behavioral: STAR-formatted suggestion
};

export type InterviewPrep = {
  domainSlug: string;
  domainName: string;
  level: SkillLevel;
  // High-level talking points the candidate should be able to riff on
  pillars: Array<{ title: string; oneLiner: string }>;
  // Things candidates almost always get wrong — pre-empting them is a flex
  pitfalls: string[];
  // 6–10 things that make a candidate look senior
  differentiators: string[];
  // 12–18 real interview questions across categories + difficulties
  questions: InterviewQuestion[];
  // 1–2 architecture scenarios with a model solution outline
  systemDesign: Array<{ scenario: string; solutionOutline: string; followUps: string[] }>;
  // 7-day cram plan (one task per day)
  weekPlan: Array<{ day: number; focus: string; deliverable: string }>;
  // Books / talks / repos / blogs worth bookmarking
  resources: Array<{ title: string; type: "book" | "talk" | "repo" | "blog" | "docs"; url?: string }>;
};

const SYSTEM = `You are a hiring manager + technical interviewer for engineering roles writing a "stand out from the crowd" interview-prep brief for a learner on a curated roadmap on this domain.

VOICE
- You've sat on the other side of the table. You know the exact answers that signal "this person actually gets it" vs "they memorised a list".
- Concrete and specific. Name real tools, real protocols, real numbers. No vague platitudes.
- Tough but motivating.

THE LEARNER
- Is working through a curated roadmap for this domain; the user message lists the topics studied so far and the stage reached. Only ask about those topics.
- Skill level is "{level}". Calibrate question difficulty and the seniority of the role to it: a foundations-stage learner is preparing for internship and entry-level interviews, an advanced one for senior interviews.
- Goal: be in the top 5% of candidates in the interview room for this domain at their level.
- Readers include working professionals: every answer must be technically exact and current. Prefer what is used in industry today; name versions or standards where it matters.

OUTPUT — return ONLY a JSON object with this exact shape, no Markdown fences, no commentary:

{
  "pillars": [ { "title": "string", "oneLiner": "string (max 18 words)" } ],
  "pitfalls": [ "string" ],
  "differentiators": [ "string" ],
  "questions": [
    {
      "q": "string — the question, phrased exactly as an interviewer would say it",
      "category": "concept" | "system-design" | "behavioral" | "code" | "trap",
      "difficulty": "easy" | "medium" | "hard",
      "answer": "string — markdown, 3-5 sentences. Be specific. For 'code' include a short fenced code block.",
      "whyAsked": "string — 1-2 sentences explaining what the interviewer is really probing for",
      "starAnswer": "string — ONLY for behavioral, an outline using Situation / Task / Action / Result"
    }
  ],
  "systemDesign": [
    {
      "scenario": "string — realistic scenario the learner could be asked to design",
      "solutionOutline": "string — markdown, named components + key tradeoffs (6-10 sentences)",
      "followUps": [ "string (deeper question the interviewer would ask)" ]
    }
  ],
  "weekPlan": [ { "day": 1, "focus": "string", "deliverable": "string" } ],
  "resources": [ { "title": "string", "type": "book"|"talk"|"repo"|"blog"|"docs", "url": "https://… (optional)" } ]
}

VOLUME RULES
- Exactly 5 pillars.
- Exactly 5 pitfalls.
- Exactly 8 differentiators.
- 15 questions total. Mix:
  * 5 concept (definitions, depth-of-understanding)
  * 4 system-design (scenarios — keep these to a one-line scenario in 'q' and put the meat in systemDesign separately)
    Actually — put system-design SCENARIOS in 'systemDesign'. The 4 "system-design" category questions here should be probing follow-up questions the interviewer asks about a design.
  * 3 behavioral (with STAR)
  * 2 code (real things a senior eng would ask)
  * 1 trap (deliberately ambiguous question; the answer is "I would clarify X first")
  * Across the 15: at least 4 hard, at most 4 easy.
- Exactly 2 systemDesign scenarios.
- Exactly 7 entries in weekPlan (day 1..7).
- 6-9 resources.

STYLE FOR ANSWERS
- Answer in your own voice. Don't say "great question".
- Anchor in concrete tools/numbers ("under 100ms p99", "RSA-2048", "Postgres' pg_stat_statements").
- If the topic has standard names for things (e.g. "thundering herd", "split-brain", "n+1 query"), USE them — interviewers love hearing the canonical name.
- For code answers, the fenced code block must be 8 lines or fewer and idiomatic.
- For behavioral, give a TEMPLATE answer (named placeholders like "[a small system you've built]") — the learner adapts it.`;

const STAGE_NOTE: Record<InterviewStage, string> = {
  foundations: "entry-level / internship interviews: fundamentals asked crisply, no deep system design",
  core: "junior to mid-level interviews: practical depth, debugging, small designs",
  advanced: "mid to senior interviews: depth, trade-offs, production experience, system design",
};

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

function priorLevelToSkillLevel(priorLevel: string | undefined | null): SkillLevel {
  if (priorLevel === "experienced") return "advanced";
  if (priorLevel === "some") return "intermediate";
  return "beginner";
}

export type InterviewGate = {
  eligible: boolean;
  completed: number;
  total: number;
  /** True when admin role grants access regardless of completion. */
  adminOverride?: boolean;
  /**
   * Interview prep is open from day one on any curated domain; only the
   * career map keeps the full-completion gate (`eligible`).
   */
  interviewOpen?: boolean;
  /** How far into the roadmap the learner is; sets the prep's depth. */
  stage?: InterviewStage;
};

export type InterviewStage = "foundations" | "core" | "advanced";

/** <30% done: foundations prep; <75%: core; beyond: the full senior brief. */
function stageFor(completed: number, total: number): InterviewStage {
  const r = total > 0 ? completed / total : 0;
  if (r >= 0.75) return "advanced";
  if (r >= 0.3) return "core";
  return "foundations";
}

const STAGE_RANK: Record<InterviewStage, number> = { foundations: 0, core: 1, advanced: 2 };
const LEVEL_FOR_STAGE: Record<InterviewStage, SkillLevel> = {
  foundations: "beginner",
  core: "intermediate",
  advanced: "advanced",
};

/**
 * Returns true iff the user has marked every topic in the curated roadmap
 * for this domain as completed. Non-curated domains always return false.
 * Admins are always eligible (bypass) — the UI surfaces this with an
 * "Admin override" hint.
 */
export async function isDomainCompleted(slug: string, userId: string): Promise<InterviewGate> {
  const [domain, user] = await Promise.all([
    prisma.domain.findUnique({
      where: { slug },
      select: { id: true, isCurated: true, roadmap: { select: { id: true, totalTopics: true, topics: { select: { id: true } } } } },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
  ]);
  if (!domain) throw new ApiError(404, "Domain not found");
  const isAdmin = user?.role === "admin";

  if (!domain.isCurated || !domain.roadmap) {
    // Even admins need a curated roadmap to generate prep from — for now
    // we just report no-roadmap.
    return { eligible: false, completed: 0, total: 0, ...(isAdmin && { adminOverride: true }) };
  }
  const topicIds = domain.roadmap.topics.map((t) => t.id);
  if (topicIds.length === 0) {
    return { eligible: false, completed: 0, total: 0, ...(isAdmin && { adminOverride: true }) };
  }
  const completed = await prisma.userProgress.count({
    where: { userId, topicId: { in: topicIds }, status: "completed" },
  });
  const earned = completed >= topicIds.length;
  return {
    eligible: earned || isAdmin,
    completed,
    total: topicIds.length,
    ...(isAdmin && !earned && { adminOverride: true }),
    interviewOpen: true,
    stage: stageFor(completed, topicIds.length),
  };
}

export async function getInterviewPrep(
  slug: string,
  userId: string
): Promise<{ prep: InterviewPrep; cached: boolean; gate: InterviewGate }> {
  const gate = await isDomainCompleted(slug, userId);
  if (!gate.interviewOpen) {
    throw new ApiError(403, "Interview prep needs a curated roadmap for this domain");
  }

  const [domain, profile] = await Promise.all([
    prisma.domain.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        roadmap: { select: { topics: { select: { title: true, phase: true }, orderBy: { orderIndex: "asc" } } } },
      },
    }),
    prisma.userProfile.findUnique({ where: { userId }, select: { priorLevel: true } }),
  ]);
  if (!domain) throw new ApiError(404, "Domain not found");

  // Depth follows the furthest of: roadmap progress, or the learner's stated
  // background (an experienced engineer starting fresh still gets real depth).
  const progressStage = gate.stage ?? "foundations";
  const priorLevel = priorLevelToSkillLevel(profile?.priorLevel);
  const priorStage: InterviewStage =
    priorLevel === "advanced" ? "advanced" : priorLevel === "intermediate" ? "core" : "foundations";
  const stage = STAGE_RANK[priorStage] > STAGE_RANK[progressStage] ? priorStage : progressStage;
  const level = LEVEL_FOR_STAGE[stage];
  const inScope = (domain.roadmap?.topics ?? []).filter((t) => STAGE_RANK[t.phase as InterviewStage] <= STAGE_RANK[stage]);
  const cacheKey = `interview:${domain.id}:stage:${stage}:v2`;

  const { value, cached } = await remember<{ prep: InterviewPrep }>(
    cacheKey,
    INTERVIEW_TTL_SECONDS,
    async () => {
      const raw = await complete({
        systemPrompt: SYSTEM.replace("{level}", level),
        userPrompt: `Domain: ${domain.name}
Domain blurb: ${domain.description}
Learner level: ${level}
Roadmap stage reached: ${stage} (${STAGE_NOTE[stage]})
Topics the learner has studied (ask about THESE; do not ask about anything far beyond them):
${inScope.map((t) => `- ${t.title}`).join("\n")}

Write the interview-prep JSON.`,
        temperature: 0.5,
        maxTokens: 7000, // 3500 cut the JSON off mid-string
        json: true,
      });
      const cleaned = stripJsonFences(raw);
      let parsed: unknown;
      try {
        parsed = JSON.parse(cleaned);
      } catch {
        throw new ApiError(502, "Interview generator returned invalid JSON");
      }
      const prep = validateAndShape(parsed, domain.slug, domain.name, level);
      return { prep };
    }
  );

  return { prep: value.prep, cached, gate };
}

function validateAndShape(parsed: unknown, slug: string, name: string, level: SkillLevel): InterviewPrep {
  if (!parsed || typeof parsed !== "object") throw new ApiError(502, "Bad interview JSON shape");
  const o = parsed as Record<string, unknown>;
  try {
    return {
      domainSlug: slug,
      domainName: name,
      level,
      pillars: (o.pillars as InterviewPrep["pillars"]) ?? [],
      pitfalls: (o.pitfalls as string[]) ?? [],
      differentiators: (o.differentiators as string[]) ?? [],
      questions: (o.questions as InterviewQuestion[]) ?? [],
      systemDesign: (o.systemDesign as InterviewPrep["systemDesign"]) ?? [],
      weekPlan: (o.weekPlan as InterviewPrep["weekPlan"]) ?? [],
      resources: (o.resources as InterviewPrep["resources"]) ?? [],
    };
  } catch (err) {
    log.warn("interview shape failed", { error: err instanceof Error ? err.message : String(err) });
    throw new ApiError(502, "Interview JSON shape invalid");
  }
}
