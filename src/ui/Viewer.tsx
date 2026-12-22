import { useMemo, useRef, useState } from 'react';
import { filterClips } from '../domain/categories.ts';
import type { Clip } from '../domain/clip.ts';
import { dayKey } from '../domain/wallTime.ts';
import { useSettings } from '../settings.ts';
import type { ClipListHandle } from './library/ClipList.tsx';
import { Sidebar } from './library/Sidebar.tsx';
import { ClipView } from './player/ClipView.tsx';
import styles from './Viewer.module.css';

interface ViewerProps {
  clips: readonly Clip[];
  locked: ReadonlySet<string>;
  onRefresh?: () => void;
  onChooseFolder(): void;
}

/** Main screen: the player with the list of clips next to it. */
export function Viewer({ clips, locked, onRefresh, onChooseFolder }: ViewerProps) {
  const [settings, changeSettings] = useSettings();
  const list = useRef<ClipListHandle>(null);
  const visibleClips = useMemo(
    () => filterClips(clips, settings.hiddenCategories),
    [clips, settings.hiddenCategories],
  );
  const [selectedId, setSelectedId] = useState(visibleClips[0]?.id);

  // A clip that gets filtered out stays open, so that filtering does not interrupt watching.
  const selected = clips.find((clip) => clip.id === selectedId) ?? visibleClips[0];

  const open = (clip: Clip) => {
    setSelectedId(clip.id);
    list.current?.scrollToClip(clip.id);
  };
  const opener = (clip: Clip | undefined) => clip && (() => open(clip));

  return (
    <div className={styles.viewer}>
      <main className={styles.main}>
        {selected && (
          <ClipView
            key={selected.id}
            clip={selected}
            isLocked={locked.has(selected.id)}
            settings={settings}
            onSettingsChange={changeSettings}
            onOlderClip={opener(visibleClips.find((clip) => clip.time < selected.time))}
            onNewerClip={opener(visibleClips.findLast((clip) => clip.time > selected.time))}
          />
        )}
      </main>
      <Sidebar
        listRef={list}
        clips={clips}
        visibleClips={visibleClips}
        locked={locked}
        selectedId={selected?.id}
        onSelect={(clip) => setSelectedId(clip.id)}
        onSelectDay={(day) => opener(visibleClips.find((clip) => dayKey(clip.time) === day))?.()}
        hiddenCategories={settings.hiddenCategories}
        onHiddenCategoriesChange={(hiddenCategories) => changeSettings({ hiddenCategories })}
        onRefresh={onRefresh}
        onChooseFolder={onChooseFolder}
      />
    </div>
  );
}
