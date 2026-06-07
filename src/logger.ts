/**
 * Structured logging (pino → stdout JSON). The brief requires that another builder or
 * an AI agent can debug a bad handover in production: *which* hotel, *which* night,
 * *why*. Every log line therefore carries a correlation id — hotelId + shiftDate +
 * requestId — via a child logger created with {@link withCorrelation}.
 *
 * JSON to stdout because the deploy platform captures it for free; shipping to an
 * aggregator (Datadog/Loki) is a production step (see DECISIONS.md), not done here.
 */
import { pino } from 'pino';
import { config } from './config.js';

const isTty = process.stdout.isTTY === true;

export const logger = pino({
  level: config.logLevel,
  // Pretty output only when attached to a terminal (dev/CLI); raw JSON otherwise.
  transport: isTty
    ? { target: 'pino-pretty', options: { translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' } }
    : undefined,
});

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
