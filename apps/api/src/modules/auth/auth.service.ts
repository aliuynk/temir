import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify } from 'jose';

@Injectable()
export class AuthService {
    private readonly logger = new Logger(AuthService.name);
    private readonly jwksUrl: string;
    private readonly JWKS;

    constructor(private readonly config: ConfigService) {
        const clerkIssuer = this.config.get<string>('CLERK_ISSUER_URL');
        if (!clerkIssuer) {
            throw new Error('CLERK_ISSUER_URL is not configured. Please check your .env file.');
        }
        this.jwksUrl = `${clerkIssuer}/.well-known/jwks.json`;
        this.JWKS = createRemoteJWKSet(new URL(this.jwksUrl));
    }

    async verifyToken(token: string) {
        try {
            const { payload } = await jwtVerify(token, this.JWKS, {
                issuer: this.config.get<string>('CLERK_ISSUER_URL'),
            });
            return payload;
        } catch (err) {
            this.logger.error(`Token verification failed: ${err}`);
            throw err;
        }
    }
}
