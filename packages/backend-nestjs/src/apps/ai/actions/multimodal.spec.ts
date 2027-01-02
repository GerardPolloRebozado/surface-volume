import { setFilesRuntime } from '../../../files/files.runtime';
import { multimodal } from './multimodal';

const ctx = (inputs: Record<string, unknown>) =>
  ({
    inputs,
    credential: { userId: 'user-1', credentials: {} },
  }) as never;

function fakeFile(mime: string) {
  setFilesRuntime({
    loadForAction: async () => ({
      id: 'file-1',
      filename: 'voice.wav',
      mime,
      sizeBytes: 16,
      sha256: 'f'.repeat(64),
      bytes: Buffer.from('fake audio bytes'),
    }),
  });
}

describe('multimodal action', () => {
  const saved = { ...process.env };

  afterEach(() => {
    process.env = { ...saved };
    setFilesRuntime(undefined);
  });

  it('returns the same deterministic text twice for the same file', async () => {
    fakeFile('audio/wav');
    const first = await multimodal.run!(ctx({ file_id: 'file-1' }));
    const second = await multimodal.run!(ctx({ file_id: 'file-1' }));
    expect(first).toEqual(second);
    expect(first.text as string).toContain('Transcript: voice.wav');
    expect(first.mime).toBe('audio/wav');
  });

  it('describes images deterministically', async () => {
    fakeFile('image/png');
    const out = await multimodal.run!(ctx({ file_id: 'file-1' }));
    expect(out.text as string).toContain('Image description: voice.wav');
  });

  it('refuses unsupported media types as a fatal step error', async () => {
    fakeFile('text/plain');
    await expect(
      multimodal.run!(ctx({ file_id: 'file-1' })),
    ).rejects.toMatchObject({
      kind: 'fatal',
      message: expect.stringContaining('Unsupported media type text/plain'),
    });
  });

  it('refuses audio over the configured duration limit, naming it', async () => {
    process.env.AI_AUDIO_MAX_SECONDS = '60';
    fakeFile('audio/wav');
    await expect(
      multimodal.run!(ctx({ file_id: 'file-1', duration_sec: 61 })),
    ).rejects.toMatchObject({
      kind: 'fatal',
      message: expect.stringContaining('exceeds the 60s limit'),
    });
  });

  it('requires a file_id input', async () => {
    fakeFile('audio/wav');
    await expect(multimodal.run!(ctx({}))).rejects.toMatchObject({
      kind: 'fatal',
      message: expect.stringContaining('file_id'),
    });
  });
});
