import type { OnModuleDestroy } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RunWorkflowInput } from '@temir/temporal-contracts';
import {
  CANCEL_RUN_SIGNAL,
  RUNS_TASK_QUEUE,
  RUN_WORKFLOW_TYPE,
  runWorkflowInputSchema,
} from '@temir/temporal-contracts';
import { Connection, WorkflowClient, WorkflowIdReusePolicy } from '@temporalio/client';

@Injectable()
export class TemporalClient implements OnModuleDestroy {
  private readonly logger = new Logger(TemporalClient.name);
  private readonly namespace: string;
  private readonly taskQueue: string;
  private readonly connectionPromise: Promise<Connection>;
  private readonly workflowClientPromise: Promise<WorkflowClient>;

  constructor(private readonly config: ConfigService) {
    const address = this.config.get<string>('TEMPORAL_ADDRESS') ?? 'localhost:7233';
    this.namespace = this.config.get<string>('TEMPORAL_NAMESPACE') ?? 'default';
    this.taskQueue = this.config.get<string>('TEMPORAL_TASK_QUEUE') ?? RUNS_TASK_QUEUE;

    this.logger.log(
      `Initializing Temporal connection (namespace=${this.namespace}, address=${address}, taskQueue=${this.taskQueue})`,
    );

    this.connectionPromise = Connection.connect({ address });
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
    const workflowId = parsed.runId;

    const client = await this.workflowClientPromise;

    this.logger.log(
      `Dispatching run workflow ${workflowId} to Temporal (taskQueue=${this.taskQueue})`,
    );

    await client.start(RUN_WORKFLOW_TYPE, {
      args: [parsed],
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
        helperId: parsed.helperId,
        installId: parsed.installId,
        source: parsed.source,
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
}
