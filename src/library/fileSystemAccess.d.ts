/** Parts of the File System Access API that TypeScript does not ship types for. */
interface FileSystemPermissionOptions {
  mode?: 'read' | 'readwrite';
}

interface FileSystemHandle {
  queryPermission(options?: FileSystemPermissionOptions): Promise<PermissionState>;
  requestPermission(options?: FileSystemPermissionOptions): Promise<PermissionState>;
}

interface Window {
  showDirectoryPicker?(options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }): Promise<FileSystemDirectoryHandle>;
}
