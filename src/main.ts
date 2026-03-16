import { noise2D, seed } from "./noise";

// --- Color palettes ---
const PALETTES = [
  // Cosmic nebula
  ["#ff006e", "#8338ec", "#3a86ff", "#fb5607", "#ffbe0b"],
  // Ocean depths
  ["#0077b6", "#00b4d8", "#90e0ef", "#caf0f8", "#03045e"],
  // Sunset fire
  ["#ff6b35", "#f7c59f", "#efefd0", "#004e89", "#1a659e"],
  // Aurora
  ["#06d6a0", "#118ab2", "#073b4c", "#ffd166", "#ef476f"],
  // Neon night
  ["#f72585", "#7209b7", "#3a0ca3", "#4361ee", "#4cc9f0"],
  // Lavender dream
  ["#e0aaff", "#c77dff", "#9d4edd", "#7b2cbf", "#5a189a"],
  // Forest
  ["#606c38", "#283618", "#fefae0", "#dda15e", "#bc6c25"],
  // Cyberpunk
  ["#f0f", "#0ff", "#ff0", "#f0f8", "#00ffcc"],
  // Blood moon
  ["#590d22", "#800f2f", "#a4133c", "#c9184a", "#ff4d6d"],
  // Deep sea bioluminescence
  ["#00f5d4", "#00bbf9", "#9b5de5", "#f15bb5", "#fee440"],
];

// --- Config ---
const DEFAULT_PARTICLE_COUNT = 6000;
const NOISE_SCALE = 0.003;
const DEFAULT_SPEED = 1.5;
const FADE_ALPHA = 0.025;
const MOUSE_RADIUS = 180;
const MOUSE_STRENGTH = 2.5;
const PARTICLE_MAX_LIFE = 400;
const PARTICLE_MIN_LIFE = 150;

let particleCount = DEFAULT_PARTICLE_COUNT;
let speedMultiplierGlobal = 1.0;
let turbulence = 1.0;

// --- State ---
let width = 0;
let height = 0;
let paletteIndex = 0;
let targetPaletteIndex = 0;
let paletteBlend = 1.0; // 1.0 = fully at current palette
let zOff = 0;
const mouse = { x: -9999, y: -9999, down: false, px: -9999, py: -9999, vx: 0, vy: 0 };

// Edge field data
let edgeAngles: Float32Array | null = null;
let edgeMagnitudes: Float32Array | null = null;
let attractX: Float32Array | null = null;
let attractY: Float32Array | null = null;
let fieldW = 0;
let fieldH = 0;

const canvas = document.getElementById("canvas") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;

// Vignette canvas (cached)
let vignetteCanvas: HTMLCanvasElement | null = null;

function createVignette() {
  vignetteCanvas = document.createElement("canvas");
  vignetteCanvas.width = width;
  vignetteCanvas.height = height;
  const vCtx = vignetteCanvas.getContext("2d")!;
  const cx = width / 2;
  const cy = height / 2;
  const r = Math.max(width, height) * 0.7;
  const grad = vCtx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(0.7, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.6)");
  vCtx.fillStyle = grad;
  vCtx.fillRect(0, 0, width, height);
}

function resize() {
  width = canvas.width = window.innerWidth;
  height = canvas.height = window.innerHeight;
  ctx.fillStyle = "#050510";
  ctx.fillRect(0, 0, width, height);
  createVignette();
}
window.addEventListener("resize", resize);
resize();

// --- Particles ---
interface Particle {
  x: number;
  y: number;
  color: string;
  nextColor: string;
  speed: number;
  life: number;
  maxLife: number;
  size: number;
}

function palette() {
  return PALETTES[paletteIndex % PALETTES.length];
}

function targetPalette() {
  return PALETTES[targetPaletteIndex % PALETTES.length];
}

function hexToRgb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b];
}

function lerpColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

function randomParticle(): Particle {
  const colors = palette();
  const tColors = targetPalette();
  const ci = Math.floor(Math.random() * colors.length);
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    color: colors[ci],
    nextColor: tColors[ci % tColors.length],
    speed: DEFAULT_SPEED * (0.4 + Math.random() * 0.8),
    life: Math.floor(Math.random() * PARTICLE_MAX_LIFE), // stagger initial life
    maxLife: PARTICLE_MIN_LIFE + Math.floor(Math.random() * (PARTICLE_MAX_LIFE - PARTICLE_MIN_LIFE)),
    size: 0.5 + Math.random() * 1.5,
  };
}

