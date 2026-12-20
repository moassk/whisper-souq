import * as THREE from "three";

export interface SouqTextureSet {
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  stageStoneColor: THREE.CanvasTexture;
  stageStoneBump: THREE.CanvasTexture;
  stageStoneRoughness: THREE.CanvasTexture;
  plasterColor: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  upperPlasterColor: THREE.CanvasTexture;
  upperPlasterBump: THREE.CanvasTexture;
  woodColor: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  carpetColor: THREE.CanvasTexture;
  carpetRunnerColor: THREE.CanvasTexture;
  carpetBump: THREE.CanvasTexture;
  velvetColor: THREE.CanvasTexture;
  velvetBump: THREE.CanvasTexture;
  mashrabiyaColor: THREE.CanvasTexture;
  mashrabiyaBump: THREE.CanvasTexture;
  mosaicColor: THREE.CanvasTexture;
  mosaicBump: THREE.CanvasTexture;
  canopyStripeColor: THREE.CanvasTexture;
  skyDomeColor: THREE.CanvasTexture;
  goldDustTex: THREE.CanvasTexture;
  glowDiscTex: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  envMap: THREE.Texture | null;
  dispose: () => void;
}

export interface AvatarTextureSet {
  contactShadowTex: THREE.CanvasTexture;
  fabricBumpTex: THREE.CanvasTexture;
  hemGoldTrimTex: THREE.CanvasTexture;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function drawWrappedRect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  x: number,
  y: number,
  rw: number,
  rh: number
): void {
  for (const ox of [-w, 0, w]) {
    for (const oy of [-h, 0, h]) {
      const nx = x + ox;
      const ny = y + oy;
      if (nx + rw > 0 && nx < w && ny + rh > 0 && ny < h) {
        ctx.fillRect(nx, ny, rw, rh);
      }
    }
  }
}

function drawWrappedCircle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cx: number,
  cy: number,
  r: number
): void {
  for (const ox of [-w, 0, w]) {
    for (const oy of [-h, 0, h]) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx + r > 0 && nx - r < w && ny + r > 0 && ny - r < h) {
        ctx.beginPath();
        ctx.arc(nx, ny, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/**
 * توليد بلاط حجري رملي منحوت مع فواصل وحواف متعبة + خريطتي Bump و Roughness خطيتين
 */
function buildStoneCanvases(): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
  rough: HTMLCanvasElement;
} {
  const size = 512;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const [roughC, rCtx] = makeCanvas(size, size);
  const rand = mulberry32(104729);

  // خلفية المونة (الفواصل الحجرية)
  cCtx.fillStyle = "#523d2b";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#262626";
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#ececec"; // المونة خشنة
  rCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const mortar = 5;
  const palette = ["#b89166", "#c49d71", "#ad855b", "#cca67a", "#a57d54", "#bfa077"];

  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 4 : 5;
    const colW = size / cols;
    const rowShift = (r % 2) * (colW * 0.45);
    const y = r * rowH;

    for (let c = 0; c < cols; c++) {
      const jitterW = (rand() - 0.5) * 8;
      const x = (c * colW + rowShift) % size;
      const bw = colW - mortar + jitterW * 0.25;
      const bh = rowH - mortar;

      const baseHex = palette[Math.floor(rand() * palette.length)];
      const bumpVal = Math.floor(175 + rand() * 48);
      const roughVal = Math.floor(124 + rand() * 42); // وسط الحجر مصقول نسبياً

      // رسم الحجر الأساسي مع التفاف سلس عند الحواف
      for (const ox of [-size, 0, size]) {
        const bx = x + ox + mortar * 0.5;
        const by = y + mortar * 0.5;
        if (bx + bw <= 0 || bx >= size) continue;

        // تدرج دافئ خفيف فوق كل بلاطة حجرية
        const grad = cCtx.createLinearGradient(bx, by, bx + bw, by + bh);
        grad.addColorStop(0, baseHex);
        grad.addColorStop(0.55, baseHex);
        grad.addColorStop(1, "#9a734c");
        cCtx.fillStyle = grad;
        cCtx.beginPath();
        cCtx.roundRect(bx, by, bw, bh, 6);
        cCtx.fill();

        // حافة علوية مضيئة وحافة سفلية متعبة (Chiseled Bevel)
        cCtx.strokeStyle = "rgba(246, 221, 182, 0.34)";
        cCtx.lineWidth = 2;
        cCtx.beginPath();
        cCtx.moveTo(bx + 5, by + bh - 4);
        cCtx.lineTo(bx + 5, by + 3);
        cCtx.lineTo(bx + bw - 5, by + 3);
        cCtx.stroke();

        cCtx.strokeStyle = "rgba(62, 42, 26, 0.42)";
        cCtx.beginPath();
        cCtx.moveTo(bx + bw - 3, by + 5);
        cCtx.lineTo(bx + bw - 3, by + bh - 3);
        cCtx.lineTo(bx + 5, by + bh - 3);
        cCtx.stroke();

        // خريطة الارتفاع (Bump)
        bCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        bCtx.beginPath();
        bCtx.roundRect(bx + 1, by + 1, bw - 2, bh - 2, 6);
        bCtx.fill();

        bCtx.strokeStyle = "rgba(255,255,255,0.35)";
        bCtx.lineWidth = 2;
        bCtx.stroke();

        // خريطة الخشونة (Roughness): الحواف أخشن والقلب أنعم لالتقاط لمعة القمر والفوانيس
        const rGrad = rCtx.createRadialGradient(
          bx + bw * 0.5,
          by + bh * 0.5,
          4,
          bx + bw * 0.5,
          by + bh * 0.5,
          Math.max(bw, bh) * 0.65
        );
        rGrad.addColorStop(0, `rgb(${roughVal},${roughVal},${roughVal})`);
        rGrad.addColorStop(1, "rgb(192,192,192)");
        rCtx.fillStyle = rGrad;
        rCtx.beginPath();
        rCtx.roundRect(bx + 1, by + 1, bw - 2, bh - 2, 6);
        rCtx.fill();
      }
    }
  }

  // مسامات ونقر حجرية طبيعية قابلة للتكرار بدون خط التقاء
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = 1 + rand() * 2.8;
    const dark = rand() > 0.38;
    cCtx.fillStyle = dark ? "rgba(74, 52, 34, 0.16)" : "rgba(245, 219, 180, 0.14)";
    drawWrappedCircle(cCtx, size, size, px, py, pr);

    bCtx.fillStyle = dark ? "rgba(60, 60, 60, 0.22)" : "rgba(235, 235, 235, 0.16)";
    drawWrappedCircle(bCtx, size, size, px, py, pr);
  }

  return { color: colorC, bump: bumpC, rough: roughC };
}

