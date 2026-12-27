import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, EdgesGeometry, Group, Line, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, Vector3, type PerspectiveCamera, type PointLight,
} from 'three';

export const GROUND = '#0d1719';
export const FLIGHT = new Color('#f5b843');
export const COMMIT = new Color('#55d391');
/** Deeper versions for anything that glows. The plain ones wash out when brightened. */
export const HOT = new Color('#f08a14');
export const LIVE = new Color('#2dbd72');
export const FAIL = new Color('#ff5a48');
export const IDLE = new Color('#2c454a');

export const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const ease = (x: number) => x * x * (3 - 2 * x);
/** How far `p` is through the range a..b, from 0 to 1. */
export const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

/** One place the camera visits. `p` is the visitor's progress through it, `t` is seconds. */
export interface Place {
  group: Group;
  update(p: number, t: number, camera: PerspectiveCamera, light: PointLight): void;
}

export const dark = new MeshStandardMaterial({ color: '#1a2d31', roughness: 0.55, metalness: 0.35 });
export const edge = new LineBasicMaterial({ color: '#64858b' });
export const unlit = () => new MeshStandardMaterial({ color: IDLE, roughness: 0.45, metalness: 0.2 });
/** Brighter than white on purpose: the bloom pass turns the excess into glow. */
export const lamp = (c: Color, power = 2) => new MeshBasicMaterial({ color: c.clone().multiplyScalar(power) });

export function light(m: MeshStandardMaterial, on: number, c: Color, power = 1) {
  m.color.copy(IDLE).lerp(c, on);
  m.emissive.copy(c).multiplyScalar(on * power);
}

export function block(parent: Group, size: [number, number, number], at: Vector3, m: MeshStandardMaterial = dark) {
  const g = new BoxGeometry(...size);
  const mesh = new Mesh(g, m);
  mesh.position.copy(at);
  mesh.add(new LineSegments(new EdgesGeometry(g), edge));
  parent.add(mesh);
  return mesh;
}
export const wire = (parent: Group, ...pts: Vector3[]) => parent.add(new Line(new BufferGeometry().setFromPoints(pts), edge));

export function print(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  const ink = sheet.getContext('2d')!;
  ink.fillStyle = '#cfdcd8';
  draw(ink);
  const map = new CanvasTexture(sheet);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return new MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}
export const MONO = "'JetBrains Mono Variable', monospace";