function respawnParticle(p: Particle) {
  const colors = palette();
  const tColors = targetPalette();
  const ci = Math.floor(Math.random() * colors.length);
  p.x = Math.random() * width;
  p.y = Math.random() * height;
  p.color = colors[ci];
  p.nextColor = tColors[ci % tColors.length];
  p.speed = DEFAULT_SPEED * (0.4 + Math.random() * 0.8);
  p.life = 0;
  p.maxLife = PARTICLE_MIN_LIFE + Math.floor(Math.random() * (PARTICLE_MAX_LIFE - PARTICLE_MIN_LIFE));
  p.size = 0.5 + Math.random() * 1.5;
}

const particles: Particle[] = [];
for (let i = 0; i < particleCount; i++) {
  particles.push(randomParticle());
}

function setParticleCount(count: number) {
  particleCount = count;
  while (particles.length < count) {
    particles.push(randomParticle());
  }
  if (particles.length > count) {
    particles.length = count;
  }
}

function setSpeed(speed: number) {
  speedMultiplierGlobal = speed / DEFAULT_SPEED;
  for (const p of particles) {
    p.speed = speed * (0.4 + Math.random() * 0.8);
  }
}

function cyclePalette() {
  targetPaletteIndex = (paletteIndex + 1) % PALETTES.length;
  paletteBlend = 0;
  const tColors = targetPalette();
  for (const p of particles) {
    const ci = Math.floor(Math.random() * tColors.length);
    p.nextColor = tColors[ci];
  }
}

// --- Image processing ---

function boxBlur(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const dst = new Float32Array(w * h);
  const tmp = new Float32Array(w * h);
  const diam = radius * 2 + 1;

  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -radius; x <= radius; x++) {
      sum += src[y * w + Math.max(0, Math.min(x, w - 1))];
    }
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / diam;
      const addIdx = Math.min(x + radius + 1, w - 1);
      const remIdx = Math.max(x - radius, 0);
      sum += src[y * w + addIdx] - src[y * w + remIdx];
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) {
      sum += tmp[Math.max(0, Math.min(y, h - 1)) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / diam;
      const addIdx = Math.min(y + radius + 1, h - 1);
      const remIdx = Math.max(y - radius, 0);
      sum += tmp[addIdx * w + x] - tmp[remIdx * w + x];
    }
  }

  return dst;
}

// Core edge detection pipeline — accepts raw pixel data at viewport resolution
function processEdgeField(data: Uint8ClampedArray, w: number, h: number) {
  fieldW = w;
  fieldH = h;

  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }

  const blurred = boxBlur(gray, w, h, 2);

  const rawMag = new Float32Array(w * h);
  const rawAngles = new Float32Array(w * h);
  let maxMag = 0;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const tl = blurred[(y - 1) * w + (x - 1)];
      const tc = blurred[(y - 1) * w + x];
      const tr = blurred[(y - 1) * w + (x + 1)];
      const ml = blurred[y * w + (x - 1)];
      const mr = blurred[y * w + (x + 1)];
      const bl = blurred[(y + 1) * w + (x - 1)];
      const bc = blurred[(y + 1) * w + x];
      const br = blurred[(y + 1) * w + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;

      const mag = Math.sqrt(gx * gx + gy * gy);
      if (mag > maxMag) maxMag = mag;
      rawMag[idx] = mag;
      rawAngles[idx] = Math.atan2(gx, -gy);
    }
  }

  if (maxMag > 0) {
    for (let i = 0; i < w * h; i++) rawMag[i] /= maxMag;
  }

  const threshold = 0.1;
  for (let i = 0; i < w * h; i++) {
    rawMag[i] = rawMag[i] < threshold ? 0 : (rawMag[i] - threshold) / (1 - threshold);
  }

  edgeAngles = rawAngles;
  edgeMagnitudes = rawMag;

  const blurredMag = boxBlur(boxBlur(boxBlur(rawMag, w, h, 12), w, h, 12), w, h, 12);

  attractX = new Float32Array(w * h);
  attractY = new Float32Array(w * h);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const ddx = blurredMag[idx + 1] - blurredMag[idx - 1];
      const ddy = blurredMag[(y + 1) * w + x] - blurredMag[(y - 1) * w + x];
      attractX![idx] = ddx;
      attractY![idx] = ddy;
    }
  }

  let edgeSum = 0;
  for (let i = 0; i < w * h; i++) {
    edgeSum += rawMag[i];
  }
  const autoCount = Math.min(80000, Math.max(5000, Math.round(edgeSum / 3)));
  setParticleCount(autoCount);
  particleSlider.value = String(autoCount);
  particleVal.textContent = String(autoCount);

  ctx.fillStyle = "#050510";
  ctx.fillRect(0, 0, width, height);
}

