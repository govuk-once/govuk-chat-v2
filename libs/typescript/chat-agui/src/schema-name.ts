// Simple pattern that is filename and OpenAPI fixed field keys
const NAME_REGEX = /^[\w.-]+$/u;

export function assertValidSchemaName(name: string): void {
  if (!NAME_REGEX.test(name)) {
    throw new Error(`${name} can only use letters, digits, . - and _`);
  }
}
