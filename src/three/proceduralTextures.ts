import * as THREE from 'three';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export function createBeakerScaleTexture(maxAnisotropy: number, capacityMl: 250 | 500 | 1000 = 250): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle calibration markings on the front face
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const startX = 180;
  const stepMl = capacityMl === 1000 ? 100 : capacityMl === 500 ? 50 : 25;
  const majorStep = capacityMl === 1000 ? 200 : capacityMl === 500 ? 100 : 50;

  for (let ml = stepMl; ml <= capacityMl; ml += stepMl) {
    const t = ml / (capacityMl * 1.08);
    const y = canvas.height - 46 - t * (canvas.height - 96);
    const isMajor = ml % majorStep === 0 || ml === capacityMl;
    ctx.lineWidth = isMajor ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(startX + (isMajor ? 52 : 28), y);
    ctx.stroke();

    if (isMajor) {
      const label = ml === 1000 ? '1 L' : `${ml} ml`;
      ctx.fillText(label, startX + 64, y);
    }
  }

  // Brand & glass specification mark
  ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
  ctx.fillText('KIMYOLAB', 380, 120);
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  const capLabel = capacityMl === 1000 ? '1000 ml (1 L)' : `${capacityMl} ml`;
  ctx.fillText(`${capLabel} · BOROSILIKAT 3.3`, 380, 152);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createThermometerScreenTexture(maxAnisotropy: number): {
  texture: THREE.CanvasTexture;
  update: (tempC: number, isBoiling: boolean) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  let lastKey = '';

  const update = (tempC: number, isBoiling: boolean) => {
    const rounded = Math.abs(tempC) >= 1000 ? tempC.toFixed(0) : tempC.toFixed(1);
    const key = `${rounded}_${isBoiling}`;
    if (key === lastKey) return;
    lastKey = key;

    const isCryo = tempC <= 0;
    const isExtreme = tempC >= 1200;

    // LCD background
    ctx.fillStyle = '#091526';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle bezel border
    ctx.strokeStyle = isCryo
      ? '#06B6D4'
      : isExtreme
        ? '#F43F5E'
        : isBoiling
          ? '#F59E0B'
          : '#38BDF8';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

    // Header label
    ctx.fillStyle = isCryo
      ? '#67E8F9'
      : isExtreme
        ? '#FDA4AF'
        : isBoiling
          ? '#FBBF24'
          : '#7DD3FC';
    ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      isCryo
        ? 'KRIOGEN MUZLASH'
        : isExtreme
          ? 'EKSTREMAL HARORAT'
          : isBoiling
            ? 'QAYNASH REJIMI'
            : 'HARORAT ZONDI',
      34,
      58,
    );

    // Big temperature readout with responsive font sizing for -270.0 / 4000 °C
    const tempText = `${rounded} °C`;
    const fontSize = tempText.length >= 9 ? 74 : tempText.length >= 8 ? 80 : 88;
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(tempText, canvas.width / 2, 160);

    // Kelvin secondary readout (min 0 K)
    const kelvin = Math.max(0, tempC + 273.15).toFixed(1);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 26px "JetBrains Mono", monospace';
    ctx.fillText(`${kelvin} K`, canvas.width / 2, 220);

    texture.needsUpdate = true;
  };

  update(24.0, false);
  return { texture, update };
}

export function createLabBenchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Weathered dark slate-steel laboratory workbench surface with subtle grain
  ctx.fillStyle = '#171C24';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 1400; i++) {
    const x = (i * 271) % 1024;
    const y = (i * 439) % 1024;
    const r = 4 + (i % 18);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.018)' : 'rgba(0, 0, 0, 0.08)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle industrial calibration grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= canvas.width; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, canvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(canvas.width, i);
    ctx.stroke();
  }

  // Center circular zone markings
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(512, 512, 240, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.beginPath();
  ctx.arc(512, 512, 340, 0, Math.PI * 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createSkyDomeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Cool, overcast, misty hillside sky (no harsh sun glare, no golden-hour city haze)
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, '#2A3A4E'); // deep cool slate zenith
  grad.addColorStop(0.28, '#4D637A'); // cool overcast cloud deck
  grad.addColorStop(0.48, '#7A90A4'); // misty alpine air
  grad.addColorStop(0.60, '#9EB2C2'); // pale valley fog horizon
  grad.addColorStop(0.70, '#7B8D98'); // distant ridge haze
  grad.addColorStop(1.0, '#28362B'); // cool hillside ground bounce
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Soft diffused overcast cloud strata (no sun disc)
  for (let i = 0; i < 24; i++) {
    const cx = (i * 157 + 60) % 1024;
    const cy = 65 + ((i * 53) % 165);
    const rx = 110 + (i % 4) * 55;
    const ry = 22 + (i % 3) * 14;
    const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cGrad.addColorStop(0, 'rgba(203, 218, 232, 0.16)');
    cGrad.addColorStop(1, 'rgba(203, 218, 232, 0)');
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createMeadowGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Natural cool alpine hillside turf, moss, clover & slate-loam blend
  ctx.fillStyle = '#2E4429';
  ctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 950; i++) {
    const x = (i * 197) % 1024;
    const y = (i * 313) % 1024;
    const r = 12 + (i % 36);
    ctx.fillStyle =
      i % 4 === 0
        ? 'rgba(63, 92, 48, 0.36)'
        : i % 4 === 1
          ? 'rgba(34, 52, 31, 0.40)'
          : i % 4 === 2
            ? 'rgba(78, 104, 62, 0.24)'
            : 'rgba(84, 78, 62, 0.20)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grass blades & hillside mineral pebbles
  for (let i = 0; i < 1400; i++) {
    const x = (i * 419) % 1024;
    const y = (i * 607) % 1024;
    if (i % 5 === 0) {
      ctx.fillStyle = 'rgba(120, 128, 118, 0.34)';
      ctx.beginPath();
      ctx.arc(x, y, 2.0 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(92, 126, 72, 0.34)' : 'rgba(42, 68, 38, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + ((i % 5) - 2), y - 6 - (i % 5));
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(14, 14);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createHillsideRockTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#565E66';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    const x = (i * 137) % 512;
    const y = (i * 251) % 512;
    const w = 16 + (i % 44);
    const h = 8 + (i % 18);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(116, 126, 136, 0.25)'
        : i % 3 === 1
          ? 'rgba(45, 52, 58, 0.32)'
          : 'rgba(67, 88, 56, 0.22)'; // subtle hillside moss
    ctx.fillRect(x, y, w, h);
  }

  // Natural rock fissures
  ctx.strokeStyle = 'rgba(26, 32, 38, 0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const y = 18 + i * 21;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(180, y + ((i % 3) - 1) * 9);
    ctx.lineTo(360, y + ((i % 2) === 0 ? 6 : -6));
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.30)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

