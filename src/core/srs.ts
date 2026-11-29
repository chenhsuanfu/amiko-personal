import type { SrsRating, VocabItem } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_EASE = 1.3;
const DEFAULT_EASE = 2.5;

export function isVocabDue(item: VocabItem, now = Date.now()): boolean {
  if (!item.nextReviewAt) return true;
  return item.nextReviewAt <= now;
}

export function getDueVocabItems(items: VocabItem[], now = Date.now()): VocabItem[] {
  return items
    .filter((item) => isVocabDue(item, now))
    .sort((a, b) => (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0));
}

/**
 * Lightweight SM-2 spaced repetition scheduler.
 */
export function rateVocabItem(
  item: VocabItem,
  rating: SrsRating,
  now = Date.now()
): VocabItem {
  const prevEase = item.easeFactor ?? DEFAULT_EASE;
  const prevInterval = item.intervalDays ?? 0;
  const prevReps = item.repetitions ?? 0;

  let nextEase = prevEase;
  let nextInterval = 1;
  let nextReps = prevReps;

  if (rating === 'again') {
    nextReps = 0;
    nextInterval = 0; // Review again soon (10 minutes)
    nextEase = Math.max(MIN_EASE, prevEase - 0.2);
  } else if (rating === 'hard') {
    nextReps = Math.max(1, prevReps + 1);
    nextInterval = prevInterval <= 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    nextEase = Math.max(MIN_EASE, prevEase - 0.15);
  } else if (rating === 'good') {
    nextReps = prevReps + 1;
    if (nextReps === 1) {
      nextInterval = 1;
    } else if (nextReps === 2) {
      nextInterval = 4;
    } else {
      nextInterval = Math.max(1, Math.round(prevInterval * prevEase));
    }
  } else {
    // easy
    nextReps = prevReps + 1;
    if (nextReps === 1) {
      nextInterval = 3;
    } else {
      nextInterval = Math.max(2, Math.round((prevInterval || 2) * prevEase * 1.3));
    }
    nextEase = prevEase + 0.15;
  }

  const nextReviewAt =
    rating === 'again' ? now + 10 * 60 * 1000 : now + nextInterval * DAY_MS;

  return {
    ...item,
    intervalDays: nextInterval,
    easeFactor: Number(nextEase.toFixed(2)),
    repetitions: nextReps,
    lastReviewedAt: now,
    nextReviewAt,
  };
}

export function formatNextReviewLabel(item: VocabItem, now = Date.now()): string {
  if (!item.nextReviewAt || item.nextReviewAt <= now) {
    return '待複習';
  }
  const diffDays = Math.ceil((item.nextReviewAt - now) / DAY_MS);
  if (diffDays <= 1) return '明天複習';
  return `${diffDays} 天後複習`;
}
