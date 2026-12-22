import { isPending, type Clip, type ClipType } from './clip.ts';

export type CategoryId =
  | 'saved.manual'
  | 'saved.honk'
  | 'saved.braking'
  | 'saved.other'
  | 'sentry.object'
  | 'sentry.acceleration'
  | 'sentry.other'
  | 'recent';

export interface Category {
  id: CategoryId;
  type: ClipType;
  label: string;
  matches(reason: string): boolean;
}

/** `other` entries come last within their type, so they only collect what nothing else matched. */
export const CATEGORIES: readonly Category[] = [
  {
    id: 'saved.manual',
    type: 'saved',
    label: 'Saved manually',
    matches: (reason) => reason.startsWith('user_interaction_dashcam'),
  },
  {
    id: 'saved.honk',
    type: 'saved',
    label: 'Honk',
    matches: (reason) => reason === 'user_interaction_honk',
  },
  {
    id: 'saved.braking',
    type: 'saved',
    label: 'Emergency braking',
    matches: (reason) => reason.includes('emergency_brak'),
  },
  { id: 'saved.other', type: 'saved', label: 'Other', matches: () => true },
  {
    id: 'sentry.object',
    type: 'sentry',
    label: 'Object detected',
    matches: (reason) => reason === 'sentry_aware_object_detection',
  },
  {
    id: 'sentry.acceleration',
    type: 'sentry',
    label: 'Bump or movement',
    matches: (reason) => /^sentry_\w*accel/.test(reason),
  },
  { id: 'sentry.other', type: 'sentry', label: 'Other', matches: () => true },
  { id: 'recent', type: 'recent', label: 'Recent', matches: () => true },
];

export const CLIP_TYPE_LABELS: Record<ClipType, string> = {
  saved: 'Dashcam',
  sentry: 'Sentry',
  recent: 'Recent',
};

export function categorize(clip: Clip): Category {
  const reason = clip.event?.reason ?? '';
  return CATEGORIES.find((category) => category.type === clip.type && category.matches(reason))!;
}

/** Human-readable trigger. Reasons this app does not know yet are shown in the car's own words. */
export function describeClip(clip: Clip): string {
  const category = categorize(clip);
  const reason = clip.event?.reason;
  if (!category.id.endsWith('.other')) return category.label;
  if (!reason) return CLIP_TYPE_LABELS[clip.type];
  const words = reason.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Categories the user has switched off. Storing these keeps future categories visible by default. */
export type HiddenCategories = ReadonlySet<CategoryId>;

/**
 * Leaves out clips in hidden categories. A clip whose category is not known yet only passes if all
 * categories of its type are shown. Otherwise "select all" could mark clips the filter should hide.
 */
export function filterClips(clips: readonly Clip[], hidden: HiddenCategories): readonly Clip[] {
  if (hidden.size === 0) return clips;
  const partlyHidden = new Set(
    CATEGORIES.filter((category) => hidden.has(category.id)).map((category) => category.type),
  );
  return clips.filter((clip) =>
    isPending(clip) ? !partlyHidden.has(clip.type) : !hidden.has(categorize(clip).id),
  );
}