/**
 * جدار طيني/جصّي مزخرف مع خيار إضافة حزام سفلي داكن (Dado) وتفاصيل كرتونية نظيفة
 */
function buildPlasterCanvases(withDado: boolean): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 512;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(withDado ? 20261 : 30941);

  const baseGrad = cCtx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, "#cfa274");
  baseGrad.addColorStop(0.55, "#c39364");
  baseGrad.addColorStop(1, "#b07f52");
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#9e9e9e";
  bCtx.fillRect(0, 0, size, size);

  // تموّجات الجصّ الدافئة القابلة للتكرار أفقياً وعمودياً
  for (let i = 0; i < 280; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rw = 16 + rand() * 44;
    const rh = 8 + rand() * 20;
    const light = rand() > 0.48;
    cCtx.fillStyle = light ? "rgba(246, 216, 174, 0.08)" : "rgba(116, 76, 45, 0.08)";
    drawWrappedRect(cCtx, size, size, x, y, rw, rh);

    bCtx.fillStyle = light ? "rgba(195, 195, 195, 0.12)" : "rgba(118, 118, 118, 0.12)";
    drawWrappedRect(bCtx, size, size, x, y, rw, rh);
  }

  // خطوط مداميك طينية كرتونية ناعمة
  for (let row = 1; row < 8; row++) {
    const ry = (row * size) / 8;
    cCtx.fillStyle = "rgba(112, 74, 44, 0.14)";
    cCtx.fillRect(0, ry, size, 2);
    cCtx.fillStyle = "rgba(248, 222, 184, 0.12)";
    cCtx.fillRect(0, ry + 2, size, 2);

    bCtx.fillStyle = "rgba(88, 88, 88, 0.35)";
    bCtx.fillRect(0, ry, size, 2);
  }

  if (withDado) {
    // حزام سفلي داكن (Dado) مع شريط فسيفساء وإفريز ذهبي نظيف
    const dadoTop = Math.floor(size * 0.7);
    const dadoGrad = cCtx.createLinearGradient(0, dadoTop, 0, size);
    dadoGrad.addColorStop(0, "#754e34");
    dadoGrad.addColorStop(0.18, "#67432c");
    dadoGrad.addColorStop(1, "#4c301f");
    cCtx.fillStyle = dadoGrad;
    cCtx.fillRect(0, dadoTop, size, size - dadoTop);

    bCtx.fillStyle = "#bababa";
    bCtx.fillRect(0, dadoTop, size, size - dadoTop);

    // شريط إفريز محفور أعلى الـ Dado
    cCtx.fillStyle = "#e0ad48";
    cCtx.fillRect(0, dadoTop - 10, size, 10);
    cCtx.fillStyle = "#247b72";
    cCtx.fillRect(0, dadoTop, size, 14);
    cCtx.fillStyle = "#f3e0b8";
    cCtx.fillRect(0, dadoTop + 14, size, 4);

    bCtx.fillStyle = "#efefef";
    bCtx.fillRect(0, dadoTop - 10, size, 12);
    bCtx.fillStyle = "#5c5c5c";
    bCtx.fillRect(0, dadoTop + 14, size, 4);

    // معينات زخرفية هندسية على شريط الـ Dado
    const step = 32;
    for (let x = 0; x < size; x += step) {
      cCtx.fillStyle = "#f3e0b8";
      cCtx.beginPath();
      cCtx.moveTo(x + step * 0.5, dadoTop + 2);
      cCtx.lineTo(x + step * 0.72, dadoTop + 7);
      cCtx.lineTo(x + step * 0.5, dadoTop + 12);
      cCtx.lineTo(x + step * 0.28, dadoTop + 7);
      cCtx.closePath();
      cCtx.fill();

      // ألواح غائرة كرتونية أنيقة داخل الحزام السفلي
      cCtx.strokeStyle = "rgba(233, 196, 106, 0.25)";
      cCtx.lineWidth = 2;
      cCtx.strokeRect(x + 5, dadoTop + 28, step - 10, size - dadoTop - 40);
      bCtx.strokeStyle = "rgba(75, 75, 75, 0.55)";
      bCtx.lineWidth = 3;
      bCtx.strokeRect(x + 5, dadoTop + 28, step - 10, size - dadoTop - 40);
    }
  }

  return { color: colorC, bump: bumpC };
}

