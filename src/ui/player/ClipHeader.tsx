import { ExternalLink, PanelRight, Trash2 } from 'lucide-react';
import { categorize, describeClip } from '../../domain/categories.ts';
import type { Clip } from '../../domain/clip.ts';
import { formatDay, formatTime } from '../../domain/wallTime.ts';
import { IconButton } from '../common/IconButton.tsx';
import { CATEGORY_ICONS } from '../library/categoryIcons.ts';
import styles from './ClipHeader.module.css';

interface ClipHeaderProps {
  clip: Clip;
  onDelete?: () => void;
  showSidebar: boolean;
  onToggleSidebar(): void;
}

/** What, when and where. The map only opens when the user follows the link. */
export function ClipHeader({ clip, onDelete, showSidebar, onToggleSidebar }: ClipHeaderProps) {
  const Icon = CATEGORY_ICONS[categorize(clip).id];
  const { city, street, position } = clip.event ?? {};
  const place = [street, city].filter(Boolean).join(', ');

  return (
    <header className={styles.header}>
      <div className={styles.info}>
        <h2 className={styles.title}>
          <Icon aria-hidden size={18} />
          {describeClip(clip)}
        </h2>
        <span>
          {formatDay(clip.time)}, {formatTime(clip.time)}
        </span>
        {place && <span className={styles.place}>{place}</span>}
        {position && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${position.latitude}&mlon=${position.longitude}#map=17/${position.latitude}/${position.longitude}`}
            target="_blank"
            rel="noreferrer"
            title="Opens OpenStreetMap, which will see this location"
          >
            Open in maps <ExternalLink aria-hidden size={14} />
          </a>
        )}
      </div>
      {onDelete && <IconButton icon={Trash2} label="Delete clip (Del)" onClick={onDelete} />}
      <IconButton
        icon={PanelRight}
        label="Clip list (L)"
        className={styles.sidebarToggle}
        active={showSidebar}
        onClick={onToggleSidebar}
      />
    </header>
  );
}
