import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, BoxGeometry, PlaneGeometry, SphereGeometry, Vector3 } from 'three';
import { HOT, IDLE, LIVE, MONO, block, dark, ease, lamp, light, print, span, unlit, v, wire, type Place } from './kit';

export const LAYER_Y = [2.75, 0.95, -0.85, -2.6];
const APART = [3.4, 0, -1.8, -3.6];
const SIZE = 3.7;
const LOOP = 8.5;
const COMMIT_AT = 3.3; // when the second replica holds the write

/** The database seen from outside: query, replicas, tree and pages. */
export function stack(onStep: (layer: number, committed: boolean) => void) {
  const group = new Group();
  const layers = LAYER_Y.map(() => { const g = new Group(); group.add(g); return g; });
  const [query, copies, tree, disk] = layers;

  block(query, [SIZE, 0.16, SIZE], v(0, LAYER_Y[0], 0));
  const sql = new Mesh(new PlaneGeometry(SIZE, SIZE), print(1024, 1024, (c) => {
    c.font = `600 92px ${MONO}`;
    ['INSERT INTO', '  bookings', 'VALUES (', '  412', ');'].forEach((s, i) => c.fillText(s, 100, 210 + i * 140));
  }));
  sql.rotation.x = -Math.PI / 2;
  sql.position.y = LAYER_Y[0] + 0.09;
  query.add(sql);

  const replicas = [0, -1.28, 1.28].map((x) => {
    block(copies, [1.08, 0.5, SIZE * 0.86], v(x, LAYER_Y[1], 0));
    for (let i = 0; i < 4; i++) {
      const m = unlit();
      m.color.set('#3d5b60');
      block(copies, [0.74, 0.08, 0.4], v(x, LAYER_Y[1] + 0.29, -1.15 + i * 0.55), m);
    }
    const slot = unlit();
    block(copies, [0.74, 0.08, 0.4], v(x, LAYER_Y[1] + 0.29, 1.05), slot);
    return { at: v(x, LAYER_Y[1] + 0.36, 1.05), slot };
  });

  const ty = LAYER_Y[2] + 0.2;
  block(tree, [SIZE, 0.1, SIZE], v(0, LAYER_Y[2], 0));
  const root = unlit();
  block(tree, [0.9, 0.24, 0.42], v(0, ty, -1.35), root);
  const inner = [-1.2, 0, 1.2].map((x) => {
    const m = unlit();
    block(tree, [0.72, 0.24, 0.4], v(x, ty, -0.1), m);
    wire(tree, v(0, ty, -1.14), v(x, ty, -0.3));
    return { x, m };
  });
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const x = -1.6 + i * 0.4;
    const m = unlit();
    block(tree, [0.31, 0.24, 0.56], v(x, ty, 1.2), m);
    wire(tree, v(inner[Math.floor(i / 3)].x, ty, 0.1), v(x, ty, 0.92));
    return { x, m };
  });

  block(disk, [SIZE, 0.16, SIZE], v(0, LAYER_Y[3], 0), dark);
  const N = 8, target = 5 * N + 6;
  const tileAt = (i: number) => v(-1.54 + (i % N) * 0.44, LAYER_Y[3] + 0.14, -1.54 + Math.floor(i / N) * 0.44);
  const tiles = new InstancedMesh(new BoxGeometry(0.36, 0.12, 0.36), new MeshStandardMaterial({ roughness: 0.5 }), N * N);
  for (let i = 0; i < N * N; i++) {
    const p = tileAt(i);
    tiles.setMatrixAt(i, new Matrix4().makeTranslation(p.x, p.y, p.z));
    tiles.setColorAt(i, (i * 7) % 5 < 2 ? new Color('#36545a') : IDLE);
  }
  disk.add(tiles);
  const page = tileAt(target);

  // The write's route: time, layer it belongs to, position.
  const lead = replicas[0];
  const up = 0.25;
  const route: [number, number, Vector3][] = [
    [0.5, 0, v(1.0, LAYER_Y[0] + 0.22, 1.15)], [1.5, 1, lead.at], [3.7, 1, lead.at], [4.4, 2, v(0, ty + up, -1.35)],
    [4.9, 2, v(inner[2].x, ty + up, -0.1)], [5.4, 2, v(leaves[7].x, ty + up, 1.2)], [6.2, 3, page.clone().setY(page.y + 0.15)],
  ];
  const fan = replicas.slice(1).map((r, i) => ({ r, from: 1.8, to: i ? 3.9 : 2.9 }));
  const ball = (r: number) => { const m = new Mesh(new SphereGeometry(r, 20, 14), lamp(HOT)); group.add(m); return m; };
  const pulse = ball(0.12);
  const sent = fan.map(() => ball(0.08));
  const glow = (m: Mesh, c: Color) => (m.material as MeshBasicMaterial).color.copy(c).multiplyScalar(2);

  const along = (t: number) => {
    const point = ([, layer, p]: (typeof route)[number]) => p.clone().setY(p.y + layers[layer].position.y);
    if (t <= route[0][0]) return point(route[0]);
    for (let i = 1; i < route.length; i++) {
      if (t <= route[i][0]) return point(route[i - 1]).lerp(point(route[i]), ease(span(t, route[i - 1][0], route[i][0])));
    }
    return point(route.at(-1)!);
  };

  let clock = 0;
  const place: Place & { advance(dt: number, p: number): void; settle(): void; angle: number } = {
    group,
    angle: -0.5,
    settle() { clock = 7; },
    /** Loops by itself until the visitor scrolls. Then the scroll takes the write from the query to the replicas. */
    advance(dt, p) {
      if (p < 0.02) clock = (clock + dt) % LOOP;
      else clock += (0.5 + span(p, 0.1, 0.62) - clock) * (1 - Math.exp(-dt * 7));
    },
    update(p, _t, camera, lampLight) {
      const spread = ease(span(p, 0.05, 0.6));
      layers.forEach((l, i) => { l.position.y = APART[i] * spread; });
      const t = clock;
      const done = t >= COMMIT_AT;
      const c = done ? LIVE : HOT;
      pulse.position.copy(along(t));
      pulse.visible = t < 6.4;
      glow(pulse, c);
      lampLight.position.copy(pulse.position).add(v(0, 0.7, 0)).applyAxisAngle(v(0, 1, 0), group.rotation.y);
      lampLight.color.copy(c);
      lampLight.intensity = 7;
      lampLight.distance = 4;
      fan.forEach((f, i) => {
        const k = (t - f.from) / (f.to - f.from);
        sent[i].visible = k > 0 && k < 1;
        const e = ease(span(k, 0, 1));
        sent[i].position.lerpVectors(lead.at, f.r.at, e);
        sent[i].position.y += Math.sin(e * Math.PI) * 0.45;
        light(f.r.slot, t >= f.to ? 1 : 0, c, 0.6);
      });
      light(lead.slot, t >= 1.45 ? 1 : 0, c, 0.6);
      light(root, t >= 4.4 ? 1 : 0, c, 0.6);
      light(inner[2].m, t >= 4.9 ? 1 : 0, c, 0.6);
      light(leaves[7].m, t >= 5.4 ? 1 : 0, c, 0.6);
      tiles.setColorAt(target, t >= 6.2 ? LIVE : IDLE);
      tiles.instanceColor!.needsUpdate = true;
      onStep(t < 0.5 ? -1 : t < 1.3 ? 0 : t < 4 ? 1 : t < 5.7 ? 2 : 3, done);

      // Swing square-on, then dive at the slot the write landed in.
      group.rotation.y = place.angle * (1 - ease(span(p, 0.1, 0.7)));
      const far = camera.userData.far as number;
      const start = v(0, far * 0.46, far * 0.89);
      const mid = v(0, 3.6, 6.2);
      const end = lead.at.clone().add(v(0, 0.28, 0.12));
      const a = ease(span(p, 0.08, 0.62)), b = span(p, 0.55, 1) ** 1.7;
      camera.position.copy(start).lerp(mid, a).lerp(end, b);
      camera.lookAt(v(0, 0, 0).lerp(lead.at, ease(span(p, 0.15, 0.7))));
    },
  };
  return place;
}
