import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry } from 'three';
import { HOT, LIVE, MONO, dark, ease, lamp, print, span, v, type Place } from './kit';

const LENGTH = 92, HALF = 3.1, RACK = 2.3, UNITS = 15;
const GATES = [-18, -40, -62]; // three servers; the second one is a majority

/** Inside the replicated log: an aisle of racks, with one gate per server. */
export function aisle(): Place {
  const group = new Group();
  const racks = Math.floor(LENGTH / RACK);
  const m = new Matrix4();

  const body = new InstancedMesh(new BoxGeometry(1.4, 7, RACK - 0.14), dark, racks * 2);
  const trays = new InstancedMesh(new BoxGeometry(0.1, 0.33, RACK - 0.42), new MeshStandardMaterial({ color: '#29434a', roughness: 0.4, metalness: 0.5 }), racks * 2 * UNITS);
  const LEDS = racks * 2 * UNITS * 2;
  const leds = new InstancedMesh(new BoxGeometry(0.03, 0.065, 0.13), new MeshBasicMaterial(), LEDS);
  const ledZ = new Float32Array(LEDS), seed = new Float32Array(LEDS);
  let b = 0, u = 0, l = 0;
  for (const side of [-1, 1]) for (let r = 0; r < racks; r++) {
    const z = 6 - r * RACK;
    body.setMatrixAt(b++, m.makeTranslation(side * (HALF + 0.75), 0, z));
    for (let i = 0; i < UNITS; i++) {
      const y = -3.1 + i * 0.44;
      trays.setMatrixAt(u++, m.makeTranslation(side * (HALF + 0.02), y, z));
      for (let k = 0; k < 2; k++) {
        ledZ[l] = z + 0.55 + k * 0.2;
        seed[l] = Math.abs(Math.sin(l * 127.1) * 43758.5) % 1;
        leds.setMatrixAt(l, m.makeTranslation(side * (HALF - 0.05), y, ledZ[l]));
        leds.setColorAt(l++, new Color(0, 0, 0));
      }
    }
  }
  body.frustumCulled = trays.frustumCulled = leds.frustumCulled = false;
  const floor = new Mesh(new PlaneGeometry(HALF * 2 + 1, LENGTH + 20), new MeshStandardMaterial({ color: '#12262a', roughness: 0.35, metalness: 0.6 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -3.5, -LENGTH / 2);
  const roof = floor.clone();
  roof.rotation.x = Math.PI / 2;
  roof.position.y = 3.5;
  group.add(body, trays, leds, floor, roof);

  const rail = new MeshBasicMaterial({ color: '#86a9ab' });
  for (const x of [-HALF + 0.12, HALF - 0.12]) for (const y of [-3.46, 3.46]) {
    const s = new Mesh(new BoxGeometry(0.05, 0.03, LENGTH + 10), rail);
    s.position.set(x, y, -LENGTH / 2);
    group.add(s);
  }

  const gates = GATES.map((z, i) => {
    const mat = lamp(new Color('#5d7c80'), 0.6);
    for (const [w, h, x, y] of [[0.1, 7, -HALF + 0.15, 0], [0.1, 7, HALF - 0.15, 0], [HALF * 2, 0.1, 0, 3.4], [HALF * 2, 0.1, 0, -3.45]]) {
      const bar = new Mesh(new BoxGeometry(w, h, 0.16), mat);
      bar.position.set(x, y, z);
      group.add(bar);
    }
    const name = print(512, 128, (c) => { c.font = `600 76px ${MONO}`; c.textAlign = 'center'; c.fillText(`server ${i + 1}`, 256, 88); });
    const sign = new Mesh(new PlaneGeometry(2.4, 0.6), name);
    sign.position.set(0, 2.85, z + 0.1);
    group.add(sign);
    return { z, mat };
  });

  // The write: a hot core and a tail that thins out behind it.
  const TAIL = 26;
  const core = new Mesh(new SphereGeometry(0.17, 20, 14), lamp(HOT, 3));
  const tail = new InstancedMesh(new SphereGeometry(0.13, 10, 8), new MeshBasicMaterial(), TAIL);
  tail.frustumCulled = false;
  group.add(core, tail);
  const pathAt = (z: number) => v(Math.sin(z * 0.16) * 0.9, Math.cos(z * 0.11) * 0.55 - 0.2, z);

  const teal = new Color('#5f8f92'), c = new Color(), now = new Color();
  let blink = -1;
  return {
    group,
    update(p, t, camera, light) {
      const camZ = 5 - 66 * (p * 0.6 + ease(p) * 0.4);
      const head = camZ - 9 - 3 * Math.sin(p * Math.PI);
      const majority = span(head, GATES[1] + 0.4, GATES[1] - 2.5);
      now.copy(HOT).lerp(LIVE, majority);

      core.position.copy(pathAt(head));
      (core.material as MeshBasicMaterial).color.copy(now).multiplyScalar(2.6);
      for (let i = 0; i < TAIL; i++) {
        const k = 1 - i / TAIL;
        const at = pathAt(head + 0.1 + i * 0.17);
        tail.setMatrixAt(i, m.makeScale(k, k, k * 1.8).setPosition(at));
        tail.setColorAt(i, c.copy(now).multiplyScalar(1.7 * k * k));
      }
      tail.instanceMatrix.needsUpdate = true;
      tail.instanceColor!.needsUpdate = true;
      gates.forEach((g) => {
        const on = span(head, g.z + 0.5, g.z - 0.5);
        g.mat.color.set('#5d7c80').multiplyScalar(0.6).lerp(c.copy(now).multiplyScalar(2), on);
      });

      // Lights near the write take its colour. After a majority, everything behind it stays green.
      const beat = Math.floor(t * 9);
      if (beat !== blink || p > 0) {
        blink = beat;
        for (let i = 0; i < LEDS; i++) {
          const near = Math.max(0, 1 - Math.abs(ledZ[i] - head) / 9);
          const on = (seed[i] * 7 + t * (0.25 + seed[i])) % 1 > 0.35 ? 1 : 0.18;
          const behind = ledZ[i] > head ? majority : 0;
          c.copy(teal).lerp(LIVE, behind).lerp(now, near).multiplyScalar(on * (0.75 + near * 1.8 + behind * 0.6));
          leds.setColorAt(i, c);
        }
        leds.instanceColor!.needsUpdate = true;
      }

      light.position.copy(core.position).add(v(0, 0.4, 0.8));
      light.color.copy(now);
      light.intensity = 90;
      light.distance = 17;
      camera.position.set(Math.sin(p * 5) * 0.35, 0.1 + Math.sin(p * 3) * 0.3, camZ);
      camera.lookAt(core.position.x * 0.35, core.position.y * 0.3, camZ - 12);
      camera.rotation.z += Math.sin(p * Math.PI * 2) * 0.05;
      // Tip into the floor at the end, to fall towards the tree.
      camera.rotation.x -= ease(span(p, 0.86, 1)) * 0.8;
    },
  };
}
