/**
 * videogif — 100% Tarayıcı İçi Video -> Hareketli WebP & GIF89a Motoru
 * Sunucusuz, reklamsız, filigransız, orijinal en-boy korumalı.
 */

// --- 1. HAREKETLİ WEBP (RIFF VP8X + ANIM + ANMF) MUXER MOTORU ---
export async function encodeAnimatedWebP(frames, width, height, fps, onProgress, quality = 0.78) {
  // WebP ANMF spesifikasyonuna göre çerçeve boyutları çift sayı olmalıdır
  const evenW = width & ~1;
  const evenH = height & ~1;
  const durationMs = Math.max(10, Math.round(1000 / fps));

  const anmfChunks = [];

  for (let i = 0; i < frames.length; i++) {
    const frameCanvas = frames[i];
    const blob = await new Promise((resolve) =>
      frameCanvas.toBlob((b) => resolve(b), 'image/webp', quality)
    );

    if (!blob || blob.type !== 'image/webp') {
      throw new Error('Tarayıcınız yerel WebP kodlamasını desteklemiyor, lütfen GIF formatını seçin.');
    }

    const buf = new Uint8Array(await blob.arrayBuffer());
    // RIFF....WEBP kontrolü
    if (
      buf[0] !== 0x52 || buf[1] !== 0x49 || buf[2] !== 0x46 || buf[3] !== 0x46 ||
      buf[8] !== 0x57 || buf[9] !== 0x45 || buf[10] !== 0x42 || buf[11] !== 0x50
    ) {
      throw new Error('Geçersiz WebP çerçeve verisi.');
    }

    // Tekil WebP içinden ALPH, VP8 veya VP8L alt parçalarını (subchunk) ayıkla
    const subChunks = extractWebPFramePayloads(buf);
    const subLength = subChunks.reduce((acc, c) => acc + c.byteLength, 0);

    // ANMF chunk: 8 byte header ('ANMF' + uint32 size) + 16 byte frame header + subChunks
    const anmfPayloadSize = 16 + subLength;
    const paddedPayloadSize = anmfPayloadSize + (anmfPayloadSize & 1);
    const anmf = new Uint8Array(8 + paddedPayloadSize);
    const view = new DataView(anmf.buffer);

    // 'ANMF'
    anmf[0] = 0x41; anmf[1] = 0x4e; anmf[2] = 0x4d; anmf[3] = 0x46;
    view.setUint32(4, anmfPayloadSize, true);

    // Frame X = 0 (24-bit LE), Frame Y = 0 (24-bit LE)
    writeUint24LE(anmf, 8, 0);
    writeUint24LE(anmf, 11, 0);
    // Frame Width - 1 (24-bit LE)
    writeUint24LE(anmf, 14, evenW - 1);
    // Frame Height - 1 (24-bit LE)
    writeUint24LE(anmf, 17, evenH - 1);
    // Frame Duration (24-bit LE, ms)
    writeUint24LE(anmf, 20, durationMs);
    // Flags: bit 1 (0x02) = Do not blend (eski kare üstüne tam yaz), bit 0 (0x00) = Do not dispose
    anmf[23] = 0x02;

    let offset = 24;
    for (const sc of subChunks) {
      anmf.set(sc, offset);
      offset += sc.byteLength;
    }

    anmfChunks.push(anmf);
    if (onProgress) {
      onProgress((i + 1) / frames.length);
    }
    if (i % 6 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // VP8X Chunk (8 + 10 = 18 bytes)
  const vp8x = new Uint8Array(18);
  const vp8xView = new DataView(vp8x.buffer);
  vp8x[0] = 0x56; vp8x[1] = 0x50; vp8x[2] = 0x38; vp8x[3] = 0x58; // 'VP8X'
  vp8xView.setUint32(4, 10, true);
  vp8x[8] = 0x02; // Animation flag (bit 1)
  vp8x[9] = 0x00; vp8x[10] = 0x00; vp8x[11] = 0x00;
  writeUint24LE(vp8x, 12, evenW - 1);
  writeUint24LE(vp8x, 15, evenH - 1);

  // ANIM Chunk (8 + 6 = 14 bytes)
  const anim = new Uint8Array(14);
  const animView = new DataView(anim.buffer);
  anim[0] = 0x41; anim[1] = 0x4e; anim[2] = 0x49; anim[3] = 0x4d; // 'ANIM'
  animView.setUint32(4, 6, true);
  // Background color BGRA (0, 0, 0, 0)
  anim[8] = 0; anim[9] = 0; anim[10] = 0; anim[11] = 0;
  // Loop count = 0 (Sonsuz döngü)
  animView.setUint16(12, 0, true);

  const totalAnmfBytes = anmfChunks.reduce((acc, c) => acc + c.byteLength, 0);
  // 'WEBP' (4) + VP8X (18) + ANIM (14) + ANMFs
  const riffPayloadSize = 4 + vp8x.byteLength + anim.byteLength + totalAnmfBytes;
  const out = new Uint8Array(8 + riffPayloadSize);
  const outView = new DataView(out.buffer);

  // 'RIFF'
  out[0] = 0x52; out[1] = 0x49; out[2] = 0x46; out[3] = 0x46;
  outView.setUint32(4, riffPayloadSize, true);
  // 'WEBP'
  out[8] = 0x57; out[9] = 0x45; out[10] = 0x42; out[11] = 0x50;

  let pos = 12;
  out.set(vp8x, pos); pos += vp8x.byteLength;
  out.set(anim, pos); pos += anim.byteLength;
  for (const chunk of anmfChunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }

  return new Blob([out], { type: 'image/webp' });
}

function writeUint24LE(arr, offset, val) {
  arr[offset] = val & 0xff;
  arr[offset + 1] = (val >> 8) & 0xff;
  arr[offset + 2] = (val >> 16) & 0xff;
}

function extractWebPFramePayloads(buf) {
  const result = [];
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 12; // Skip 'RIFF' + size + 'WEBP'

  while (pos + 8 <= buf.byteLength) {
    const fourCC = String.fromCharCode(buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]);
    const chunkSize = view.getUint32(pos + 4, true);
    const paddedSize = chunkSize + (chunkSize & 1);
    const chunkEnd = Math.min(buf.byteLength, pos + 8 + paddedSize);

    if (fourCC === 'VP8 ' || fourCC === 'VP8L' || fourCC === 'ALPH') {
      const slice = new Uint8Array(8 + paddedSize);
      slice.set(buf.subarray(pos, chunkEnd), 0);
      result.push(slice);
    }
    pos += 8 + paddedSize;
  }
  return result;
}

// --- 2. HIZLI GIF89a KODLAYICI (256 Renk Bayer Dither + LZW) ---
export async function encodeGIF89a(frames, width, height, fps, onProgress) {
  const delayCs = Math.max(2, Math.round(100 / fps));
  const bytes = [];

  // Sabit 256 renkli optimize edilmiş 6x7x6 + Gri tonlama paleti (Hızlı & Dither destekli)
  const { palette, rLevels, gLevels, bLevels } = buildBalanced256Palette();

  // GIF89a Header
  writeAscii(bytes, 'GIF89a');
  writeUint16(bytes, width);
  writeUint16(bytes, height);
  // Global Color Table Flag = 1 (0x80), Color Res = 7 (0x70), Sort = 0, Size = 7 (256 renk) -> 0xF7
  bytes.push(0xf7, 0x00, 0x00);

  // 256x3 Global Color Table
  for (let i = 0; i < 768; i++) {
    bytes.push(palette[i]);
  }

  // NETSCAPE2.0 Infinite Loop Application Extension
  bytes.push(0x21, 0xff, 0x0b);
  writeAscii(bytes, 'NETSCAPE2.0');
  bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);

  // 4x4 Bayer Dithering Matrisi (Renk geçişlerini pürüzsüzleştirir)
  const bayer4x4 = [
    [ -7,  1, -5,  3],
    [  5, -3,  7, -1],
    [ -4,  4, -6,  2],
    [  8,  0,  6, -2]
  ];

  const indexedPixels = new Uint8Array(width * height);

  for (let f = 0; f < frames.length; f++) {
    const ctx = frames[f].getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, width, height).data;

    let pIdx = 0;
    for (let y = 0; y < height; y++) {
      const bRow = bayer4x4[y & 3];
      for (let x = 0; x < width; x++) {
        const dither = bRow[x & 3];
        const i4 = pIdx << 2;
        const r = clamp255(imgData[i4] + dither);
        const g = clamp255(imgData[i4 + 1] + dither);
        const b = clamp255(imgData[i4 + 2] + dither);

        const ri = Math.round((r * (rLevels - 1)) / 255);
        const gi = Math.round((g * (gLevels - 1)) / 255);
        const bi = Math.round((b * (bLevels - 1)) / 255);

        indexedPixels[pIdx++] = (ri * gLevels + gi) * bLevels + bi;
      }
    }

    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    writeUint16(bytes, delayCs);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    writeUint16(bytes, 0);
    writeUint16(bytes, 0);
    writeUint16(bytes, width);
    writeUint16(bytes, height);
    bytes.push(0x00); // Global palette kullan

    // LZW Minimum Code Size = 8
    lzwEncodeFrame(indexedPixels, bytes);

    if (onProgress) {
      onProgress((f + 1) / frames.length);
    }
    // UI'ın donmaması için mikro mola
    if (f % 4 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // GIF Trailer
  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function buildBalanced256Palette() {
  // 6 * 7 * 6 = 252 renk + 4 ekstra gri
  const rLevels = 6, gLevels = 7, bLevels = 6;
  const palette = new Uint8Array(768);
  let idx = 0;
  for (let r = 0; r < rLevels; r++) {
    for (let g = 0; g < gLevels; g++) {
      for (let b = 0; b < bLevels; b++) {
        palette[idx++] = Math.round((r * 255) / (rLevels - 1));
        palette[idx++] = Math.round((g * 255) / (gLevels - 1));
        palette[idx++] = Math.round((b * 255) / (bLevels - 1));
      }
    }
  }
  while (idx < 768) {
    palette[idx++] = 0;
  }
  return { palette, rLevels, gLevels, bLevels };
}

function writeAscii(arr, str) {
  for (let i = 0; i < str.length; i++) {
    arr.push(str.charCodeAt(i));
  }
}

function writeUint16(arr, val) {
  arr.push(val & 0xff, (val >> 8) & 0xff);
}

function lzwEncodeFrame(pixels, outBytes) {
  const minCodeSize = 8;
  outBytes.push(minCodeSize);

  const clearCode = 1 << minCodeSize; // 256
  const eoiCode = clearCode + 1;      // 257
  let nextCode = eoiCode + 1;         // 258
  let codeSize = minCodeSize + 1;     // 9
  let maxCode = (1 << codeSize) - 1;  // 511

  // 4096 * 256 tablo (hızlı arama için Int32Array)
  const table = new Int32Array(4096 * 256);
  table.fill(-1);

  let bitBuf = 0;
  let bitCount = 0;
  const subBlock = new Uint8Array(255);
  let subLen = 0;

  const flushSubBlock = () => {
    if (subLen > 0) {
      outBytes.push(subLen);
      for (let i = 0; i < subLen; i++) outBytes.push(subBlock[i]);
      subLen = 0;
    }
  };

  const emitCode = (code) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      subBlock[subLen++] = bitBuf & 0xff;
      if (subLen === 255) flushSubBlock();
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  emitCode(clearCode);

  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i];
    const key = (prefix << 8) | k;
    const found = table[key];

    if (found !== -1) {
      prefix = found;
    } else {
      emitCode(prefix);
      if (nextCode < 4096) {
        table[key] = nextCode++;
        if (nextCode > maxCode && codeSize < 12) {
          codeSize++;
          maxCode = (1 << codeSize) - 1;
        }
      } else {
        emitCode(clearCode);
        table.fill(-1);
        nextCode = eoiCode + 1;
        codeSize = minCodeSize + 1;
        maxCode = (1 << codeSize) - 1;
      }
      prefix = k;
    }
  }

  emitCode(prefix);
  emitCode(eoiCode);

  if (bitCount > 0) {
    subBlock[subLen++] = bitBuf & 0xff;
  }
  flushSubBlock();
  outBytes.push(0x00); // Block Terminator
}

