import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AppsController } from './apps.controller';
import type { CustomConnectorService } from '../custom-connectors/custom-connector.service';
import type { PrismaService } from '../prisma/prisma.service';
import { readAiConfig } from './ai/ai.config';
import { AiRuntime, setAiRuntime } from './ai/ai.runtime';
import { DeterministicModel } from './ai/models/deterministic.model';
import { committedPrompts } from './ai/ai.testing-spec';

describe('apps controller preview', () => {
  const complete = jest.fn();
  const prisma = {
    disabledApp: { findFirst: jest.fn().mockResolvedValue(null) },
  } as unknown as PrismaService;
  const controller = new AppsController({} as CustomConnectorService, prisma);

  beforeAll(() => {
    const model = new DeterministicModel();
    model.complete = complete;
    setAiRuntime(
      new AiRuntime(
        readAiConfig({}),
        () => model,
        {} as never,
        {} as never,
        committedPrompts,
      ),
    );
  });

  afterAll(() => setAiRuntime(undefined));

  it('returns the request an AI node would send, without sending it', async () => {
    const response = await controller.preview('ai', 'classify', {
      inputs: { text: '{{ trigger.content }}', categories: 'bug, question' },
    });
    expect(response.request).toMatchObject({
      provider: 'deterministic',
      model: 'claude-opus-5-5',
      maxOutputTokens: 1024,
    });
    expect(response.request.prompt).toContain('{{ trigger.content }}');
    expect(complete).not.toHaveBeenCalled();
  });

  it('answers 400 when the inputs cannot form a request', async () => {
    await expect(
      controller.preview('ai', 'extract', {
        inputs: { fields: '[{"key":"meta"}]' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('answers 404 for an action without preview', async () => {
    await expect(
      controller.preview('gmail', 'send_email', { inputs: {} }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