function processImage(img: HTMLImageElement) {
  const MAX_DIM = 512;
  const imgScale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
  const iw = Math.floor(img.width * imgScale);
  const ih = Math.floor(img.height * imgScale);

  const fitScale = Math.min(width / iw, height / ih) * 0.8;
  const sw = Math.floor(iw * fitScale);
  const sh = Math.floor(ih * fitScale);

  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offCtx = offscreen.getContext("2d")!;
  offCtx.fillStyle = "#000";
  offCtx.fillRect(0, 0, width, height);

  const ox = Math.floor((width - sw) / 2);
  const oy = Math.floor((height - sh) / 2);
  offCtx.drawImage(img, ox, oy, sw, sh);

  const imageData = offCtx.getImageData(0, 0, width, height);
  processEdgeField(imageData.data, width, height);
}

function processText(text: string) {
  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const offCtx = offscreen.getContext("2d")!;

  offCtx.fillStyle = "#000";
  offCtx.fillRect(0, 0, width, height);

  // Auto-size: shrink font until text fits within 90% of viewport width
  const maxWidth = width * 0.9;
  let fontSize = Math.min(height * 0.45, 400);
  offCtx.font = `900 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;

  while (offCtx.measureText(text).width > maxWidth && fontSize > 40) {
    fontSize -= 4;
    offCtx.font = `900 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  }

  offCtx.fillStyle = "#fff";
  offCtx.textAlign = "center";
  offCtx.textBaseline = "middle";
  offCtx.fillText(text, width / 2, height / 2);

  const imageData = offCtx.getImageData(0, 0, width, height);
  processEdgeField(imageData.data, width, height);
}

function clearEdgeField() {
  edgeAngles = null;
  edgeMagnitudes = null;
  attractX = null;
  attractY = null;
  setParticleCount(DEFAULT_PARTICLE_COUNT);
  const ps = document.getElementById("particle-slider") as HTMLInputElement;
  const pv = document.getElementById("particle-val") as HTMLSpanElement;
  ps.value = String(DEFAULT_PARTICLE_COUNT);
  pv.textContent = String(DEFAULT_PARTICLE_COUNT);
  ctx.fillStyle = "#050510";
  ctx.fillRect(0, 0, width, height);
}

function loadImageFromSource(src: string) {
  const img = new Image();
  img.onload = () => processImage(img);
  img.src = src;
}

function handleFile(file: File) {
  if (!file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    if (e.target?.result) loadImageFromSource(e.target.result as string);
  };
  reader.readAsDataURL(file);
}

// --- Image UI events ---

const fileInput = document.getElementById("file-input") as HTMLInputElement;
fileInput.addEventListener("change", () => {
  if (fileInput.files?.[0]) handleFile(fileInput.files[0]);
  fileInput.value = "";
});

document.getElementById("clear-image")!.addEventListener("click", clearEdgeField);

// --- Text UI events ---

const textInput = document.getElementById("text-input") as HTMLInputElement;
const textApply = document.getElementById("text-apply") as HTMLButtonElement;

function applyText() {
  const text = textInput.value.trim();
  if (!text) return;
  processText(text);
  textInput.blur();
}

textApply.addEventListener("click", applyText);
textInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    applyText();
  }
  // Stop space/R from triggering palette change or trail clear while typing
  e.stopPropagation();
});

document.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) handleFile(file);
      e.preventDefault();
      break;
    }
  }
});

const dropOverlay = document.getElementById("drop-overlay")!;
let dragCounter = 0;

document.addEventListener("dragenter", (e) => {
  e.preventDefault();
  dragCounter++;
  dropOverlay.classList.add("active");
});
document.addEventListener("dragleave", (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    dropOverlay.classList.remove("active");
  }
});
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.classList.remove("active");
  if (e.dataTransfer?.files?.[0]) handleFile(e.dataTransfer.files[0]);
});

