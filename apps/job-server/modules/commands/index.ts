import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from '../../src/exec.ts';
import type { Field, Input, Model, Module, OutputFile, RunContext } from '../../src/types.ts';

interface Definition {
  id: string;
  title?: string;
  description?: string;
  inputs?: Record<string, Field>;
  command: string[];
  timeoutSeconds?: number;
  lane?: string;
}

const PLACEHOLDER = /\{(out|input\.([A-Za-z0-9_]+))\}/g;
const FIELD_TYPES = ['string', 'number', 'boolean', 'file'];

/** Check the config at startup, so mistakes do not wait for the first job. */
export function parseConfig(text: string): Definition[] {
  const config = JSON.parse(text) as { models?: Definition[] };
  if (!Array.isArray(config.models)) throw new Error('expected {"models": [...]}');
  for (const model of config.models) {
    const fail = (message: string): never => {
      throw new Error(`model "${model.id}": ${message}`);
    };
    if (typeof model.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(model.id)) fail('"id" must be lower-case letters, digits, dots, dashes or underscores');
    if (!Array.isArray(model.command) || !model.command.length || !model.command.every((part) => typeof part === 'string')) fail('"command" must be a list of strings');
    if (model.command[0]!.includes('{')) fail('the program name cannot contain a placeholder');
    if (model.lane !== undefined && (typeof model.lane !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(model.lane))) fail('"lane" must be lower-case letters, digits or dashes');
    for (const [name, field] of Object.entries(model.inputs ?? {})) {
      if (!/^[A-Za-z0-9_]+$/.test(name)) fail(`input name "${name}" may only use letters, digits and underscores`);
      if (!FIELD_TYPES.includes(field?.type)) fail(`input "${name}" needs a type: ${FIELD_TYPES.join(', ')}`);
    }
    for (const part of model.command) {
      for (const match of part.matchAll(PLACEHOLDER)) {
        if (match[2] && !Object.hasOwn(model.inputs ?? {}, match[2])) fail(`command uses undeclared input "${match[2]}"`);
      }
    }
  }
  return config.models;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/webm': '.webm',
  'audio/wav': '.wav', 'audio/mpeg': '.mp3', 'text/plain': '.txt',
};

function writeInput(ctx: RunContext, name: string, ref: string): string {
  const data = ctx.readFile(ref);
  const type = /^data:([^;,]*)/.exec(ref)?.[1];
  const extension = type === undefined ? extname(ref) : (EXTENSIONS[type] ?? '.bin');
  const path = join(ctx.workDir, `input-${name}${extension}`);
  writeFileSync(path, data);
  return path;
}

/** Turn the command template into real arguments. No shell is involved. */
function buildArguments(definition: Definition, input: Input, ctx: RunContext, outDir: string): string[] {
  const paths = new Map<string, string>();
  const args: string[] = [];
  for (const part of definition.command.slice(1)) {
    let missing = false;
    const argument = part.replace(PLACEHOLDER, (_whole, key: string, name: string | undefined, offset: number) => {
      if (key === 'out') return outDir;
      const value = input[name!];
      if (value === undefined) {
        missing = true;
        return '';
      }
      if (definition.inputs![name!]!.type === 'file') {
        if (!paths.has(name!)) paths.set(name!, writeInput(ctx, name!, String(value)));
        return paths.get(name!)!;
      }
      if (offset === 0 && typeof value === 'string' && value.startsWith('-')) {
        throw new Error(`Input "${name}" cannot start with "-"`);
      }
      return String(value);
    });
    // An argument that needs an input nobody gave is left out.
    if (!missing) args.push(argument);
  }
  return args;
}

function toModel(definition: Definition, cwd: string): Model {
  return {
    id: definition.id,
    title: definition.title ?? definition.id,
    description: definition.description,
    inputs: definition.inputs ?? {},
    lane: definition.lane ? { name: `command:${definition.lane}`, jobs: 1 } : undefined,
    async run(input, ctx) {
      const outDir = join(ctx.workDir, 'out');
      mkdirSync(outDir);
      const stdout = await exec(definition.command[0]!, buildArguments(definition, input, ctx, outDir), {
        cwd,
        signal: ctx.signal,
        timeoutMs: (definition.timeoutSeconds ?? 3600) * 1000,
      });
      // Only files the program leaves directly in {out} are published.
      const files: OutputFile[] = [];
      for (const entry of readdirSync(outDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const name = entry.name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\./, '_').slice(-100);
        files.push(ctx.saveFile(files.some((file) => file.name === name) ? `${files.length}-${name}` : name, readFileSync(join(outDir, entry.name))));
      }
      if (files.length) return { files };
      return { text: stdout.trim() };
    },
  };
}

const commands: Module = {
  id: 'commands',
  init(app) {
    const configured = app.env.OPENFAL_COMMANDS;
    const path = resolve(configured || fileURLToPath(new URL('../../openfal.commands.json', import.meta.url)));
    if (!existsSync(path)) {
      if (configured) throw new Error(`OPENFAL_COMMANDS: ${path} does not exist`);
      return;
    }
    let definitions: Definition[];
    try {
      definitions = parseConfig(readFileSync(path, 'utf8'));
    } catch (error) {
      throw new Error(`${path}: ${(error as Error).message}`);
    }
    for (const definition of definitions) app.addModel(toModel(definition, dirname(path)));
  },
};

export default commands;
