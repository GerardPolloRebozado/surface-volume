import { Public } from '@nestjs/authentication';
import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';

export class PingDto {
  @ApiProperty({ enum: ['ok'] })
  status: 'ok';
}

@Controller('ping')
@ApiTags('ping')
@Public()
export class PingController {
  @Get()
  @ApiOperation({ summary: 'Check that the API answers' })
  @ApiOkResponse({ description: 'Server is running', type: PingDto })
  ping(): PingDto {
    return { status: 'ok' };
  }
}
