import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HelperManifest, RunTokenClaims } from '@temir/schemas';
import { RunTokenSchema } from '@temir/schemas';
import {
  SignJWT,
  calculateJwkThumbprint,
  exportJWK,
  importJWK,
  jwtVerify,
  importPKCS8,
  type JWK,
  type KeyLike,
  type JWTPayload,
} from 'jose';

import type { RunSurface } from './dto/create-run.dto';

export interface MintRunTokenInput {
  runId: string;
  helperId: string;
  helperVersion: string;
  installId: string;
  tenantId: string;
  surface: RunSurface;
  currency: string;
  priceMinor: number;
  manifest: HelperManifest;
  metadata?: Record<string, unknown>;
}

export interface MintRunTokenResult {
  token: string;
  claims: RunTokenClaims;
}

export interface VerifiedRunToken {
  claims: RunTokenClaims;
  protectedHeader: {
    alg?: string;
    kid?: string;
  };
}

@Injectable()
export class RunTokenService {
  private readonly logger = new Logger(RunTokenService.name);
  private readonly issuer: string;
  private readonly audiences: Array<'hosts' | 'proxies'>;
  private readonly ttlSeconds: number;
  private readonly defaultMaxDurationMs: number;
  private readonly defaultMaxModelTokens: number;
  private readonly algorithm = 'EdDSA';
  private signingKeyPromise: Promise<KeyLike>;
  private publicJwkPromise: Promise<JWK>;
  private kid: string | undefined;

  constructor(private readonly config: ConfigService) {
    this.issuer = config.get<string>('RUN_TOKEN_ISSUER') ?? 'temir.control-plane';
    this.audiences = ['hosts', 'proxies'];
    this.ttlSeconds = Number(config.get<string>('RUN_TOKEN_TTL_SECONDS') ?? 60);
    this.defaultMaxDurationMs = Number(
      config.get<string>('RUN_TOKEN_DEFAULT_MAX_DURATION_MS') ?? 60_000,
    );
    this.defaultMaxModelTokens = Number(
      config.get<string>('RUN_TOKEN_MAX_MODEL_TOKENS') ?? 100_000,
    );
    this.signingKeyPromise = this.loadSigningKey();
    this.publicJwkPromise = this.signingKeyPromise.then((key) => this.buildPublicJwk(key));
  }

  async mintToken(input: MintRunTokenInput): Promise<MintRunTokenResult> {
    const claims = this.buildClaims(input);
    const signingKey = await this.signingKeyPromise;
    const kid = this.kid ?? (await this.publicJwkPromise.then((jwk) => jwk.kid ?? undefined));
    const jwt = await new SignJWT(claims)
      .setProtectedHeader({ alg: this.algorithm, kid })
      .setIssuer(claims.iss)
      .setSubject(claims.sub)
      .setAudience(claims.aud)
      .setJti(claims.jti)
      .setIssuedAt(claims.iat)
      .setExpirationTime(claims.exp)
      .sign(signingKey);
    return { token: jwt, claims };
  }

  async getJwks(): Promise<{ keys: JWK[] }> {
    const publicJwk = await this.publicJwkPromise;
    return { keys: [publicJwk] };
  }

  async verifyToken(token: string): Promise<VerifiedRunToken> {
    const publicJwk = await this.publicJwkPromise;
    const verificationKey = await importJWK(publicJwk, this.algorithm);
    const { payload, protectedHeader } = await jwtVerify(token, verificationKey, {
      issuer: this.issuer,
      audience: this.audiences,
    });

    return {
      claims: RunTokenSchema.parse(payload as JWTPayload),
      protectedHeader: {
        alg: protectedHeader.alg,
        kid: protectedHeader.kid,
      },
    };
  }

