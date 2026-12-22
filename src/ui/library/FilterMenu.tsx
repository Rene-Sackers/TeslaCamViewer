import { Filter, type LucideIcon } from 'lucide-react';
import { useId, useRef } from 'react';
import {
  CATEGORIES,
  CLIP_TYPE_LABELS,
  type CategoryId,
  type HiddenCategories,
} from '../../domain/categories.ts';
import type { ClipType } from '../../domain/clip.ts';
import { IconButton } from '../common/IconButton.tsx';
import { CATEGORY_ICONS, TYPE_ICONS } from './categoryIcons.ts';
import styles from './FilterMenu.module.css';

interface FilterMenuProps {
  /** Number of clips per category, before filtering. */
  counts: ReadonlyMap<CategoryId, number>;
  hidden: HiddenCategories;
  onChange(hidden: HiddenCategories): void;
}

const GROUPS = (Object.keys(CLIP_TYPE_LABELS) as ClipType[]).map((type) => ({
  type,
  categories: CATEGORIES.filter((category) => category.type === type),
}));

export function FilterMenu({ counts, hidden, onChange }: FilterMenuProps) {
  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);

  function rowProps(ids: readonly CategoryId[]) {
    const hiddenCount = ids.filter((id) => hidden.has(id)).length;
    return {
      count: ids.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0),
      checked: hiddenCount === 0,
      indeterminate: hiddenCount > 0 && hiddenCount < ids.length,
      onToggle: () => onChange(toggle(hidden, ids)),
    };
  }

  function showAll() {
    // The button disappears. Focus has to stay inside for Escape to return it to the filter button.
    popoverRef.current?.focus();
    onChange(new Set());
  }

  return (
    <>
      <IconButton
        icon={Filter}
        label="Filter clips"
        active={hidden.size > 0}
        popoverTarget={popoverId}
      />
      {/* The browser closes an `auto` popover on Escape and on a click outside. */}
      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        role="group"
        aria-label="Filter clips"
        tabIndex={-1}
        className={styles.popover}
      >
        <ul className={styles.list}>
          {GROUPS.map(({ type, categories }) => (
            <li key={type}>
              <FilterRow
                icon={TYPE_ICONS[type]}
                label={CLIP_TYPE_LABELS[type]}
                {...rowProps(categories.map((category) => category.id))}
              />
              {categories.length > 1 && (
                <ul className={styles.list} data-nested aria-label={CLIP_TYPE_LABELS[type]}>
                  {categories.map(({ id, label }) => (
                    <li key={id}>
                      <FilterRow icon={CATEGORY_ICONS[id]} label={label} {...rowProps([id])} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        {hidden.size > 0 && (
          <button type="button" className={styles.showAll} onClick={showAll}>
            Show all
          </button>
        )}
      </div>
    </>
  );
}

interface FilterRowProps {
  icon: LucideIcon;
  label: string;
  count: number;
  checked: boolean;
  indeterminate: boolean;
  onToggle(): void;
}

function FilterRow({ icon: Icon, label, count, checked, indeterminate, onToggle }: FilterRowProps) {
  return (
    <label className={styles.row}>
      <input
        type="checkbox"
        checked={checked}
        // There is no HTML attribute for this state.
        ref={(input) => {
          if (input) input.indeterminate = indeterminate;
        }}
        onChange={onToggle}
      />
      <Icon aria-hidden size={18} className={styles.icon} />
      <span className={styles.label}>{label}</span>
      <span className={styles.count}>{count}</span>
    </label>
  );
}

/** Hides the categories when all of them are visible, otherwise shows them all. */
function toggle(hidden: HiddenCategories, ids: readonly CategoryId[]): HiddenCategories {
  const next = new Set(hidden);
  const allVisible = ids.every((id) => !hidden.has(id));
  for (const id of ids) {
    if (allVisible) next.add(id);
    else next.delete(id);
  }
  return next;
}
