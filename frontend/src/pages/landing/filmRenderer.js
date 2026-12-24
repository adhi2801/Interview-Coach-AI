// frontend/src/pages/landing/filmRenderer.js
//
// The film's light: a few thousand particles in 3D that fly from one shape
// to the next, drawn by one small WebGL program.
//
//   - all movement is in the vertex shader; per frame, JS sets a few numbers
//   - the shapes are built one at a time between frames, so starting the
//     film never blocks scrolling
//   - if frames come slowly it draws fewer particles, and keeps that
//   - no WebGL, or a low-power device: returns null and the page plays the
//     story with the paper and captions alone

import { PALETTE_HEX, SHAPES, buildShape } from "./filmShapes";

// Which shape each of the six chapters shows, and where the camera stands.
const SHAPE_OF = [0, 1, 2, 2, 3, 4];
const YAW = [0, 0.14, 0, 0, 0, -0.34];
const PITCH = [0.3, 0.05, 0, 0, 0, 0.1];
const along = (list, s) => {
  const i = Math.min(list.length - 2, Math.floor(s));
  return list[i] + (list[i + 1] - list[i]) * (s - i);
};

const VERT = `
precision highp float;
attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2; attribute vec3 aP3; attribute vec3 aP4;
attribute vec4 aC; attribute float aC4; attribute vec4 aSeed;
uniform float uShot, uTime, uSize, uWide, uLoud;
uniform vec2 uScale, uOffset, uCam;
uniform vec3 uPal[8];
varying vec3 vCol;
varying float vAlpha;

vec3 P(float k) { return k < 0.5 ? aP0 : k < 1.5 ? aP1 : k < 2.5 ? aP2 : k < 3.5 ? aP3 : aP4; }
float C(float k) { return k < 0.5 ? aC.x : k < 1.5 ? aC.y : k < 2.5 ? aC.z : k < 3.5 ? aC.w : aC4; }
vec3 pal(float i) {
  vec3 c = uPal[0];
  for (int j = 1; j < 8; j++) { if (abs(i - float(j)) < 0.5) c = uPal[j]; }
  return c;
}
float ease(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0; }

// Height of the voice at a point of the field: a loud middle, quiet edges,
// syllables travelling away from you.
float terrain(vec3 p) {
  float x = p.x / uWide;
  float env = exp(-x * x * 1.1);
  float t = uTime * 1.5 + p.z * 2.6;
  float n = sin(x * 6.0 + t) * 0.5 + sin(x * 13.0 - t * 1.3) * 0.32 + sin(x * 27.0 + t * 1.9) * 0.18;
  return env * (0.06 + 0.95 * n * n + 0.25 * abs(n));
}

void main() {
  float i = min(floor(uShot), 3.0);
  float t = ease(clamp((uShot - i - aSeed.x * 0.3) / 0.7, 0.0, 1.0));
  vec3 a = P(i), b = P(i + 1.0);
  vec3 ca = pal(C(i)), cb = pal(C(i + 1.0));
  float field = i < 0.5 ? 1.0 - t : 0.0;
  if (i < 0.5) {
    float hgt = terrain(a);
    a.y = -0.62 + hgt * uLoud;
    ca = mix(ca, uPal[6], smoothstep(0.12, 0.4, hgt));
    ca = mix(ca, uPal[3], smoothstep(0.4, 0.85, hgt));
  }
  vec3 pos = mix(a, b, t);

  // In flight: swirl, and some of the cloud comes at the camera.
  float fly = sin(t * 3.14159);
  float spin = fly * (0.35 + 0.5 * aSeed.z);
  pos.xy = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * pos.xy;
  pos.z += fly * (aSeed.y * 1.5 - 0.35);
  pos.xy += vec2(sin(uTime * 0.7 + aSeed.y * 40.0), cos(uTime * 0.6 + aSeed.x * 40.0)) * (0.004 + 0.03 * fly);

  // Camera: turn, tilt, then perspective.
  float cy = cos(uCam.x), sy = sin(uCam.x), cp = cos(uCam.y), sp = sin(uCam.y);
  pos.xz = vec2(cy * pos.x + sy * pos.z, cy * pos.z - sy * pos.x);
  pos.yz = vec2(cp * pos.y - sp * pos.z, cp * pos.z + sp * pos.y);
  float near = 2.6 / max(0.35, 2.6 - pos.z);

  gl_Position = vec4(pos.xy * near * uScale + uOffset, 0.0, 1.0);
  gl_PointSize = min(uSize * near * (0.75 + aSeed.z * 0.75) * (1.0 + 0.5 * fly) * (1.0 + 0.55 * field), uSize * 5.0);
  vCol = mix(ca, cb, t);
  vAlpha = (0.6 + 0.4 * aSeed.w) * clamp(1.05 + pos.z * 0.36, 0.12, 1.0) * (1.0 + 0.35 * field);
}
`;

const FRAG = `
precision mediump float;
varying vec3 vCol;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = (smoothstep(0.26, 0.16, r) * 0.85 + smoothstep(0.5, 0.0, r) * 0.3) * vAlpha;
  gl_FragColor = vec4(vCol * a, a);
}
`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function lowPower() {
  const nav = typeof navigator === "undefined" ? {} : navigator;
  return Boolean(nav.connection?.saveData) || (nav.deviceMemory && nav.deviceMemory <= 2) ||
    (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2);
}

