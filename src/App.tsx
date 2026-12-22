import { useRef, useState } from 'react';
import { useLibrary } from './library/useLibrary.ts';
import { FolderInput } from './ui/common/FolderInput.tsx';
import { Toast, ToastArea } from './ui/common/Toast.tsx';
import { UpdateNotice } from './ui/update/UpdateNotice.tsx';
import { Viewer } from './ui/Viewer.tsx';
import { WelcomeScreen } from './ui/welcome/WelcomeScreen.tsx';

export function App() {
  const library = useLibrary();
  const { state, notice, dismissNotice, pickFolder, openFiles } = library;

  const input = useRef<HTMLInputElement>(null);
  /** The browser lists all files before it hands them over, which takes a while on phones. */
  const [isBrowserListing, setBrowserListing] = useState(false);
  const chooseWithInput = () => {
    setBrowserListing(true);
    input.current?.click();
  };
  const chooseFolder = () => (pickFolder ? void pickFolder() : chooseWithInput());

  return (
    <>
      {state.status === 'ready' ? (
        <Viewer
          clips={state.clips}
          locked={state.locked}
          progress={state.progress}
          folderId={state.folder?.id}
          recentFolders={library.recentFolders}
          onOpenRecent={(folder) => void library.openRecent(folder)}
          onChooseFolder={chooseFolder}
          onPickFolder={pickFolder && (() => void pickFolder())}
          onPreferClips={library.preferClips}
          onRefresh={library.refresh && (() => void library.refresh?.())}
          onDeleteClips={library.deleteClips && ((clips) => void library.deleteClips?.(clips))}
        />
      ) : (
        <WelcomeScreen
          isLoading={state.status === 'loading'}
          hasFailed={notice !== undefined}
          recentFolders={library.recentFolders}
          onOpenRecent={(folder) => void library.openRecent(folder)}
          onChooseFolder={chooseFolder}
          onChooseWithInput={pickFolder && chooseWithInput}
        />
      )}
      <FolderInput
        ref={input}
        onCancel={() => setBrowserListing(false)}
        onChoose={(files) => {
          setBrowserListing(false);
          if (files.length > 0) void openFiles(files);
        }}
      />
      <ToastArea>
        {isBrowserListing && (
          <Toast actionLabel="OK" onAction={() => setBrowserListing(false)}>
            The browser is listing the files. This can take a while for large folders.
          </Toast>
        )}
        {notice && (
          <Toast actionLabel="OK" onAction={dismissNotice}>
            {notice}
          </Toast>
        )}
        <UpdateNotice />
      </ToastArea>
    </>
  );
}
