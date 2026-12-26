/**
 * What a table holds under a name from outside, such as a path, a status or an extension.
 * A plain object also answers to words of JavaScript, and nobody put those in it.
 * To write such a name, make a new table with `Object.fromEntries` or `{ [name]: value }`. `table[name] = value` does not keep every name.
 */
export const lookup = <T>(table: Readonly<Record<string, T>>, name: string): T | undefined => (Object.hasOwn(table, name) ? table[name] : undefined)
