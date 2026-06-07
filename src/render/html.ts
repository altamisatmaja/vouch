/**
 * Server-rendered HTML view of a handover (TailwindCSS via Play CDN, no build step).
 *
 * Designed to be triaged by a tired manager at 7am and to hold up across many hotels:
 * an "operations report" look (paper sheet, strong left accent bars, uppercase tracked
 * labels, monospace source refs) rather than decorative pastel chips. COLOUR IS A
 * SIGNAL, not decoration — red is reserved for on-fire/danger, amber for
 * pending/needs-info, muted green for resolved, everything else neutral ink-on-paper.
 * Colour is always paired with a text label (accessibility), every item shows its
 * source inline (grounding), and the page is print-friendly. Utility classes only; no
 * business logic lives here.
 */
import type { Handover, HandoverItem, HandoverFlag } from './json.js';
import type { Bucket, Priority, FlagType } from '../reconcile/thread.js';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Per-priority styling. `bar` is the left accent; `ink` the label colour. */
const PRIORITY_META: Record<Priority, { label: string; bar: string; ink: string }> = {
  'on-fire': { label: 'On fire', bar: 'bg-red-700', ink: 'text-red-700' },
  pending: { label: 'Pending', bar: 'bg-amber-600', ink: 'text-amber-700' },
  fyi: { label: 'For info', bar: 'bg-stone-300', ink: 'text-stone-500' },
};

/** Cross-night status shown as an outline tag (no filled pastel). */
const STATUS_META: Record<Bucket, { label: string; classes: string }> = {
  'new-tonight': { label: 'New tonight', classes: 'border-stone-500 text-stone-700' },
  'still-open': { label: 'Still open', classes: 'border-amber-600 text-amber-700' },
  'newly-resolved': { label: 'Resolved overnight', classes: 'border-emerald-700 text-emerald-700' },
  'prior-resolved': { label: 'Resolved', classes: 'border-stone-300 text-stone-500' },
  future: { label: 'Upcoming', classes: 'border-stone-300 text-stone-500' },
};

/** Flag styling: thin left rule + bold label, minimal fill. */
const FLAG_META: Record<FlagType, { label: string; bar: string; ink: string }> = {
  conflict: { label: 'Conflict', bar: 'border-red-700', ink: 'text-red-800' },
  incomplete: { label: 'Incomplete', bar: 'border-amber-600', ink: 'text-amber-800' },
  suspicious: { label: 'Suspicious', bar: 'border-red-700', ink: 'text-red-800' },
  'parse-failure': { label: 'Unparsed', bar: 'border-stone-400', ink: 'text-stone-600' },
};

/** A small uppercase outline tag (status). */
function tag(label: string, classes: string): string {
  return `<span class="inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${classes}">${esc(label)}</span>`;
}

/** A scoreboard cell for the header triage counts. */
function scoreCell(n: number, label: string, ink: string): string {
  return `<div class="flex flex-col">
      <span class="text-2xl font-bold tabular-nums ${ink}">${n}</span>
      <span class="text-[11px] font-medium uppercase tracking-wide text-stone-500">${esc(label)}</span>
    </div>`;
}

function renderFlag(flag: HandoverFlag): string {
  const meta = FLAG_META[flag.type];
  return `<div class="mt-2 border-l-2 ${meta.bar} bg-stone-50 py-1.5 pl-3 pr-2 text-sm text-stone-700">
      <span class="font-bold uppercase tracking-wide ${meta.ink}">${esc(meta.label)}</span>
      <span class="mx-1 text-stone-400">·</span>${esc(flag.detail)}
      <span class="ml-1 font-mono text-xs text-stone-400">${esc(flag.sourceRefs.join(', '))}</span>
    </div>`;
}

function renderTimeline(item: HandoverItem): string {
  const rows = item.timeline
    .map((t) => {
      const when = t.timestamp ? esc(t.timestamp) : `${esc(t.shiftDate)} · night`;
      const original = t.translated
        ? `<div class="mt-0.5 text-xs text-stone-500">orig (${esc(t.language ?? 'source')}): “${esc(t.sourceQuote)}”</div>`
        : `<div class="mt-0.5 text-xs text-stone-500">src: “${esc(t.sourceQuote)}”</div>`;
      return `<li class="border-l border-stone-200 py-1.5 pl-3">
          <div class="font-mono text-[11px] uppercase tracking-wide text-stone-400">${when} · ${esc(t.sourceRef)}</div>
          <div class="text-sm text-stone-800">${esc(t.text)}</div>
          ${original}
        </li>`;
    })
    .join('');
  return `<details class="mt-3">
      <summary class="cursor-pointer text-xs font-medium uppercase tracking-wide text-stone-500 hover:text-stone-800">
        Source trail (${item.timeline.length})
      </summary>
      <ul class="mt-2 space-y-1">${rows}</ul>
    </details>`;
}

