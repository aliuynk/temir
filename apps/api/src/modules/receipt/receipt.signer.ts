import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  calculateJwkThumbprint,
  CompactSign,
  exportJWK,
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

  private async loadSigningKey(): Promise<KeyLike> {
    const privateKeyPem =
      this.config.get<string>('RECEIPT_SIGNING_PRIVATE_KEY') ??
      this.config.get<string>('RUN_TOKEN_PRIVATE_KEY') ?? // fallback to run-token key if shared
      DEFAULT_DEV_ED25519_PRIVATE_KEY;

    if (!this.config.get<string>('RECEIPT_SIGNING_PRIVATE_KEY')) {
      this.logger.warn(
        'RECEIPT_SIGNING_PRIVATE_KEY not configured; using development fallback key. Do not use in production.',
      );
    }

    return importPKCS8(privateKeyPem, this.algorithm);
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
