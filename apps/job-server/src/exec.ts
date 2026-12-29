import { spawn } from 'node:child_process';

export interface ExecOptions {
  signal?: AbortSignal;
  cwd?: string;
  timeoutMs?: number;
}

/**
 * Run a program without a shell. The whole process group is killed on abort or
 * timeout, so helpers started by the program do not keep running.
 */
export function exec(command: string, args: string[], options: ExecOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) return reject(new Error('Cancelled'));
    const group = process.platform !== 'win32';
    const child = spawn(command, args, { cwd: options.cwd, detached: group, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let stopped = '';
    const stop = (reason: string) => {
      stopped = reason;
      try {
        if (group && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        // already exited
      }
    };
    const abort = () => stop('Cancelled');
    options.signal?.addEventListener('abort', abort, { once: true });
    const timer = options.timeoutMs ? setTimeout(() => stop(`Timed out after ${options.timeoutMs! / 1000}s`), options.timeoutMs) : undefined;
    // Decode as one stream: a character can be split between two chunks.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => (stdout = (stdout + chunk).slice(-1_000_000)));
    child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-4000)));
    const done = () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    };
    child.on('error', (error) => {
      done();
      reject(new Error(`Could not run ${command}: ${error.message}`));
    });
    child.on('close', (code) => {
      done();
      if (stopped) reject(new Error(stopped));
      else if (code === 0) resolve(stdout);
      else reject(new Error(`${command} failed (exit ${code}): ${stderr.trim().slice(-1000)}`));
    });
  });
}
