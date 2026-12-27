import {
  AmbientLight, Color, DirectionalLight, FogExp2, HalfFloatType, NoToneMapping, PerspectiveCamera,
  PointLight, Scene, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GROUND, HOT, clamp, ease, span } from './kit';
import { LAYER_Y, stack } from './stack';
import { aisle } from './aisle';
import { tree } from './tree';
import { pages } from './pages';

/** Where each place starts and ends in the scroll. Neighbours meet inside a flash. */
export const CUTS = [0, 0.27, 0.53, 0.75, 1];

interface Options {
  still: boolean;
  progress: () => number;
  onStep: (layer: number, committed: boolean) => void;
  onLayout: (tops: number[]) => void;
  onFrame: (p: number, flash: number) => void;
}

export function mountHero(canvas: HTMLCanvasElement, box: HTMLElement, o: Options) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = NoToneMapping;
  const scene = new Scene();
  scene.background = new Color(GROUND);
  const fog = new FogExp2(GROUND, 0);
  scene.fog = fog;
  const camera = new PerspectiveCamera(30, 1, 0.05, 160);
  const sun = new DirectionalLight('#ffffff', 3.6);
  sun.position.set(-4, 9, 5);
  const ambient = new AmbientLight('#b8d8d6', 1.9);
  const lamp = new PointLight(HOT, 7, 4);
  scene.add(ambient, sun, lamp);

  const outside = stack(o.onStep);
  const places = [outside, aisle(), tree(), pages()];
  // fog, sunlight, ambient light, extra field of view, bloom
  const mood = [[0, 3.6, 1.9, 0, 0.35], [0.034, 0.5, 0.8, 34, 0.75], [0.028, 1.5, 1.2, 22, 0.6], [0.036, 0.7, 0.55, 28, 0.65]];
  places.forEach((p) => scene.add(p.group));

  const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.5, 0.55, 0.92);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let width = 1, height = 1, p = o.still ? 0 : o.progress(), t = 0;
  let speed = 0, dragging = false, x0 = 0, paused = false, visible = true, last = 0, raf = 0, idle = 0;

  function draw(dt: number) {
    let i = CUTS.findIndex((c) => p < c) - 1;
    if (i < 0) i = places.length - 1;
    const local = clamp((p - CUTS[i]) / (CUTS[i + 1] - CUTS[i]));
    places.forEach((s, k) => { s.group.visible = k === i; });
    const [density, day, fill, wide, shine] = mood[i];
    fog.density = density;
    sun.intensity = day;
    ambient.intensity = fill;
    bloom.strength = shine;

    // The pitch sits beside the stack on wide screens, so start off centre and slide in.
    const portrait = width / height < 0.8;
    const aside = i === 0 ? 1 - ease(span(local, 0.04, 0.4)) : 0;
    camera.fov = 30 + wide + (portrait && i ? 14 : 0);
    camera.aspect = width / height;
    const roomy = width > 960;
    // Wide: fit the gap between the pitch and the labels. Narrow: sit small, below the pitch.
    const pad = Math.min(72, width * 0.05), side = Math.max(0, (width - 1344) / 2) + pad;
    const left = side + Math.min(560, width * 0.43) + 24, right = width - side - 130;
    const need = roomy ? Math.max(8.4, (2.65 * height) / ((right - left) / 2)) : Math.max(21, 8.6 / camera.aspect);
    camera.userData.far = need / 2 / Math.tan((30 * Math.PI) / 360);
    if (!o.still) outside.advance(paused ? 0 : dt, p === 0 ? 0 : i === 0 ? local : 1);
    places[i].update(local, t, camera, lamp);
    const dx = roomy ? 0.5 - (left + right) / 2 / width : 0.06, dy = roomy ? 0 : -0.29;
    camera.setViewOffset(width, height, width * dx * aside, height * dy * aside, width, height);
    camera.updateMatrixWorld();
    if (i === 0) o.onLayout(LAYER_Y.map((y) => (1 - new Vector3(0, y, 0).project(camera).y) * 50));

    const flash = Math.max(...CUTS.slice(1, -1).map((c) => 1 - Math.abs(p - c) / 0.022), 0);
    o.onFrame(p, flash);
    composer.render();
  }

  function resize() {
    const r = box.getBoundingClientRect();
    if (!r.width || !r.height) return;
    ({ width, height } = r);
    const ratio = Math.min(devicePixelRatio, width < 700 ? 1.5 : 1.75);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(ratio);
    composer.setSize(width, height);
    draw(0);
  }
  const ro = new ResizeObserver(resize);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });

  function loop(now: number) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!visible) return;
    if (!dragging) { outside.angle += speed; speed *= 0.93; }
    if (!o.still) {
      // Glide towards the scroll position, so a notched wheel still feels like flying.
      const goal = o.progress();
      p += (goal - p) * (1 - Math.exp(-dt * 6));
      if (Math.abs(goal - p) < 0.0002) p = goal;
      if (!paused) { t += dt; idle += dt; outside.angle += Math.cos(idle * 0.35) * dt * 0.055; }
    }
    draw(dt);
  }

  const down = (e: PointerEvent) => { if (p > 0.05) return; dragging = true; x0 = e.clientX; canvas.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    if (!dragging) return;
    speed = o.still ? 0 : (e.clientX - x0) * 0.0015;
    outside.angle += (e.clientX - x0) * 0.008;
    x0 = e.clientX;
  };
  const up = () => { dragging = false; };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  if (o.still) outside.settle();
  // Upload every place now, so the first dive doesn't stutter.
  places.forEach((s) => { s.group.visible = true; });
  renderer.compile(scene, camera);
  resize();
  ro.observe(box);
  io.observe(box);
  raf = requestAnimationFrame(loop);

  return {
    turn: (by: number) => { outside.angle += by; },
    pause: (x: boolean) => { paused = x; },
    destroy: () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); composer.dispose(); renderer.dispose(); },
  };
}
