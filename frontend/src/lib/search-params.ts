// Small readers for URL query values. They replace zod in route search validation, which kept
// zod (about 75 KB) in the bundle every visitor downloads first.

/** The value if it is a string, otherwise undefined. */
export const optionalString = (value: unknown) => (typeof value === "string" ? value : undefined);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The value if it is a UUID, otherwise undefined. */
export const optionalUuid = (value: unknown) =>
  typeof value === "string" && UUID.test(value) ? value : undefined;