/**
 * خشب جوز وأرز معتّق مع عروق وفواصل ألواح للطاولة والأكشاك والروشن
 */
function buildWoodCanvases(): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 512;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(88417);

  const planks = 6;
  const plankH = size / planks;
  const woodTones = ["#5f3a21", "#6c4327", "#53321c", "#74492b", "#5b371f", "#673f24"];

  for (let p = 0; p < planks; p++) {
    const py = p * plankH;
    cCtx.fillStyle = woodTones[p % woodTones.length];
    cCtx.fillRect(0, py, size, plankH);

    bCtx.fillStyle = `rgb(${145 + (p % 3) * 12},${145 + (p % 3) * 12},${145 + (p % 3) * 12})`;
    bCtx.fillRect(0, py, size, plankH);

    // عروق خشبية متموجة متصلة عند الطرفين (2*PI periodic)
    const phase = rand() * Math.PI * 2;
    for (let g = 0; g < 22; g++) {
      const baseY = py + 4 + (g / 22) * (plankH - 8);
      const amp = 1.4 + rand() * 3.2;
      const freq = 1 + Math.floor(rand() * 3);
      const isDark = g % 2 === 0;

      cCtx.strokeStyle = isDark ? "rgba(38, 20, 10, 0.30)" : "rgba(158, 106, 64, 0.18)";
      cCtx.lineWidth = 1.2 + rand() * 1.4;
      cCtx.beginPath();
      bCtx.strokeStyle = isDark ? "rgba(86, 86, 86, 0.35)" : "rgba(205, 205, 205, 0.25)";
      bCtx.lineWidth = 1.3;
      bCtx.beginPath();

      for (let x = 0; x <= size; x += 8) {
        const ang = (x / size) * Math.PI * 2 * freq + phase + g * 0.35;
        const wy = baseY + Math.sin(ang) * amp;
        if (x === 0) {
          cCtx.moveTo(x, wy);
          bCtx.moveTo(x, wy);
        } else {
          cCtx.lineTo(x, wy);
          bCtx.lineTo(x, wy);
        }
      }
      cCtx.stroke();
      bCtx.stroke();
    }

    // فاصل اللوح الخشبي
    cCtx.fillStyle = "#2b170c";
    cCtx.fillRect(0, py, size, 3);
    cCtx.fillStyle = "rgba(176, 122, 78, 0.24)";
    cCtx.fillRect(0, py + 3, size, 2);

    bCtx.fillStyle = "#222222";
    bCtx.fillRect(0, py, size, 4);
  }

  return { color: colorC, bump: bumpC };
}

