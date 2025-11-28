import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

/**
 * Extracts the user's primary email from the Clerk JWT payload.
 *
 * The email is stored in the Clerk JWT under various claim names depending
 * on the Clerk configuration. We check multiple possible locations.
 *
 * @example
 * ```ts
 * @Get('profile')
 * getProfile(@UserEmail() email: string | undefined) {
 *   // email may be undefined if not present in token
 * }
 * ```
 */
export const UserEmail = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      return undefined;
    }

    // Clerk stores email in different places depending on configuration
    // Check common locations
    return (
      user.email ??
      user.primary_email ??
      user.email_address ??
      // Some Clerk configs use an array of email addresses
      (Array.isArray(user.email_addresses) ? user.email_addresses[0] : undefined) ??
      undefined
    );
  },
);

