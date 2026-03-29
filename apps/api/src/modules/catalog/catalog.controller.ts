import { Controller, Get, Param, Query } from '@nestjs/common';

import { CatalogService } from './catalog.service';
import { ListCatalogHelpersQueryDto } from './dto/list-catalog-helpers-query.dto';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('helpers')
  listHelpers(@Query() query: ListCatalogHelpersQueryDto) {
    return this.catalog.listHelpers({
      ...query,
      supportsStreaming:
        query.supportsStreaming === undefined ? undefined : query.supportsStreaming === 'true',
      supportsInteraction:
        query.supportsInteraction === undefined ? undefined : query.supportsInteraction === 'true',
    });
  }

  @Get('helpers/:id')
  getHelper(@Param('id') id: string, @Query('version') version?: string) {
    return this.catalog.getHelper(id, version);
  }
}
