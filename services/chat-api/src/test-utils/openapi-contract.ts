import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import {
  Ajv2020,
  type ErrorObject,
  type ValidateFunction,
} from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createParser } from 'eventsource-parser';
import { parse } from 'yaml';

// Checks the requests and responses of handler tests against openapi.yaml,
// so that the document and the code can't drift apart unnoticed.

const DOCUMENT_ID = 'openapi.yaml';

type Values = Record<string, string | undefined> | null;

export interface ContractRequest {
  headers: Values;
  pathParameters: Values;
  queryStringParameters: Values;
  body: string | null;
}

export interface ContractResponse {
  statusCode: number;
  headers?: Record<string, unknown>;
  body: string;
}

interface Parameter {
  name: string;
  in: 'header' | 'path' | 'query';
  required?: boolean;
}

interface MediaType {
  schema?: unknown;
  itemSchema?: unknown;
  examples?: Record<string, { value: unknown }>;
}

interface Header {
  required?: boolean;
}

interface Response {
  headers?: Record<string, Header>;
  content?: Record<string, MediaType>;
}

interface Operation {
  operationId: string;
  parameters?: Parameter[];
  requestBody?: { required?: boolean; content: Record<string, MediaType> };
  responses: Record<string, Response>;
}

interface ItemSchema {
  properties?: {
    data?: { contentMediaType?: string; contentSchema?: unknown };
  };
}

const document: unknown = parse(
  readFileSync(new URL('../../openapi.yaml', import.meta.url), 'utf8'),
);

const ajv = new Ajv2020({ allErrors: true, discriminator: true });
// ajv-formats is CommonJS, so its default export arrives as .default
addFormats.default(ajv);
// The document isn't a JSON schema itself, but registering it lets each
// schema in it be compiled by pointer, with its $refs resolving in place.
// Its top-level fields are declared as keywords so that strict mode, which
// catches mistyped keywords in the schemas, accepts them.
ajv.addVocabulary([
  'openapi',
  'info',
  'servers',
  'security',
  'tags',
  'paths',
  'components',
]);
ajv.addSchema(document as object, DOCUMENT_ID);

function unescapeSegment(segment: string): string {
  return segment.replaceAll('~1', '/').replaceAll('~0', '~');
}

function escapeSegment(segment: string): string {
  return segment.replaceAll('~', '~0').replaceAll('/', '~1');
}

function valueAt(pointer: string): unknown {
  let value: unknown = document;
  for (const segment of pointer.split('/').slice(1)) {
    value = (value as Record<string, unknown> | undefined)?.[
      unescapeSegment(segment)
    ];
  }
  return value;
}

interface Located<T> {
  pointer: string;
  value: T;
}

// Follows $refs to an object that isn't a schema, such as a parameter.
function resolve<T>(pointer: string): Located<T> {
  let located = { pointer, value: valueAt(pointer) };
  while (
    typeof (located.value as { $ref?: unknown } | undefined)?.$ref === 'string'
  ) {
    const reference = (located.value as { $ref: string }).$ref;
    located = {
      pointer: reference.slice(1),
      value: valueAt(reference.slice(1)),
    };
  }
  return located as Located<T>;
}

const validators = new Map<string, ValidateFunction>();

function schemaViolations(
  schemaPointer: string,
  value: unknown,
  label: string,
): string[] {
  let validate = validators.get(schemaPointer);
  if (!validate) {
    const fragment = schemaPointer
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    validate = ajv.compile({ $ref: `${DOCUMENT_ID}#${fragment}` });
    validators.set(schemaPointer, validate);
  }
  return validate(value)
    ? []
    : (validate.errors ?? []).map((error) => describeError(label, error));
}

function describeError(
  label: string,
  { instancePath, message, params }: ErrorObject,
): string {
  const property: unknown =
    params.additionalProperty ?? params.unevaluatedProperty;
  return `${label}${instancePath} ${message}${property ? `: ${String(property)}` : ''}`;
}

