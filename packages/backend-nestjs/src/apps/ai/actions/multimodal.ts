import { ActionError } from '../../../workflow/actions.types';
import type { ActionDefinition } from '../../../workflow/actions.types';
import type { InputField } from '../../../workflow/fields.types';
import { SUPPORTED_MEDIA_TYPES } from '../../../files/files.service';
import { filesRuntime } from '../../../files/files.runtime';
import { toOutputFields } from '../ai.shape';

const fileIdField: InputField = {
  key: 'file_id',
  label: 'File',
  type: 'file',
  required: true,
  helpText:
    'Id of an uploaded media file, usually a {{ }} reference to an earlier step output (for example an HTTP response fileId).',
};

const durationField: InputField = {
  key: 'duration_sec',
  label: 'Duration (seconds)',
  type: 'number',
  helpText:
    'Optional declared audio duration. Checked against the AI_AUDIO_MAX_SECONDS limit when set.',
};

function maxAudioSeconds(): number {
  const raw = process.env.AI_AUDIO_MAX_SECONDS;
  if (raw === undefined || raw.trim() === '') return 600;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new ActionError(
      'AI_AUDIO_MAX_SECONDS must be a positive integer',
      'fatal',
    );
  }
  return value;
}

export const multimodal: ActionDefinition = {
  key: 'multimodal',
  name: 'Transcribe or describe media',
  description:
    'Turns an uploaded audio recording or image into text a later node can use. Deterministic stand-in: the same file always yields the same text.',
  inputFields: [fileIdField, durationField],
  outputFields: toOutputFields([
    {
      key: 'text',
      type: 'string',
      description: 'Transcript or image description text',
    },
    { key: 'mime', type: 'string' },
    { key: 'sizeBytes', type: 'number' },
    { key: 'sha256', type: 'string' },
  ]),
  sample: {
    text: 'Transcript: voice note about the export question (2.1 MB audio, sha256 9f2c…)',
    mime: 'audio/wav',
    sizeBytes: 2202000,
    sha256: '9f2c3f1e8a4b4c2d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3',
  },
  async run(ctx) {
    const fileId =
      typeof ctx.inputs.file_id === 'string' ? ctx.inputs.file_id.trim() : '';
    if (!fileId) {
      throw new ActionError(
        'The multimodal node needs a file_id input',
        'fatal',
      );
    }
    const userId = ctx.credential?.userId;
    if (!userId) {
      throw new ActionError(
        'The multimodal node needs a connection to identify its owner',
        'fatal',
      );
    }
    let file;
    try {
      file = await filesRuntime().loadForAction(userId, fileId);
    } catch (error) {
      throw new ActionError((error as Error).message, 'fatal');
    }

    if (!(SUPPORTED_MEDIA_TYPES as readonly string[]).includes(file.mime)) {
      throw new ActionError(
        `Unsupported media type ${file.mime}; supported types: ${SUPPORTED_MEDIA_TYPES.join(', ')}`,
        'fatal',
      );
    }

    const durationSec = ctx.inputs.duration_sec;
    if (file.mime.startsWith('audio/') && typeof durationSec === 'number') {
      const limit = maxAudioSeconds();
      if (durationSec > limit) {
        throw new ActionError(
          `Audio duration ${durationSec}s exceeds the ${limit}s limit (AI_AUDIO_MAX_SECONDS)`,
          'fatal',
        );
      }
    }

    const kind = file.mime.startsWith('audio/') ? 'audio' : 'image';
    const text =
      kind === 'audio'
        ? `Transcript: ${file.filename} (${file.mime}, ${file.sizeBytes} bytes, sha256 ${file.sha256.slice(0, 16)}…) — deterministic stand-in transcript.`
        : `Image description: ${file.filename} (${file.mime}, ${file.sizeBytes} bytes, sha256 ${file.sha256.slice(0, 16)}…) — deterministic stand-in description.`;

    return {
      text,
      mime: file.mime,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
    };
  },
};
