<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  let { children }: { children: Snippet } = $props();

  const layers = ['Query', 'Replicated log', 'B+ tree', 'Pages on disk'];
  // When each line is on screen, as a share of the whole flight.
  const story = [
    { from: 0.07, to: 0.24, text: 'A guest books a room.' },
    { from: 0.3, to: 0.4, text: 'Three servers write it down.' },
    { from: 0.41, to: 0.51, text: 'Two are enough to commit.' },
    { from: 0.57, to: 0.73, text: 'The tree finds the right page.' },
    { from: 0.785, to: 0.855, text: 'Then the power goes out.' },
    { from: 0.89, to: 1.01, text: 'Is the booking still there?' },
  ];

  let track: HTMLElement;
  let stage: HTMLElement;
  let canvas: HTMLCanvasElement;
  let mode = $state<'flight' | 'still' | 'plain'>('flight');
  let active = $state(-1);
  let committed = $state(false);
  let paused = $state(false);
  let p = $state(0);
  let flash = $state(0);
  let tops = $state([14, 38, 62, 86]);
  let tight = $state(false);
  let scene: { turn(by: number): void; pause(p: boolean): void; destroy(): void } | undefined;

  const intro = $derived(Math.max(0, 1 - p / 0.055));
  const line = $derived(story.find((s) => p >= s.from && p < s.to));

  onMount(() => {
    let gone = false;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) mode = 'still';
    import('../lib/hero').then(async ({ mountHero }) => {
      await document.fonts.ready;
      if (gone) return;
      scene = mountHero(canvas, stage, {
        still,
        progress: () => { const r = track.getBoundingClientRect(); return Math.min(1, Math.max(0, (stage.getBoundingClientRect().top - r.top) / Math.max(1, r.height - stage.offsetHeight))); },
        onStep: (a, c) => { active = a; committed = c; },
        copyEnd: () => { const c = stage.querySelector<HTMLElement>('.copy')!; return c.offsetTop + c.offsetHeight; },
        onLayout: (t, small) => { tops = t; tight = small; },
        onFrame: (x, f) => { p = x; flash = f; },
      });
    }).catch(() => { mode = 'plain'; });
    return () => { gone = true; scene?.destroy(); };
  });
  function keys(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    scene?.turn(e.key === 'ArrowLeft' ? -0.25 : 0.25);
  }
</script>

<section class="track {mode}" id="top" bind:this={track}>
  <div class="stage" bind:this={stage}>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <canvas bind:this={canvas} tabindex="0" role="img" onkeydown={keys} class:grab={p < 0.05} style="opacity:{tight ? 1 - intro * 0.85 : 1}"
      aria-label="A database cut into layers. As you scroll, you follow one booking inside: three servers copy it, a B+ tree finds its page, then the power fails and only the log stays lit. Left and right arrows rotate the first view."></canvas>
    <div class="shade" style="opacity:{Math.min(1, (1 - intro) * 1.2)}"></div>
    <div class="flash" style="opacity:{flash};--glow:var({p < 0.4 ? '--flight' : '--commit'})"></div>

    <div class="wrap pitch" style="opacity:{intro};transform:translateY({(1 - intro) * -40}px)" inert={intro < 0.2}>
      {@render children()}
    </div>
    <ol class="layers wrap" aria-hidden="true" style="opacity:{tight ? 0 : intro}">
      {#each layers as l, i}<li class:active={active === i} class:committed={active === i && committed} style="top:{tops[i]}%">{l}</li>{/each}
    </ol>

    {#each story as s}<p class="line" class:on={line === s} aria-hidden="true">{s.text}</p>{/each}

    {#if mode === 'flight'}
      <div class="wrap tools">
        <span class="hint" style="opacity:{intro}">Scroll to go inside</span>
        <a class="button" href="#cluster" style="opacity:{1 - intro}" inert={intro > 0.5}>Skip to the lab</a>
        <button class="button" onclick={() => { paused = !paused; scene?.pause(paused); }}>{paused ? 'Play' : 'Pause'}</button>
      </div>
    {/if}
  </div>
</section>

<style>
  .track { height: 620vh; }
  .stage { position: sticky; top: var(--head); height: calc(100vh - var(--head)); height: calc(100svh - var(--head)); overflow: hidden; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; }
  canvas.grab { cursor: grab; }
  canvas.grab:active { cursor: grabbing; }
  canvas:focus-visible { outline-offset: -4px; }
  .shade { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(to top, color-mix(in srgb, var(--ground) 88%, transparent), transparent 38%); }
  .flash { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(circle at 50% 50%, #fff, var(--glow) 32%, color-mix(in srgb, var(--glow) 55%, var(--ground)) 100%); }
  .pitch { position: absolute; inset: 0; display: flex; align-items: center; pointer-events: none; }
  .pitch :global(.copy) { max-width: min(35rem, 43vw); }
  .pitch :global(a) { pointer-events: auto; }
  .layers { position: absolute; inset: 0; pointer-events: none; }
  li { position: absolute; right: var(--pad); transform: translateY(-50%); color: var(--muted); transition: color .25s; }
  li.active { color: var(--flight); }
  li.active.committed { color: var(--commit); }
  .line {
    position: absolute; inset: auto 0 clamp(5.5rem, 15vh, 9rem); margin: 0; padding-inline: 1.25rem; text-align: center; pointer-events: none;
    font-size: clamp(1.75rem, 4vw, 3.25rem); font-weight: 640; font-stretch: 116%; line-height: 1.1; letter-spacing: -.02em; text-wrap: balance;
    text-shadow: 0 2px 24px var(--ground); opacity: 0; transform: translateY(18px); transition: opacity .35s, transform .5s cubic-bezier(.2, .8, .2, 1);
  }
  .line.on { opacity: 1; transform: none; }
  .tools { position: absolute; inset: auto 0 1.25rem; display: flex; align-items: center; justify-content: flex-end; gap: .75rem; pointer-events: none; }
  .tools > :not(.hint) { pointer-events: auto; background: color-mix(in srgb, var(--ground) 70%, transparent); }
  .tools .button { white-space: nowrap; }
  .hint { margin-right: auto; color: var(--muted); }

  .still.track, .plain.track { height: auto; }
  .still .stage, .plain .stage { position: relative; top: 0; }
  .plain canvas { display: none; }
  .plain li { width: min(40%, 26rem); padding: 1.25rem; border: 1px solid var(--line); border-radius: 8px; background: var(--raised); color: var(--text); }

  @media (max-width: 40rem) {
    .hint { display: none; }
    .pitch :global(.lede) { margin-top: 1rem; font-size: 1.0625rem; line-height: 1.5; }
    .pitch :global(.actions) { margin-top: 1.25rem; }
  }
  @media (max-width: 60rem) {
    .pitch { align-items: flex-start; padding-top: 1.25rem; }
    .tools { flex-direction: row-reverse; justify-content: flex-end; }
    .pitch :global(.copy) { max-width: 36rem; }
    li { font-size: .9375rem; }
    .plain .stage { height: auto; }
    .plain .pitch, .plain .layers, .plain li { position: static; transform: none; width: auto; }
    .plain li { margin-top: .75rem; }
  }
</style>