export function componentSchemaViolations(
  name: string,
  value: unknown,
): string[] {
  return schemaViolations(
    `/components/schemas/${escapeSegment(name)}`,
    value,
    name,
  );
}

function caseInsensitiveLookup(
  values: Record<string, unknown> | null | undefined,
  name: string,
): unknown {
  const key = Object.keys(values ?? {}).find(
    (candidate) => candidate.toLowerCase() === name.toLowerCase(),
  );
  return key === undefined ? undefined : values?.[key];
}

function parseJson(text: string): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return undefined;
  }
}

function serverSentEvents(body: string): Array<Record<string, string>> {
  const items: Array<Record<string, string>> = [];
  const parser = createParser({
    onEvent: ({ id, event, data }) => {
      items.push({
        ...(id !== undefined && { id }),
        ...(event !== undefined && { event }),
        data,
      });
    },
  });
  parser.feed(body);
  return items;
}

function findOperationPointer(operationId: string): string {
  const paths = (document as { paths: Record<string, Record<string, unknown>> })
    .paths;
  for (const [path, pathItem] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(pathItem)) {
      if ((operation as Operation).operationId === operationId) {
        return `/paths/${escapeSegment(path)}/${method}`;
      }
    }
  }
  throw new Error(`openapi.yaml has no operation ${operationId}`);
}

export class OperationContract {
  private readonly pointer: string;
  private readonly operation: Operation;

  constructor(operationId: string) {
    this.pointer = findOperationPointer(operationId);
    this.operation = valueAt(this.pointer) as Operation;
  }

  private parameterViolations(
    parameterPointer: string,
    request: ContractRequest,
  ): string[] {
    const { pointer, value: parameter } = resolve<Parameter>(parameterPointer);
    const value =
      parameter.in === 'header'
        ? caseInsensitiveLookup(request.headers, parameter.name)
        : (parameter.in === 'path'
            ? request.pathParameters
            : request.queryStringParameters)?.[parameter.name];
    if (value === undefined) {
      return parameter.required
        ? [`${parameter.in} parameter ${parameter.name} is required`]
        : [];
    }
    return schemaViolations(`${pointer}/schema`, value, parameter.name);
  }

  private requestBodyViolations(body: string | null): string[] {
    const requestBody = this.operation.requestBody;
    if (!requestBody) {
      return [];
    }
    if (body === null) {
      return requestBody.required ? ['the request body is required'] : [];
    }
    const parsed = parseJson(body);
    return parsed
      ? schemaViolations(
          `${this.pointer}/requestBody/content/application~1json/schema`,
          parsed.value,
          'body',
        )
      : ['the request body is not JSON'];
  }

  private responseHeaderViolations(
    { pointer, value: documented }: Located<Response>,
    response: ContractResponse,
  ): string[] {
    const violations: string[] = [];
    const names = Object.keys(documented.headers ?? {});
    for (const name of names) {
      const header = resolve<Header>(
        `${pointer}/headers/${escapeSegment(name)}`,
      );
      const value = caseInsensitiveLookup(response.headers, name);
      if (value !== undefined) {
        violations.push(
          ...schemaViolations(`${header.pointer}/schema`, value, name),
        );
      } else if (header.value.required) {
        violations.push(`header ${name} is required`);
      }
    }
    return violations;
  }

  private responseContentViolations(
    { pointer, value: documented }: Located<Response>,
    response: ContractResponse,
  ): string[] {
    const contentType = String(
      caseInsensitiveLookup(response.headers, 'content-type') ?? '',
    ).split(';', 1)[0];
    if (!documented.content) {
      return response.body === ''
        ? []
        : ['the response has an undocumented body'];
    }
    const mediaType = documented.content[contentType];
    if (!mediaType) {
      return [`content type "${contentType}" is not documented`];
    }
    const mediaTypePointer = `${pointer}/content/${escapeSegment(contentType)}`;
    if (mediaType.itemSchema) {
      return this.eventStreamViolations(mediaTypePointer, response.body);
    }
    const parsed = parseJson(response.body);
    return parsed
      ? schemaViolations(`${mediaTypePointer}/schema`, parsed.value, 'body')
      : ['the response body is not JSON'];
  }

