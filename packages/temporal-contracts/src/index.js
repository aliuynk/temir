"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RUNS_TASK_QUEUE = exports.RUN_WORKFLOW_TYPE = exports.runStatusTransitionSchema = exports.runWorkflowResultSchema = exports.runWorkflowDispatchResultSchema = exports.runWorkflowErrorSchema = exports.runWorkflowInputSchema = void 0;
const zod_1 = require("zod");
exports.runWorkflowInputSchema = zod_1.z.object({
    runId: zod_1.z.string().min(1),
    installId: zod_1.z.string().min(1),
    helperId: zod_1.z.string().min(1),
    helperVersion: zod_1.z.string().min(1),
    tenantId: zod_1.z.string().min(1),
    surface: zod_1.z.string().min(1),
    priceMinor: zod_1.z.number().int().min(0),
    currency: zod_1.z.string().min(1),
    source: zod_1.z.string().min(1),
    inputs: zod_1.z.record(zod_1.z.any()),
    metadata: zod_1.z.record(zod_1.z.any()).optional(),
    runToken: zod_1.z.string().min(10),
});
exports.runWorkflowErrorSchema = zod_1.z.object({
    reason: zod_1.z.string().min(1),
    message: zod_1.z.string().min(1),
    retryable: zod_1.z.boolean().optional(),
    details: zod_1.z.record(zod_1.z.any()).optional(),
});
exports.runWorkflowDispatchResultSchema = zod_1.z.union([
    zod_1.z.object({
        status: zod_1.z.literal('succeeded'),
        outputs: zod_1.z.record(zod_1.z.any()).default({}),
        receiptId: zod_1.z.string().optional(),
        receiptUrl: zod_1.z.string().url().optional(),
        hostId: zod_1.z.string().optional(),
    }),
    zod_1.z.object({
        status: zod_1.z.literal('failed'),
        error: exports.runWorkflowErrorSchema,
    }),
]);
exports.runWorkflowResultSchema = zod_1.z.object({
    runId: zod_1.z.string().min(1),
    status: zod_1.z.enum(['succeeded', 'failed']),
    outputs: zod_1.z.record(zod_1.z.any()).optional(),
    receiptId: zod_1.z.string().optional(),
    receiptUrl: zod_1.z.string().url().optional(),
    error: exports.runWorkflowErrorSchema.optional(),
});
exports.runStatusTransitionSchema = zod_1.z.object({
    runId: zod_1.z.string().min(1),
    status: zod_1.z.enum(['running', 'succeeded', 'failed', 'cancelled', 'refunded']),
    error: exports.runWorkflowErrorSchema.optional(),
});
exports.RUN_WORKFLOW_TYPE = 'runOrchestratorWorkflow';
exports.RUNS_TASK_QUEUE = 'runs.default';
//# sourceMappingURL=index.js.map