import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard';
import { CreateRunDto } from './dto/create-run.dto';
import { RunsService } from './runs.service';

@Controller('runs')
@UseGuards(ClerkAuthGuard)
export class RunsController {
  constructor(private readonly runs: RunsService) { }

  @Post()
  async start(@Body() body: CreateRunDto, @Request() req: any) {
    const userId = req.user?.sub;
    if (userId) {
      body.metadata = body.metadata || {};
      body.metadata.user = body.metadata.user || {};
      if (typeof body.metadata.user === 'object' && body.metadata.user !== null) {
        (body.metadata.user as any).id = userId;
      }
    }
    const run = await this.runs.createRun(body);
    return run;
  }

  @Get(':id')
  async getRun(@Param('id') id: string) {
    return this.runs.getRun(id);
  }
}
