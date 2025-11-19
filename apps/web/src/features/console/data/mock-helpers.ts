import type { HelperManifest } from '@ac/types';

export type HelperSource = 'n8n' | 'openai' | 'external_http' | 'huggingface' | 'custom';
export type HelperSurface = 'console' | 'slack' | 'hosted' | 'embed' | 'api';

export interface ConsoleHelper {
  helperId: string;
  version: string;
  name: string;
  description: string;
  source: HelperSource;
  surfaces: HelperSurface[];
  manifest: HelperManifest;
  installId: string;
  createdAt: string;
  updatedAt: string;
}

const invoiceManifest: HelperManifest = {
  schema: 'ac.manifest.v1',
  name: 'invoice-helper',
  version: '0.7.0',
  description: 'Create draft bills from supplier invoices.',
  long_description:
    'Uploads a vendor invoice PDF, extracts the totals, and creates a draft bill in Xero with proper tags. Returns the bill id, vendor, and confidence scores.',
  categories: ['finance', 'accounts-payable'],
  surfaces: ['slack', 'hosted', 'embed', 'api'],
  owner_account_id: 'acct_builder_demo',
  inputs: [
    {
      name: 'invoice_pdf',
      type: 'file',
      label: 'Invoice PDF',
      description: 'Upload a vendor invoice in PDF format.',
      required: true,
      accept: ['application/pdf'],
      max_size_mb: 25,
      ui: {
        helper_text: 'Max 25 MB. Make sure totals are visible.',
      },
    },
    {
      name: 'vendor_name',
      type: 'string',
      label: 'Vendor name',
      description: 'Used to prefill draft bill metadata.',
      required: true,
      multiline: false,
      ui: {
        placeholder: 'Acme Supplies Ltd.',
      },
    },
    {
      name: 'currency',
      type: 'enum',
      label: 'Currency',
      required: true,
      options: [
        { value: 'USD', label: 'USD' },
        { value: 'EUR', label: 'EUR' },
        { value: 'GBP', label: 'GBP' },
      ],
      default: 'USD',
    },
    {
      name: 'rush_review',
      type: 'boolean',
      label: 'Request rush review',
      description: 'Send notification to finance if checked.',
      required: false,
      default: false,
    },
    {
      name: 'notes',
      type: 'string',
      label: 'Internal notes',
      description: 'Optional instructions for the accounts team.',
      required: false,
      multiline: true,
      ui: {
        placeholder: 'Add project code, reminders, etc.',
        helper_text: 'Shown in the receipt and bill description.',
      },
      max_length: 500,
    },
  ],
  outputs: [
    {
      name: 'draft_bill_id',
      type: 'string',
      label: 'Draft bill ID',
      description: 'The identifier returned by the accounting system.',
    },
    {
      name: 'amount_total',
      type: 'number',
      label: 'Total amount',
      description: 'Total amount detected in the invoice.',
    },
    {
      name: 'confidence',
      type: 'number',
      label: 'Confidence',
      description: 'Confidence score for the extraction (0-1).',
    },
    {
      name: 'line_items',
      type: 'json',
      label: 'Line items',
      description: 'Structured line items extracted from the PDF.',
      schema_ref: 'https://schema.agentcommons.app/examples/invoice-line-items.json',
    },
    {
      name: 'receipt_pdf',
      type: 'file',
      label: 'Audit PDF',
      description: 'Signed PDF receipt URL.',
      mime_type: 'application/pdf',
    },
  ],
  permissions: {
    slack: {
      scopes: ['chat:write', 'files:read'],
    },
    network: {
      allow_domains: ['api.xero.com', 'files.slack.com'],
    },
    connectors: [
      {
        name: 'xero',
        scopes: ['bills:write'],
        doc_url: 'https://developer.xero.com/',
      },
    ],
  },
  pricing: {
    model: 'per_run',
    amount_minor: 50,
    currency: 'USD',
    platform_take_pct: 20,
  },
  dependencies: [
    { artifact: 'pdf-reader', version: '^1.4', split_pct: 12, required: true },
    { artifact: 'xero-connector', version: '^2.1', split_pct: 18, required: true },
  ],
  guardrails: {
    budgets: {
      max_budget_minor: 150,
      currency: 'USD',
    },
    data_classes: ['financial', 'pii_read'],
    dry_run_supported: true,
  },
  host_requirements: { level: 'L1' },
  receipt: {
    redact: ['inputs.invoice_pdf'],
  },
};

export const mockHelpers: ConsoleHelper[] = [
  {
    helperId: 'invoice-helper',
    version: '0.7.0',
    name: 'Invoice Helper',
    description: 'Turn supplier invoice PDFs into draft bills with signed receipts.',
    source: 'n8n',
    surfaces: ['console', 'slack', 'hosted', 'embed', 'api'],
    manifest: invoiceManifest,
    installId: 'inst_console_invoice',
    createdAt: '2025-09-01T12:00:00Z',
    updatedAt: '2025-10-05T09:12:00Z',
  },
];

export function getConsoleHelpers(): ConsoleHelper[] {
  return mockHelpers;
}

export function getConsoleHelper(id: string): ConsoleHelper | undefined {
  return mockHelpers.find((helper) => helper.helperId === id);
}
