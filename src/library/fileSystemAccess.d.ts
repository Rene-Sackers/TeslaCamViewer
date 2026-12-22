/** Parts of the File System Access API that TypeScript does not ship types for. */
interface FileSystemPermissionOptions {
  mode?: 'read' | 'readwrite';
}

interface FileSystemHandle {
  /** Removes a file or an empty folder. Only in browsers that can open folders for writing. */
  remove(): Promise<void>;
  queryPermission(options?: FileSystemPermissionOptions): Promise<PermissionState>;
  requestPermission(options?: FileSystemPermissionOptions): Promise<PermissionState>;
}

interface Window {
  showDirectoryPicker?(options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }): Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?(options?: {
    id?: string;
    suggestedName?: string;
    startIn?: 'videos';
    types?: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FileSystemFileHandle>;
}