// --- 3. VİDEODAN KARE AYIKLAMA (DİKEY 9:16 KORUMALI) ---
export async function extractVideoFrames({
  videoEl,
  startTime,
  endTime,
  fps,
  targetSize,
  aspectMode,
  onProgress
}) {
  const duration = Math.max(0.2, endTime - startTime);
  const totalFrames = Math.max(2, Math.min(240, Math.round(duration * fps)));

  const srcW = videoEl.videoWidth || 720;
  const srcH = videoEl.videoHeight || 1280;

  // Kırpma veya Orijinal En-Boy hesaplaması
  let cropX = 0, cropY = 0, cropW = srcW, cropH = srcH;
  if (aspectMode && aspectMode !== 'orig') {
    const [aw, ah] = aspectMode.split(':').map(Number);
    const targetRatio = aw / ah;
    const srcRatio = srcW / srcH;
    if (srcRatio > targetRatio) {
      cropW = Math.round(srcH * targetRatio);
      cropX = Math.round((srcW - cropW) / 2);
    } else {
      cropH = Math.round(srcW / targetRatio);
      cropY = Math.round((srcH - cropH) / 2);
    }
  }

  // Çözünürlük ölçekleme (Kısa kenar bazlı, dikey videoları asla yatay kesmez!)
  let outW = cropW;
  let outH = cropH;
  if (targetSize !== 'orig') {
    const limit = Number(targetSize) || 480;
    const shortSide = Math.min(cropW, cropH);
    if (shortSide > limit) {
      const scale = limit / shortSide;
      outW = Math.round(cropW * scale);
      outH = Math.round(cropH * scale);
    }
  }

  // Çift sayıya yuvarla (WebP uyumluluğu için)
  outW = Math.max(16, outW & ~1);
  outH = Math.max(16, outH & ~1);

  const frames = [];

  for (let i = 0; i < totalFrames; i++) {
    const t = Math.min(videoEl.duration - 0.01, startTime + (i / fps));
    await seekVideo(videoEl, t);

    const c = document.createElement('canvas');
    c.width = outW;
    c.height = outH;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    frames.push(c);

    if (onProgress) {
      onProgress((i + 1) / totalFrames);
    }
  }

  return { frames, width: outW, height: outH };
}

