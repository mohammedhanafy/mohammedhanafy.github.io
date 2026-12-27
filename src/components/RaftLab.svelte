<script lang="ts">
  import { onMount } from 'svelte';
  import { Cluster, type Message, type RaftEvent } from '../lib/raft';
  import { commitBus } from '../lib/bus';

  const WINDOW = 9;
  const name = (id: number) => `S${id + 1}`;

  function start() {
    // Run ahead to a settled cluster, so the lab never opens on an empty one.
    const c = new Cluster(5, 7);
    while (!c.leader()) c.tick(20);
    for (let i = 0; i < 3; i++) { c.propose(c.leader()); for (let t = 0; t < 1200; t += 20) c.tick(20); }
    return c;
  }
  let cluster = start();
  let frame = $state(0);
  let paused = $state(false);
  let notes = $state<{ id: number; text: string; tone: string }[]>([
    { id: 0, text: `${name(cluster.leader()!.id)} leads. Send a write, or break something.`, tone: '' },
  ]);
  let noteId = 0;
  const say = (text: string, tone = '') => { notes = [{ id: ++noteId, text, tone }, ...notes].slice(0, 3); };

  function listen(e: RaftEvent) {
    if (e.kind === 'election') say(`${name(e.node)} heard no leader, so it asks for votes in term ${e.term}.`);
    if (e.kind === 'leader') say(`${name(e.node)} won term ${e.term} with ${e.votes} of 5 votes.`);
    if (e.kind === 'stepdown') say(`${name(e.node)} saw a newer term, ${e.term}, and stepped down.`);
    if (e.kind === 'discarded') say(`Write ${e.write} never reached a majority. It has been discarded.`, 'fail');
    if (e.kind === 'committed') { say(`Write ${e.write} is on a majority. It is committed.`, 'commit'); commitBus.emit(e.write); }
  }
  cluster.onEvent = listen;

  const SPOTS = cluster.nodes.map((_, i) => {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    return { x: 270 + Math.cos(a) * 168, y: 226 + Math.sin(a) * 160 };
  });

  const view = $derived.by(() => {
    frame;
    const longest = Math.max(...cluster.nodes.map((n) => n.log.length));
    const from = Math.max(0, longest - WINDOW);
    const statuses = [...cluster.writes.values()];
    const count = (s: string) => statuses.filter((x) => x === s).length;
    return {
      from,
      split: cluster.isSplit,
      leader: cluster.leader(),
      down: cluster.nodes.filter((n) => !n.alive).length,
      tally: { committed: count('committed'), flight: count('in flight'), discarded: count('discarded') },
      nodes: cluster.nodes.map((n) => {
        const away = cluster.side[n.id] === 1 ? 1.13 : 1;
        return {
          id: n.id, alive: n.alive, role: n.role, term: n.term,
          x: 270 + (SPOTS[n.id].x - 270) * away, y: 226 + (SPOTS[n.id].y - 226) * away,
          cells: Array.from({ length: WINDOW }, (_, i) => {
            const e = n.log[from + i];
            return e && { write: e.write, term: e.term, state: !n.alive ? 'stored' : from + i < n.commit ? 'commit' : 'flight' };
          }),
        };
      }),
      links: cluster.nodes.flatMap((a) => cluster.nodes.filter((b) => b.id > a.id).map((b) => ({
        a: a.id, b: b.id, up: a.alive && b.alive && cluster.side[a.id] === cluster.side[b.id],
      }))),
      messages: cluster.messages.map((m) => ({ ...m, p: (cluster.now - m.sentAt) / (m.arriveAt - m.sentAt) })),
    };
  });

  const look = (m: Message) =>
    m.kind === 'vote?' || m.kind === 'vote' ? 'vote' : m.kind === 'append?' && m.entries.some((e) => e.write !== null) ? 'write' : 'beat';

  function send() {
    const sides = cluster.isSplit ? [0, 1] : [undefined];
    const sent = sides.map((s) => ({ s, leader: cluster.leader(s) })).filter((x) => x.leader)
      .map((x) => ({ write: cluster.propose(x.leader)!, leader: x.leader! }));
    if (!sent.length) say('Nobody leads right now, so the client has to wait and retry.', 'fail');
    else if (sent.length === 2) say(`Two leaders each took a write: ${sent.map((s) => `${name(s.leader.id)} has ${s.write}`).join(', ')}. Only one side has a majority.`, 'flight');
    else say(`${name(sent[0].leader.id)} took write ${sent[0].write} and is copying it.`, 'flight');
    resume();
  }
  function toggle(id: number) {
    const n = cluster.nodes[id];
    if (n.alive) {
      cluster.crash(id);
      const left = cluster.nodes.filter((x) => x.alive).length;
      say(`${name(id)} crashed. ${left < cluster.majority ? `With ${left} of 5 up, nothing can commit.` : `${left} of 5 are still up.`}`, 'fail');
    } else { cluster.restart(id); say(`${name(id)} is back with the log it had on disk.`); }
    resume();
  }
  function split() {
    if (cluster.isSplit) { cluster.heal(); say('The network is whole again.'); }
    else {
      const l = cluster.leader() ?? cluster.nodes.find((n) => n.alive) ?? cluster.nodes[0];
      const mate = cluster.nodes.find((n) => n.alive && n.id !== l.id) ?? cluster.nodes[(l.id + 1) % 5];
      cluster.split([l.id, mate.id]);
      say(`${name(l.id)} and ${name(mate.id)} are cut off from the rest. Send a write to both sides.`, 'fail');
    }
    resume();
  }
  function restartAll() {
    cluster.nodes.forEach((n) => cluster.restart(n.id));
    say('Every server is starting again.');
    resume();
  }
  function resume() { paused = false; frame++; }

  let root: HTMLElement;
  onMount(() => {
    let raf = 0, last = 0, visible = false;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(100, t - last);
      last = t;
      if (!visible || paused) return;
      cluster.tick(dt);
      frame++;
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(root);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  });
</script>