/**
 * سجاد شرقي فاخر: خلفية عنّابي وكحلي عميق مع معيّنات وحواف ذهبية
 */
function buildCarpetCanvases(): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 512;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(55109);

  // أرضية عنابية ملكية
  cCtx.fillStyle = "#6f1d2d";
  cCtx.fillRect(0, 0, size, size);

  // إطار كحلي عميق مزدوج مع حواف ذهبية
  const drawBorderRect = (pad: number, stroke: string, lw: number) => {
    cCtx.strokeStyle = stroke;
    cCtx.lineWidth = lw;
    cCtx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  };

  cCtx.fillStyle = "#172042";
  cCtx.fillRect(16, 16, size - 32, size - 32);
  cCtx.fillStyle = "#7a2032";
  cCtx.fillRect(54, 54, size - 108, size - 108);

  drawBorderRect(14, "#e6bd64", 5);
  drawBorderRect(35, "#2a9d8f", 4);
  drawBorderRect(54, "#e6bd64", 5);
  drawBorderRect(66, "#172042", 3);

  // شبكة معينات ذهبية وكحلية في قلب السجادة
  const step = 64;
  for (let gx = 64; gx < size - 64; gx += step) {
    for (let gy = 64; gy < size - 64; gy += step) {
      const cx = gx + step * 0.5;
      const cy = gy + step * 0.5;

      cCtx.fillStyle = "#182347";
      cCtx.beginPath();
      cCtx.moveTo(cx, cy - 22);
      cCtx.lineTo(cx + 22, cy);
      cCtx.lineTo(cx, cy + 22);
      cCtx.lineTo(cx - 22, cy);
      cCtx.closePath();
      cCtx.fill();

      cCtx.strokeStyle = "#e9c46a";
      cCtx.lineWidth = 2.5;
      cCtx.stroke();

      cCtx.fillStyle = "#2a9d8f";
      cCtx.beginPath();
      cCtx.moveTo(cx, cy - 10);
      cCtx.lineTo(cx + 10, cy);
      cCtx.lineTo(cx, cy + 10);
      cCtx.lineTo(cx - 10, cy);
      cCtx.closePath();
      cCtx.fill();

      cCtx.fillStyle = "#ffd97d";
      cCtx.beginPath();
      cCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      cCtx.fill();
    }
  }

  // ميدالية وسطية شرقية فخمة
  const mid = size * 0.5;
  cCtx.fillStyle = "#162044";
  cCtx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = i % 2 === 0 ? 112 : 84;
    const px = mid + Math.cos(a) * r;
    const py = mid + Math.sin(a) * r;
    if (i === 0) cCtx.moveTo(px, py);
    else cCtx.lineTo(px, py);
  }
  cCtx.closePath();
  cCtx.fill();
  cCtx.strokeStyle = "#f0c96e";
  cCtx.lineWidth = 5;
  cCtx.stroke();

  cCtx.fillStyle = "#8a2336";
  cCtx.beginPath();
  cCtx.arc(mid, mid, 54, 0, Math.PI * 2);
  cCtx.fill();
  cCtx.strokeStyle = "#e9c46a";
  cCtx.lineWidth = 3.5;
  cCtx.stroke();

  // نسيج غرز السجاد المحبوك (Color + Bump)
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) {
    cCtx.fillStyle = y % 8 === 0 ? "rgba(255, 235, 195, 0.045)" : "rgba(15, 10, 24, 0.055)";
    cCtx.fillRect(0, y, size, 2);
    bCtx.fillStyle = y % 8 === 0 ? "#a8a8a8" : "#5e5e5e";
    bCtx.fillRect(0, y, size, 2);
  }
  for (let x = 0; x < size; x += 4) {
    bCtx.fillStyle = x % 8 === 0 ? "rgba(210,210,210,0.35)" : "rgba(70,70,70,0.35)";
    bCtx.fillRect(x, 0, 2, size);
  }
  void rand;

  return { color: colorC, bump: bumpC };
}

/**
 * نسيج مخملي ناعم قابل للتلوين عبر لون المادة مع لمعة وبرية خفيفة
 */
