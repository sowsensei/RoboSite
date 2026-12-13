// Orthographic projection and a depth buffer work on school PCs without WebGL.
export async function readMesh(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Не удалось открыть модель");
  const file = new DataView(await response.arrayBuffer());
  const count = file.getUint32(80, true);
  if (!count || count * 50 + 84 !== file.byteLength) throw new Error("Неизвестный формат модели");
  const triangles = new Float32Array(count * 12);
  const colors = file.getUint32(4) === 0x52474220 ? new Uint16Array(count) : null;
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    if (colors) colors[i] = file.getUint16(84 + i * 50 + 48, true);
    // Each binary STL record holds one normal, three vertices and two extra bytes.
    for (let k = 0; k < 12; k++) {
      const value = file.getFloat32(84 + i * 50 + k * 4, true);
      triangles[i * 12 + k] = value;
      if (k < 3) continue;
      const axis = k % 3;
      low[axis] = Math.min(low[axis], value);
      high[axis] = Math.max(high[axis], value);
    }
  }
  let radius = 0;
  for (let i = 3; i < triangles.length; i += 3) {
    if (i % 12 === 0) continue;
    for (let j = 0; j < 3; j++) triangles[i + j] -= (low[j] + high[j]) / 2;
    radius = Math.max(radius, Math.hypot(triangles[i], triangles[i + 1], triangles[i + 2]));
  }
  return { triangles, colors, radius, top: (high[2]-low[2])/2 };
}

export function renderer(canvas) {
  const context = canvas.getContext("2d");
  let frame, depth;
  return function draw(mesh, yaw, elevation, zoom, panX, panY) {
    const w = canvas.width,
      h = canvas.height;
    if (!w || !h) return;
    if (!frame || frame.width !== w || frame.height !== h) {
      frame = context.createImageData(w, h);
      depth = new Float32Array(w * h);
    }
    depth.fill(-Infinity);
    const pixels = frame.data;
    pixels.fill(0);
    const scale = (Math.min(w, h) * 0.44 * zoom) / mesh.radius;
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      a = Math.cos(elevation),
      b = Math.sin(elevation);
    const data = mesh.triangles;
    const coords = new Float64Array(9);
    for (let i = 0; i < data.length; i += 12) {
      const nx = c * data[i] + s * data[i + 1];
      const toward = s * data[i] - c * data[i + 1];
      const ny = a * data[i + 2] - b * toward;
      const nz = a * toward + b * data[i + 2];
      if (nz <= 0) continue;
      for (let j = 0; j < 9; j += 3) {
        const x = data[i + j + 3],
          y = data[i + j + 4],
          z = data[i + j + 5];
        const horizontal = s * x - c * y;
        coords[j] = w * (0.5 + panX) + scale * (c * x + s * y);
        coords[j + 1] = h * (0.5 + panY) + scale * (b * horizontal - a * z);
        coords[j + 2] = a * horizontal + b * z;
      }
      const light = Math.max(0, -0.46 * nx + 0.78 * ny + 0.42 * nz);
      const rim = Math.pow(1 - Math.min(1, nz), 3);
      const shine = Math.pow(Math.max(0, -0.27 * nx + 0.46 * ny + 0.84 * nz), 24);
      // Highlight the raised faces in the preview, including when viewed straight down.
      const accent = mesh.relief && Math.min(data[i+5],data[i+8],data[i+11]) > mesh.top - mesh.relief + 0.001;
      const rgb = mesh.colors?.[i / 12];
      const shade = (0.53 + 0.52 * light) * 255 / 31;
      const gloss = 18 * rim + 36 * shine;
      const red = rgb ? ((rgb >> 10) & 31) * shade + gloss : accent ? 30 + light * 20 : 166 + 90 * light + 18 * rim;
      const green = rgb ? ((rgb >> 5) & 31) * shade + gloss : accent ? 46 + light * 24 : 67 + 93 * light + 24 * rim + 24 * shine;
      const blue = rgb ? (rgb & 31) * shade + gloss : accent ? 58 + light * 28 : 19 + 49 * light + 32 * rim + 45 * shine;
      const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = coords;
      const ux = x1 - x0,
        uy = y1 - y0,
        vx = x2 - x0,
        vy = y2 - y0;
      const area = ux * vy - uy * vx;
      if (Math.abs(area) < 1e-8) continue;
      const left = Math.max(0, Math.ceil(Math.min(x0, x1, x2)));
      const right = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2)));
      const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2)));
      const bottom = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2)));
      for (let y = top; y <= bottom; y++) {
        for (let x = left; x <= right; x++) {
          const u = ((x - x0) * vy - (y - y0) * vx) / area;
          const v = ((y - y0) * ux - (x - x0) * uy) / area;
          if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
          const z = z0 + u * (z1 - z0) + v * (z2 - z0);
          const index = y * w + x;
          if (z <= depth[index]) continue;
          depth[index] = z;
          pixels[index * 4] = red;
          pixels[index * 4 + 1] = green;
          pixels[index * 4 + 2] = blue;
          pixels[index * 4 + 3] = 255;
        }
      }
    }
    context.putImageData(frame, 0, 0);
  };
}
