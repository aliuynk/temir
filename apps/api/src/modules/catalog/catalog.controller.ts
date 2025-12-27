import { Controller, Get, Param, Query } from '@nestjs/common';

import { CatalogService } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('helpers')
  listHelpers() {
    return this.catalog.listHelpers();
  }

  @Get('helpers/:id')
  getHelper(@Param('id') id: string, @Query('version') version?: string) {
    return this.catalog.getHelper(id, version);
  }
}
