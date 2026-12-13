import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { decodeTrail, groundCoordinates, groundAt, radius, side, type Trail } from "@/lib/terrain";
import type { TerrainPatch } from "./elevation";
import { canvasRelief } from "./canvas-relief";

type Position = [number, number];
type Marker = { latitude: number; longitude: number; accuracyMeters?: number | null };
export type CameraAction = "reset" | "out" | "in" | "left" | "right" | "tilt" | "up";

function landscape({ heights, frame }: TerrainPatch) {
  const points = new Float32Array(side * side * 3);
  const triangles = new Uint16Array((side - 1) * (side - 1) * 6);
  let i = 0;
  for (let z = 0; z < side; z++)
    for (let x = 0; x < side; x++) {
      const a = z * side + x;
      points[a * 3] = (x - radius) * frame.scale;
      points[a * 3 + 1] = heights[a];
      points[a * 3 + 2] = (z - radius) * frame.scale;
      if (z >= side - 1 || x >= side - 1) continue;
      triangles.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], i);
      i += 6;
    }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.BufferAttribute(points, 3));
  mesh.setIndex(new THREE.BufferAttribute(triangles, 1));
  mesh.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `
    varying vec3 slope;
    varying float altitude;
    varying float depth;
    void main(){
      vec4 pt=modelViewMatrix*vec4(position,1.);
      slope=normal;
      altitude=position.y;
      depth=-pt.z;
      gl_Position=projectionMatrix*pt;
    }`,
    fragmentShader: `
    varying vec3 slope;
    varying float altitude;
    varying float depth;
    void main(){
      vec3 n=normalize(slope);
      float slopeLight=dot(n,normalize(vec3(-.68,.66,-.38)));
      vec3 rock=mix(vec3(.18,.34,.28), vec3(.54,.60,.38), smoothstep(1300.,3600.,altitude));
      rock=mix(rock,vec3(.62,.56,.49),smoothstep(3400.,4550.,altitude));
      float ice=smoothstep(4800.,5800.,altitude)*smoothstep(.53,.87,n.y);
      vec3 surface=mix(rock,vec3(.93,.97,1.),ice);
      vec3 shade=vec3(.44,.53,.63)+vec3(.66,.55,.44)*max(0.,slopeLight);
      float spacing=altitude/200.;
      float thickness=max(fwidth(spacing),.001);
      float line=abs(fract(spacing+.5)-.5)/thickness;
      float isoline=(1.-smoothstep(.0,.9,line))*(1.-smoothstep(.16,.45,thickness));
      vec3 color=surface*shade*(1.-isoline*.23);
      color=mix(color,vec3(.85,.91,.92),.55*smoothstep(6000.,15500.,depth));
      gl_FragColor=vec4(color,1.);
    }`,
  });
  return new THREE.Mesh(mesh, material);
}

function webGL(scene: THREE.Scene, lost: () => void) {
  const canvas = document.createElement("canvas");
  const options = { alpha: true, antialias: true, powerPreference: "low-power" } as const;
  const context = canvas.getContext("webgl2", options) as WebGL2RenderingContext | null;
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ ...options, canvas, context });
  renderer.setPixelRatio(Math.min(1.65, window.devicePixelRatio));
  renderer.debug.onShaderError = () => {
    throw new Error("Terrain shader failed");
  };
  canvas.addEventListener("webglcontextlost", lost);
  return {
    canvas,
    setSize: (w: number, h: number) => renderer.setSize(w, h, false),
    render: (camera: THREE.PerspectiveCamera) => renderer.render(scene, camera),
    dispose() {
      canvas.removeEventListener("webglcontextlost", lost);
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    },
  };
}

