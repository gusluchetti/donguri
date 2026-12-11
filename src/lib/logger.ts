/* biome-ignore-all lint/suspicious/noConsole: this is the sanctioned logger wrapper */

const isDev = process.env.NODE_ENV === "development";
const _noop = () => {};

type LogLevel = "debug" | "info" | "warn" | "error";
const LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const logLevelFromEnv = (process.env.LOG_LEVEL?.toLowerCase() as LogLevel) || undefined;
const envLogLevel =
  logLevelFromEnv && LEVELS[logLevelFromEnv] !== undefined ? logLevelFromEnv : undefined;
const effectiveLevel: LogLevel = envLogLevel || (isDev ? "debug" : "warn");

const shouldLog = (level: LogLevel): boolean => LEVELS[level] >= LEVELS[effectiveLevel];

const formatMessage = (level: LogLevel, mod: string, ...args: unknown[]): string => {
  if (envLogLevel === undefined) {
    return args
      .map((a) => (typeof a === "string" ? a : a instanceof Error ? String(a) : JSON.stringify(a)))
      .join(" ");
  }

  const timestamp = new Date().toISOString();
  const msg = args
    .map((a) => (typeof a === "string" ? a : a instanceof Error ? String(a) : JSON.stringify(a)))
    .join(" ");
  return `${timestamp} ${level.toUpperCase().padEnd(5)} [${mod}] ${msg}`;
};

const logger = (level: LogLevel, mod: string, ...args: unknown[]) => {
  if (!shouldLog(level)) return;

  const formatted = formatMessage(level, mod, ...args);
  const method = console[level] || console.log;
  method(formatted);
};

/**
 * Application logger. Use instead of `console.*` everywhere except CLI scripts.
 *
 * - `debug` / `info`: controlled by LOG_LEVEL env var (default: debug in dev, warn in prod)
 * - `warn` / `error`: always emit when LOG_LEVEL ≤ warn/error
 *
 * Methods are bound to `console` so the browser DevTools / terminal stack
 * trace points at the *caller*, not at this wrapper.
 *
 * When LOG_LEVEL is set (CLI mode), output is structured: ISO-timestamp LEVEL [module] message
 * When LOG_LEVEL is unset (browser/app dev), output passes through unchanged.
 */
export const log = {
  debug: (mod: string, ...args: unknown[]) => logger("debug", mod, ...args),
  info: (mod: string, ...args: unknown[]) => logger("info", mod, ...args),
  warn: (mod: string, ...args: unknown[]) => logger("warn", mod, ...args),
  error: (mod: string, ...args: unknown[]) => logger("error", mod, ...args),

  step: async <T>(mod: string, name: string, fn: () => Promise<T>): Promise<T> => {
    log.info(mod, `${name} started`);
    const start = Date.now();
    try {
      const result = await fn();
      const duration = Date.now() - start;
      log.info(mod, `${name} completed`, `duration_ms=${duration}`);
      return result;
    } catch (err) {
      const duration = Date.now() - start;
      log.error(mod, `${name} failed after ${duration}ms`, err);
      throw err;
    }
  },

  timer: (mod: string, name: string): (() => void) => {
    const start = Date.now();
    return () => {
      const duration = Date.now() - start;
      log.debug(mod, `${name} took ${duration}ms`);
    };
  },

  qids: (mod: string, label: string, qids: string[]): void => {
    if (qids.length === 0) {
      log.debug(mod, `${label}: empty`);
      return;
    }
    if (effectiveLevel === "debug") {
      log.debug(mod, `${label}:`, qids.map((q) => `qid=${q}`).join(" "));
    } else {
      const first = qids.slice(0, 3);
      const last = qids.slice(-3);
      const sample = first.length + last.length >= qids.length ? qids : [...first, "...", ...last];
      log.info(
        mod,
        `${label}: count=${qids.length} sample=`,
        sample.map((q) => `qid=${q}`).join(" "),
      );
    }
  },

  scoped: (mod: string) => ({
    debug: (...args: unknown[]) => log.debug(mod, ...args),
    info: (...args: unknown[]) => log.info(mod, ...args),
    warn: (...args: unknown[]) => log.warn(mod, ...args),
    error: (...args: unknown[]) => log.error(mod, ...args),
  }),
};
