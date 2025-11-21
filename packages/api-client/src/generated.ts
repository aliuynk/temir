/**
 * AUTO-GENERATED FROM openapi/openapi.yaml
 * Do not edit directly. Update the OpenAPI spec and run:
 * pnpm --filter @ac/api-client codegen
 */

export interface paths {
  '/v1/runs': {
    post: {
      requestBody: {
        content: {
          'application/json': components['schemas']['CreateRunRequest'];
        };
      };
      responses: {
        200: {
          content: {
            'application/json': components['schemas']['CreateRunResponse'];
          };
        };
      };
    };
  };
  '/v1/runs/{id}': {
    get: {
      parameters: {
        path: {
          id: string;
        };
      };
      responses: {
        200: {
          content: {
            'application/json': components['schemas']['GetRunResponse'];
          };
        };
      };
    };
  };
  '/v1/runs/{id}/receipt': {
    get: {
      parameters: {
        path: {
          id: string;
        };
      };
      responses: {
        200: {
          content: {
            'application/json': components['schemas']['ReceiptSummary'];
          };
        };
      };
    };
  };
  '/v1/catalog/helpers': {
    get: {
      responses: {
        200: {
          content: {
            'application/json': components['schemas']['CatalogHelper'][];
          };
        };
      };
    };
  };
  '/v1/catalog/helpers/{id}': {
    get: {
      parameters: {
        path: {
          id: string;
        };
        query?: {
          version?: string;
        };
      };
      responses: {
        200: {
          content: {
            'application/json': components['schemas']['CatalogHelper'];
          };
        };
      };
    };
  };
  '/v1/hosted-apps/{subdomain}': {
    get: {
      parameters: {
        path: {
          subdomain: string;
        };
      };
      responses: {
        200: {
          content: {
            'application/json': components['schemas']['HostedApp'];
          };
        };
      };
    };
  };
}

export interface components {
  schemas: {
    Pricing:
      | {
          model: 'per_run';
          amount_minor: number;
          currency?: string;
        }
      | {
          model: 'hybrid';
          base_minor: number;
          per_run_minor: number;
          currency?: string;
        }
      | {
          model: 'credit_bucket';
          package_minor: number;
          credits?: number;
          overage_minor?: number;
          currency?: string;
        };
    HelperManifest: Record<string, unknown>;
    CatalogHelper: {
      helperId: string;
      version: string;
      manifest: components['schemas']['HelperManifest'];
      createdAt?: string;
    };
    HostedApp: {
      hostedAppId: string;
      subdomain: string | null;
      installId: string;
      tenantId: string;
      helperId: string;
      helperVersion: string;
      manifest: components['schemas']['HelperManifest'];
      priceMinor: number;
      currency: string;
      theme: Record<string, unknown> | null;
      published: boolean;
    };
    CreateRunRequest: {
      installId: string;
      helperId: string;
      helperVersion: string;
      source: 'n8n' | 'openai_workflow' | 'external_http' | 'huggingface_model';
      surface?: 'console' | 'hosted' | 'embed' | 'api' | 'slack';
      priceMinor: number;
      currency: string;
      inputs: Record<string, unknown>;
      metadata?: Record<string, unknown>;
    };
    CreateRunResponse: {
      runId: string;
      status: string;
      surface: string;
      priceMinor: number;
      currency: string;
      outputs: Record<string, unknown>;
      receiptId?: string | null;
      createdAt: string;
      updatedAt: string;
    };
    RunEvent: {
      eventId: string;
      runId: string;
      status: string;
      detail?: Record<string, unknown>;
      createdAt: string;
    };
    ReceiptSummary: {
      receiptId: string;
      hostId: string;
      createdAt: string;
      json: Record<string, unknown>;
      pdfUrl?: string | null;
    };
    RunSnapshot: {
      runId: string;
      status: string;
      surface: string;
      priceMinor: number;
      currency: string;
      outputs: Record<string, unknown>;
      receiptId?: string | null;
      createdAt: string;
      updatedAt: string;
    };
    GetRunResponse: {
      run: components['schemas']['RunSnapshot'];
      receipt?: components['schemas']['ReceiptSummary'] | null;
      events: components['schemas']['RunEvent'][];
    };
  };
}

export type operations = Record<string, never>;
