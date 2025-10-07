import { BadRequestException, Body, Controller, Get, Param, Post } from '@nestjs/common';
import { PolicyService } from '../policy/policy.service';
import { N8nService } from './n8n.service';
import { OpenAIService } from './openai.service';

@Controller('runs')
export class RunsController {
  constructor(
    private readonly openai: OpenAIService,
    private readonly n8n: N8nService,
    private readonly policy: PolicyService,
  ) {}
  @Post()
  async start(@Body() body: any) {
    const runId = 'run_demo_1';
    const surface: 'hosted' | 'embed' | 'api' | 'slack' = body?.surface ?? 'api';
    const resaleMin = body?.resale?.min_price_usd ?? 0;
    const enforcedMin = this.policy.getEnforcedMinUsd({ surface, resaleMinUsd: resaleMin });
    const requestedPrice = body?.price_usd ?? 0;
    if (requestedPrice < enforcedMin) {
      throw new BadRequestException(
        `Price floor violation: requested ${requestedPrice} < enforced minimum ${enforcedMin} for ${surface}`,
      );
    }
    if (body?.source === 'openai_workflow') {
      const res = await this.openai.invokeWorkflow({
        workflowId: body?.workflowId,
        version: body?.version,
        agentId: body?.agentId,
        inputs: body?.inputs ?? {},
        caps: body?.caps,
        metadata: { run_id: runId },
      });
      return { runId, status: res.status, outputs: res.outputs ?? {}, traceId: res.trace_id, usage: res.usage };
    }
    if (body?.source === 'n8n') {
      const res = await this.n8n.invoke({ url: body?.url, secret: body?.secret, inputs: body?.inputs });
      return { runId, status: res.status, outputs: res.outputs ?? {} };
    }
    return { runId, inputs: body?.inputs ?? {} };
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return { id, status: 'ok', outputs: {} };
  }
}