  // A 3.2 itemSchema describes each event, and the data of an event can only
  // be described as a string, with its JSON form as an annotation that JSON
  // schema validators don't check. So the data is checked separately.
  private eventStreamViolations(
    mediaTypePointer: string,
    body: string,
  ): string[] {
    const itemSchema = resolve<ItemSchema>(`${mediaTypePointer}/itemSchema`);
    const data = itemSchema.value.properties?.data;
    const isJsonData =
      data?.contentMediaType === 'application/json' && data.contentSchema;

    const violations: string[] = [];
    const items = serverSentEvents(body);
    for (const [index, item] of items.entries()) {
      const label = `event ${index}`;
      const itemViolations = schemaViolations(itemSchema.pointer, item, label);
      violations.push(...itemViolations);
      if (!isJsonData || itemViolations.length > 0) {
        continue;
      }
      const parsed = parseJson(item.data);
      if (parsed) {
        violations.push(
          ...schemaViolations(
            `${itemSchema.pointer}/properties/data/contentSchema`,
            parsed.value,
            `${label} data`,
          ),
        );
      } else {
        violations.push(`${label} data is not JSON`);
      }
    }
    return violations;
  }

  requestViolations(request: ContractRequest): string[] {
    return [
      ...(this.operation.parameters ?? []).flatMap((_, index) =>
        this.parameterViolations(
          `${this.pointer}/parameters/${index}`,
          request,
        ),
      ),
      ...this.requestBodyViolations(request.body),
    ];
  }

  responseViolations(response: ContractResponse): string[] {
    const status = String(response.statusCode);
    const key = [status, `${status[0]}XX`, 'default'].find((candidate) =>
      Object.hasOwn(this.operation.responses, candidate),
    );
    if (!key) {
      return [`status ${status} is not documented`];
    }
    const located = resolve<Response>(
      `${this.pointer}/responses/${escapeSegment(key)}`,
    );
    return [
      ...this.responseHeaderViolations(located, response),
      ...this.responseContentViolations(located, response),
    ];
  }

  requestBodyExamples(): Array<[string, unknown]> {
    const examples =
      this.operation.requestBody?.content['application/json']?.examples ?? {};
    return Object.entries(examples).map(([name, { value }]) => [name, value]);
  }
}

export interface ContractCheckOptions {
  // Set when a test expects the handler to reject a request the document
  // can't describe as invalid, saying why.
  rejectedBeyondContract?: string;
}

/**
Runs a handler test's request, checking the response is one the document
describes, and that the handler and the document agree on whether the
request is valid.
*/
export async function runHandlerAgainstContract<T extends ContractResponse>(
  operationId: string,
  request: ContractRequest,
  runHandler: () => Promise<T>,
  { rejectedBeyondContract }: ContractCheckOptions = {},
): Promise<T> {
  const contract = new OperationContract(operationId);
  // Handler middleware replaces parts of the event with what it parses, so
  // the request is checked as it was before the handler saw it.
  const requestViolations = contract.requestViolations(request);
  const response = await runHandler();

  expect(
    contract.responseViolations(response),
    'the response must match openapi.yaml',
  ).toEqual([]);

  if (requestViolations.length > 0) {
    expect(
      response.statusCode,
      `openapi.yaml rejects the request (${requestViolations.join('; ')}), so the handler must too`,
    ).toBe(422);
  } else if (!rejectedBeyondContract) {
    expect(
      response.statusCode,
      'openapi.yaml accepts the request, so the handler must not reject it as invalid',
    ).not.toBe(422);
  }

  return response;
}
