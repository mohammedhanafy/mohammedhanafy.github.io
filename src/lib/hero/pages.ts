import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three';
import { COMMIT, FAIL, FLIGHT, MONO, ease, lamp, print, span, type Place } from './kit';

const W = 34, D = 60, STEP = 1.5;

/** Inside the disk: pages to the horizon. The power fails, and only the log stays lit. */
export function pages(): Place {
  const group = new Group();
  const m = new Matrix4();
  const tiles = new InstancedMesh(new BoxGeometry(1.24, 0.5, 1.24), new MeshStandardMaterial({ roughness: 0.42, metalness: 0.35 }), W * D);
  const shade = new Float32Array(W * D);
  let n = 0;
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const s = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1;
    const lane = x === W / 2 || x === W / 2 - 1;
    shade[n] = s;
    tiles.setMatrixAt(n, m.makeTranslation((x - W / 2 + 0.5) * STEP, lane ? -2 : s * s * 0.9 - 0.4, 6 - z * STEP));
    tiles.setColorAt(n++, new Color(0, 0, 0));
  }
  tiles.frustumCulled = false;
  group.add(tiles);

  // The page that holds the new key: changed in memory, not yet written.
  const mine = new Mesh(new BoxGeometry(1.5, 0.9, 1.5), new MeshStandardMaterial({ color: FLIGHT, emissive: FLIGHT }));
  mine.position.set(-STEP * 1.5, 0.55, -16.5);
  group.add(mine);

  // The write-ahead log runs down the lane between the pages.
  const RECORDS = 26;
  const log = Array.from({ length: RECORDS }, (_, i) => {
    const r = new Mesh(new BoxGeometry(2.3, 0.14, 0.9), lamp(COMMIT, 1));
    r.position.set(0, -0.2, 2 - i * 1.5);
    group.add(r);
    const text = ['insert 398', 'commit', 'begin', 'insert 412', 'commit'][i % 5];
    const label = new Mesh(new PlaneGeometry(2.2, 0.8), print(512, 186, (c) => {
      c.font = `700 66px ${MONO}`;
      c.textAlign = 'center';
      c.fillStyle = '#04180c';
      c.fillText(text, 256, 114);
    }));
    label.rotation.x = -Math.PI / 2;
    label.position.set(0, -0.12, 2 - i * 1.5);
    group.add(label);
    return r;
  });

  const lit = new Color('#3d6469'), dead = new Color('#0b1315'), c = new Color();
  return {
    group,
    update(p, t, camera, light) {
      const flicker = p > 0.4 && p < 0.5 ? (Math.sin(p * 420) > 0 ? 0.75 : 0.1) : 1;
      const power = (1 - ease(span(p, 0.46, 0.52))) * flicker;
      const alarm = span(p, 0.46, 0.54) * (1 - span(p, 0.62, 0.8));
      for (let i = 0; i < W * D; i++) {
        c.copy(dead).lerp(lit, power * (0.35 + shade[i] * 0.65)).lerp(FAIL, alarm * 0.28 * shade[i]);
        tiles.setColorAt(i, c);
      }
      tiles.instanceColor!.needsUpdate = true;
      const mat = mine.material as MeshStandardMaterial;
      mat.color.copy(dead).lerp(FLIGHT, power);
      mat.emissive.copy(FLIGHT).multiplyScalar(power * 1.3);

      const wake = ease(span(p, 0.58, 0.8));
      log.forEach((r, i) => {
        const on = Math.max(power * 0.35, span(wake * (RECORDS + 4) - i, 0, 4));
        (r.material as MeshBasicMaterial).color.copy(COMMIT).multiplyScalar(0.05 + on * (1.05 + Math.sin(t * 2 - i * 0.6) * 0.1));
      });

      light.position.set(0, 5, camera.position.z - 9);
      light.color.copy(p < 0.5 ? COMMIT : FAIL).lerp(COMMIT, wake);
      light.intensity = 60 * Math.max(power, alarm * 1.4, wake * 0.9);
      light.distance = 26;
      const z = 7 - 13 * (p * 0.5 + ease(p) * 0.5);
      camera.position.set(Math.sin(p * 4) * 0.5, 4.6 - 1.7 * ease(span(p, 0, 0.7)), z);
      camera.lookAt(0, -0.6 + p * 0.4, z - 11);
    },
  };
}
