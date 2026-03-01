export enum RunStatus {
  Pending = 'pending',
  Running = 'running',
  AwaitingInteraction = 'awaiting_interaction',
  AwaitingSubAgent = 'awaiting_sub_agent',
  Succeeded = 'succeeded',
  Failed = 'failed',
  Cancelled = 'cancelled',
  Refunded = 'refunded',
}

export const TerminalRunStatuses = new Set<RunStatus>([
  RunStatus.Succeeded,
  RunStatus.Failed,
  RunStatus.Cancelled,
  RunStatus.Refunded,
]);

export const ActiveRunStatuses = new Set<RunStatus>([
  RunStatus.Pending,
  RunStatus.Running,
  RunStatus.AwaitingInteraction,
  RunStatus.AwaitingSubAgent,
]);
