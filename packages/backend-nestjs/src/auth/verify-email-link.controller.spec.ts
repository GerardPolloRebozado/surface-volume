import { BadRequestException } from '@nestjs/common';
import { VerifyEmailLinkController } from './verify-email-link.controller.js';

describe('VerifyEmailLinkController', () => {
  const emailVerificationService = {
    verify: jest.fn(),
  };
  const controller = new VerifyEmailLinkController(
    emailVerificationService as never,
  );

  beforeEach(() => {
    emailVerificationService.verify.mockReset();
  });

  it('verifies the token from the mailed query string', async () => {
    emailVerificationService.verify.mockResolvedValueOnce({
      email: 'user@example.com',
    });

    await expect(controller.verify({ token: 'mailed-token' })).resolves.toEqual(
      {
        email: 'user@example.com',
        emailVerified: true,
      },
    );
    expect(emailVerificationService.verify).toHaveBeenCalledWith(
      'mailed-token',
    );
  });

  it('rejects an invalid or expired token', async () => {
    emailVerificationService.verify.mockResolvedValueOnce(null);

    await expect(
      controller.verify({ token: 'expired' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
