import { CatmullRomCurve3, CubicBezierCurve3, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TubeGeometry, Vector3 } from 'three';
import { LIVE, MONO, block, ease, lamp, light, print, span, unlit, v, type Place } from './kit';

interface Node { at: Vector3; m: MeshStandardMaterial }

/** Inside the B+ tree: fall from the root to the one leaf that owns the key. */
export function tree(): Place {
  const group = new Group();
  const node = (at: Vector3, w: number, keys?: string[]): Node => {
    const m = unlit();
    block(group, [w, 0.9, 1.5], at, m);
    if (keys) {
      const face = new Mesh(new PlaneGeometry(w * 0.94, 0.84), print(1024, Math.round((1024 * 0.84) / (w * 0.94)), (c) => {
        const h = c.canvas.height;
        c.font = `600 ${h * 0.42}px ${MONO}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#eef5f2';
        keys.forEach((k, i) => c.fillText(k, (1024 * (i + 0.5)) / keys.length, h / 2));
      }));
      face.position.copy(at).add(v(0, 0, 0.77));
      group.add(face);
    }
    return { at, m };
  };
  const dim = new MeshBasicMaterial({ color: '#3f6065' });
  const branch = (a: Vector3, b: Vector3) => {
    const mid = (a.y + b.y) / 2;
    return new CubicBezierCurve3(a.clone().add(v(0, -0.45, 0)), v(a.x, mid, a.z), v(b.x, mid, b.z), b.clone().add(v(0, 0.45, 0)));
  };
  const draw = (curve: CubicBezierCurve3, r: number, mat: MeshBasicMaterial) => { const t = new Mesh(new TubeGeometry(curve, 40, r, 6), mat); group.add(t); return t; };

  const root = node(v(0, 0, 0), 4.4, ['300', '700']);
  const inner = [-19, -9.5, 0, 9.5, 19].map((x, i) => node(v(x, -9, -Math.abs(x) * 0.35), 5.4, i === 3 ? ['360', '480', '600'] : [`${(i + 1) * 110}`, `${(i + 1) * 120}`, `${(i + 1) * 130}`]));
  const leaves = inner.flatMap((n, i) => [-3.4, 0, 3.4].map((dx, k) =>
    node(v(n.at.x + dx * 0.95, -18, n.at.z + 2), 2.9, i === 3 && k === 1 ? ['377', '398', '412'] : undefined)));
  inner.forEach((n, i) => { if (i !== 3) draw(branch(root.at, n.at), 0.035, dim); });
  leaves.forEach((n, i) => { if (i !== 10) draw(branch(inner[Math.floor(i / 3)].at, n.at), 0.03, dim); });

  const target = leaves[10];
  const legs = [branch(root.at, inner[3].at), branch(inner[3].at, target.at)];
  const hot = legs.map((c) => { const t = draw(c, 0.06, lamp(LIVE, 1.6)); draw(c, 0.034, dim); return t; });
  const count = hot[0].geometry.index!.count;
  const pulse = new Mesh(new SphereGeometry(0.2, 20, 14), lamp(LIVE, 3));
  group.add(pulse);

  // The camera rides a little behind the write.
  const ride = new CatmullRomCurve3([v(-3, 5.5, 13), v(0.5, 1, 9.5), v(7, -6, 9), v(9.6, -13, 7.5), v(9.5, -17.3, 6.5), v(9.5, -17.9, 1.1)]);
  const gaze = new CatmullRomCurve3([v(0, -1, 0), v(2, -3, 0), v(9, -8.6, -3), v(9.5, -14, -2), v(9.5, -18, -1), v(9.5, -18, -3)]);

  return {
    group,
    update(p, t, camera, lampLight) {
      const a = ease(span(p, 0.12, 0.45)), b = ease(span(p, 0.47, 0.76));
      hot[0].geometry.setDrawRange(0, Math.floor((count * a) / 3) * 3);
      hot[1].geometry.setDrawRange(0, Math.floor((count * b) / 3) * 3);
      pulse.position.copy(b > 0 ? legs[1].getPoint(b) : legs[0].getPoint(a));
      pulse.scale.setScalar(1 + Math.sin(t * 7) * 0.12);
      light(root.m, 0.8, LIVE, 0.25);
      light(inner[3].m, span(a, 0.92, 1) * 0.8, LIVE, 0.25);
      light(target.m, span(b, 0.92, 1) * 0.8, LIVE, 0.25);
      lampLight.position.copy(pulse.position).add(v(0, 0.6, 2));
      lampLight.color.copy(LIVE);
      lampLight.intensity = 22;
      lampLight.distance = 15;
      const e = p * 0.5 + ease(p) * 0.5;
      camera.position.copy(ride.getPoint(e));
      camera.lookAt(gaze.getPoint(e));
    },
  };
}