const between = (fn) => ("requestIdleCallback" in window ? window.requestIdleCallback(fn, { timeout: 200 }) : setTimeout(fn, 16));

// host: element to fill. read(): { chapter 0..5, px, py } each frame.
// measure(w, h): { cx, cy, w, h, page } of the stage. onFail: no picture.
export function createFilm(host, { read, measure, watch, still, onFail }) {
  if (lowPower()) { onFail(); return null; }
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 h-full w-full";
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "high-performance" });
  if (!gl) { onFail(); return null; }
  host.appendChild(canvas);

  const prog = gl.createProgram();
  [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  });
  gl.linkProgram(prog);

  const small = window.innerWidth < 768;
  const N = small ? 3400 : 9000;
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2);
  const U = {};
  const buffers = new Map();
  let stopped = false, raf = 0, on = false, ready = false, token = 0, key = "";

  const attr = (name, data, size) => {
    const loc = gl.getAttribLocation(prog, name);
    if (loc < 0) return;
    const b = buffers.get(name) || gl.createBuffer();
    buffers.set(name, b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };

  // One shape per idle slice; drawing starts when all are in place.
  function build(box) {
    const mine = ++token;
    const c = new Float32Array(N * 4), c4 = new Float32Array(N);
    const step = (k) => {
      if (stopped || mine !== token) return;
      const pts = buildShape(k, N, box);
      const a = new Float32Array(N * 3);
      pts.forEach((p, i) => { a.set([p[0], p[1], p[2]], i * 3); if (k < 4) c[i * 4 + k] = p[3]; else c4[i] = p[3]; });
      attr(`aP${k}`, a, 3);
      if (k + 1 < SHAPES.length) return void between(() => step(k + 1));
      attr("aC", c, 4);
      attr("aC4", c4, 1);
      ready = true;
      play();
    };
    between(() => step(0));
  }

  function resize() {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height || stopped) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const box = measure(width, height);
    gl.uniform2f(U.uScale, height / width, 1);
    gl.uniform2f(U.uOffset, box.cx, box.cy);
    gl.uniform1f(U.uWide, box.w);
    gl.uniform1f(U.uLoud, box.loud);
    gl.uniform1f(U.uSize, (small ? 5.2 : Math.min(6.6, 4 + height / 420)) * dpr);
    const next = [box.w, box.h, box.page.x, box.page.y, box.page.hw, box.page.hh].map((v) => Math.round(v * 40)).join();
    if (next !== key) { key = next; build(box); }
    play();
  }

  let s = read().chapter, px = 0, py = 0, share = 1, slow = 0, last = 0;
  const t0 = performance.now();
  function frame(now) {
    raf = 0;
    const r = read();
    const k = still ? 1 : 0.13; // eased, so the film glides after the scroll
    s += (r.chapter - s) * k;
    px += (r.px - px) * 0.06;
    py += (r.py - py) * 0.06;
    gl.uniform1f(U.uShot, along(SHAPE_OF, s));
    gl.uniform1f(U.uTime, still ? 0.8 : (now - t0) / 1000);
    gl.uniform2f(U.uCam, along(YAW, s) + px * 0.09, along(PITCH, s) + py * 0.05);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (ready) gl.drawArrays(gl.POINTS, 0, Math.floor(N * share));
    // Ten slow frames in a row: draw a third less, down to 40%.
    if (last && now - last > 30 && now - last < 400) slow += 1; else slow = 0;
    if (slow > 10 && share > 0.4) { share = Math.max(0.4, share * 0.66); slow = 0; }
    last = now;
    play();
  }
  function play() { if (!raf && on && !stopped && !document.hidden) raf = requestAnimationFrame(frame); }

  const onVisible = () => { last = 0; play(); };
  const onLost = (e) => { e.preventDefault(); stop(); onFail(); };
  document.addEventListener("visibilitychange", onVisible);
  canvas.addEventListener("webglcontextlost", onLost);

  let ro;
  // Let the driver finish compiling before asking about it: asking at once
  // makes the page wait for the compiler.
  const wait = gl.getExtension("KHR_parallel_shader_compile");
  (function begin(tries = 0) {
    if (stopped) return;
    if (wait && tries < 60 && !gl.getProgramParameter(prog, wait.COMPLETION_STATUS_KHR)) { setTimeout(() => begin(tries + 1), 16); return; }
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { stop(); onFail(); return; }
    gl.useProgram(prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE); // overlapping light adds up
    ["uShot", "uTime", "uSize", "uWide", "uLoud", "uScale", "uOffset", "uCam", "uPal"].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
    gl.uniform3fv(U.uPal, new Float32Array(PALETTE_HEX.flatMap(rgb)));
    const rand = new Float32Array(N * 4);
    for (let i = 0, v = 7; i < rand.length; i++) { v = (v * 16807) % 2147483647; rand[i] = v / 2147483647; }
    attr("aSeed", rand, 4);
    ro = new ResizeObserver(resize); // also fires once now
    ro.observe(host);
    ro.observe(watch); // the paper grows when its fonts arrive
  })();

  function stop() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    ro?.disconnect();
    document.removeEventListener("visibilitychange", onVisible);
    canvas.removeEventListener("webglcontextlost", onLost);
    buffers.forEach((b) => gl.deleteBuffer(b));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  }
  return { show(v) { on = v; last = 0; if (v) play(); }, stop };
}
