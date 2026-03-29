import type { HelperManifest } from '@temir/schemas';
import { customFetch } from './custom-fetch';

export interface AgentDiscoveryFilters {
  tenantId: string;
  callerHelperId?: string;
  category?: string;
  budgetMaxMinor?: number;
  surface?: string;
  modelType?: string;
  inputType?: string;
  outputType?: string;
  interactionMode?: string;
  supportsStreaming?: boolean;
  supportsInteraction?: boolean;
  provider?: string;
  q?: string;
  limit?: number;
}

export interface DiscoveredAgent {
  helperId: string;
  version: string;
  installId: string;
  surface: string;
  callable: boolean;
  agentic: boolean;
  protocols: string[];
  estimatedCostMinor: number;
  currency: string;
  manifest: HelperManifest;
  createdAt: string;
}

export type DiscoverAgentsResponse = {
  data: {
    helpers: DiscoveredAgent[];
  };
  status: 200;
  headers: Headers;
};

export const getDiscoverAgentsUrl = (filters: AgentDiscoveryFilters) => {
  const params = new URLSearchParams();

  Object.entries(filters).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') {
      return;
    }
    params.append(key, String(value));
  });

  return `/v1/agents/discover?${params.toString()}`;
};

export const discoverAgents = async (
  filters: AgentDiscoveryFilters,
  options?: RequestInit,
): Promise<DiscoverAgentsResponse> => {
  return customFetch<DiscoverAgentsResponse>(getDiscoverAgentsUrl(filters), {
    ...options,
    method: 'GET',
  });
};
