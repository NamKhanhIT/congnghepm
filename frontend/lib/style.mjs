export function toStyle(value) {
  if (value == null || value === '') return undefined;
  if (typeof value === 'object') return value;
  const result = {};
  for (const declaration of String(value).split(';')) {
    const separator = declaration.indexOf(':');
    if (separator < 1) continue;
    const name = declaration.slice(0, separator).trim();
    const property = name.startsWith('--') ? name : name.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    const content = declaration.slice(separator + 1).trim();
    if (property && content) result[property] = content;
  }
  return result;
}
