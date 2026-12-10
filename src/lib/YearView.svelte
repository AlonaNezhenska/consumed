<script lang="ts">
  import { TYPE_ICONS, TYPE_LABELS, type Item } from './model';
  import {
    countLabel, countsByMonth, countsByType, dayMap, inYear, monthGrid, monthName, monthRecap, recapMonths,
    topCreators, topTags, yearsWithData,
  } from './insights';
  import { today } from './model';
  import { showToast } from './toasts.svelte';

  interface Props {
    items: Item[];
    onopen: (item: Item) => void;
  }
  let { items, onopen }: Props = $props();

  const thisYear = Number(today().slice(0, 4));
  let year = $state(thisYear);
  let selected = $state<string | null>(null);

  const years = $derived(yearsWithData(items, thisYear));
  const days = $derived(dayMap(items, year));
  const list = $derived(inYear(items, year));
  const byType = $derived(countsByType(list));
  const byMonth = $derived(countsByMonth(list));
  const maxType = $derived(Math.max(1, ...byType.map((c) => c.count)));
  const maxMonth = $derived(Math.max(1, ...byMonth));
  const tags = $derived(topTags(list));
  const creators = $derived(topCreators(list));
  // Only months that have happened (for this year), newest at the bottom like a calendar.
  const months = $derived(
    Array.from({ length: year === thisYear ? Number(today().slice(5, 7)) : 12 }, (_, i) => i + 1),
  );

  const recapKeys = $derived(recapMonths(items));
  let recapKey = $state<string | null>(null);
  const activeKey = $derived(recapKey && recapKeys.includes(recapKey) ? recapKey : recapKeys[0]);
  const recap = $derived(activeKey ? monthRecap(items, activeKey) : null);

  const dayLabel = (d: string) =>
    new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))),
    );
  const short = (m: number) => monthName(`${year}-${String(m).padStart(2, '0')}`, 'short');

  function describeDay(d: string, list: Item[]) {
    return `${dayLabel(d)}: ${list.map((i) => `${i.title} (${TYPE_LABELS[i.type]})`).join(', ')}`;
  }

  // Saves the recap card as a PNG, drawn on a canvas (no outside services).
  async function saveRecap() {
    if (!recap) return;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim() || '#000';
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const g = canvas.getContext('2d');
    if (!g) return;
    g.fillStyle = v('--surface');
    g.fillRect(0, 0, 1080, 1350);
    g.fillStyle = v('--accent');
    g.fillRect(0, 0, 1080, 16);
    const serif = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
    g.fillStyle = v('--text-muted');
    g.font = `600 40px system-ui, sans-serif`;
    g.fillText(recap.key.slice(0, 4), 90, 170);
    g.fillStyle = v('--text');
    g.font = `700 120px ${serif}`;
    g.fillText(recap.month, 90, 290);
    let y = 420;
    g.font = `500 56px system-ui, sans-serif`;
    for (const c of recap.counts) {
      g.fillStyle = v(`--type-${c.type}`);
      g.fillRect(90, y - 44, 14, 56);
      g.fillStyle = v('--text');
      g.fillText(`${TYPE_ICONS[c.type]}  ${countLabel(c.type, c.count)}`, 130, y);
      y += 90;
    }
    if (recap.topTag) {
      g.fillStyle = v('--text-muted');
      g.font = `italic 48px ${serif}`;
      g.fillText(`mostly ${recap.topTag}`, 90, y + 20);
      y += 110;
    }
    g.fillStyle = v('--text-muted');
    g.font = `400 40px system-ui, sans-serif`;
    for (const t of recap.titles.slice(0, Math.max(0, Math.floor((1210 - y) / 58)))) {
      const line = t.length > 40 ? t.slice(0, 39) + '…' : t;
      g.fillText(line, 90, y);
      y += 58;
    }
    g.font = `600 34px system-ui, sans-serif`;
    g.fillText('consumed', 90, 1280);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `consumed-${recap.key}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Saved the recap image');
  }
</script>

<div class="years" role="group" aria-label="Year">
  {#each years as y (y)}
    <button type="button" class="chip" aria-pressed={y === year} onclick={() => { year = y; selected = null; }}>{y}</button>
  {/each}
</div>

<p class="total">
  {#if list.length === 0}
    Nothing finished in {year} yet.
  {:else}
    <strong>{list.length}</strong> finished in {year}{#if byType.length}: {byType.map((c) => countLabel(c.type, c.count)).join(', ')}{/if}.
  {/if}
</p>

<section aria-labelledby="cal-title">
  <h2 id="cal-title" class="visually-hidden">Calendar</h2>
  <div class="legend" aria-hidden="true">
    {#each byType as c (c.type)}
      <span><i style:--c={`var(--type-${c.type})`}></i>{TYPE_ICONS[c.type]} {TYPE_LABELS[c.type]}</span>
    {/each}
  </div>
  <div class="months">
    {#each [...months].reverse() as m (m)}
      <div class="month">
        <h3>{monthName(`${year}-${String(m).padStart(2, '0')}`)}</h3>
        <div class="grid" role="grid" aria-label={monthName(`${year}-${String(m).padStart(2, '0')}`)}>
          {#each monthGrid(year, m) as week, w (w)}
            <div class="week" role="row">
              {#each week as d, i (i)}
                {@const hits = d ? days.get(d) : undefined}
                <div role="gridcell" class="cell">
                  {#if d && hits}
                    <button
                      type="button"
                      class="day hit"
                      class:multi={hits.length > 1}
                      style:--c={`var(--type-${hits[0]!.type})`}
                      aria-pressed={selected === d}
                      onclick={() => (selected = selected === d ? null : d)}
                    >
                      <!-- Visible count first, so the spoken name starts with what's on screen (voice control). -->
                      {#if hits.length > 1}×{hits.length}<span class="visually-hidden"> items. </span>{:else}<span aria-hidden="true">{TYPE_ICONS[hits[0]!.type]}</span>{/if}
                      <span class="visually-hidden">{describeDay(d, hits)}</span>
                    </button>
                  {:else if d}
                    <span class="day" aria-hidden="true">{Number(d.slice(8))}</span>
                  {/if}
                </div>
              {/each}
            </div>
          {/each}
        </div>
        {#if selected?.startsWith(`${year}-${String(m).padStart(2, '0')}`) && days.get(selected)}
          <div class="picked" role="region" aria-live="polite" aria-label={`Finished on ${dayLabel(selected)}`}>
            <p class="picked-day">{dayLabel(selected)}</p>
            <ul>
              {#each days.get(selected) ?? [] as it (it.id)}
                <li><button type="button" class="link" onclick={() => onopen(it)}>{TYPE_ICONS[it.type]} {it.title}</button></li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    {/each}
  </div>
</section>

{#if list.length > 0}
  <section aria-labelledby="stats-title">
    <h2 id="stats-title">{year} in numbers</h2>

    <h3>By type</h3>
    <div class="bars" aria-hidden="true">
      {#each byType as c (c.type)}
        <div class="bar-row">
          <span class="bar-label">{TYPE_ICONS[c.type]} {TYPE_LABELS[c.type]}</span>
          <span class="bar" style:--w={`${(c.count / maxType) * 100}%`} style:--c={`var(--type-${c.type})`}></span>
          <span class="bar-n">{c.count}</span>
        </div>
      {/each}
    </div>
    <details>
      <summary>Show as a table</summary>
      <table>
        <thead><tr><th scope="col">Type</th><th scope="col">Finished</th></tr></thead>
        <tbody>{#each byType as c (c.type)}<tr><th scope="row">{TYPE_LABELS[c.type]}</th><td>{c.count}</td></tr>{/each}</tbody>
      </table>
    </details>

    <h3>By month</h3>
    <div class="cols" aria-hidden="true">
      {#each byMonth as n, i (i)}
        <div class="col">
          <span class="col-n">{n || ''}</span>
          <span class="col-bar" style:--h={`${(n / maxMonth) * 100}%`}></span>
          <span class="col-label">{short(i + 1).slice(0, 3)}</span>
        </div>
      {/each}
    </div>
    <details>
      <summary>Show as a table</summary>
      <table>
        <thead><tr><th scope="col">Month</th><th scope="col">Finished</th></tr></thead>
        <tbody>{#each byMonth as n, i (i)}<tr><th scope="row">{monthName(`${year}-${String(i + 1).padStart(2, '0')}`)}</th><td>{n}</td></tr>{/each}</tbody>
      </table>
    </details>

    {#if tags.length}
      <h3>Top tags</h3>
      <ol class="ranked">{#each tags as t (t.name)}<li>{t.name} <span class="muted">{t.count}</span></li>{/each}</ol>
    {/if}
    {#if creators.length}
      <h3>Favourite creators</h3>
      <ol class="ranked">{#each creators as c (c.name)}<li>{c.name} <span class="muted">{c.count}</span></li>{/each}</ol>
    {/if}
  </section>
{/if}

{#if recap}
  <section aria-labelledby="recap-title">
    <h2 id="recap-title">Monthly recap</h2>
    <label class="visually-hidden" for="recap-month">Month</label>
    <select id="recap-month" value={activeKey} onchange={(e) => (recapKey = e.currentTarget.value)}>
      {#each recapKeys as k (k)}
        <option value={k}>{monthName(k)} {k.slice(0, 4)}</option>
      {/each}
    </select>
    <article class="recap">
      <p class="recap-year">{recap.key.slice(0, 4)}</p>
      <p class="recap-sentence">{recap.sentence}</p>
      <ul class="recap-titles">{#each recap.titles.slice(0, 6) as t, i (i)}<li>{t}</li>{/each}</ul>
      {#if recap.titles.length > 6}<p class="muted">and {recap.titles.length - 6} more</p>{/if}
    </article>
    <button type="button" class="secondary" onclick={saveRecap}>Save as image</button>
  </section>
{/if}

<style>
  section {
    margin-bottom: var(--space-6);
  }

  h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
  }

  h3 {
    margin: var(--space-4) 0 var(--space-2);
    font-family: var(--font-body);
    font-size: var(--text-md);
  }

  button {
    cursor: pointer;
  }

  .years {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .chip {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-weight: 600;
  }

  .chip[aria-pressed='true'] {
    border: 2px solid var(--accent);
    background: var(--surface);
  }

  .total {
    margin: var(--space-3) 0 var(--space-4);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin-bottom: var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .legend i {
    display: inline-block;
    width: 0.75rem;
    height: 0.75rem;
    margin-right: var(--space-1);
    border-radius: 2px;
    background: var(--c);
  }

  .months {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr));
    gap: var(--space-5);
  }

  .month h3 {
    margin-top: 0;
    font-family: var(--font-display);
  }

  .week {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
    margin-bottom: 2px;
  }

  .day {
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 1;
    min-height: var(--target);
    border-radius: var(--radius-sm);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .hit {
    padding: 0;
    border: 0;
    border-bottom: 4px solid var(--c);
    background: color-mix(in srgb, var(--c) 22%, var(--surface));
    color: var(--text);
    font-size: 1.1rem;
    font-weight: 700;
  }

  .hit[aria-pressed='true'] {
    outline: 3px solid var(--text);
    outline-offset: -3px;
  }

  .picked {
    margin-top: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }

  .picked-day {
    margin: 0;
    font-weight: 700;
  }

  .picked ul,
  .recap-titles {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .link {
    min-height: var(--target);
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .bar-row {
    display: grid;
    grid-template-columns: minmax(6rem, auto) 1fr 2rem;
    align-items: center;
    gap: var(--space-2);
    margin-bottom: var(--space-1);
    font-size: var(--text-sm);
  }

  .bar {
    height: 1rem;
    width: var(--w);
    min-width: 2px;
    border-radius: 2px;
    background: var(--c);
  }

  .bar-n,
  .col-n {
    font-weight: 700;
    font-size: var(--text-sm);
  }

  .cols {
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    gap: 2px;
    height: 8rem;
  }

  .col {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    min-width: 0;
  }

  .col-bar {
    width: 70%;
    height: var(--h);
    border-radius: 2px 2px 0 0;
    background: var(--accent);
  }

  .col-label {
    color: var(--text-muted);
    font-size: 0.7rem;
  }

  details {
    margin-top: var(--space-2);
    font-size: var(--text-sm);
  }

  summary {
    display: flex;
    align-items: center;
    min-height: var(--target);
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }

  table {
    border-collapse: collapse;
  }

  th,
  td {
    padding: var(--space-1) var(--space-4) var(--space-1) 0;
    border-bottom: 1px solid var(--border);
    text-align: left;
  }

  .ranked {
    margin: 0;
    padding-left: var(--space-5);
  }

  .muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  select {
    min-height: var(--target);
    margin-bottom: var(--space-3);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--surface);
  }

  .recap {
    margin-bottom: var(--space-3);
    padding: var(--space-5);
    border-top: 6px solid var(--accent);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow);
  }

  .recap-year {
    margin: 0;
    color: var(--text-muted);
    font-weight: 600;
  }

  .recap-sentence {
    margin: var(--space-2) 0 var(--space-3);
    font-family: var(--font-display);
    font-size: var(--text-xl);
    line-height: 1.25;
  }

  .recap-titles li {
    color: var(--text-muted);
  }

  .secondary {
    min-height: var(--target);
    padding: 0 var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--accent);
    font-weight: 700;
  }
</style>
