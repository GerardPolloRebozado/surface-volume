import {
  RequestMethod,
  type INestApplication,
  type Type,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  RESPONSE_PASSTHROUGH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { getMetadataStorage } from 'class-validator';

export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export type RegisteredRoute = {
  method: HttpMethod;
  path: string;
  handler: string;
  isPublic: boolean;
  guards: string[];
  successStatus: number;
  writesResponseItself: boolean;
  validatesInput: boolean;
  excludedFromOpenApi: boolean;
};

const AUTHENTICATION_PUBLIC = Symbol.for('@nestjs/authentication:public');
const API_EXCLUDE_CONTROLLER = 'swagger/apiExcludeController';
const API_EXCLUDE_ENDPOINT = 'swagger/apiExcludeEndpoint';

const HTTP_METHODS: Partial<Record<RequestMethod, HttpMethod>> = {
  [RequestMethod.GET]: 'get',
  [RequestMethod.POST]: 'post',
  [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch',
  [RequestMethod.DELETE]: 'delete',
};

export function registeredRoutes(app: INestApplication): RegisteredRoute[] {
  const scanner = new MetadataScanner();
  const routes: RegisteredRoute[] = [];

  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as Type;
      if (!controller) continue;
      for (const name of scanner.getAllMethodNames(controller.prototype)) {
        const handler = controller.prototype[name] as object;
        const route = describeRoute(controller, name, handler);
        if (route) routes.push(...route);
      }
    }
  }
  return routes;
}

function describeRoute(
  controller: Type,
  name: string,
  handler: object,
): RegisteredRoute[] | undefined {
  const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as
    RequestMethod | undefined;
  if (requestMethod === undefined) return undefined;
  const method = HTTP_METHODS[requestMethod];
  if (!method) {
    throw new Error(`${controller.name}.${name} uses an unsupported method`);
  }

  const publicOnMethod = Reflect.getMetadata(AUTHENTICATION_PUBLIC, handler);
  const publicOnClass = Reflect.getMetadata(AUTHENTICATION_PUBLIC, controller);
  const guards = [
    ...((Reflect.getMetadata(GUARDS_METADATA, controller) as Type[]) ?? []),
    ...((Reflect.getMetadata(GUARDS_METADATA, handler) as Type[]) ?? []),
  ].map((guard) => guard.name);
  const routeArgs = (Reflect.getMetadata(
    ROUTE_ARGS_METADATA,
    controller,
    name,
  ) ?? {}) as Record<string, unknown>;
  const parameterTypes = (Reflect.getMetadata(
    'design:paramtypes',
    controller.prototype,
    name,
  ) ?? []) as unknown[];
  const validatesInput = Object.entries(routeArgs).some(([key, arg]) => {
    const type = Number(key.split(':')[0]);
    if (type !== RouteParamtypes.BODY && type !== RouteParamtypes.QUERY) {
      return false;
    }
    const target = parameterTypes[(arg as { index: number }).index];
    return (
      typeof target === 'function' && hasValidationRules(target as Constructor)
    );
  });
  const usesResponse = Object.keys(routeArgs).some((key) => {
    const type = Number(key.split(':')[0]);
    return type === RouteParamtypes.RESPONSE || type === RouteParamtypes.NEXT;
  });
  const passthrough = Reflect.getMetadata(
    RESPONSE_PASSTHROUGH_METADATA,
    controller,
    name,
  );
  const httpCode = Reflect.getMetadata(HTTP_CODE_METADATA, handler) as
    number | undefined;
  const excludedController = Reflect.getMetadata(
    API_EXCLUDE_CONTROLLER,
    controller,
  ) as boolean[] | undefined;
  const excludedEndpoint = Reflect.getMetadata(
    API_EXCLUDE_ENDPOINT,
    handler,
  ) as { disable: boolean } | undefined;

  return pathsOf(controller, handler).map((path) => ({
    method,
    path,
    handler: `${controller.name}.${name}`,
    isPublic: (publicOnMethod ?? publicOnClass) === true,
    guards,
    successStatus: httpCode ?? (method === 'post' ? 201 : 200),
    writesResponseItself: usesResponse && !passthrough,
    validatesInput,
    excludedFromOpenApi:
      excludedController?.[0] === true || excludedEndpoint?.disable === true,
  }));
}

type Constructor = abstract new (...args: never[]) => unknown;

function hasValidationRules(target: Constructor): boolean {
  return (
    getMetadataStorage().getTargetValidationMetadatas(target, '', true, false)
      .length > 0
  );
}

function pathsOf(controller: Type, handler: object): string[] {
  const prefixes = asList(Reflect.getMetadata(PATH_METADATA, controller));
  const suffixes = asList(Reflect.getMetadata(PATH_METADATA, handler));
  return prefixes.flatMap((prefix) =>
    suffixes.map((suffix) => toOpenApiPath(`${prefix}/${suffix}`)),
  );
}

function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [''];
  return Array.isArray(value) ? value : [value];
}

function toOpenApiPath(raw: string): string {
  const joined = `/${raw}`
    .replace(/\/+/g, '/')
    .replace(/(.)\/$/, '$1')
    .replace(/:([A-Za-z0-9_]+)/g, '{$1}');
  return joined;
}
