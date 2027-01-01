import { ApiBadRequestResponse } from '@nestjs/swagger';
import { ErrorResponseDto } from './error-response.dto';

export function ApiInvalidRequest(): MethodDecorator & ClassDecorator {
  return ApiBadRequestResponse({
    description: 'The request body or query does not pass validation',
    type: ErrorResponseDto,
  });
}
