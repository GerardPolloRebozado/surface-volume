import { ValidationPipe } from '@nestjs/common';

export function requestValidationPipe(): ValidationPipe {
  return new ValidationPipe({ forbidUnknownValues: false });
}
