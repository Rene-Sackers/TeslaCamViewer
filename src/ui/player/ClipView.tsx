import { LockKeyhole, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { isPending, type Clip } from '../../domain/clip.ts';
import { useTimeline } from '../../player/useTimeline.ts';
import type { Settings } from '../../settings.ts';
import { CopyReportButton } from '../common/CopyReportButton.tsx';
import { ClipHeader } from './ClipHeader.tsx';
import { ClipPlayer } from './ClipPlayer.tsx';
import styles from './ClipView.module.css';

interface ClipViewProps {
  clip: Clip;
  isLocked: boolean;
  settings: Settings;
  onSettingsChange(changes: Partial<Settings>): void;
  onOlderClip?: () => void;
  onNewerClip?: () => void;
  onDelete(): void;
}

export function ClipView({ isLocked, ...props }: ClipViewProps) {
  return (
    <div className={styles.view}>
      <ClipHeader
        clip={props.clip}
        onDelete={props.onDelete}
        showSidebar={props.settings.showSidebar}
        onToggleSidebar={() => props.onSettingsChange({ showSidebar: !props.settings.showSidebar })}
      />
      {isLocked ? <LockedNotice /> : <UnlockedClip {...props} />}
    </div>
  );
}

type UnlockedClipProps = Omit<ClipViewProps, 'isLocked'>;

function UnlockedClip(props: UnlockedClipProps) {
  if (isPending(props.clip)) {
    return (
      <div className={styles.notice} data-late>
        <p role="status">Reading this clip…</p>
      </div>
    );
  }
  if (props.clip.problem) return <UnreadableNotice reason={props.clip.problem} />;
  return <CompleteClip {...props} />;
}

function CompleteClip(props: UnlockedClipProps) {
  const state = useTimeline(props.clip);
  switch (state.status) {
    case 'loading':
      return <div className={styles.notice} />;
    // The list of locked clips is only complete some time after the folder was opened.
    case 'locked':
      return <LockedNotice />;
    case 'unreadable':
      return <UnreadableNotice reason={state.reason} />;
    case 'ready':
      return <ClipPlayer {...props} timeline={state.timeline} />;
  }
}

function UnreadableNotice({ reason }: { reason?: string }) {
  return (
    <Notice icon={TriangleAlert} title="This clip cannot be read" action={<CopyReportButton />}>
      The files are damaged or no longer available. This can happen when the drive is unplugged
      while the car is still recording.
      {reason && ` The browser says: ${reason}`}
    </Notice>
  );
}

function LockedNotice() {
  return (
    <Notice icon={LockKeyhole} title="This clip is encrypted by the car">
      Only the account of the car can unlock it. Unlock it in the Dashcam app in the car, or decrypt
      it at dashcam.tesla.com. To record without encryption, switch off Controls › Safety › Encrypt
      Dashcam Recordings.
    </Notice>
  );
}

interface NoticeProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

function Notice({ icon: Icon, title, children, action }: NoticeProps) {
  return (
    <div className={styles.notice}>
      <Icon aria-hidden size={40} />
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
