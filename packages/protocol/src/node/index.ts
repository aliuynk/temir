import { z } from 'zod';
import { ExecutionLevelSchema, HostProfileSchema } from '../manifest/index.js';
/**
 * Node Capabilities Protocol
 * Describes what a Temir Node (Host Agent) can do.
 */
export const NodeCapabilitiesSchema = z.object({
    version: z.string(), // Agent version
    runtime: z.string(), // "docker", "k8s", "process"
    supported_levels: z.array(ExecutionLevelSchema),
    supported_profiles: z.array(HostProfileSchema),
    region: z.string().optional(),
    // For L3
    attestation_key: z.string().optional(),
});

export type NodeCapabilities = z.infer<typeof NodeCapabilitiesSchema>;

/**
 * Node Status Protocol
 * Heartbeat / Liveness check
 */
export const NodeStatusSchema = z.object({
    id: z.string(), // Node ID (Host ID)
    state: z.enum(['idle', 'busy', 'draining', 'offline']),
    active_runs: z.number().int().min(0),
    uptime_seconds: z.number().int(),
    last_heartbeat: z.string().datetime(),
});

export type NodeStatus = z.infer<typeof NodeStatusSchema>;

/**
 * Node Control Protocol
 * Commands sent from Control Plane -> Node
 */
export const NodeExecuteRequestSchema = z.object({
    run_id: z.string(),
    token: z.string(), // Signed RunToken
    encrypted_secrets: z.record(z.string()).optional(), // Helper secrets (env vars)
});

export type NodeExecuteRequest = z.infer<typeof NodeExecuteRequestSchema>;

export const NodeExecuteResponseSchema = z.object({
    accepted: z.boolean(),
    reason: z.string().optional(),
});

export type NodeExecuteResponse = z.infer<typeof NodeExecuteResponseSchema>;

/**
 * Node Interface Definition
 * This interface guides the implementation of Host Agents in any language.
 */
export interface TemirNode {
    /**
     * Get node capabilities
     */
    capabilities(): Promise<NodeCapabilities>;

    /**
     * Execute a run.
     * This is an async operation. The node should validate the token,
     * spawn the workload, and return acceptance.
     *
     * Actual completion is reported via the Receipt API.
     */
    execute(req: NodeExecuteRequest): Promise<NodeExecuteResponse>;

    /**
     * Get current status
     */
    status(): Promise<NodeStatus>;
}
