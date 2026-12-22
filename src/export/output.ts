/** Where the exported video goes. Data is added at the end; only the start can be replaced. */
export interface Output {
  append(data: Blob): Promise<void>;
  /** Replaces the first bytes and completes the file. */
  finish(start: Uint8Array<ArrayBuffer>): Promise<void>;
  /** Throws away what was written. */
  abort(): Promise<void>;
}

/** Writes to a file the user has chosen, so the video never has to fit in memory. */
export async function openFileOutput(handle: FileSystemFileHandle): Promise<Output> {
  const stream = await handle.createWritable();
  return {
    append: (data) => stream.write(data),
    async finish(start) {
      await stream.write({ type: 'write', position: 0, data: start });
      await stream.close();
    },
    async abort() {
      await stream.abort();
      // Choosing a new file name already created an empty file.
      if ((await handle.getFile()).size === 0) await handle.remove();
    },
  };
}

/** Collects the video for browsers that can only download it at the end. */
export class BlobOutput implements Output {
  result = new Blob();
  private parts: Blob[] = [];

  async append(data: Blob): Promise<void> {
    this.parts.push(data);
  }

  async finish(start: Uint8Array<ArrayBuffer>): Promise<void> {
    const [first = new Blob(), ...rest] = this.parts;
    this.result = new Blob([start, first.slice(start.length), ...rest], { type: 'video/mp4' });
  }

  async abort(): Promise<void> {
    this.parts = [];
  }
}
