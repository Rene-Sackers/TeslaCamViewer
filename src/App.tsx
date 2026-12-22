import { useLibrary } from './library/useLibrary.ts';
import { UpdateNotice } from './ui/update/UpdateNotice.tsx';
import { Viewer } from './ui/Viewer.tsx';
import { WelcomeScreen } from './ui/welcome/WelcomeScreen.tsx';

export function App() {
  const library = useLibrary();
  const { state, refresh, close } = library;

  return (
    <>
      {state.status === 'ready' ? (
        <Viewer
          clips={state.clips}
          locked={state.locked}
          onRefresh={refresh && (() => void refresh())}
          onChooseFolder={close}
        />
      ) : (
        <WelcomeScreen library={library} />
      )}
      <UpdateNotice />
    </>
  );
}
