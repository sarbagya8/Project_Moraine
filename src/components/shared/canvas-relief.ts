import * as THREE from "three";

// Software rendering for devices without WebGL 2. Keep the mesh, camera, hit
// testing and overlays identical to the GPU view, including occlusion by ridges.
export function canvasRelief(mesh: THREE.BufferGeometry, layers: THREE.Group) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas rendering unavailable");
  const positions = mesh.getAttribute("position");
  const normals = mesh.getAttribute("normal");
  const indices = mesh.index!.array;
  const screen = new Float32Array(positions.count * 3);
  const colors = new Float32Array(screen.length);
  const light = new THREE.Vector3(-0.68, 0.66, -0.38).normalize();
  const p = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const { smoothstep } = THREE.MathUtils;
  const rock = new THREE.Color(0.62, 0.56, 0.49);
  const grass = new THREE.Color(0.54, 0.6, 0.38);
  const snow = new THREE.Color(0.93, 0.97, 1);
  const color = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const h = positions.getY(i);
    p.fromBufferAttribute(normals, i);
    const sun = Math.max(0, p.dot(light));
    color
      .setRGB(0.18, 0.34, 0.28)
      .lerp(grass, smoothstep(h, 1300, 3600))
      .lerp(rock, smoothstep(h, 3400, 4550))
      .lerp(snow, smoothstep(h, 4800, 5800) * smoothstep(p.y, 0.53, 0.87));
    colors[i * 3] = 255 * color.r * (0.44 + 0.66 * sun);
    colors[i * 3 + 1] = 255 * color.g * (0.53 + 0.55 * sun);
    colors[i * 3 + 2] = 255 * color.b * (0.63 + 0.44 * sun);
  }

  let image: ImageData;
  let depth: Float32Array;
  function setSize(width: number, height: number) {
    const scale = Math.min(window.devicePixelRatio, 1.5, Math.sqrt(800000 / (width * height)));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    image = ctx!.createImageData(canvas.width, canvas.height);
    depth = new Float32Array(canvas.width * canvas.height);
  }

  function project(point: THREE.Vector3) {
    point.applyMatrix4(matrix);
    point.x = ((point.x + 1) * canvas.width) / 2;
    point.y = ((1 - point.y) * canvas.height) / 2;
  }

  // Interpolate depth and shade at pixel centres using barycentric coordinates.
  function triangle(a: number, b: number, c: number) {
    const ax = screen[a],
      ay = screen[a + 1],
      az = screen[a + 2];
    const bx = screen[b],
      by = screen[b + 1],
      bz = screen[b + 2];
    const cx = screen[c],
      cy = screen[c + 1],
      cz = screen[c + 2];
    if (Math.max(az, bz, cz) > 1 || Math.min(az, bz, cz) < -1) return;
    const { width, height, data } = image;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x0 > x1 || y0 > y1) return;
    const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!det) return;
    const ux = (cy - ay) / det,
      uy = (ax - cx) / det,
      vx = (ay - by) / det,
      vy = (bx - ax) / det;
    for (let y = y0; y <= y1; y++) {
      let u = ux * (x0 + 0.5 - ax) + uy * (y + 0.5 - ay);
      let v = vx * (x0 + 0.5 - ax) + vy * (y + 0.5 - ay);
      for (let x = x0; x <= x1; x++, u += ux, v += vx) {
        const w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const i = y * width + x;
        const z = w * az + u * bz + v * cz;
        if (z >= depth[i]) continue;
        depth[i] = z;
        for (let k = 0; k < 3; k++)
          data[i * 4 + k] = w * colors[a + k] + u * colors[b + k] + v * colors[c + k];
        data[i * 4 + 3] = 255;
      }
    }
  }

  function render(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    depth.fill(1);
    image.data.fill(0);
    for (let i = 0; i < positions.count; i++) {
      project(p.fromBufferAttribute(positions, i));
      p.toArray(screen, 3 * i);
    }
    for (let i = 0; i < indices.length; i += 3)
      triangle(indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3);
    ctx!.putImageData(image, 0, 0);
    const end = new THREE.Vector3();
    for (const layer of layers.children) {
      if (!(layer instanceof THREE.LineSegments)) continue;
      const line = layer.geometry.getAttribute("position");
      ctx!.strokeStyle = layer.material.color.getStyle();
      ctx!.lineWidth = 1.5;
      ctx!.beginPath();
      for (let i = 0; i < line.count; i += 2) {
        project(p.fromBufferAttribute(line, i));
        project(end.fromBufferAttribute(line, i + 1));
        if (Math.max(p.z, end.z) > 1 || Math.min(p.z, end.z) < -1) continue;
        // Paths are already subdivided to at most half a terrain cell.
        const x = Math.floor((p.x + end.x) / 2),
          y = Math.floor((p.y + end.y) / 2);
        if (x < 0 || x >= image.width || y < 0 || y >= image.height) continue;
        if ((p.z + end.z) / 2 > depth[y * image.width + x] + 0.000002) continue;
        ctx!.moveTo(p.x, p.y);
        ctx!.lineTo(end.x, end.y);
      }
      ctx!.stroke();
    }
  }
  return { canvas, setSize, render };
}