// --- Mouse events ---
canvas.addEventListener("mousemove", (e) => {
  mouse.vx = e.clientX - mouse.x;
  mouse.vy = e.clientY - mouse.y;
  mouse.px = mouse.x;
  mouse.py = mouse.y;
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});
canvas.addEventListener("mouseleave", () => {
  mouse.x = mouse.y = -9999;
  mouse.down = false;
});
canvas.addEventListener("mousedown", (e) => {
  mouse.down = true;
  if (!e.shiftKey) {
    cyclePalette();
  }
});
canvas.addEventListener("mouseup", () => {
  mouse.down = false;
});

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  mouse.x = t.clientX;
  mouse.y = t.clientY;
  mouse.down = true;
  cyclePalette();
});
canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  mouse.vx = t.clientX - mouse.x;
  mouse.vy = t.clientY - mouse.y;
  mouse.px = mouse.x;
  mouse.py = mouse.y;
  mouse.x = t.clientX;
  mouse.y = t.clientY;
});
canvas.addEventListener("touchend", () => {
  mouse.down = false;
  mouse.x = mouse.y = -9999;
});

// --- Keyboard shortcuts ---
document.addEventListener("keydown", (e) => {
  // Ignore shortcuts while typing in text input
  if (document.activeElement === textInput) return;

  if (e.code === "Space") {
    e.preventDefault();
    cyclePalette();
  } else if (e.code === "KeyR") {
    ctx.fillStyle = "#050510";
    ctx.fillRect(0, 0, width, height);
  }
});

// --- Mouse trail spawner ---
function spawnMouseTrailParticles() {
  if (mouse.x < 0 || mouse.y < 0) return;
  const speed = Math.sqrt(mouse.vx * mouse.vx + mouse.vy * mouse.vy);
  if (speed < 2) return;

  const count = Math.min(Math.floor(speed / 3), 8);
  const colors = palette();
  const tColors = targetPalette();

  for (let i = 0; i < count; i++) {
    if (particles.length >= particleCount + 200) break; // soft cap for trail particles
    const ci = Math.floor(Math.random() * colors.length);
    const spread = 20;
    particles.push({
      x: mouse.x + (Math.random() - 0.5) * spread,
      y: mouse.y + (Math.random() - 0.5) * spread,
      color: colors[ci],
      nextColor: tColors[ci % tColors.length],
      speed: DEFAULT_SPEED * (0.6 + Math.random() * 1.0) * speedMultiplierGlobal,
      life: 0,
      maxLife: 60 + Math.floor(Math.random() * 80),
      size: 1.0 + Math.random() * 2.0,
    });
  }
}

// --- Animation loop ---
let frameCount = 0;