function renderItem(item: HandoverItem, bar: string): string {
  const status = STATUS_META[item.status];
  const flags = item.flags.map(renderFlag).join('');
  return `<article class="border border-stone-200 border-l-4 ${bar} bg-white px-4 py-3 print:break-inside-avoid">
      <div class="flex items-start justify-between gap-3">
        <h3 class="font-semibold text-stone-900">${esc(item.title)}</h3>
        <div class="flex shrink-0 flex-wrap justify-end gap-1">
          ${tag(status.label, status.classes)}
          ${item.threadStatus === 'resolved' ? tag('Closed', 'border-emerald-700 text-emerald-700') : ''}
        </div>
      </div>
      <p class="mt-1 text-sm text-stone-700">${esc(item.summary)}</p>
      ${flags}
      <div class="mt-2 font-mono text-[11px] text-stone-400">
        updated ${esc(item.lastUpdateShift)} · sources: ${esc(item.sources.join(', '))}
      </div>
      ${renderTimeline(item)}
    </article>`;
}

function renderSection(priority: Priority, items: HandoverItem[]): string {
  const meta = PRIORITY_META[priority];
  const body = items.length
    ? `<div class="space-y-2">${items.map((i) => renderItem(i, meta.bar)).join('')}</div>`
    : `<p class="py-2 text-sm text-stone-400">Nothing here.</p>`;
  return `<section class="mt-8 print:break-inside-avoid">
      <h2 class="flex items-baseline gap-2 border-b-2 border-stone-900 pb-1">
        <span class="inline-block h-3 w-3 ${meta.bar}"></span>
        <span class="text-sm font-bold uppercase tracking-widest ${meta.ink}">${esc(meta.label)}</span>
        <span class="font-mono text-xs text-stone-400">${items.length}</span>
      </h2>
      <div class="mt-3">${body}</div>
    </section>`;
}

/** The one-glance verdict line a manager reads first. */
function verdictBanner(handover: Handover): string {
  const { onFire, pending } = handover.summary;
  if (onFire > 0) {
    return `<div class="border-l-4 border-red-700 bg-red-700/10 px-4 py-3 text-red-900">
        <span class="font-bold uppercase tracking-wide">Action needed before service</span>
        — ${onFire} on fire${pending ? `, ${pending} pending` : ''}. Start at the top.
      </div>`;
  }
  if (pending > 0) {
    return `<div class="border-l-4 border-amber-600 bg-amber-600/10 px-4 py-3 text-amber-900">
        <span class="font-bold uppercase tracking-wide">No fires</span>
        — ${pending} pending item${pending === 1 ? '' : 's'} to review.
      </div>`;
  }
  return `<div class="border-l-4 border-emerald-700 bg-emerald-700/10 px-4 py-3 text-emerald-900">
      <span class="font-bold uppercase tracking-wide">All clear</span>
      — nothing needs action this morning.
    </div>`;
}

/** Render a complete handover as a standalone HTML page. */
export function renderHtml(handover: Handover): string {
  const { hotel, summary } = handover;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Handover — ${esc(hotel.name)} — ${esc(handover.morningOf)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-stone-100 text-stone-900 antialiased">
  <main class="mx-auto max-w-3xl px-4 py-8 print:py-0">
    <div class="border border-stone-300 bg-white p-6 shadow-sm print:border-0 print:shadow-none sm:p-8">
      <header>
        <div class="flex items-baseline justify-between gap-3 border-b border-stone-200 pb-3">
          <div>
            <div class="text-xs font-semibold uppercase tracking-widest text-stone-500">Night-shift handover</div>
            <h1 class="text-xl font-bold text-stone-900">${esc(hotel.name)}</h1>
          </div>
          <div class="text-right text-sm text-stone-600">
            <div>morning of <strong class="text-stone-900">${esc(handover.morningOf)}</strong></div>
            <div class="font-mono text-xs text-stone-400">night of ${esc(handover.shiftDate)}</div>
          </div>
        </div>

        <div class="mt-4">${verdictBanner(handover)}</div>

        <div class="mt-4 grid grid-cols-3 gap-4 border-y border-stone-200 py-3 sm:grid-cols-6">
          ${scoreCell(summary.onFire, 'On fire', 'text-red-700')}
          ${scoreCell(summary.pending, 'Pending', 'text-amber-700')}
          ${scoreCell(summary.fyi, 'For info', 'text-stone-500')}
          ${scoreCell(summary.stillOpen, 'Still open', 'text-stone-700')}
          ${scoreCell(summary.newlyResolved, 'Resolved', 'text-emerald-700')}
          ${scoreCell(summary.newTonight, 'New tonight', 'text-stone-700')}
        </div>
      </header>

      ${renderSection('on-fire', handover.sections.onFire)}
      ${renderSection('pending', handover.sections.pending)}
      ${renderSection('fyi', handover.sections.fyi)}

      <footer class="mt-10 border-t border-stone-200 pt-3 font-mono text-[11px] text-stone-400">
        Every line traces to a source event or quoted log text; conflicts and incomplete
        entries are flagged for a person, never auto-resolved.
        <br />generated ${esc(handover.generatedAt)} · request ${esc(handover.requestId)} · hotel ${esc(hotel.id)}
      </footer>
    </div>
  </main>
</body>
</html>`;
}
