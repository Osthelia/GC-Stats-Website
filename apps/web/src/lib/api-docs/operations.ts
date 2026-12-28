/**
 * GC-Stats - operations
 *
 * Flattens the generated OpenAPI document into what the on site API reference
 * shows: one entry per operation, references resolved.
 *
 * @copyright Copyright (c) 2026 Osthelia - GC-Stats-Website
 * @license   https://github.com/Osthelia/GC-Stats-Website/blob/main/LICENSE.md Osthelia Limited Commercial License v2.0
 * @link      https://github.com/Osthelia/GC-Stats-Website
 */

import openapi from "../../../openapi.json";

export type ApiParameter = {
  name: string;
  in: "path" | "query";
  required: boolean;
  description: string;
  type: string;
  options: string[] | null;
  example: string;
};

export type ApiOperation = {
  path: string;
  method: string;
  summary: string;
  description: string;
  tag: string;
  game: string;
  deprecated: boolean;
  replacedBy: string | null;
  parameters: ApiParameter[];
  /** Example of the JSON body, null for calls without one. */
  body: string | null;
  responses: { status: string; description: string }[];
  /** Shape of a successful answer, values replaced by their type. */
  shape: unknown;
};

type Schema = {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  allOf?: Schema[];
  anyOf?: Schema[];
  additionalProperties?: Schema | boolean;
  enum?: unknown[];
  example?: unknown;
};

type Parameter = { $ref?: string; name?: string; in?: string; required?: boolean; description?: string; schema?: Schema };

type Operation = {
  summary?: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  "x-replaced-by"?: string;
  parameters?: Parameter[];
  requestBody?: { content?: Record<string, { example?: unknown }> };
  responses: Record<string, { description?: string; content?: Record<string, { schema?: Schema }> }>;
};

type Document = {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas?: Record<string, Schema>; parameters?: Record<string, Parameter> };
};

// Deep enough for every response of the API, and a stop for a schema that would reference itself.
const MAX_DEPTH = 10;

const refName = (ref: string) => ref.slice(ref.lastIndexOf("/") + 1);

function shapeOf(document: Document, schema: Schema | undefined, depth: number): unknown {
  if (!schema || depth > MAX_DEPTH) return "…";
  if (schema.$ref) return shapeOf(document, document.components.schemas?.[refName(schema.$ref)], depth + 1);
  if (schema.allOf) {
    const parts = schema.allOf.map((part) => shapeOf(document, part, depth));
    return Object.assign({}, ...parts.filter((part) => typeof part === "object" && part !== null));
  }
  if (schema.anyOf) return shapeOf(document, schema.anyOf.find((part) => part.type !== "null") ?? schema.anyOf[0], depth);

  const types = [schema.type ?? (schema.properties ? "object" : "any")].flat();
  if (types.includes("object") || schema.properties) {
    if (schema.properties) return Object.fromEntries(Object.entries(schema.properties).map(([key, value]) => [key, shapeOf(document, value, depth + 1)]));
    return typeof schema.additionalProperties === "object" ? { "<key>": shapeOf(document, schema.additionalProperties, depth + 1) } : {};
  }
  if (types.includes("array")) return [shapeOf(document, schema.items, depth + 1)];
  return schema.enum ? schema.enum.filter((value) => value !== null).join(" | ") : types.join(" | ");
}

function toParameter(document: Document, raw: Parameter): ApiParameter {
  const parameter = raw.$ref ? document.components.parameters![refName(raw.$ref)]! : raw;
  const schema = parameter.schema?.$ref ? document.components.schemas?.[refName(parameter.schema.$ref)] : parameter.schema;
  return {
    name: parameter.name!,
    in: parameter.in === "path" ? "path" : "query",
    required: !!parameter.required,
    description: parameter.description ?? "",
    type: [schema?.type ?? "string"].flat().join(" | "),
    options: schema?.enum ? schema.enum.filter((value) => value !== null).map(String) : null,
    example: schema?.example === undefined ? "" : String(schema.example),
  };
}

export function listApiOperations(source: unknown = openapi): ApiOperation[] {
  const document = source as Document;
  return Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      path,
      method: method.toUpperCase(),
      summary: operation.summary ?? "",
      description: operation.description ?? "",
      tag: operation.tags?.[0] ?? "",
      game: path.split("/")[1]!,
      deprecated: !!operation.deprecated,
      replacedBy: operation["x-replaced-by"] ?? null,
      parameters: (operation.parameters ?? []).map((parameter) => toParameter(document, parameter)),
      body: operation.requestBody ? JSON.stringify(operation.requestBody.content?.["application/json"]?.example ?? {}, null, 2) : null,
      responses: Object.entries(operation.responses).map(([status, response]) => ({ status, description: response.description ?? "" })),
      shape: shapeOf(document, operation.responses["200"]?.content?.["application/json"]?.schema, 0),
    })),
  );
}