function update() {
  // Palette transition
  if (paletteBlend < 1.0) {
    paletteBlend = Math.min(1.0, paletteBlend + 0.015);
    if (paletteBlend >= 1.0) {
      paletteIndex = targetPaletteIndex;
      for (const p of particles) {
        p.color = p.nextColor;
      }
    }
  }

  // Fade with dark background
  ctx.fillStyle = `rgba(5, 5, 16, ${FADE_ALPHA})`;
  ctx.fillRect(0, 0, width, height);

  zOff += 0.0006;
  frameCount++;

  // Spawn mouse trail particles
  spawnMouseTrailParticles();

  const hasField = edgeAngles && edgeMagnitudes && attractX && attractY;

  // Enable additive blending for glow
  ctx.globalCompositeOperation = "lighter";

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];

    // Life cycle
    p.life++;
    if (p.life >= p.maxLife) {
      // Remove trail particles (beyond count), respawn normal ones
      if (i >= particleCount) {
        particles.splice(i, 1);
        continue;
      }
      respawnParticle(p);
    }

    // Life-based alpha: fade in and out
    const lifeRatio = p.life / p.maxLife;
    const fadeIn = Math.min(lifeRatio * 5, 1); // quick fade in
    const fadeOut = Math.min((1 - lifeRatio) * 4, 1); // fade out near end
    const lifeAlpha = fadeIn * fadeOut;

    // Base flow angle from noise with turbulence
    const noiseVal = noise2D(
      p.x * NOISE_SCALE * turbulence,
      p.y * NOISE_SCALE * turbulence + zOff
    );
    let angle = noiseVal * Math.PI * 4 * turbulence;
    let speedMul = 1;
    let lineW = p.size;

    if (hasField) {
      const ex = Math.floor(p.x);
      const ey = Math.floor(p.y);

      if (ex >= 1 && ex < fieldW - 1 && ey >= 1 && ey < fieldH - 1) {
        const idx = ey * fieldW + ex;
        const mag = edgeMagnitudes![idx];
        const ax = attractX![idx];
        const ay = attractY![idx];
        const attractMag = Math.sqrt(ax * ax + ay * ay);

        if (mag > 0.01) {
          const edgeAngle = edgeAngles![idx];
          const blend = Math.min(mag * 1.5, 1);
          angle = angle * (1 - blend) + edgeAngle * blend;
          speedMul = Math.max(0.05, 1 - mag * 0.95);
          lineW = p.size + mag * 1.5;
        } else if (attractMag > 0.0001) {
          const attractAngle = Math.atan2(ay, ax);
          const attractBlend = Math.min(attractMag * 8, 0.7);
          angle = angle * (1 - attractBlend) + attractAngle * attractBlend;
          speedMul = 1 + attractMag * 2;
        }
      }
    }

    // Mouse influence
    const dx = mouse.x - p.x;
    const dy = mouse.y - p.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < MOUSE_RADIUS && dist > 0) {
      const force = (1 - dist / MOUSE_RADIUS) * MOUSE_STRENGTH;
      if (mouse.down) {
        // Attract + swirl
        const attractAngle = Math.atan2(dy, dx);
        angle += attractAngle * force;
        speedMul *= 1 + force * 0.5;
      } else {
        // Repel + gentle swirl
        const repelAngle = Math.atan2(dy, dx);
        angle -= repelAngle * force * 0.5;
        // Add a slight tangential component for swirl effect
        angle += (Math.PI * 0.3) * force * 0.3;
      }
    }

    const spd = p.speed * speedMul * speedMultiplierGlobal;
    const vx = Math.cos(angle) * spd;
    const vy = Math.sin(angle) * spd;

    // Determine color with palette blending
    let drawColor: string;
    if (paletteBlend < 1.0) {
      drawColor = lerpColor(p.color, p.nextColor, paletteBlend);
    } else {
      drawColor = p.color;
    }

    // Apply life alpha to color
    const alpha = lifeAlpha * (0.4 + p.size * 0.2);
    const [cr, cg, cb] = hexToRgb(drawColor.startsWith("#") ? drawColor : "#ffffff");

    ctx.beginPath();
    ctx.moveTo(p.x, p.y);

    p.x += vx;
    p.y += vy;

    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = `rgba(${cr},${cg},${cb},${alpha})`;
    ctx.lineWidth = lineW;
    ctx.lineCap = "round";
    ctx.stroke();

    // Wrap around edges
    if (p.x < 0) p.x = width;
    if (p.x > width) p.x = 0;
    if (p.y < 0) p.y = height;
    if (p.y > height) p.y = 0;
  }

  // Reset composite operation
  ctx.globalCompositeOperation = "source-over";

  // Draw vignette overlay every few frames (performance)
  if (vignetteCanvas && frameCount % 3 === 0) {
    ctx.drawImage(vignetteCanvas, 0, 0);
  }

  // Reset mouse velocity
  mouse.vx *= 0.8;
  mouse.vy *= 0.8;

  requestAnimationFrame(update);
}

// --- Sliders ---
const particleSlider = document.getElementById("particle-slider") as HTMLInputElement;
const speedSlider = document.getElementById("speed-slider") as HTMLInputElement;
const turbulenceSlider = document.getElementById("turbulence-slider") as HTMLInputElement;
const particleVal = document.getElementById("particle-val") as HTMLSpanElement;
const speedVal = document.getElementById("speed-val") as HTMLSpanElement;
const turbulenceVal = document.getElementById("turbulence-val") as HTMLSpanElement;

particleSlider.addEventListener("input", () => {
  const count = parseInt(particleSlider.value, 10);
  particleVal.textContent = String(count);
  setParticleCount(count);
});

speedSlider.addEventListener("input", () => {
  const speed = parseFloat(speedSlider.value);
  speedVal.textContent = speed.toFixed(1);
  setSpeed(speed);
});

turbulenceSlider.addEventListener("input", () => {
  const t = parseFloat(turbulenceSlider.value);
  turbulenceVal.textContent = t.toFixed(1);
  turbulence = t;
});

seed(42);
requestAnimationFrame(update);