function buildVelvetCanvases(): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 256;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);
  const rand = mulberry32(77331);

  // قاعدة فاتحة دافئة حتى تتلوّن بدقة بلون الـ MeshStandardMaterial (عنّابي، فيروزي، ملكي)
  cCtx.fillStyle = "#e8dde0";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#888888";
  bCtx.fillRect(0, 0, size, size);

  // تموّج وبري ناعم (Velvet Nap Sheen) متصل الحواف
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const wave =
        Math.sin((x / size) * Math.PI * 4) * Math.cos((y / size) * Math.PI * 4) * 0.5 + 0.5;
      const grain = (rand() - 0.5) * 22;
      const v = Math.max(175, Math.min(252, Math.floor(204 + wave * 36 + grain)));
      cCtx.fillStyle = `rgb(${v},${Math.floor(v * 0.96)},${Math.floor(v * 0.98)})`;
      cCtx.fillRect(x, y, 2, 2);

      const bv = Math.max(60, Math.min(210, Math.floor(128 + grain * 2.2)));
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);
    }
  }

  // تطريز معينات مخملية مبطّنة خفيفة (Tufting)
  cCtx.strokeStyle = "rgba(120, 95, 105, 0.18)";
  cCtx.lineWidth = 1.5;
  bCtx.strokeStyle = "rgba(45, 45, 45, 0.45)";
  bCtx.lineWidth = 2.2;
  const step = 64;
  for (let i = -size; i < size * 2; i += step) {
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i + size, size);
    cCtx.moveTo(i + size, 0);
    cCtx.lineTo(i, size);
    cCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i + size, size);
    bCtx.moveTo(i + size, 0);
    bCtx.lineTo(i, size);
    bCtx.stroke();
  }

  return { color: colorC, bump: bumpC };
}

/**
 * شبابيك مشربية مضيئة: شبكة خشبية هندسية داكنة خلفها وهج عنبري دافئ متدرج (صفر PointLight)
 */
function buildMashrabiyaCanvases(): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 256;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  // توهج داخلي عنبري عسلي متدرج خلف الشبكة
  const glow = cCtx.createRadialGradient(
    size * 0.5,
    size * 0.48,
    12,
    size * 0.5,
    size * 0.5,
    size * 0.68
  );
  glow.addColorStop(0.0, "#fff0b8");
  glow.addColorStop(0.38, "#ffbe55");
  glow.addColorStop(0.75, "#e67e22");
  glow.addColorStop(1.0, "#9c4114");
  cCtx.fillStyle = glow;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#303030";
  bCtx.fillRect(0, 0, size, size);

  // شبكة مشربية هندسية متقاطعة بخشب الجوز الداكن
  const drawLattice = (ctx: CanvasRenderingContext2D, color: string, lw: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    const step = 32;
    for (let i = -size; i <= size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    // إطار خشبي خارجي
    ctx.lineWidth = lw * 2.2;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  };

  drawLattice(cCtx, "#2a170d", 4.5);
  drawLattice(cCtx, "#4b2b18", 1.6);
  drawLattice(bCtx, "#e6e6e6", 5.0);

  // عقد خشبية مخروطة عند التقاطعات
  const step = 32;
  for (let x = 0; x <= size; x += step) {
    for (let y = 0; y <= size; y += step) {
      cCtx.fillStyle = "#3a2113";
      cCtx.beginPath();
      cCtx.arc(x, y, 4.2, 0, Math.PI * 2);
      cCtx.fill();

      bCtx.fillStyle = "#ffffff";
      bCtx.beginPath();
      bCtx.arc(x, y, 4.2, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return { color: colorC, bump: bumpC };
}

/**
 * فسيفساء فيروزية وذهبية لحوض نافورة الواحة وزخارف البوابات
 */
function buildMosaicCanvases(): {
  color: HTMLCanvasElement;
  bump: HTMLCanvasElement;
} {
  const size = 256;
  const [colorC, cCtx] = makeCanvas(size, size);
  const [bumpC, bCtx] = makeCanvas(size, size);

  cCtx.fillStyle = "#124e52";
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#343434";
  bCtx.fillRect(0, 0, size, size);

  const cell = 32;
  const tones = ["#2a9d8f", "#38b2a3", "#1f7e75", "#52c7b8"];
  for (let gy = 0; gy < size; gy += cell) {
    for (let gx = 0; gx < size; gx += cell) {
      const idx = ((gx + gy) / cell) % tones.length;
      cCtx.fillStyle = tones[idx];
      cCtx.fillRect(gx + 2, gy + 2, cell - 4, cell - 4);

      bCtx.fillStyle = "#dcdcdc";
      bCtx.fillRect(gx + 2, gy + 2, cell - 4, cell - 4);

      // نجمة ذهبية صغيرة وسط كل بلاطة فسيفساء
      const cx = gx + cell * 0.5;
      const cy = gy + cell * 0.5;
      cCtx.fillStyle = (gx + gy) % (cell * 2) === 0 ? "#e9c46a" : "#bdf4ea";
      cCtx.beginPath();
      cCtx.moveTo(cx, cy - 6);
      cCtx.lineTo(cx + 6, cy);
      cCtx.lineTo(cx, cy + 6);
      cCtx.lineTo(cx - 6, cy);
      cCtx.closePath();
      cCtx.fill();
    }
  }

  return { color: colorC, bump: bumpC };
}

/**
 * قماش مظلات السوق المقلم (يتلوّن مع لون مظلة كل كشك)
 */
function buildCanopyStripeCanvas(): HTMLCanvasElement {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const stripes = 8;
  const sw = size / stripes;

  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#ffffff" : "#ccbba0";
    ctx.fillRect(i * sw, 0, sw, size);

    ctx.fillStyle = "rgba(233, 196, 106, 0.38)";
    ctx.fillRect(i * sw + sw - 3, 0, 3, size);
  }
  // نسيج قماش خفيف
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? "rgba(255,255,255,0.06)" : "rgba(40,26,16,0.06)";
    ctx.fillRect(0, y, size, 2);
  }
  return canvas;
}

/**
 * تدرج قبة السماء الليلية: كحلي عميق في القمة إلى نيلي وبنفسجي دافئ عند الأفق
 */
function buildSkyDomeCanvas(): HTMLCanvasElement {
  const w = 64;
  const h = 256;
  const [canvas, ctx] = makeCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, "#060818");
  grad.addColorStop(0.24, "#0d1230");
  grad.addColorStop(0.46, "#191d46");
  grad.addColorStop(0.62, "#2c2250");
  grad.addColorStop(0.74, "#3b284d");
  grad.addColorStop(1.0, "#18142c");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return canvas;
}

