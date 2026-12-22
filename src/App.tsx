import { useRef } from 'react';
import { useLibrary } from './library/useLibrary.ts';
import { Toast, ToastArea } from './ui/common/Toast.tsx';
import { UpdateNotice } from './ui/update/UpdateNotice.tsx';
import { Viewer } from './ui/Viewer.tsx';
import { WelcomeScreen } from './ui/welcome/WelcomeScreen.tsx';

export function App() {
  const library = useLibrary();
  const { state, notice, dismissNotice, pickFolder, openFiles } = library;

  const input = useRef<HTMLInputElement>(null);
  const chooseWithInput = () => input.current?.click();
  const chooseFolder = () => (pickFolder ? void pickFolder() : chooseWithInput());

  return (
    <>
      {state.status === 'ready' ? (
        <Viewer
          clips={state.clips}
          locked={state.locked}
          folder={state.folder}
          recentFolders={library.recentFolders}
          onOpenRecent={(folder) => void library.openRecent(folder)}
          onChooseFolder={chooseFolder}
          onPickFolder={pickFolder && (() => void pickFolder())}
          onRefresh={library.refresh && (() => void library.refresh?.())}
          onDeleteClips={library.deleteClips && ((clips) => void library.deleteClips?.(clips))}
        />
      ) : (
        <WelcomeScreen
          loadingMessage={state.status === 'loading' ? state.message : undefined}
          recentFolders={library.recentFolders}
          onOpenRecent={(folder) => void library.openRecent(folder)}
          onChooseFolder={chooseFolder}
          onChooseWithInput={pickFolder && chooseWithInput}
        />
      )}
      <input
        ref={input}
        type="file"
        hidden
        multiple
        webkitdirectory=""
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          // Without this, choosing the same folder again would go unnoticed.
          target.value = '';
          if (files.length > 0) void openFiles(files);
        }}
      />
      <ToastArea>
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
