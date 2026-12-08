import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/postgresql';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { HealthResponseDto } from './dto/health-response.dto';

/**
 * What the web client checks after a request fails to reach the API, and polls while it
 * shows the "can't reach the server" screen. Cheap, public, and kept out of the request log.
 */
@Controller('health')
export class HealthController {
  constructor(private readonly em: EntityManager) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Whether the API and its database are up' })
  @ApiResponse({ status: 200, type: HealthResponseDto })
  @ApiResponse({
    status: 503,
    description: 'The API is running but cannot reach the database.',
    type: ErrorResponseDto,
  })
  async check(): Promise<HealthResponseDto> {
    try {
      await this.em.getConnection().execute('select 1');
    } catch {
      throw new ServiceUnavailableException('The database is unavailable');
    }
    return { status: 'ok' };
  }
}
