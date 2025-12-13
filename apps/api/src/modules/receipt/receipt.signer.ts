import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  calculateJwkThumbprint,
  CompactSign,
  compactVerify,
  decodeProtectedHeader,
  exportJWK,
  importJWK,
  importPKCS8,
  type JWK,
  type KeyLike,
} from 'jose';

const DEFAULT_DEV_ED25519_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEICyWxoJGBdcRzxCkYfNn+FZe4tgrt7HXYSkETrp96HRq
-----END PRIVATE KEY-----`;

export interface ReceiptSignature {
  alg: string;
  kid: string;
  jws: string;
}

@Injectable()
export class ReceiptSigner {
  private readonly logger = new Logger(ReceiptSigner.name);
  private readonly algorithm = 'EdDSA';
  private signingKeyPromise: Promise<KeyLike>;
  private publicJwkPromise: Promise<JWK>;

  constructor(private readonly config: ConfigService) {
    this.signingKeyPromise = this.loadSigningKey();
    this.publicJwkPromise = this.signingKeyPromise.then((key) => this.buildPublicJwk(key));
  }

  async sign(payload: Record<string, unknown>): Promise<ReceiptSignature> {
    const signingKey = await this.signingKeyPromise;
    const publicJwk = await this.publicJwkPromise;

    const encodedPayload = Buffer.from(JSON.stringify(payload));

    const jws = await new CompactSign(encodedPayload)
      .setProtectedHeader({ alg: this.algorithm, kid: publicJwk.kid })
      .sign(signingKey);

    return {
      alg: this.algorithm,
      kid: publicJwk.kid as string,
      jws,
    };
  }

  async getJwks(): Promise<{ keys: JWK[] }> {
    const publicJwk = await this.publicJwkPromise;
    return { keys: [publicJwk] };
  }

  async verifyJws(jws: string): Promise<{
    payload: Record<string, unknown>;
    protectedHeader: { alg?: string; kid?: string };
  }> {
    const protectedHeader = decodeProtectedHeader(jws) as { alg?: string; kid?: string };
    if (protectedHeader.alg && protectedHeader.alg !== this.algorithm) {
      throw new Error('unsupported_alg');
    }

    const kid = protectedHeader.kid;
    const jwks = await this.getJwks();
    const jwk = kid ? jwks.keys.find((k) => k.kid === kid) : jwks.keys[0];
    if (!jwk) {
      throw new Error('unknown_kid');
    }

    const key = await importJWK(jwk, this.algorithm);
    const result = await compactVerify(jws, key);
    const payloadString = Buffer.from(result.payload).toString('utf8');

    try {
      const parsed = JSON.parse(payloadString) as Record<string, unknown>;
      return { payload: parsed, protectedHeader: result.protectedHeader as any };
    } catch {
      throw new Error('malformed_payload');
    }
  }

  private async loadSigningKey(): Promise<KeyLike> {
    const configuredKey =
      this.config.get<string>('RECEIPT_SIGNING_PRIVATE_KEY') ??
      this.config.get<string>('RUN_TOKEN_PRIVATE_KEY'); // fallback to run-token key if shared

    const nodeEnv = this.config.get<string>('NODE_ENV') || process.env.NODE_ENV;
    const isProduction = nodeEnv === 'production';

    if (!configuredKey) {
      if (isProduction) {
        const errorMessage =
          'FATAL: RECEIPT_SIGNING_PRIVATE_KEY (or RUN_TOKEN_PRIVATE_KEY) must be configured in production. ' +
          'Refusing to fall back to a development receipt-signing key.';
        this.logger.error(errorMessage);
        throw new Error(errorMessage);
      }

      this.logger.warn(
        'RECEIPT_SIGNING_PRIVATE_KEY not configured; falling back to a development key. ' +
          'This is acceptable for local development but MUST NOT be used in production.',
      );

      return importPKCS8(DEFAULT_DEV_ED25519_PRIVATE_KEY, this.algorithm);
    }

    if (!this.config.get<string>('RECEIPT_SIGNING_PRIVATE_KEY')) {
      this.logger.warn(
        'RECEIPT_SIGNING_PRIVATE_KEY not configured; using RUN_TOKEN_PRIVATE_KEY as the receipt key. ' +
          'This is acceptable but key separation is recommended for production.',
      );
    }

    return importPKCS8(configuredKey, this.algorithm);
  }

  private async buildPublicJwk(privateKey: KeyLike): Promise<JWK> {
    const rawJwk = await exportJWK(privateKey);
    const publicJwk: JWK = {
      ...rawJwk,
      d: undefined,
      use: 'sig',
      alg: this.algorithm,
    };
    const kid = await calculateJwkThumbprint({
      kty: publicJwk.kty as string,
      crv: publicJwk.crv,
      x: publicJwk.x as string,
    });
    publicJwk.kid = kid;
    return publicJwk;
  }
}
