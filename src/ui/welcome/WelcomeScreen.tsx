import { FolderOpen, ShieldCheck } from 'lucide-react';
import type { RecentFolder } from '../../library/folderStore.ts';
import { RecentFolderList } from '../library/RecentFolderList.tsx';
import styles from './WelcomeScreen.module.css';

interface WelcomeScreenProps {
  /** Set while a folder is being read. */
  loadingMessage?: string;
  recentFolders: readonly RecentFolder[];
  onOpenRecent(folder: RecentFolder): void;
  onChooseFolder(): void;
  /** Alternative for when the normal folder picker does not work. */
  onChooseWithInput?: () => void;
}

/** First screen: explains the app and asks for the folder. */
export function WelcomeScreen({
  loadingMessage,
  recentFolders,
  onOpenRecent,
  onChooseFolder,
  onChooseWithInput,
}: WelcomeScreenProps) {
  if (loadingMessage !== undefined) {
    return (
      <main className={styles.screen}>
        <p role="status">{loadingMessage}</p>
      </main>
    );
  }

  return (
    <main className={styles.screen}>
      <img src="./favicon.svg" alt="" width={88} height={88} />
      <h1>TeslaCam Viewer</h1>
      <p>Watch your dashcam and Sentry clips, with all cameras in sync.</p>

      {recentFolders.length > 0 && (
        <section className={styles.recent}>
          <h2>Open again</h2>
          <RecentFolderList folders={recentFolders} onOpen={onOpenRecent} />
        </section>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={onChooseFolder}>
          <FolderOpen aria-hidden size={20} />
          Choose TeslaCam folder
        </button>
        {onChooseWithInput && (
          <button type="button" className={styles.link} onClick={onChooseWithInput}>
            Folder not opening? Try the other file picker
          </button>
        )}
      </div>

      <p className={styles.privacy}>
        <ShieldCheck aria-hidden size={20} />
        Everything stays on this device. Your clips are never uploaded, even if the browser calls
        choosing a folder “uploading”.
      </p>
    </main>
  );
}
