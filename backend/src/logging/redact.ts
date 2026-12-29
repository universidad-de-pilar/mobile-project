const SENSITIVE_KEY = /password|token|authorization|cookie|secret|delivery_address|delivery_floor|delivery_phone/i;
const SENSITIVE_EXACT_KEYS = new Set(['delivery']);
export const REDACTED = '[REDACTED]';

const isSensitiveKey = (key: string) => SENSITIVE_KEY.test(key) || SENSITIVE_EXACT_KEYS.has(key.toLowerCase());

export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, isSensitiveKey(k) ? REDACTED : redact(v, seen)]),
  );
}