  private async loadSigningKey(): Promise<KeyLike> {
    const privateKeyPem = this.config.get<string>('RUN_TOKEN_PRIVATE_KEY');
    const nodeEnv = this.config.get<string>('NODE_ENV') || process.env.NODE_ENV;
    const isProduction = nodeEnv === 'production';

    if (!privateKeyPem) {
      if (isProduction) {
        // CRITICAL: Never allow development keys in production.
        // This is a security-critical check that prevents deployment misconfigurations.
        const errorMessage =
          'FATAL: RUN_TOKEN_PRIVATE_KEY must be configured in production. ' +
          'Generate a secure Ed25519 key pair and set the private key via environment variable or secret manager. ' +
          'Using development fallback keys in production would compromise all Run Token signatures.';
        this.logger.error(errorMessage);
        throw new Error(errorMessage);
      }

      this.logger.warn(
        'RUN_TOKEN_PRIVATE_KEY not configured; using development fallback key. ' +
          'This is acceptable for local development but MUST NOT be used in production.',
      );
      return importPKCS8(DEFAULT_DEV_ED25519_PRIVATE_KEY, this.algorithm);
    }

    this.logger.log('Run token signing key loaded from configuration');
    return importPKCS8(privateKeyPem, this.algorithm);
  }

  private async buildPublicJwk(privateKey: KeyLike): Promise<JWK> {
    const rawJwk = await exportJWK(privateKey);
    const publicJwk: JWK = {
      ...rawJwk,
      // Ensure private component is not exposed.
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
    this.kid = kid;
    return publicJwk;
  }

  private buildClaims(input: MintRunTokenInput): RunTokenClaims {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const budgetMinor = this.resolveBudgetMinor(input);
    const claims: RunTokenClaims = {
      iss: this.issuer,
      sub: input.runId,
      aud: this.audiences,
      helper_id: input.helperId,
      version: input.helperVersion,
      install_id: input.installId,
      tenant_id: input.tenantId,
      surface: input.surface,
      allow_connectors: this.deriveConnectors(input.manifest),
      allow_domains: this.deriveAllowDomains(input.manifest),
      data_classes: input.manifest.guardrails?.data_classes ?? [],
      max_budget_minor: budgetMinor,
      currency: input.currency,
      max_duration_ms: this.defaultMaxDurationMs,
      max_model_tokens: this.defaultMaxModelTokens,
      rate_limit_strategy: 'reject',
      sandbox: false,
      user_context: this.extractUserContext(input.metadata),
      iat: nowSeconds,
      exp: nowSeconds + this.ttlSeconds,
      jti: randomUUID(),
    };
    return RunTokenSchema.parse(claims);
  }

  private resolveBudgetMinor(input: MintRunTokenInput): number {
    const declaredBudget = input.manifest.guardrails?.budgets?.max_budget_minor;
    if (typeof declaredBudget === 'number' && declaredBudget > 0) {
      return declaredBudget;
    }
    return Math.max(input.priceMinor, 1);
  }

  private deriveConnectors(manifest: HelperManifest): string[] {
    const connectors = new Set<string>();
    if (manifest.permissions?.slack) connectors.add('slack');
    if (manifest.permissions?.notion) connectors.add('notion');
    manifest.permissions?.connectors?.forEach((connector) => connectors.add(connector.name));
    return Array.from(connectors);
  }

  private deriveAllowDomains(manifest: HelperManifest): string[] {
    return manifest.permissions?.network?.allow_domains ?? [];
  }

  private extractUserContext(metadata?: Record<string, unknown>) {
    const user =
      metadata && typeof metadata === 'object'
        ? (metadata as Record<string, unknown>).user
        : undefined;
    if (!user || typeof user !== 'object') return undefined;
    const candidate = user as Record<string, unknown>;
    if (typeof candidate.id !== 'string') return undefined;
    return {
      id: candidate.id,
      role: typeof candidate.role === 'string' ? candidate.role : undefined,
      locale: typeof candidate.locale === 'string' ? candidate.locale : undefined,
    };
  }
}

const DEFAULT_DEV_ED25519_PRIVATE_KEY = `-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIFx30B3/QtlDGz0XZ/yQOYpVg9A1bm9T3yKVYI6xekPd
-----END PRIVATE KEY-----`;
