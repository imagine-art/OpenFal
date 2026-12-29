import { HttpError } from './errors.ts';
import type { Input, Model } from './types.ts';

/** Check job input against a model's fields and fill in defaults. */
export function validateInput(model: Model, raw: unknown): Input {
  if (raw === undefined) raw = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new HttpError(400, '"input" must be an object');
  }
  const given = raw as Record<string, unknown>;
  for (const name of Object.keys(given)) {
    if (!Object.hasOwn(model.inputs, name)) throw new HttpError(400, `Unknown input "${name}"`);
  }
  const input: Input = {};
  for (const [name, field] of Object.entries(model.inputs)) {
    const value = Object.hasOwn(given, name) ? given[name] : field.default;
    if (value === undefined || value === '') {
      if (field.required) throw new HttpError(400, `Input "${name}" is required`);
      continue;
    }
    const expected = field.type === 'file' ? 'string' : field.type;
    if (typeof value !== expected || (typeof value === 'number' && !Number.isFinite(value))) {
      throw new HttpError(400, `Input "${name}" must be a ${expected}`);
    }
    if (field.options && !field.options.includes(value as string)) {
      throw new HttpError(400, `Input "${name}" must be one of: ${field.options.join(', ')}`);
    }
    if (typeof value === 'number') {
      if (field.min !== undefined && value < field.min) throw new HttpError(400, `Input "${name}" must be at least ${field.min}`);
      if (field.max !== undefined && value > field.max) throw new HttpError(400, `Input "${name}" must be at most ${field.max}`);
    }
    input[name] = value as string | number | boolean;
  }
  return input;
}
