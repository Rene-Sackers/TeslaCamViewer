import { FolderOpen, History, ShieldCheck } from 'lucide-react';
import { useRef } from 'react';
import type { Library } from '../../library/useLibrary.ts';
import styles from './WelcomeScreen.module.css';

/** First screen: explains the app and asks for the folder. */
export function WelcomeScreen({ library }: { library: Library }) {
  const input = useRef<HTMLInputElement>(null);
  const { state, pickFolder, rememberedFolder, reopenFolder, openFiles } = library;

  if (state.status === 'loading') {
    return (
      <main className={styles.screen}>
        <p role="status">{state.message}</p>
      </main>
    );
  }

  const chooseWithInput = () => input.current!.click();

  return (
    <main className={styles.screen}>
      <img src="./favicon.svg" alt="" width={88} height={88} />
      <h1>TeslaCam Viewer</h1>
      <p>Watch your dashcam and Sentry clips, with all cameras in sync.</p>

      {state.status === 'empty' && state.message && (
        <p className={styles.problem} role="alert">
          {state.message}
        </p>
      )}

      <div className={styles.actions}>
        {rememberedFolder && (
          <button type="button" className={styles.primary} onClick={() => void reopenFolder()}>
            <History aria-hidden size={20} />
            Open “{rememberedFolder}” again
          </button>
        )}
        <button
          type="button"
          className={rememberedFolder ? styles.secondary : styles.primary}
          onClick={() => (pickFolder ? void pickFolder() : chooseWithInput())}
        >
          <FolderOpen aria-hidden size={20} />
          Choose TeslaCam folder
        </button>
        {pickFolder && (
          <button type="button" className={styles.link} onClick={chooseWithInput}>
            Folder not opening? Try the other file picker
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        webkitdirectory=""
        onChange={(event) => {
          const { files } = event.target;
          if (files && files.length > 0) void openFiles(files);
        }}
      />

      <p className={styles.privacy}>
        <ShieldCheck aria-hidden size={20} />
        Everything stays on this device. Your clips are never uploaded, even if the browser calls
        choosing a folder “uploading”.
      </p>
    </main>
  );
}
