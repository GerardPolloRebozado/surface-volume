import { CurrentUser } from '@nestjs/authentication';
import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ErrorResponseDto } from '../common/error-response.dto';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  RunDetailDto,
  RunDto,
  RunStepDto,
  RunWithWorkflowDto,
} from './runs.dto';

const RUN_FIELDS = {
  id: true,
  workflowId: true,
  versionId: true,
  mode: true,
  status: true,
  queuedAt: true,
  startedAt: true,
  finishedAt: true,
  errorNodeId: true,
  errorKind: true,
  errorMessage: true,
} satisfies Prisma.WorkflowRunSelect;

const STEP_FIELDS = {
  id: true,
  runId: true,
  nodeId: true,
  nodeType: true,
  seq: true,
  iteration: true,
  status: true,
  inputs: true,
  outputs: true,
  branchTaken: true,
  errorKind: true,
  errorMessage: true,
  attempts: true,
  startedAt: true,
  finishedAt: true,
} satisfies Prisma.RunStepSelect;

@ApiTags('Runs')
@ApiAuthenticated()
@Controller()
export class RunsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('runs')
  @ApiOperation({ summary: 'List the latest 100 runs across all workflows' })
  @ApiOkResponse({ type: [RunWithWorkflowDto] })
  async all(
    @CurrentUser() user: { id: string },
  ): Promise<RunWithWorkflowDto[]> {
    return this.prisma.workflowRun.findMany({
      where: { userId: user.id },
      select: { ...RUN_FIELDS, workflow: { select: { name: true } } },
      orderBy: { queuedAt: 'desc' },
      take: 100,
    });
  }

  @Get('workflows/:id/runs')
  @ApiOperation({ summary: 'List the latest 50 runs of one workflow' })
  @ApiOkResponse({ type: [RunDto] })
  async list(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ): Promise<RunDto[]> {
    return this.prisma.workflowRun.findMany({
      where: { workflowId: id, userId: user.id },
      select: RUN_FIELDS,
      orderBy: { queuedAt: 'desc' },
      take: 50,
    });
  }

  @Get('runs/:id')
  @ApiOperation({ summary: 'Read a run and its steps' })
  @ApiOkResponse({ type: RunDetailDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async detail(
    @Param('id') id: string,
    @CurrentUser() user: { id: string },
  ): Promise<RunDetailDto> {
    const run = await this.prisma.workflowRun.findFirst({
      where: { id, userId: user.id },
      select: {
        ...RUN_FIELDS,
        steps: { select: STEP_FIELDS, orderBy: { seq: 'asc' } },
      },
    });
    if (!run) throw new NotFoundException();
    return { ...run, steps: run.steps as RunStepDto[] };
  }
}
