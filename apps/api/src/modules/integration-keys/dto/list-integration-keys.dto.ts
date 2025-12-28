export interface IntegrationKeyListItemDto {
  integrationKeyId: string;
  name: string;
  tokenPrefix: string;
  actorId: string;
  status: 'active' | 'revoked';
  allowedHelperIds: string[];
  dailyBudgetMinor: number | null;
  currency: string;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
}

export interface ListIntegrationKeysResponseDto {
  integrationKeys: IntegrationKeyListItemDto[];
}

