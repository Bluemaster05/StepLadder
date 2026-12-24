import { Controller, Get, Post } from '@nestjs/common';
import { ApplicationConfig, DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { controllerLabel, RouteControllers } from './routeControllers.service';

@Controller('things')
class ThingsController {
  @Get()
  list() {}

  @Get(':id')
  find() {}
}

@Controller('things/:id/parts')
class ThingPartsController {
  @Post()
  add() {}
}

describe('controllerLabel', () => {
  it('reads like a name', () => {
    expect(controllerLabel('AdminLogsController')).toBe('Admin logs');
    expect(controllerLabel('SubmissionsController')).toBe('Submissions');
  });
});

describe('RouteControllers', () => {
  it('finds the controller that handles a route', async () => {
    const module = await Test.createTestingModule({
      imports: [DiscoveryModule],
      controllers: [ThingsController, ThingPartsController],
      providers: [RouteControllers],
    }).compile();
    module.get(ApplicationConfig).setGlobalPrefix('api');
    const routes = module.get(RouteControllers);

    expect(routes.labelFor('GET', '/api/things')).toBe('Things');
    expect(routes.labelFor('GET', '/api/things/:id')).toBe('Things');
    expect(routes.labelFor('POST', '/api/things/:id/parts')).toBe(
      'Thing parts',
    );
    expect(routes.labelFor('DELETE', '/api/things')).toBeNull();
    expect(routes.labelFor('GET', null)).toBeNull();
  });
});
