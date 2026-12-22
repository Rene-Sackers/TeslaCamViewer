import {
  CircleEllipsis,
  History,
  Megaphone,
  OctagonAlert,
  Save,
  ScanEye,
  Shield,
  Vibrate,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryId } from '../../domain/categories.ts';
import type { ClipType } from '../../domain/clip.ts';

export const CATEGORY_ICONS: Record<CategoryId, LucideIcon> = {
  'saved.manual': Save,
  'saved.honk': Megaphone,
  'saved.braking': OctagonAlert,
  'saved.other': CircleEllipsis,
  'sentry.object': ScanEye,
  'sentry.acceleration': Vibrate,
  'sentry.other': CircleEllipsis,
  recent: History,
};

export const TYPE_ICONS: Record<ClipType, LucideIcon> = {
  saved: Video,
  sentry: Shield,
  recent: History,
};
