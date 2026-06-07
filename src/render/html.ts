/**
 * Server-rendered HTML view of a handover (TailwindCSS via Play CDN, no build step).
 *
 * One page, scannable in ≤60s: the three priority sections in order (On fire →
 * Pending → FYI). Priority and status are encoded with colour AND a text label
 * (never colour alone). Every item shows its source inline, so the page is
 * self-evidently grounded. No business logic lives here — it only renders the model.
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

const PRIORITY_META: Record<Priority, { label: string; accent: string; dot: string }> = {
  'on-fire': { label: 'On fire', accent: 'border-red-500', dot: 'bg-red-600' },
  pending: { label: 'Pending', accent: 'border-amber-500', dot: 'bg-amber-500' },
  fyi: { label: 'FYI', accent: 'border-slate-400', dot: 'bg-slate-400' },
};

const STATUS_META: Record<Bucket, { label: string; classes: string }> = {
  'new-tonight': { label: 'New tonight', classes: 'bg-blue-100 text-blue-800' },
  'still-open': { label: 'Still open', classes: 'bg-orange-100 text-orange-800' },
  'newly-resolved': { label: 'Resolved overnight', classes: 'bg-green-100 text-green-800' },
  'prior-resolved': { label: 'Resolved', classes: 'bg-slate-100 text-slate-700' },
  future: { label: 'Upcoming', classes: 'bg-slate-100 text-slate-700' },
};

const FLAG_META: Record<FlagType, { label: string; classes: string }> = {
  conflict: { label: 'CONFLICT', classes: 'bg-red-50 border-red-300 text-red-800' },
  incomplete: { label: 'INCOMPLETE', classes: 'bg-amber-50 border-amber-300 text-amber-800' },
  suspicious: { label: 'SUSPICIOUS', classes: 'bg-purple-50 border-purple-300 text-purple-800' },
  'parse-failure': {
    label: 'PARSE FAILURE',
    classes: 'bg-slate-50 border-slate-300 text-slate-700',
  },
};

function chip(label: string, classes: string): string {
  return `<span class="inline-block rounded px-2 py-0.5 text-xs font-semibold ${classes}">${esc(label)}</span>`;
}

function renderFlag(flag: HandoverFlag): string {
  const meta = FLAG_META[flag.type];
  return `<div class="mt-2 rounded border ${meta.classes} px-3 py-2 text-sm">
      <span class="font-bold">⚠ ${esc(meta.label)}</span> — ${esc(flag.detail)}
      <span class="text-xs opacity-70">(${esc(flag.sourceRefs.join(', '))})</span>
    </div>`;
}

function renderTimeline(item: HandoverItem): string {
  const rows = item.timeline
    .map((t) => {
      const when = t.timestamp ? esc(t.timestamp) : `${esc(t.shiftDate)} (night)`;
      const translated = t.translated
        ? `<div class="text-xs text-slate-500">Original (${esc(t.language ?? 'source')}): “${esc(t.sourceQuote)}”</div>`
        : `<div class="text-xs text-slate-500">Source: “${esc(t.sourceQuote)}”</div>`;
      return `<li class="border-l-2 border-slate-200 pl-3 py-1">
          <div class="text-xs font-mono text-slate-500">${when} · ${esc(t.sourceRef)}</div>
          <div class="text-sm">${esc(t.text)}</div>
          ${translated}
        </li>`;
    })
    .join('');
  return `<details class="mt-2">
      <summary class="cursor-pointer text-sm text-slate-600 hover:text-slate-900">
        Show source timeline (${item.timeline.length})
      </summary>
      <ul class="mt-2 space-y-1">${rows}</ul>
    </details>`;
}

function renderItem(item: HandoverItem): string {
  const status = STATUS_META[item.status];
  const flags = item.flags.map(renderFlag).join('');
  return `<article class="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="text-base font-semibold text-slate-900">${esc(item.title)}</h3>
        ${chip(status.label, status.classes)}
        ${item.threadStatus === 'open' ? '' : chip('closed', 'bg-green-100 text-green-800')}
      </div>
      <p class="mt-1 text-sm text-slate-700">${esc(item.summary)}</p>
      ${flags}
      <div class="mt-2 text-xs text-slate-500">
        Last update: ${esc(item.lastUpdateShift)} (night) · Sources: ${esc(item.sources.join(', '))}
      </div>
      ${renderTimeline(item)}
    </article>`;
}

function renderSection(priority: Priority, items: HandoverItem[]): string {
  const meta = PRIORITY_META[priority];
  const body = items.length
    ? `<div class="space-y-3">${items.map(renderItem).join('')}</div>`
    : `<p class="text-sm text-slate-400">Nothing in this bucket.</p>`;
  return `<section class="mt-6 border-l-4 ${meta.accent} pl-4">
      <h2 class="flex items-center gap-2 text-lg font-bold text-slate-900">
        <span class="inline-block h-3 w-3 rounded-full ${meta.dot}"></span>
        ${esc(meta.label)}
        <span class="text-sm font-normal text-slate-500">(${items.length})</span>
      </h2>
      <div class="mt-3">${body}</div>
    </section>`;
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
<body class="bg-slate-50 text-slate-900">
  <main class="mx-auto max-w-3xl px-4 py-8">
    <header class="border-b border-slate-200 pb-4">
      <h1 class="text-2xl font-bold">Night-shift handover</h1>
      <p class="text-slate-600">${esc(hotel.name)} · for the morning of <strong>${esc(handover.morningOf)}</strong>
        (night of ${esc(handover.shiftDate)})</p>
      <p class="mt-2 flex flex-wrap gap-2 text-sm">
        ${chip(`${summary.onFire} on fire`, 'bg-red-100 text-red-800')}
        ${chip(`${summary.pending} pending`, 'bg-amber-100 text-amber-800')}
        ${chip(`${summary.fyi} FYI`, 'bg-slate-200 text-slate-700')}
        ${chip(`${summary.stillOpen} still open`, 'bg-orange-100 text-orange-800')}
        ${chip(`${summary.newlyResolved} resolved overnight`, 'bg-green-100 text-green-800')}
        ${chip(`${summary.newTonight} new tonight`, 'bg-blue-100 text-blue-800')}
      </p>
      <p class="mt-1 text-xs text-slate-400">Generated ${esc(handover.generatedAt)} · request ${esc(handover.requestId)}</p>
    </header>
    ${renderSection('on-fire', handover.sections.onFire)}
    ${renderSection('pending', handover.sections.pending)}
    ${renderSection('fyi', handover.sections.fyi)}
    <footer class="mt-10 border-t border-slate-200 pt-4 text-xs text-slate-400">
      Every line is grounded in a source event or quoted log text. Conflicts and
      incomplete entries are flagged for a human, never silently resolved.
    </footer>
  </main>
</body>
</html>`;
}
