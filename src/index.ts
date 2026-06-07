/**
 * Single entrypoint, two modes (shared pipeline):
 *   - No args  → HTTP server (deployed mode; serves POST /handover + GET /handover/sample).
 *   - Args     → one-shot CLI that processes input, prints the handover, and exits:
 *       vouch sample [--html]                       run on the bundled sample data
 *       vouch <events.json> [<night-logs.md>] [--html]
 *
 * The ./vouch wrapper passes its arguments straight through to this CLI.
 */
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { logger, withCorrelation } from './logger.js';
import { buildApp } from './server.js';
import { createModelClient } from './ingest/modelClient.js';
import { loadSampleInput } from './ingest/loadSample.js';
import { runPipeline, type PipelineInput } from './pipeline.js';
import { renderHtml } from './render/html.js';

async function runCli(args: string[]): Promise<void> {
  const html = args.includes('--html');
  const positional = args.filter((a) => !a.startsWith('--'));

  let input: PipelineInput;
  if (positional.length === 0 || positional[0] === 'sample') {
    input = loadSampleInput();
  } else {
    const dataset = JSON.parse(readFileSync(positional[0]!, 'utf8')) as {
      hotel?: PipelineInput['hotel'];
      events?: unknown;
    };
    const events = Array.isArray(dataset) ? dataset : dataset.events;
    const nightLogs = positional[1] ? readFileSync(positional[1], 'utf8') : undefined;
    input = { hotel: dataset.hotel, events, nightLogs };
  }

  const requestId = randomUUID();
  const log = withCorrelation({
    hotelId: input.hotel?.id ?? 'unknown',
    shiftDate: input.shiftDate ?? 'auto',
    requestId,
  });
  const handover = await runPipeline(input, { client: createModelClient(), log, requestId });

  // Handover goes to stdout (logs went to stderr) so output is clean and pipeable.
  process.stdout.write(html ? renderHtml(handover) : JSON.stringify(handover, null, 2));
  process.stdout.write('\n');
}

function runServer(): void {
  const app = buildApp(createModelClient());
  app.listen(config.port, () => {
    logger.info({ port: config.port }, 'vouch handover server listening');
  });
}

const args = process.argv.slice(2);
if (args.length > 0) {
  runCli(args).catch((err) => {
    logger.error({ err }, 'CLI run failed');
    process.exitCode = 1;
  });
} else {
  runServer();
}
