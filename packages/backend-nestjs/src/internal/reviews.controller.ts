import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiAuthenticated } from '../common/api-authenticated.decorator';
import { ReviewsService } from './reviews.service';
import { DecideReviewDto, ReviewTaskResponseDto } from './reviews.dto';

@ApiTags('reviews')
@ApiAuthenticated()
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'List review tasks waiting for a human decision' })
  @ApiOkResponse({ type: [ReviewTaskResponseDto] })
  async list(
    @CurrentUser() user: { id: string },
    @Query('status') status?: string,
  ) {
    return this.reviews.listForUser(user.id, status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one review task' })
  @ApiOkResponse({ type: ReviewTaskResponseDto })
  async get(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.reviews.getForUser(user.id, id);
  }

  @Post(':id/decide')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Approve, edit or reject a pending review; approval resumes the run',
  })
  @ApiOkResponse({ type: ReviewTaskResponseDto })
  async decide(
    @CurrentUser() user: { id: string },
    @Param('id') id: string,
    @Body() body: DecideReviewDto,
  ) {
    return this.reviews.decide(user.id, id, body);
  }
}
