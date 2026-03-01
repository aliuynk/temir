import type { OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RunWorkflowInput } from '@temir/temporal-contracts';
import {
  CANCEL_RUN_SIGNAL,
  INTERACTION_RESPONSE_SIGNAL,
  RUNS_TASK_QUEUE,
  RUN_WORKFLOW_TYPE,
  runWorkflowInputSchema,
} from '@temir/temporal-contracts';
import {
  Connection,
  type ConnectionOptions,
  WorkflowClient,
  WorkflowIdReusePolicy,
} from '@temporalio/client';

function buildTemporalConnectionOptions(config: ConfigService): ConnectionOptions {
  const address = config.get<string>('TEMPORAL_ADDRESS') ?? 'localhost:7233';
  const apiKey = config.get<string>('TEMPORAL_API_KEY') ?? undefined;
  const tlsCertPem = config.get<string>('TEMPORAL_TLS_CERT') ?? undefined;
  const tlsKeyPem = config.get<string>('TEMPORAL_TLS_KEY') ?? undefined;

  const isCloudAddress = address.includes('.tmprl.cloud');

  let tls: ConnectionOptions['tls'] | undefined;
  if (tlsCertPem && tlsKeyPem) {
    tls = {
      clientCertPair: {
        crt: Buffer.from(tlsCertPem),
        key: Buffer.from(tlsKeyPem),
      },
    };
  } else if (apiKey || isCloudAddress) {
    // Temporal Cloud requires TLS. If using API keys, gRPC also requires a secure channel.
    tls = true;
  }

  const options: ConnectionOptions = { address };
  if (tls !== undefined) options.tls = tls;
  if (apiKey) options.apiKey = apiKey;
  return options;
}

@Injectable()
export class TemporalClient implements OnModuleDestroy {
  private readonly logger = new Logger(TemporalClient.name);
  private readonly namespace: string;
  private readonly taskQueue: string;
  private readonly connectionPromise: Promise<Connection>;
  private readonly workflowClientPromise: Promise<WorkflowClient>;

  constructor(private readonly config: ConfigService) {
    const address = this.config.get<string>('TEMPORAL_ADDRESS') ?? 'localhost:7233';
    const apiKeyConfigured = Boolean(this.config.get<string>('TEMPORAL_API_KEY'));
    const mtlsConfigured = Boolean(
      this.config.get<string>('TEMPORAL_TLS_CERT') && this.config.get<string>('TEMPORAL_TLS_KEY'),
    );
    this.namespace = this.config.get<string>('TEMPORAL_NAMESPACE') ?? 'default';
    this.taskQueue = this.config.get<string>('TEMPORAL_TASK_QUEUE') ?? RUNS_TASK_QUEUE;

    this.logger.log(
      `Initializing Temporal connection (namespace=${this.namespace}, address=${address}, taskQueue=${this.taskQueue}, auth=${mtlsConfigured ? 'mTLS' : apiKeyConfigured ? 'apiKey' : 'none'}, tls=${mtlsConfigured || apiKeyConfigured || address.includes('.tmprl.cloud') ? 'enabled' : 'disabled'})`,
    );

    this.connectionPromise = Connection.connect(buildTemporalConnectionOptions(this.config));
    this.workflowClientPromise = this.connectionPromise.then(
      (connection) => new WorkflowClient({ connection, namespace: this.namespace }),
    );
  }

  async onModuleDestroy() {
    try {
      const connection = await this.connectionPromise;
      await connection.close();
    } catch (error) {
      this.logger.error('Failed to close Temporal connection cleanly', error as Error);
    }
  }

  async startRunWorkflow(input: RunWorkflowInput): Promise<void> {
    const parsed = runWorkflowInputSchema.parse(input);
    const enableSearchAttributes =
      (this.config.get<string>('TEMPORAL_SEARCH_ATTRIBUTES_ENABLED') ?? 'false') === 'true';
    const workflowInput: RunWorkflowInput = {
      ...parsed,
      enableSearchAttributes,
    };
    const workflowId = parsed.runId;

    const client = await this.workflowClientPromise;

    this.logger.log(
      `Dispatching run workflow ${workflowId} to Temporal (taskQueue=${this.taskQueue})`,
    );

    await client.start(RUN_WORKFLOW_TYPE, {
      args: [workflowInput],
      taskQueue: this.taskQueue,
      workflowId,
      workflowIdReusePolicy:
        WorkflowIdReusePolicy.WORKFLOW_ID_REUSE_POLICY_ALLOW_DUPLICATE_FAILED_ONLY,
      // Workflow-level timeouts prevent stuck/orphaned workflows.
      // workflowRunTimeout: Max time for a single run attempt (includes all activities).
      // workflowExecutionTimeout: Max time for entire workflow including continue-as-new.
      workflowRunTimeout: '10m',
      workflowExecutionTimeout: '30m',
      memo: {
        helperId: workflowInput.helperId,
        installId: workflowInput.installId,
        source: workflowInput.source,
      },
      // Search attributes are set inside the workflow via upsertSearchAttributes.
      // This ensures they're available even if the first activity fails.
    });
  }

  async signalCancelRun(runId: string): Promise<void> {
    const client = await this.workflowClientPromise;
    const handle = client.getHandle(runId);
    await handle.signal(CANCEL_RUN_SIGNAL);
  }

  async signalInteractionResponse(
    runId: string,
    payload: {
      interactionId: string;
      action: string;
      data: Record<string, unknown>;
      responderType: string;
      responderId: string;
      message?: string;
    },
  ): Promise<void> {
    const client = await this.workflowClientPromise;
    const handle = client.getHandle(runId);
    await handle.signal(INTERACTION_RESPONSE_SIGNAL, payload);
  }
}
