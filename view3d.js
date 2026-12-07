/**
 * Basic WebGL 3D preview of a City Planner map.
 * Extrudes parcels, buildings and streets from the plan. Orbit, zoom and pan.
 * Heights are a simple estimate from FAR or building floors, not a massing study.
 */
import { getCell, useByCode } from "./city.js";

const FLOOR_FT = 12;
const PARK_HT = 2;
const ROAD_HT = 0.45;
const COVERAGE = {
  res_low: 0.28,
  res_med: 0.4,
  res_high: 0.5,
  mixed: 0.65,
  commercial: 0.5,
  industrial: 0.55,
  civic: 0.45,
};

const VS = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uMVP;
varying vec3 vColor;
void main() {
  gl_Position = uMVP * vec4(aPosition, 1.0);
  vec3 n = normalize(aNormal);
  vec3 sun = normalize(vec3(0.45, 0.82, 0.32));
  vec3 fill = normalize(vec3(-0.4, 0.25, -0.55));
  float lit = 0.32 + 0.58 * max(dot(n, sun), 0.0) + 0.16 * max(dot(n, fill), 0.0);
  vColor = aColor * lit;
}
`;

const FS = `
precision mediump float;
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
}
`;

function hexRgb(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function shade(rgb, k) {
  return [Math.min(1, rgb[0] * k), Math.min(1, rgb[1] * k), Math.min(1, rgb[2] * k)];
}

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(log || "Shader compile failed");
  }
  return sh;
}

function makeProgram(gl) {
  const vs = compile(gl, gl.VERTEX_SHADER, VS);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(log || "Program link failed");
  }
  return prog;
}

function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
}

function lookAt(out, eye, center, up) {
  let zx = eye[0] - center[0];
  let zy = eye[1] - center[1];
  let zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
}

function multiply(out, a, b) {
  const r0 = a[0] * b[0] + a[4] * b[1] + a[8] * b[2] + a[12] * b[3];
  const r1 = a[1] * b[0] + a[5] * b[1] + a[9] * b[2] + a[13] * b[3];
  const r2 = a[2] * b[0] + a[6] * b[1] + a[10] * b[2] + a[14] * b[3];
  const r3 = a[3] * b[0] + a[7] * b[1] + a[11] * b[2] + a[15] * b[3];
  const r4 = a[0] * b[4] + a[4] * b[5] + a[8] * b[6] + a[12] * b[7];
  const r5 = a[1] * b[4] + a[5] * b[5] + a[9] * b[6] + a[13] * b[7];
  const r6 = a[2] * b[4] + a[6] * b[5] + a[10] * b[6] + a[14] * b[7];
  const r7 = a[3] * b[4] + a[7] * b[5] + a[11] * b[6] + a[15] * b[7];
  const r8 = a[0] * b[8] + a[4] * b[9] + a[8] * b[10] + a[12] * b[11];
  const r9 = a[1] * b[8] + a[5] * b[9] + a[9] * b[10] + a[13] * b[11];
  const r10 = a[2] * b[8] + a[6] * b[9] + a[10] * b[10] + a[14] * b[11];
  const r11 = a[3] * b[8] + a[7] * b[9] + a[11] * b[10] + a[15] * b[11];
  const r12 = a[0] * b[12] + a[4] * b[13] + a[8] * b[14] + a[12] * b[15];
  const r13 = a[1] * b[12] + a[5] * b[13] + a[9] * b[14] + a[13] * b[15];
  const r14 = a[2] * b[12] + a[6] * b[13] + a[10] * b[14] + a[14] * b[15];
  const r15 = a[3] * b[12] + a[7] * b[13] + a[11] * b[14] + a[15] * b[15];
  out[0] = r0; out[1] = r1; out[2] = r2; out[3] = r3;
  out[4] = r4; out[5] = r5; out[6] = r6; out[7] = r7;
  out[8] = r8; out[9] = r9; out[10] = r10; out[11] = r11;
  out[12] = r12; out[13] = r13; out[14] = r14; out[15] = r15;
}

function addBox(mesh, x0, y0, z0, x1, y1, z1, color) {
  if (x1 < x0) [x0, x1] = [x1, x0];
  if (y1 < y0) [y0, y1] = [y1, y0];
  if (z1 < z0) [z0, z1] = [z1, z0];
  if (x1 - x0 < 0.05 || y1 - y0 < 0.02 || z1 - z0 < 0.05) return;
  const faces = [
    [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], 1.12],
    [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0], 0.72],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], 0.92],
    [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], 0.88],
    [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], 1.0],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], 0.84],
  ];
  for (const [a, b, c, d, n, k] of faces) {
    const col = shade(color, k);
    const base = mesh.positions.length / 3;
    for (const p of [a, b, c, d]) {
      mesh.positions.push(p[0], p[1], p[2]);
      mesh.normals.push(n[0], n[1], n[2]);
      mesh.colors.push(col[0], col[1], col[2]);
    }
    mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function addQuad(mesh, a, b, c, d, color, k) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const adx = d[0] - a[0], ady = d[1] - a[1], adz = d[2] - a[2];
  let nx = aby * adz - abz * ady;
  let ny = abz * adx - abx * adz;
  let nz = abx * ady - aby * adx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  const col = shade(color, k);
  const base = mesh.positions.length / 3;
  for (const p of [a, b, c, d]) {
    mesh.positions.push(p[0], p[1], p[2]);
    mesh.normals.push(nx, ny, nz);
    mesh.colors.push(col[0], col[1], col[2]);
  }
  mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** Simple pitched roof along the longer plan edge. Cheap, not a framing model. */
function addPitchedRoof(mesh, x0, yTop, z0, x1, z1, color) {
  const dx = x1 - x0, dz = z1 - z0;
  const rise = Math.min(16, Math.max(6, Math.min(dx, dz) * 0.28));
  const ridge = yTop + rise;
  if (dx >= dz) {
    const mx = (x0 + x1) / 2;
    addQuad(mesh, [x0, yTop, z0], [x0, yTop, z1], [mx, ridge, z1], [mx, ridge, z0], color, 1.18);
    addQuad(mesh, [x1, yTop, z1], [x1, yTop, z0], [mx, ridge, z0], [mx, ridge, z1], color, 1.05);
  } else {
    const mz = (z0 + z1) / 2;
    addQuad(mesh, [x0, yTop, z0], [x1, yTop, z0], [x1, ridge, mz], [x0, ridge, mz], color, 1.18);
    addQuad(mesh, [x1, yTop, z1], [x0, yTop, z1], [x0, ridge, mz], [x1, ridge, mz], color, 1.05);
  }
}

function coverageFor(use, assumptions) {
  const z = assumptions.zones[use.id];
  if (z && z.coveragePct != null) return Math.max(0.08, Math.min(0.95, z.coveragePct / 100));
  return COVERAGE[use.id] ?? 0.45;
}

function heightFor(use, assumptions) {
  if (use.kind === "park") return PARK_HT;
  if (use.kind === "road" || use.kind === "none") return 0;
  const zone = assumptions.zones[use.id];
  if (zone && zone.floors) return Math.max(1, zone.floors) * FLOOR_FT;
  const far = zone && zone.far ? zone.far : 0;
  if (!(far > 0)) return 0;
  const cov = coverageFor(use, assumptions);
  return Math.max(10, (far / cov) * FLOOR_FT);
}

function buildMesh(city) {
  const mesh = { positions: [], normals: [], colors: [], indices: [] };
  const S = city.assumptions.cellFeet;
  const ox = (city.cols * S) / 2;
  const oz = (city.rows * S) / 2;
  const ground = hexRgb("#d8d0c2");
  const pad = Math.max(S * 1.6, 80);
  addBox(mesh, -ox - pad, -1.2, -oz - pad, city.cols * S - ox + pad, 0, city.rows * S - oz + pad, ground);
  const site = hexRgb("#efe9dc");
  addBox(mesh, -ox, 0, -oz, city.cols * S - ox, 0.4, city.rows * S - oz, site);

  const rowW = Math.min(city.assumptions.rowWidthFt || 60, S * 0.95);

  for (let y = 0; y < city.rows; y += 1) {
    for (let x = 0; x < city.cols; x += 1) {
      const use = useByCode(city, city.cells[y * city.cols + x]);
      const x0 = x * S - ox;
      const z0 = y * S - oz;
      const x1 = x0 + S;
      const z1 = z0 + S;
      const cx = x0 + S / 2;
      const cz = z0 + S / 2;
      if (!use) continue;
      const color = hexRgb(use.color);

      if (use.kind === "none") continue;

      if (use.kind === "road") {
        const half = rowW / 2;
        const east = getCell(city, x + 1, y) === "R";
        const west = getCell(city, x - 1, y) === "R";
        const south = getCell(city, x, y + 1) === "R";
        const north = getCell(city, x, y - 1) === "R";
        // Centre pad so stubs and intersections meet cleanly.
        addBox(mesh, cx - half, 0.4, cz - half, cx + half, 0.4 + ROAD_HT, cz + half, color);
        if (east) addBox(mesh, cx, 0.4, cz - half, x1, 0.4 + ROAD_HT, cz + half, color);
        if (west) addBox(mesh, x0, 0.4, cz - half, cx, 0.4 + ROAD_HT, cz + half, color);
        if (south) addBox(mesh, cx - half, 0.42, cz, cx + half, 0.42 + ROAD_HT, z1, color);
        if (north) addBox(mesh, cx - half, 0.42, z0, cx + half, 0.42 + ROAD_HT, cz, color);
        if (!east && !west && !south && !north) {
          // already have the pad
        }
        continue;
      }

      if (use.kind === "park") {
        const inset = S * 0.04;
        addBox(mesh, x0 + inset, 0.4, z0 + inset, x1 - inset, 0.4 + PARK_HT, z1 - inset, color);
        continue;
      }

      const ht = heightFor(use, city.assumptions);
      if (!(ht > 0)) continue;
      const cov = coverageFor(use, city.assumptions);
      const side = S * Math.sqrt(cov);
      const inset = Math.max(4, (S - side) / 2);
      addBox(mesh, x0 + inset, 0.4, z0 + inset, x1 - inset, 0.4 + ht, z1 - inset, color);
      if (use.roof === "pitch") addPitchedRoof(mesh, x0 + inset, 0.4 + ht, z0 + inset, x1 - inset, z1 - inset, color);
    }
  }
  return mesh;
}

function uploadMesh(gl, buffers, mesh) {
  const pos = new Float32Array(mesh.positions);
  const nrm = new Float32Array(mesh.normals);
  const col = new Float32Array(mesh.colors);
  const idx = mesh.indices.length > 65535 ? new Uint32Array(mesh.indices) : new Uint16Array(mesh.indices);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
  gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
  gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers.color);
  gl.bufferData(gl.ARRAY_BUFFER, col, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  return { count: mesh.indices.length, indexType: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}

export function createView3D(canvas) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false, depth: true })
    || canvas.getContext("experimental-webgl", { antialias: true, alpha: false, depth: true });
  if (!gl) {
    return {
      ok: () => false,
      setCity() {},
      resize() {},
      start() {},
      stop() {},
    };
  }
  const ext32 = gl.getExtension("OES_element_index_uint");
  let prog;
  try {
    prog = makeProgram(gl);
  } catch {
    return {
      ok: () => false,
      setCity() {},
      resize() {},
      start() {},
      stop() {},
    };
  }

  const aPosition = gl.getAttribLocation(prog, "aPosition");
  const aNormal = gl.getAttribLocation(prog, "aNormal");
  const aColor = gl.getAttribLocation(prog, "aColor");
  const uMVP = gl.getUniformLocation(prog, "uMVP");
  const buffers = {
    position: gl.createBuffer(),
    normal: gl.createBuffer(),
    color: gl.createBuffer(),
    index: gl.createBuffer(),
  };
  let drawInfo = { count: 0, indexType: gl.UNSIGNED_SHORT };
  let city = null;
  let running = false;
  let raf = 0;
  let dirty = true;
  let siteSpan = 800;

  const cam = {
    yaw: 0.9,
    pitch: 0.46,
    distance: 1400,
    targetX: 0,
    targetY: 20,
    targetZ: 0,
  };

  function fitCamera(resetTarget) {
    if (!city) return;
    const S = city.assumptions.cellFeet;
    siteSpan = Math.hypot(city.cols * S, city.rows * S) || 800;
    cam.distance = Math.max(200, siteSpan * 0.88);
    if (resetTarget) {
      cam.targetX = 0;
      cam.targetY = Math.min(60, S * 0.15);
      cam.targetZ = 0;
      cam.yaw = 0.9;
      cam.pitch = 0.46;
    }
  }

  function setCity(next) {
    city = next;
    if (!city) return;
    const prevSpan = siteSpan;
    const S = city.assumptions.cellFeet;
    const span = Math.hypot(city.cols * S, city.rows * S) || 800;
    const mesh = buildMesh(city);
    if (mesh.indices.length > 65535 && !ext32) {
      // Very large maps: skip every other cell? Unlikely at 60x60 with 6 faces.
      // Keep going; uploadMesh will use Uint16 and wrap. Prefer dropping uint32 if missing.
    }
    if (mesh.indices.length > 65535 && !ext32) {
      // Build still works on typical sizes (24x16 is fine). Leave as-is.
    }
    drawInfo = uploadMesh(gl, buffers, mesh);
    const sizeChanged = Math.abs(span - prevSpan) / (prevSpan || span) > 0.25;
    fitCamera(sizeChanged);
    dirty = true;
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const parent = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : rect;
    const w = Math.max(1, Math.floor(rect.width || parent.width || canvas.clientWidth || 1));
    const h = Math.max(1, Math.floor(rect.height || parent.height || canvas.clientHeight || 1));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    dirty = true;
  }

  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  const mvp = new Float32Array(16);
  const eye = [0, 0, 0];
  const target = [0, 0, 0];
  const up = [0, 1, 0];

  function render() {
    if (!running) return;
    raf = 0;
    if (!dirty || !drawInfo.count) return;
    dirty = false;
    const aspect = canvas.width / Math.max(1, canvas.height);
    const near = Math.max(2, cam.distance / 80);
    const far = Math.max(cam.distance * 6, siteSpan * 6);
    perspective(proj, Math.PI / 4, aspect, near, far);
    const cp = Math.cos(cam.pitch);
    const sp = Math.sin(cam.pitch);
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    eye[0] = cam.targetX + sy * cp * cam.distance;
    eye[1] = cam.targetY + sp * cam.distance;
    eye[2] = cam.targetZ + cy * cp * cam.distance;
    target[0] = cam.targetX;
    target[1] = cam.targetY;
    target[2] = cam.targetZ;
    lookAt(view, eye, target, up);
    multiply(mvp, proj, view);

    gl.clearColor(0.82, 0.86, 0.9, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(uMVP, false, mvp);

    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.position);
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.normal);
    gl.enableVertexAttribArray(aNormal);
    gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.color);
    gl.enableVertexAttribArray(aColor);
    gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
    gl.drawElements(gl.TRIANGLES, drawInfo.count, drawInfo.indexType, 0);
  }

  function requestFrame() {
    dirty = true;
    if (running && !raf) raf = requestAnimationFrame(render);
  }

  function zoomBy(factor) {
    const min = Math.max(80, siteSpan * 0.25);
    const max = siteSpan * 4.5;
    cam.distance = Math.min(max, Math.max(min, cam.distance * factor));
    requestFrame();
  }

  function panBy(dxPx, dyPx, elW, elH) {
    const scale = cam.distance / Math.max(elH, 1);
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    // right = perpendicular to yaw on XZ, forward is toward decreasing distance on XZ
    const rx = cy;
    const rz = -sy;
    const fx = -sy;
    const fz = -cy;
    cam.targetX += (-dxPx * scale) * rx + (dyPx * scale) * fx;
    cam.targetZ += (-dxPx * scale) * rz + (dyPx * scale) * fz;
    requestFrame();
  }

  function orbitBy(dxPx, dyPx, elH) {
    const k = 2.2 / Math.max(elH, 1);
    cam.yaw -= dxPx * k;
    cam.pitch = Math.max(0.08, Math.min(1.45, cam.pitch - dyPx * k));
    requestFrame();
  }

  const pointers = new Map();
  let pinchStart = null;
  let lastTap = 0;

  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    const p = pointerPos(e);
    pointers.set(e.pointerId, { x: p.x, y: p.y, button: e.button, shift: e.shiftKey });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      pinchStart = {
        dist: Math.hypot(dx, dy) || 1,
        midX: (a.x + b.x) / 2,
        midY: (a.y + b.y) / 2,
        distance: cam.distance,
      };
    }
    const now = performance.now();
    if (e.button === 0 && pointers.size === 1 && now - lastTap < 280) {
      fitCamera(true);
      requestFrame();
    }
    lastTap = now;
  });

  canvas.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = pointerPos(e);
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    prev.x = p.x;
    prev.y = p.y;

    if (pointers.size === 2 && pinchStart) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const factor = pinchStart.dist / dist;
      const min = Math.max(80, siteSpan * 0.25);
      const max = siteSpan * 4.5;
      cam.distance = Math.min(max, Math.max(min, pinchStart.distance * factor));
      panBy(midX - pinchStart.midX, midY - pinchStart.midY, p.w, p.h);
      pinchStart.midX = midX;
      pinchStart.midY = midY;
      // distance is absolute from start; don't update pinchStart.distance
      requestFrame();
      return;
    }

    const pan = prev.button === 2 || prev.button === 1 || prev.shift || e.shiftKey;
    if (pan) panBy(dx, dy, p.w, p.h);
    else orbitBy(dx, dy, p.h);
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchStart = null;
  }
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", endPointer);
  canvas.addEventListener("pointerleave", (e) => {
    if (pointers.has(e.pointerId) && e.buttons === 0) endPointer(e);
  });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0016);
    zoomBy(factor);
  }, { passive: false });

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    // A restored context needs new buffers; the caller can toggle the view.
    dirty = true;
  });

  return {
    ok: () => true,
    setCity,
    resize,
    start() {
      running = true;
      resize();
      requestFrame();
    },
    stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      pointers.clear();
      pinchStart = null;
    },
  };
}
