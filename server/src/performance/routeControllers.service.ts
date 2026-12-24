import { Injectable, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import {
  ApplicationConfig,
  DiscoveryService,
  MetadataScanner,
} from '@nestjs/core';

const ANY_METHOD = 'ALL';

function pathsOf(target: object): string[] {
  const path: unknown = Reflect.getMetadata(PATH_METADATA, target);
  const paths: unknown[] = Array.isArray(path) ? path : [path];
  return paths.map((item) => (typeof item === 'string' ? item : ''));
}

function joinPath(...parts: string[]): string {
  const segments = parts.flatMap((part) => part.split('/')).filter(Boolean);
  return `/${segments.join('/')}`;
}

/** "AdminLogsController" as people read it: "Admin logs". */
export function controllerLabel(className: string): string {
  const words = className
    .replace(/Controller$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Knows which controller handles each route, from the controllers' own decorators. */
@Injectable()
export class RouteControllers {
  private labels?: Map<string, string>;

  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly config: ApplicationConfig,
  ) {}

  /** The controller's name, or null for a route the API doesn't have (any more). */
  labelFor(method: string, route: string | null): string | null {
    if (route === null) return null;
    // Built on first use: the global prefix is set after the modules are created
    this.labels ??= this.build();
    return (
      this.labels.get(`${method} ${route}`) ??
      this.labels.get(`${ANY_METHOD} ${route}`) ??
      null
    );
  }

  private build(): Map<string, string> {
    const labels = new Map<string, string>();
    const prefix = this.config.getGlobalPrefix();
    for (const { metatype } of this.discovery.getControllers()) {
      if (typeof metatype !== 'function') continue;
      const label = controllerLabel(metatype.name);
      const prototype = metatype.prototype as Record<string, unknown>;
      for (const name of this.scanner.getAllMethodNames(prototype)) {
        const handler = prototype[name];
        if (typeof handler !== 'function') continue;
        const method: unknown = Reflect.getMetadata(METHOD_METADATA, handler);
        if (typeof method !== 'number') continue;
        for (const base of pathsOf(metatype)) {
          for (const path of pathsOf(handler)) {
            const route = joinPath(prefix, base, path);
            labels.set(`${RequestMethod[method]} ${route}`, label);
          }
        }
      }
    }
    return labels;
  }
}
