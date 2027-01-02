export interface StoredFileContent {
  id: string;
  filename: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  bytes: Buffer;
}

export interface FilesRuntime {
  loadForAction(userId: string, fileId: string): Promise<StoredFileContent>;
}

let runtime: FilesRuntime | undefined;

export function setFilesRuntime(value: FilesRuntime | undefined): void {
  runtime = value;
}

export function filesRuntime(): FilesRuntime {
  if (!runtime) {
    throw new Error('The files runtime is not configured');
  }
  return runtime;
}