/**
 * خامة ناعمة لذرّات الغبار الذهبي المتطايرة
 */
function buildGoldDustCanvas(): HTMLCanvasElement {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size, size);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  grad.addColorStop(0.0, "rgba(255, 248, 210, 1.0)");
  grad.addColorStop(0.32, "rgba(255, 210, 112, 0.82)");
  grad.addColorStop(0.68, "rgba(244, 163, 48, 0.24)");
  grad.addColorStop(1.0, "rgba(244, 163, 48, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * وهج أرضي دائري دافئ للفوانيس والمنصة والمجالس
 */
export function buildGlowDiscCanvas(): HTMLCanvasElement {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, "rgba(255, 212, 124, 0.64)");
  grad.addColorStop(0.4, "rgba(255, 178, 72, 0.30)");
  grad.addColorStop(0.74, "rgba(244, 148, 38, 0.10)");
  grad.addColorStop(1.0, "rgba(244, 148, 38, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * ظل ملامس دائري ناعم تحت الشخصيات والمجسمات
 */
export function buildContactShadowCanvas(): HTMLCanvasElement {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size, size);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0.0, "rgba(9, 9, 24, 0.66)");
  grad.addColorStop(0.58, "rgba(9, 9, 24, 0.30)");
  grad.addColorStop(1.0, "rgba(9, 9, 24, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * تطريز ذهبي لحافة عباءة وبشت التاجر
 */
function buildHemGoldTrimCanvas(): HTMLCanvasElement {
  const w = 256;
  const h = 64;
  const [canvas, ctx] = makeCanvas(w, h);
  ctx.fillStyle = "#22162b";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#e8be5d";
  ctx.fillRect(0, 4, w, 7);
  ctx.fillRect(0, h - 11, w, 7);

  const step = 32;
  for (let x = 0; x < w; x += step) {
    ctx.strokeStyle = "#ffd97d";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 4, h * 0.5);
    ctx.lineTo(x + step * 0.5, 16);
    ctx.lineTo(x + step - 4, h * 0.5);
    ctx.lineTo(x + step * 0.5, h - 16);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = "#2a9d8f";
    ctx.beginPath();
    ctx.arc(x + step * 0.5, h * 0.5, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/**
 * إنشاء خريطة بيئة دافئة إجرائية خفيفة مرة واحدة فقط عبر PMREMGenerator بدون ملفات HDR خارجية
 */
function createWarmNightEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const envScene = new THREE.Scene();
  const tempGeos: THREE.BufferGeometry[] = [];
  const tempMats: THREE.Material[] = [];

  // قبة خلفية تجمع زرقة الليل بالأعلى وارتداد الحجر الرملي الدافئ بالأسفل
  const domeGeo = new THREE.SphereGeometry(30, 16, 12);
  tempGeos.push(domeGeo);
  const skyMat = new THREE.MeshBasicMaterial({ color: "#1d224d", side: THREE.BackSide });
  tempMats.push(skyMat);
  envScene.add(new THREE.Mesh(domeGeo, skyMat));

  const groundBounceGeo = new THREE.SphereGeometry(28, 16, 8, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48);
  tempGeos.push(groundBounceGeo);
  const groundBounceMat = new THREE.MeshBasicMaterial({ color: "#7a5130", side: THREE.BackSide });
  tempMats.push(groundBounceMat);
  envScene.add(new THREE.Mesh(groundBounceGeo, groundBounceMat));

  // ألواح مضيئة دافئة تحاكي الفوانيس الذهبية وضوء القمر لإعطاء النحاس والذهب والجواهر بريقاً حقيقياً
  const panelGeo = new THREE.PlaneGeometry(9, 6);
  tempGeos.push(panelGeo);
  const warmMat = new THREE.MeshBasicMaterial({ color: "#ffd27d", side: THREE.DoubleSide });
  const amberMat = new THREE.MeshBasicMaterial({ color: "#ff9f38", side: THREE.DoubleSide });
  const moonPanelMat = new THREE.MeshBasicMaterial({ color: "#dce6ff", side: THREE.DoubleSide });
  const tealAccentMat = new THREE.MeshBasicMaterial({ color: "#48c9b8", side: THREE.DoubleSide });
  tempMats.push(warmMat, amberMat, moonPanelMat, tealAccentMat);

  const placements: Array<{ pos: [number, number, number]; mat: THREE.Material }> = [
    { pos: [0, 13, 0], mat: warmMat },
    { pos: [14, 5, 10], mat: amberMat },
    { pos: [-14, 5, 10], mat: warmMat },
    { pos: [12, 6, -12], mat: amberMat },
    { pos: [-12, 16, -14], mat: moonPanelMat },
    { pos: [0, 3, 16], mat: tealAccentMat },
  ];

  for (const p of placements) {
    const mesh = new THREE.Mesh(panelGeo, p.mat);
    mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  }

  const rt = pmrem.fromScene(envScene, 0.045, 0.1, 80);
  pmrem.dispose();
  tempGeos.forEach((g) => g.dispose());
  tempMats.forEach((m) => m.dispose());
  return rt;
}

/**
 * خامات مستقلة لكل مجسم تاجر بحيث تُنظَّف بأمان عند خروج اللاعب دون التأثير على بقية التجار
 */
export function createAvatarTextures(): AvatarTextureSet {
  const list: THREE.CanvasTexture[] = [];

  const shadowTex = new THREE.CanvasTexture(buildContactShadowCanvas());
  shadowTex.colorSpace = THREE.NoColorSpace;
  shadowTex.generateMipmaps = false;
  shadowTex.minFilter = THREE.LinearFilter;
  shadowTex.magFilter = THREE.LinearFilter;
  list.push(shadowTex);

  const [, fCtx] = makeCanvas(64, 64);
  const fCanvas = fCtx.canvas;
  fCtx.fillStyle = "#808080";
  fCtx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 2) {
    fCtx.fillStyle = y % 4 === 0 ? "#9c9c9c" : "#686868";
    fCtx.fillRect(0, y, 64, 1);
  }
  for (let x = 0; x < 64; x += 2) {
    fCtx.fillStyle = x % 4 === 0 ? "rgba(185,185,185,0.35)" : "rgba(85,85,85,0.35)";
    fCtx.fillRect(x, 0, 1, 64);
  }
  const fabricBumpTex = new THREE.CanvasTexture(fCanvas);
  fabricBumpTex.colorSpace = THREE.NoColorSpace;
  fabricBumpTex.wrapS = THREE.RepeatWrapping;
  fabricBumpTex.wrapT = THREE.RepeatWrapping;
  fabricBumpTex.repeat.set(4, 4);
  list.push(fabricBumpTex);

  const hemGoldTrimTex = new THREE.CanvasTexture(buildHemGoldTrimCanvas());
  hemGoldTrimTex.colorSpace = THREE.SRGBColorSpace;
  hemGoldTrimTex.wrapS = THREE.RepeatWrapping;
  hemGoldTrimTex.wrapT = THREE.RepeatWrapping;
  hemGoldTrimTex.repeat.set(4, 1);
  list.push(hemGoldTrimTex);

  return {
    contactShadowTex: shadowTex,
    fabricBumpTex,
    hemGoldTrimTex,
    dispose: () => {
      list.forEach((t) => t.dispose());
    },
  };
}

/**
 * إنشاء وتخزين كافة خامات مشهد السوق الليلي مع إدارة الـ ColorSpace والـ Anisotropy والتنظيف الكامل
 */
export function createProceduralTextures(renderer?: THREE.WebGLRenderer): SouqTextureSet {
  const tracked: THREE.Texture[] = [];
  const maxAniso = renderer
    ? Math.min(4, Math.max(1, renderer.capabilities.getMaxAnisotropy()))
    : 4;

  const makeTiledTex = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    rx: number,
    ry: number
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = maxAniso;
    tracked.push(tex);
    return tex;
  };

  const makeSpriteTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tracked.push(tex);
    return tex;
  };

  const stone = buildStoneCanvases();
  const plasterDado = buildPlasterCanvases(true);
  const plasterUpper = buildPlasterCanvases(false);
  const wood = buildWoodCanvases();
  const carpet = buildCarpetCanvases();
  const velvet = buildVelvetCanvases();
  const mashrabiya = buildMashrabiyaCanvases();
  const mosaic = buildMosaicCanvases();
  const canopyCanvas = buildCanopyStripeCanvas();
  const skyCanvas = buildSkyDomeCanvas();

  const envRT = renderer ? createWarmNightEnvironment(renderer) : null;

  return {
    stoneColor: makeTiledTex(stone.color, true, 11, 11),
    stoneBump: makeTiledTex(stone.bump, false, 11, 11),
    stoneRoughness: makeTiledTex(stone.rough, false, 11, 11),
    stageStoneColor: makeTiledTex(stone.color, true, 3.2, 3.2),
    stageStoneBump: makeTiledTex(stone.bump, false, 3.2, 3.2),
    stageStoneRoughness: makeTiledTex(stone.rough, false, 3.2, 3.2),

    plasterColor: makeTiledTex(plasterDado.color, true, 5, 1),
    plasterBump: makeTiledTex(plasterDado.bump, false, 5, 1),
    upperPlasterColor: makeTiledTex(plasterUpper.color, true, 5, 2),
    upperPlasterBump: makeTiledTex(plasterUpper.bump, false, 5, 2),

    woodColor: makeTiledTex(wood.color, true, 2, 2),
    woodBump: makeTiledTex(wood.bump, false, 2, 2),

    carpetColor: makeTiledTex(carpet.color, true, 1, 1),
    carpetRunnerColor: makeTiledTex(carpet.color, true, 1, 5),
    carpetBump: makeTiledTex(carpet.bump, false, 2, 2),

    velvetColor: makeTiledTex(velvet.color, true, 2, 2),
    velvetBump: makeTiledTex(velvet.bump, false, 3, 3),

    mashrabiyaColor: makeTiledTex(mashrabiya.color, true, 1, 1),
    mashrabiyaBump: makeTiledTex(mashrabiya.bump, false, 1, 1),

    mosaicColor: makeTiledTex(mosaic.color, true, 3, 3),
    mosaicBump: makeTiledTex(mosaic.bump, false, 3, 3),

    canopyStripeColor: makeTiledTex(canopyCanvas, true, 3, 1),
    skyDomeColor: makeTiledTex(skyCanvas, true, 1, 1),

    goldDustTex: makeSpriteTex(buildGoldDustCanvas(), true),
    glowDiscTex: makeSpriteTex(buildGlowDiscCanvas(), true),
    contactShadowTex: makeSpriteTex(buildContactShadowCanvas(), false),

    envMap: envRT ? envRT.texture : null,

    dispose: () => {
      tracked.forEach((t) => t.dispose());
      envRT?.dispose();
    },
  };
}
