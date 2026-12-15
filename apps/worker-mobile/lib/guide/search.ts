import { GUIDE_TOPICS, type GuideTopicId } from '@/lib/guide/topics';

/** Fold case and accents so English and Greek questions match curated keywords. */
export function normalizeGuideQuery(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pick one curated topic. Returns null when nothing in the knowledge base matches.
 * The caller shows the fixed fallback. This never invents an answer.
 */
export function matchGuideTopic(query: string): GuideTopicId | null {
  const normalized = normalizeGuideQuery(query);
  if (normalized.length < 2) return null;

  let best: { id: GuideTopicId; score: number } | null = null;

  for (const topic of GUIDE_TOPICS) {
    let score = 0;
    for (const keyword of topic.keywords) {
      const key = normalizeGuideQuery(keyword);
      if (key.length < 3) continue;
      const phrase = key.includes(' ');
      const distinctive = phrase || key.length >= 6;
      if (normalized === key) score += 8;
      else if (distinctive && normalized.includes(key)) {
        score += 3 + Math.min(key.length, 24) / 12;
      }
    }
    if (score <= 0) continue;
    if (!best || score > best.score) best = { id: topic.id, score };
  }

  return best ? best.id : null;
}
