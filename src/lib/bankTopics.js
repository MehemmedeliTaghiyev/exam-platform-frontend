import { GRADE_9_TOPICS, GRADE_10_TOPICS, GRADE_11_TOPICS } from './gradeSyllabus.js';
import { MATH_CALENDAR } from './mathCalendar.js';

/** Official bank MainTopic / calendar chapter names. */
export const BANK_TOPIC_CATALOG = (() => {
  const seen = new Set();
  const rows = [];
  const push = (title) => {
    const name = String(title || '').trim();
    if (!name || seen.has(name)) return;
    seen.add(name);
    rows.push(name);
  };
  MATH_CALENDAR.intervals.forEach((interval) => {
    (interval.topics || []).forEach(push);
  });
  [...GRADE_9_TOPICS, ...GRADE_10_TOPICS, ...GRADE_11_TOPICS].forEach(push);
  return rows;
})();

const ALIASES = {
  functions: 'Funksiyalar və qrafiklər',
  function: 'Funksiyalar və qrafiklər',
  funksiya: 'Funksiyalar və qrafiklər',
};

export function foldTopic(s) {
  return String(s || '')
    .toLocaleLowerCase('az')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ə/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ğ/g, 'g')
    .replace(/ç/g, 'c')
    .replace(/ş/g, 's')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseTopicList(raw) {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t || '').trim()).filter(Boolean);
  }
  return String(raw || '')
    .split(/[;,\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function firstClause(title) {
  return String(title || '')
    .split(/\s+və\s+|[.;|/·]+/i)
    .map((p) => p.trim())
    .find(Boolean) || '';
}

/** Map a typed / syllabus name to one bank MainTopic. Never substring-expands. */
export function canonicalBankTopic(name, catalog = BANK_TOPIC_CATALOG) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '';
  const exact = catalog.find((c) => c === trimmed);
  if (exact) return exact;
  const folded = foldTopic(trimmed);
  const foldHit = catalog.find((c) => foldTopic(c) === folded);
  if (foldHit) return foldHit;
  const alias = ALIASES[folded];
  if (alias) return alias;
  const clauseHits = catalog.filter((c) => foldTopic(firstClause(c)) === folded);
  if (clauseHits.length === 1) return clauseHits[0];
  return trimmed;
}

/**
 * Bank MainTopic dəqiq uyğunluq istəyir — kalendardakı yazılışa sal.
 * "Funksiyalar" → "Funksiyalar və qrafiklər" (unique first clause),
 * not every chapter whose name contains "funksiya".
 */
export function resolveBankTopics(raw, catalog = BANK_TOPIC_CATALOG) {
  const seen = new Set();
  const out = [];
  parseTopicList(raw).forEach((topic) => {
    const canonical = canonicalBankTopic(topic, catalog);
    const key = foldTopic(canonical);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(canonical);
  });
  return out;
}

/**
 * from-bank topic attempts: the resolved list only.
 * Do not split names or retry with topics omitted — that mixes chapters.
 */
export function fromBankTopicAttempts(topics) {
  const resolved = resolveBankTopics(topics);
  return resolved.length ? [resolved] : [];
}

export function topicTitlesMatch(left, right) {
  const a = foldTopic(canonicalBankTopic(left) || left);
  const b = foldTopic(canonicalBankTopic(right) || right);
  return Boolean(a) && a === b;
}

/**
 * Exam title/description belongs to this chapter when the full MainTopic
 * appears, not when a short word is a substring of a different chapter.
 */
export function examBlobMatchesTopic(blob, topicTitle) {
  const want = foldTopic(canonicalBankTopic(topicTitle) || topicTitle);
  if (!want) return false;
  const hay = foldTopic(blob);
  if (hay === want) return true;
  if (!hay.includes(want)) return false;
  const longerOther = BANK_TOPIC_CATALOG.some((chapter) => {
    const folded = foldTopic(chapter);
    return folded !== want && folded.includes(want) && hay.includes(folded);
  });
  return !longerOther;
}