<div class="lab" bind:this={root}>
  <div class="stage">
    <!-- The table beside this drawing carries the same state and the same controls. -->
    <svg viewBox="0 0 540 452" aria-hidden="true">
      {#each view.links as l}
        {@const a = view.nodes[l.a]}{@const b = view.nodes[l.b]}
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="link" class:cut={!l.up} />
      {/each}
      {#each view.messages as m (m.id)}
        {@const a = view.nodes[m.from]}{@const b = view.nodes[m.to]}
        <circle cx={a.x + (b.x - a.x) * m.p} cy={a.y + (b.y - a.y) * m.p} r={look(m) === 'write' ? 8 : 4.5} class="msg {look(m)}" />
      {/each}
      {#each view.nodes as n (n.id)}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <g class="node {n.role}" class:down={!n.alive} onclick={() => toggle(n.id)}>
          <circle cx={n.x} cy={n.y} r="45" />
          <text x={n.x} y={n.y - 2} class="id">{name(n.id)}</text>
          <text x={n.x} y={n.y + 18} class="role">{n.alive ? n.role : 'down'}</text>
        </g>
      {/each}
    </svg>
    <ul class="key">
      <li><i class="write"></i>write</li><li><i class="vote"></i>vote</li><li><i class="beat"></i>heartbeat or reply</li>
    </ul>
  </div>

  <div class="side">
    <div class="controls">
      <button class="button primary" onclick={send}>Send a write</button>
      <button class="button danger" disabled={!view.leader} onclick={() => view.leader && toggle(view.leader.id)}>Crash the leader</button>
      <button class="button" class:danger={!view.split} onclick={split}>{view.split ? 'Heal the network' : 'Split the network'}</button>
      {#if view.down}<button class="button" onclick={restartAll}>Restart all</button>{/if}
      <button class="button" onclick={() => (paused = !paused)}>{paused ? 'Resume' : 'Pause'}</button>
    </div>

    <ol class="notes" aria-live="polite">
      {#each notes as n (n.id)}<li class={n.tone}>{n.text}</li>{/each}
    </ol>

    <table>
      <caption>Each server’s log. <span class="c">Green</span> is committed, <span class="f">amber</span> is not yet.</caption>
      <thead class="sr"><tr><th>Server</th><th>Log</th><th>Control</th></tr></thead>
      <tbody>
        {#each view.nodes as n (n.id)}
          <tr class:down={!n.alive}>
            <th scope="row">{name(n.id)}<small>{n.alive ? `term ${n.term}` : 'down'}</small></th>
            <td><div class="log">
              {#each n.cells as c}
                {#if c}<span class="cell {c.state}" title="Term {c.term}">{c.write ?? '·'}</span>{:else}<span class="cell"></span>{/if}
              {/each}
            </div></td>
            <td><button class="mini" onclick={() => toggle(n.id)} aria-label="{n.alive ? 'Crash' : 'Restart'} {name(n.id)}">{n.alive ? 'Crash' : 'Restart'}</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="tally"><b class="c">{view.tally.committed}</b> committed, <b class="f">{view.tally.flight}</b> in flight, <b class="x">{view.tally.discarded}</b> discarded</p>
  </div>
</div>

<style>
  .lab { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr); gap: clamp(1.5rem, 3vw, 3rem); align-items: start; margin-top: 3rem; }
  .stage { background: var(--sunk); border-radius: 14px; padding: 1rem; }
  svg { display: block; width: 100%; height: auto; }
  .link { stroke: var(--line); stroke-width: 1.5; transition: opacity .3s; }
  .link.cut { opacity: 0; }
  .node { cursor: pointer; }
  .node circle { fill: var(--raised); stroke: #4a6469; stroke-width: 2; }
  .node:hover circle { fill: #1c3035; }
  .node.leader circle { fill: var(--text); stroke: var(--text); }
  .node.leader text { fill: #0d1719; }
  .node.candidate circle { stroke: var(--text); stroke-dasharray: 5 5; }
  .node.down circle { fill: transparent; stroke: var(--fail); stroke-dasharray: 3 6; }
  .node.down text { fill: var(--fail); }
  text { text-anchor: middle; fill: var(--text); pointer-events: none; }
  .id { font: 640 21px 'Archivo Variable', sans-serif; }
  .role { font: 500 14px 'Archivo Variable', sans-serif; }
  .msg.write { fill: var(--flight); }
  .msg.vote { fill: var(--ground); stroke: var(--text); stroke-width: 2; }
  .msg.beat { fill: #7f9698; }
  .key { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; font-size: .9375rem; color: var(--muted); padding: .5rem .25rem 0; }
  .key li { display: flex; align-items: center; gap: .5rem; }
  .key i { width: 10px; height: 10px; border-radius: 50%; background: #7f9698; }
  .key .write { background: var(--flight); }
  .key .vote { background: none; border: 2px solid var(--text); }
  .controls { display: flex; flex-wrap: wrap; gap: .6rem; }
  .notes { height: 7.25rem; overflow: hidden; margin-block: 1.25rem; }
  .notes li { color: #7d9193; line-height: 1.4; margin-bottom: .45rem; }
  .notes li:first-child { color: var(--text); font-weight: 560; }
  .notes li.commit:first-child, .c { color: var(--commit); }
  .notes li.flight:first-child, .f { color: var(--flight); }
  .notes li.fail:first-child, .x { color: var(--fail); }
  table { width: 100%; border-collapse: collapse; }
  caption { text-align: left; color: var(--muted); font-size: .9375rem; padding-bottom: .6rem; }
  th { text-align: left; font-weight: 600; width: 4.4rem; line-height: 1.15; }
  small { display: block; font-size: .8125rem; font-weight: 400; color: var(--muted); }
  td, th { padding: .3rem 0; }
  td:last-child { width: 5rem; text-align: right; }
  .log { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 4px; }
  .cell { height: 2rem; display: grid; place-items: center; border-radius: 4px; background: var(--sunk); font: 600 .875rem var(--mono); }
  .cell.commit { background: var(--commit); color: #06200f; }
  .cell.flight { background: var(--flight); color: #2a1b00; }
  .cell.stored { background: none; border: 1px dashed #587074; color: var(--muted); }
  tr.down small { color: var(--fail); }
  .mini { min-height: 2.25rem; padding: 0 .5rem; background: none; border: 0; color: var(--muted); font: inherit; font-size: .9375rem; cursor: pointer; text-decoration: underline; text-decoration-color: #4a6469; text-underline-offset: .2em; }
  .mini:hover { color: var(--text); }
  .tally { margin-top: 1rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  @media (max-width: 60rem) { .lab { grid-template-columns: minmax(0, 1fr); } .stage { max-width: 36rem; width: 100%; margin-inline: auto; } }
  @media (max-width: 30rem) { .notes { height: 9.5rem; } .log { gap: 2px; } .cell { font-size: .8125rem; } th { width: 3.8rem; } td:last-child { width: 4rem; } }
</style>
