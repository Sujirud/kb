import { z } from './zod.ts';

/** One attribute of a tag as an author reads it, in the catalog and in the errors of the check. */
export interface AttributeInfo {
  name: string;
  /** What the value may be, such as `"note", "tip" or "warning"` or `string, at most 80 characters`. */
  type: string;
  required: boolean;
  default?: unknown;
  description?: string;
}

/** Only what is read of the JSON Schema that Zod gives. */
interface JsonSchema {
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  items?: JsonSchema;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  default?: unknown;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
}

export function attributeInfo(schema: z.ZodObject): AttributeInfo[] {
  // Attributes are what an author writes, so the input side counts: an attribute with a default may be left out.
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema;
  return Object.entries(json.properties ?? {}).map(([name, property]) => {
    const info: AttributeInfo = { name, type: typeOf(property), required: json.required?.includes(name) ?? false };
    if (property.default !== undefined) info.default = property.default;
    if (property.description !== undefined) info.description = property.description;
    return info;
  });
}

function typeOf(schema: JsonSchema): string {
  if (schema.anyOf) return schema.anyOf.map(typeOf).join(' or ');
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return either(schema.enum.map((value) => JSON.stringify(value)));
  if (Array.isArray(schema.type)) return schema.type.map((type) => typeOf({ ...schema, type })).join(' or ');
  switch (schema.type) {
    case 'string':
      return `string${schema.pattern ? ` matching ${schema.pattern}` : ''}${limits(schema.minLength, schema.maxLength, 'characters')}`;
    case 'integer':
    case 'number':
      return `${schema.type}${range(schema.minimum, schema.maximum)}`;
    case 'array':
      return `list of ${typeOf(schema.items ?? {})}${limits(schema.minItems, schema.maxItems, 'items')}`;
    case 'boolean':
    case 'object':
    case 'null':
      return schema.type;
    default:
      return 'any value';
  }
}

function limits(min: number | undefined, max: number | undefined, unit: string): string {
  if (min !== undefined && max !== undefined) return `, ${min} to ${max} ${unit}`;
  if (max !== undefined) return `, at most ${max} ${unit}`;
  return min !== undefined && min > 0 ? `, at least ${min} ${unit}` : '';
}

function range(min: number | undefined, max: number | undefined): string {
  // z.int() bounds a number to the safe integers, which says nothing to an author.
  const bound = (value: number | undefined) => (value !== undefined && Math.abs(value) < Number.MAX_SAFE_INTEGER ? value : undefined);
  const [low, high] = [bound(min), bound(max)];
  if (low !== undefined && high !== undefined) return ` from ${low} to ${high}`;
  if (high !== undefined) return `, at most ${high}`;
  return low !== undefined ? `, at least ${low}` : '';
}

function either(values: string[]): string {
  return values.length === 1 ? values[0] : `${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
}
