import { Injectable, Logger } from '@nestjs/common';

interface StartRunWorkflowInput {
  runId: string;
  installId: string;
  helperId: string;
  helperVersion: string;
  source: string;
  inputs: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class TemporalClient {
  private readonly logger = new Logger(TemporalClient.name);

  /**
   * Placeholder until the Temporal SDK is wired in. Logging the payload keeps observability
   * intact for early milestones without introducing a hard dependency on a running cluster.
   */
  async startRunWorkflow(input: StartRunWorkflowInput): Promise<void> {
    // Placeholder implementation: wire up Temporal connection in future iterations.
    this.logger.log('Dispatching run workflow', input);
  }
}


