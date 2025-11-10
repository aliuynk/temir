import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CreateRunDto } from './dto/create-run.dto';
import { RunsService } from './runs.service';

@Controller('runs')
export class RunsController {
  constructor(private readonly runs: RunsService) {}

  @Post()
  async start(@Body() body: CreateRunDto) {
    const run = await this.runs.createRun(body);
    return run;
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.runs.getRun(id);
  }
}


