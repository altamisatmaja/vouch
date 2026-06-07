/**
 * Structured logging (pino → stdout JSON). The brief requires that another builder or
 * an AI agent can debug a bad handover in production: *which* hotel, *which* night,
 * *why*. Every log line therefore carries a correlation id — hotelId + shiftDate +
 * requestId — via a child logger created with {@link withCorrelation}.
 *
 * JSON to stdout because the deploy platform captures it for free; shipping to an
 * aggregator (Datadog/Loki) is a production step (see DECISIONS.md), not done here.
 */
import { pino, destination } from 'pino';
import { config } from './config.js';

// In CLI mode (invoked with args) logs go to stderr so the handover payload on stdout
// stays clean and pipeable; in server mode they go to stdout (captured by the platform).
const isCli = process.argv.length > 2;
const fd = isCli ? 2 : 1;
const isTty = (isCli ? process.stderr.isTTY : process.stdout.isTTY) === true;

export const logger = pino(
  {
    level: config.logLevel,
    // Pretty output only when attached to a terminal (dev/CLI); raw JSON otherwise.
    transport: isTty
      ? {
          target: 'pino-pretty',
          options: { destination: fd, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        }
      : undefined,
  },
  isTty ? undefined : destination(fd),
);

export interface Correlation {
  hotelId: string;
  shiftDate: string;
  requestId: string;
}

/** Create a child logger that stamps every line with the request's correlation id. */
export function withCorrelation(correlation: Correlation) {
  return logger.child(correlation);
}

export type Logger = ReturnType<typeof withCorrelation>;