function seekVideo(video, time) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        video.removeEventListener('seeked', finish);
        resolve();
      }
    };
    video.addEventListener('seeked', finish, { once: true });
    video.currentTime = Math.max(0, time);
    setTimeout(finish, 350);
  });
}

// --- 4. TEK TIKLA ÖRNEK DİKEY (9:16) VİDEO ÜRETİCİ (AFFiNE DEMO İÇİN) ---
export async function generateDemoVerticalFrames() {
  const width = 360;
  const height = 640;
  const total = 24;
  const frames = [];

  for (let i = 0; i < total; i++) {
    const p = i / total;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');

    // Arka plan
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#0b0b0c');
    grad.addColorStop(0.5, '#1e1b4b');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Hareketli ışık halkaları
    const cy = height * 0.46 + Math.sin(p * Math.PI * 2) * 70;
    const cx = width * 0.5 + Math.cos(p * Math.PI * 2) * 45;

    const orb = ctx.createRadialGradient(cx, cy, 8, cx, cy, 130);
    orb.addColorStop(0, '#10b981');
    orb.addColorStop(0.5, '#3b82f6');
    orb.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(cx, cy, 130, 0, Math.PI * 2);
    ctx.fill();

    // Dikey çerçeve rozeti
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('9:16 DİKEY TAM BOY', width / 2, height * 0.44);

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '500 16px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('AFFiNE & Notion Kesintisiz Mod', width / 2, height * 0.50);

    // İlerleme noktası
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.roundRect(width * 0.25, height * 0.56, width * 0.5 * ((i + 1) / total), 8, 4);
    ctx.fill();

    frames.push(c);
  }

  return { frames, width, height, fps: 15 };
}