export function makeScene(
  host: HTMLDivElement,
  labels: HTMLDivElement,
  patch: TerrainPatch,
  onLost: () => void,
) {
  const { frame, heights } = patch;
  const scene = new THREE.Scene();
  const mountain = landscape(patch);
  scene.add(mountain);
  const layers = new THREE.Group<THREE.Object3DEventMap>();
  scene.add(layers);
  const software = () => canvasRelief(mountain.geometry, layers);
  let gpu;
  try {
    gpu = webGL(scene, lost);
  } catch {
    // Some browsers throw during context creation instead of returning null.
  }
  let renderer: ReturnType<typeof software> & { dispose?: () => void } = gpu ?? software();
  host.appendChild(renderer.canvas);
  const camera = new THREE.PerspectiveCamera(43, 1, 4, 50000);
  // Keep controls and raycasting on the host so changing canvases preserves the view.
  const controls = new OrbitControls(camera, host);
  const extent = radius * 2 * frame.scale;
  const home = new THREE.Vector3(0, heights[side * radius + radius], 0);
  const direction = new THREE.Vector3(0.32, 0.86, 1).normalize();
  controls.minDistance = 440;
  controls.maxDistance = extent * 2.2;
  controls.minPolarAngle = 0.03;
  controls.maxPolarAngle = Math.PI * 0.435;
  controls.screenSpacePanning = false;
  controls.zoomSpeed = 1.08;
  controls.rotateSpeed = 0.82;
  const markers: THREE.Vector3[] = [];
  const projected = new THREE.Vector3();
  const sample = host.parentElement?.querySelector<HTMLElement>(".terrain-sample");
  let samplePoint: THREE.Vector3 | null = null;
  let down: THREE.Vector2 | null = null;
  function start(event: PointerEvent) {
    down =
      event.isPrimary && event.button === 0
        ? new THREE.Vector2(event.clientX, event.clientY)
        : null;
  }
  function inspect(event: PointerEvent) {
    if (!down || down.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 4 || !sample)
      return;
    const rect = host.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        (2 * (event.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (event.clientY - rect.top)) / rect.height,
      ),
      camera,
    );
    samplePoint = ray.intersectObject(mountain, false)[0]?.point ?? null;
    if (samplePoint) {
      const { latitude, longitude } = groundCoordinates(
        frame.west + radius + 0.5 + samplePoint.x / frame.scale,
        frame.north + radius + 0.5 + samplePoint.z / frame.scale,
      );
      sample.textContent =
        "≈ " +
        Math.round(samplePoint.y).toLocaleString("en-US") +
        " m · " +
        latitude.toFixed(5) +
        ", " +
        longitude.toFixed(5);
    }
    draw();
  }
  host.addEventListener("pointerdown", start);
  host.addEventListener("pointerup", inspect);
  function place(x: number, z: number, h = 0) {
    const y = groundAt(heights, x, z);
    if (y == null) return null;
    return new THREE.Vector3((x - radius) * frame.scale, y + h, (z - radius) * frame.scale);
  }
  function lost() {
    if (!renderer.dispose) return;
    try {
      renderer.dispose();
      renderer = software();
      host.replaceChildren(renderer.canvas);
      resize();
    } catch {
      onLost();
    }
  }
  function draw() {
    try {
      renderer.render(camera);
    } catch (error) {
      if (!renderer.dispose) throw error;
      lost();
      return;
    }
    markers.forEach((point, i) => {
      const node = labels.children[i] as HTMLElement | undefined;
      if (!node) return;
      projected.copy(point).project(camera);
      node.hidden =
        !Number.isFinite(projected.x) ||
        Math.abs(projected.x) > 1 ||
        Math.abs(projected.y) > 1 ||
        Math.abs(projected.z) > 1;
      node.style.left = (projected.x + 1) * 50 + "%";
      node.style.top = (1 - projected.y) * 50 + "%";
    });
    if (sample) {
      sample.hidden = !samplePoint;
      if (samplePoint) {
        projected.copy(samplePoint).project(camera);
        const left = ((projected.x + 1) * host.clientWidth) / 2;
        const top = ((1 - projected.y) * host.clientHeight) / 2;
        sample.hidden =
          Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1 || Math.abs(projected.z) > 1;
        sample.style.left = left + "px";
        sample.style.top = top + "px";
        sample.style.setProperty(
          "--dx",
          Math.max(117 - left, Math.min(0, host.clientWidth - left - 117)) + "px",
        );
      }
    }
    const compass = host.parentElement?.querySelector<HTMLElement>(".north-pointer");
    if (compass) compass.style.transform = "rotate(" + controls.getAzimuthalAngle() + "rad)";
  }
  function reset() {
    samplePoint = null;
    controls.target.copy(home);
    camera.position
      .copy(home)
      .addScaledVector(direction, extent * (camera.aspect < 0.95 ? 1.14 : 0.91));
    controls.update();
    draw();
  }
  function action(kind: CameraAction) {
    if (kind === "reset") return reset();
    const spherical = new THREE.Spherical().setFromVector3(
      camera.position.clone().sub(controls.target),
    );
    if (kind === "in" || kind === "out") spherical.radius *= kind === "in" ? 0.73 : 1 / 0.73;
    if (kind === "left" || kind === "right") spherical.theta += kind === "left" ? -0.41 : 0.41;
    if (kind === "tilt" || kind === "up") spherical.phi += kind === "tilt" ? 0.21 : -0.21;
    camera.position.setFromSpherical(spherical).add(controls.target);
    controls.update();
  }
  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight);
    draw();
  }
  function clear() {
    for (const layer of layers.children) {
      if (layer instanceof THREE.LineSegments) {
        layer.geometry.dispose();
        layer.material.dispose();
      }
    }
    layers.clear();
  }
  function plot(points: Marker[], trails: Trail[], tracks: Position[][]) {
    clear();
    markers.length = 0;
    for (const p of points) {
      const anchor = place(...frame.pixel(p.latitude, p.longitude), 3);
      markers.push(anchor || new THREE.Vector3(NaN, NaN, NaN));
    }
    function segments(values: number[], color: number) {
      if (!values.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(values, 3));
      layers.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color })));
    }
    function path(route: Position[], output: number[]) {
      for (let index = 1; index < route.length; index++) {
        const [a, b] = frame.pixel(...route[index - 1]),
          [x, z] = frame.pixel(...route[index]);
        if (
          Math.max(a, x) < 0 ||
          Math.min(a, x) >= side ||
          Math.max(b, z) < 0 ||
          Math.min(b, z) >= side
        )
          continue;
        const steps = Math.min(1500, Math.max(1, Math.ceil(2 * Math.hypot(a - x, b - z))));
        let prev = place(a, b, 7);
        for (let j = 1; j <= steps; j++) {
          const next = place(a + ((x - a) * j) / steps, b + ((z - b) * j) / steps, 7);
          if (prev && next) output.push(prev.x, prev.y, prev.z, next.x, next.y, next.z);
          prev = next;
        }
      }
    }
    const hiking: number[] = [],
      route: number[] = [];
    for (const [w, s, e, n, line] of trails) {
      const [left, top] = frame.pixel(n, w);
      const [right, bottom] = frame.pixel(s, e);
      if (left < side && top < side && right >= 0 && bottom >= 0) path(decodeTrail(line), hiking);
    }
    for (const track of tracks) path(track, route);
    segments(hiking, 0xff7c36);
    segments(route, 0x05f6ff);
    const current = points[0];
    const accuracy = current?.accuracyMeters;
    if (accuracy && accuracy > 0) {
      const [x, z] = frame.pixel(current.latitude, current.longitude);
      const ring: number[] = [];
      const steps = Math.min(1200, Math.max(96, Math.ceil((accuracy / frame.scale) * 9)));
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= steps; i++) {
        const a = (i * Math.PI * 2) / steps;
        const next = place(
          x + (Math.cos(a) * accuracy) / frame.scale,
          z + (Math.sin(a) * accuracy) / frame.scale,
          5,
        );
        if (prev && next) ring.push(prev.x, prev.y, prev.z, next.x, next.y, next.z);
        prev = next;
      }
      segments(ring, 0xfeea58);
    }
    draw();
  }
  const observer = new ResizeObserver(resize);
  function dispose() {
    observer.disconnect();
    controls.removeEventListener("change", draw);
    controls.dispose();
    clear();
    mountain.geometry.dispose();
    mountain.material.dispose();
    host.removeEventListener("pointerdown", start);
    host.removeEventListener("pointerup", inspect);
    renderer.dispose?.();
    renderer.canvas.remove();
  }
  try {
    resize();
    reset();
    observer.observe(host);
    controls.addEventListener("change", draw);
  } catch (error) {
    dispose();
    throw error;
  }
  return { plot, action, dispose };
}
