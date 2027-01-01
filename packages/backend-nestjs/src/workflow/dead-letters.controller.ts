import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiExtraModels,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  DeadLetterDetailDto,
  DeadLetterEntryDto,
  ReplayDeadLetterDto,
  ReplayResultDto,
} from './dead-letters.dto';
import { DeadLettersService } from './dead-letters.service';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import {
  ErrorResponseDto,
  ReasonErrorResponseDto,
} from '../common/error-response.dto';

@ApiTags('dead-letters')
@ApiExtraModels(ReasonErrorResponseDto, ErrorResponseDto)
@ApiAuthenticated()
@Controller('dead-letters')
export class DeadLettersController {
  constructor(private readonly deadLetters: DeadLettersService) {}

  @Get()
  @ApiOperation({ summary: 'List dead-lettered steps for the current user' })
  @ApiOkResponse({ type: [DeadLetterEntryDto] })
  list(
    @CurrentUser() user: { id: string },
    @Query('workflowId') workflowId?: string,
  ): Promise<DeadLetterEntryDto[]> {
    return this.deadLetters.list(user.id, workflowId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Inspect one dead-lettered step' })
  @ApiOkResponse({ type: DeadLetterDetailDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  detail(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
  ): Promise<DeadLetterDetailDto> {
    return this.deadLetters.detail(user.id, id);
  }

  @Post(':id/replay')
  @ApiOperation({ summary: 'Replay a dead-lettered step in a new retry run' })
  @ApiCreatedResponse({ type: ReplayResultDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    description: 'The step is already being replayed',
    type: ReasonErrorResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'The chosen version does not contain the failed node, or the body does not pass validation',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(ReasonErrorResponseDto) },
        { $ref: getSchemaPath(ErrorResponseDto) },
      ],
    },
  })
  replay(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: ReplayDeadLetterDto,
  ): Promise<ReplayResultDto> {
    return this.deadLetters.replay(user.id, id, body ?? {});
  }
}
