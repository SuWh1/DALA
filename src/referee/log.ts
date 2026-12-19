const stamp = (): string => new Date().toISOString();

export const log = {
  info: (msg: string, extra?: unknown): void => {
    process.stderr.write(`${stamp()} ${msg}${extra === undefined ? '' : ' ' + JSON.stringify(extra)}\n`);
  },
  error: (msg: string, err: unknown): void => {
    const detail = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${stamp()} ERROR ${msg}: ${detail}\n`);
  },
};
