import {
  encodeAnimatedWebP,
  encodeGIF89a,
  extractVideoFrames,
  generateDemoVerticalFrames
} from './converter.js';

const isEn = document.documentElement.lang === 'en';

const TEXT = isEn
  ? {
      headlineWebP: 'Drop.<br>Make it WebP.',
      headlineGIF: 'Drop.<br>Make it GIF.',
      eyebrowWebP: 'Free online video to animated WebP converter',
      eyebrowGIF: 'Free online video to GIF converter',
      btnWebP: 'Convert to WebP',
      btnGIF: 'Convert to GIF',
      extracting: 'Extracting frames...',
      encodingWebP: 'Encoding Animated WebP...',
      encodingGIF: 'Encoding GIF89a...',
      fetchingUrl: 'Fetching video from link...',
      copied: 'Copied! Paste into AFFiNE (Ctrl+V)',
      copyFail: 'Downloaded automatically (Browser restricts raw WebP clipboard)',
      saved: 'saved',
      verticalKept: 'Full vertical height preserved',
      summaryPrefix: 'Output:'
    }
  : {
      headlineWebP: 'Bırak.<br>WebP olsun.',
      headlineGIF: 'Bırak.<br>GIF olsun.',
      eyebrowWebP: 'Ücretsiz online video GIF ve hareketli WebP dönüştürücü',
      eyebrowGIF: 'Ücretsiz online videoyu GIF yapma aracı',
      btnWebP: 'WebP Oluştur',
      btnGIF: 'GIF Oluştur',
      extracting: 'Kareler ayıklanıyor...',
      encodingWebP: 'Hareketli WebP işleniyor...',
      encodingGIF: 'Optimize GIF89a işleniyor...',
      fetchingUrl: 'Bağlantıdan video çekiliyor...',
      copied: 'Panoya kopyalandı! AFFiNE’ye yapıştır (Ctrl+V)',
      copyFail: 'Dosya indirildi (Sürükleyip AFFiNE’ye bırakabilirsin)',
      saved: 'daha küçük',
      verticalKept: 'Dikey tam boy korundu',
      summaryPrefix: 'Çıktı:'
    };

// State
const state = {
  format: 'webp',      // 'webp' | 'gif'
  mode: 'simple',      // 'simple' | 'pro'
  size: '480',         // '360' | '480' | '720' | 'orig'
  fps: 15,             // 10 | 15 | 24
  aspect: 'orig',      // 'orig' | '9:16' | '1:1' | '16:9'
  affineLock: true,
  file: null,
  videoUrl: null,
  fileName: 'video',
  originalBytes: 0,
  duration: 0,
  videoWidth: 0,
  videoHeight: 0,
  resultBlob: null,
  resultUrl: null
};

// DOM Elements
const kindBtns = document.querySelectorAll('[data-kind-format]');
const eyebrowEl = document.getElementById('eyebrow');
const headlineEl = document.getElementById('headline');
const modeSeg = document.getElementById('mode');
const proPanel = document.getElementById('pro');
const boxEl = document.getElementById('box');
const dropzoneEl = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const urlInput = document.getElementById('url-input');
const urlBtn = document.getElementById('url-btn');
const loadedCard = document.getElementById('loaded-card');
const previewVideo = document.getElementById('preview-video');
const loadedName = document.getElementById('loaded-name');
const badgeRes = document.getElementById('badge-res');
const badgeSize = document.getElementById('badge-size');
const badgeAffine = document.getElementById('badge-affine');
const trimStart = document.getElementById('trim-start');
const trimEnd = document.getElementById('trim-end');
const removeBtn = document.getElementById('remove-btn');
const countEl = document.getElementById('count');
const goBtn = document.getElementById('go');
const dailyBtn = document.getElementById('daily');

// Stage Elements
const stageEl = document.getElementById('stage');
const frameEl = document.getElementById('frame');
const resultImg = document.getElementById('result');
const waitEl = document.getElementById('wait');
const waitBig = document.getElementById('wait-big');
const waitSmall = document.getElementById('wait-small');
const progressBar = document.querySelector('#progress i');
const noticeEl = document.getElementById('notice');
const actionsEl = document.getElementById('actions');
const downloadBtn = document.getElementById('download');
const copyBtn = document.getElementById('copy-btn');
const againBtn = document.getElementById('again');
const metaEl = document.getElementById('meta');

// Format bytes helper
function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Update Segmented Control sliding thumb
function updateSegThumb(segEl, activeIndex, totalCount) {
  const thumb = segEl.querySelector('.thumb');
  if (!thumb) return;
  thumb.style.setProperty('--w', `calc((100% - 4px) / ${totalCount})`);
  thumb.style.setProperty('--x', `${activeIndex * 100}%`);
}

// Sync UI with current state
function syncUI() {
  const isWebP = state.format === 'webp';

  // Top kind pill
  kindBtns.forEach((btn) => {
    const active = btn.dataset.kindFormat === state.format;
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  // Hero text
  if (eyebrowEl) eyebrowEl.textContent = isWebP ? TEXT.eyebrowWebP : TEXT.eyebrowGIF;
  if (headlineEl) headlineEl.innerHTML = isWebP ? TEXT.headlineWebP : TEXT.headlineGIF;
  if (goBtn) goBtn.textContent = isWebP ? TEXT.btnWebP : TEXT.btnGIF;

  // Format seg inside Pro
  const formatSeg = document.getElementById('seg-format');
  if (formatSeg) {
    const btns = Array.from(formatSeg.querySelectorAll('button'));
    btns.forEach((b, idx) => {
      const checked = b.dataset.v === state.format;
      b.setAttribute('aria-checked', String(checked));
      if (checked) updateSegThumb(formatSeg, idx, btns.length);
    });
  }

  // Summary in box footer
  const fmtLabel = isWebP ? 'Hareketli WebP' : 'GIF89a';
  const resLabel = state.size === 'orig' ? (isEn ? 'Original' : 'Orijinal') : `${state.size}p`;
  countEl.textContent = `${TEXT.summaryPrefix} ${fmtLabel} · ${resLabel} · ${state.fps} FPS`;
}

// Setup Segmented Controls
function initSegmentedControls() {
  // Top Kind Switcher (Hareketli WebP / GIF)
  kindBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      state.format = btn.dataset.kindFormat;
      syncUI();
    });
  });

  // Mode Seg (Basit / Pro)
  if (modeSeg) {
    const btns = Array.from(modeSeg.querySelectorAll('button'));
    btns.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.setAttribute('aria-selected', 'false'));
        btn.setAttribute('aria-selected', 'true');
        updateSegThumb(modeSeg, idx, btns.length);
        state.mode = btn.dataset.v;
        proPanel.hidden = state.mode !== 'pro';
      });
    });
  }

  // Generic radio segs in Pro panel
  const setupRadioSeg = (id, key, transform = (v) => v) => {
    const seg = document.getElementById(id);
    if (!seg) return;
    const btns = Array.from(seg.querySelectorAll('button'));
    btns.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.setAttribute('aria-checked', 'false'));
        btn.setAttribute('aria-checked', 'true');
        updateSegThumb(seg, idx, btns.length);
        state[key] = transform(btn.dataset.v);
        syncUI();
      });
    });
  };

  setupRadioSeg('seg-format', 'format');
  setupRadioSeg('seg-size', 'size');
  setupRadioSeg('seg-fps', 'fps', Number);

  // Aspect shapes
  const aspectGroup = document.getElementById('aspect');
  if (aspectGroup) {
    const btns = Array.from(aspectGroup.querySelectorAll('button'));
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        btns.forEach((b) => b.setAttribute('aria-checked', 'false'));
        btn.setAttribute('aria-checked', 'true');
        state.aspect = btn.dataset.v;
        syncUI();
      });
    });
  }

  // AFFiNE Vertical Lock switch
  const affineSwitch = document.getElementById('affine-lock');
  if (affineSwitch) {
    affineSwitch.addEventListener('change', () => {
      state.affineLock = affineSwitch.checked;
      if (state.affineLock) {
        state.aspect = 'orig';
        const aspectBtns = document.querySelectorAll('#aspect button');
        aspectBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === 'orig')));
      }
      if (badgeAffine) badgeAffine.hidden = !state.affineLock;
    });
  }
}

// Load video file into preview
function loadVideoSource(srcUrl, name, byteSize = 0) {
  hideNotice();
  if (state.videoUrl && state.videoUrl.startsWith('blob:')) {
    URL.revokeObjectURL(state.videoUrl);
  }

  state.videoUrl = srcUrl;
  state.fileName = name.replace(/\.[^.]+$/, '') || 'video';
  state.originalBytes = byteSize;

  previewVideo.crossOrigin = 'anonymous';
  previewVideo.src = srcUrl;
  previewVideo.muted = true;
  previewVideo.playsInline = true;

  previewVideo.onloadedmetadata = () => {
    state.duration = previewVideo.duration || 4;
    state.videoWidth = previewVideo.videoWidth || 720;
    state.videoHeight = previewVideo.videoHeight || 1280;

    const isVertical = state.videoHeight > state.videoWidth;
    const orientText = isVertical ? (isEn ? 'Vertical' : 'Dikey') : (isEn ? 'Horizontal' : 'Yatay');

    loadedName.textContent = name;
    badgeRes.textContent = `${state.videoWidth}×${state.videoHeight} · ${orientText}`;
    badgeSize.textContent = byteSize > 0 ? formatBytes(byteSize) : `${state.duration.toFixed(1)}s`;
    badgeAffine.hidden = !state.affineLock;

    trimStart.value = '0';
    trimStart.max = Math.max(0, state.duration - 0.5).toFixed(1);
    const defaultEnd = Math.min(state.duration, 10).toFixed(1);
    trimEnd.value = defaultEnd;
    trimEnd.max = state.duration.toFixed(1);

    dropzoneEl.hidden = true;
    loadedCard.hidden = false;
    goBtn.disabled = false;
    previewVideo.play().catch(() => {});
  };

  previewVideo.onerror = () => {
    showNotice(
      isEn
        ? 'Could not decode this video stream directly. Please download the MP4 file and drop it into the box.'
        : 'Bu video bağlantısı doğrudan çözümlenemedi. Videoyu bilgisayarınıza indirip kutuya sürükleyerek anında dönüştürebilirsiniz.',
      true
    );
  };
}

function handleFileSelect(file) {
  if (!file) return;
  if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|mkv|m4v|avi)$/i.test(file.name)) {
    showNotice(
      isEn ? 'Please select a valid video file (MP4, WebM, MOV).' : 'Lütfen geçerli bir video dosyası seçin (MP4, WebM, MOV).',
      true
    );
    return;
  }
  state.file = file;
  const blobUrl = URL.createObjectURL(file);
  loadVideoSource(blobUrl, file.name, file.size);
}

// Fetch video from Pinterest / Facebook / Direct URL
async function handleUrlExtract(rawUrl) {
  const url = (rawUrl || urlInput.value || '').trim();
  if (!url) return;

  hideNotice();
  urlBtn.disabled = true;
  const origText = urlBtn.textContent;
  urlBtn.textContent = '...';

  try {
    // Check if direct local or CORS-friendly mp4 first
    const res = await fetch(`/api/extract?url=${encodeURIComponent(url)}`);
    const data = await res.json();

    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Bağlantıdan video çekilemedi.');
    }

    // Fetch video blob through proxy so we know exact size and avoid CORS canvas taint
    const vidRes = await fetch(data.proxyUrl);
    if (!vidRes.ok) throw new Error('Video akışı indirilemedi.');
    const blob = await vidRes.blob();
    const blobUrl = URL.createObjectURL(blob);
    const name = `${data.source || 'video'}-${Date.now().toString().slice(-4)}.mp4`;
    loadVideoSource(blobUrl, name, blob.size);
  } catch (err) {
    showNotice(err.message, true);
  } finally {
    urlBtn.disabled = false;
    urlBtn.textContent = origText;
  }
}

// Run conversion (Video -> Animated WebP or GIF89a)
async function runConversion(customFrames = null) {
  hideNotice();
  stageEl.hidden = false;
  frameEl.classList.add('busy');
  resultImg.classList.remove('in');
  resultImg.hidden = true;
  waitEl.hidden = false;
  actionsEl.hidden = true;
  metaEl.hidden = true;
  goBtn.disabled = true;

  const updateProgress = (ratio, label) => {
    const pct = Math.min(100, Math.max(1, Math.round(ratio * 100)));
    waitBig.textContent = `%${pct}`;
    if (label) waitSmall.textContent = label;
    if (progressBar) progressBar.style.width = `${pct}%`;
  };

  stageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  try {
    let frames, width, height;
    const fps = state.fps;

    if (customFrames) {
      frames = customFrames.frames;
      width = customFrames.width;
      height = customFrames.height;
      updateProgress(0.5, state.format === 'webp' ? TEXT.encodingWebP : TEXT.encodingGIF);
    } else {
      previewVideo.pause();
      const sTime = Math.max(0, parseFloat(trimStart.value) || 0);
      const eTime = Math.min(state.duration || 5, Math.max(sTime + 0.3, parseFloat(trimEnd.value) || 5));

      updateProgress(0.05, TEXT.extracting);
      const extracted = await extractVideoFrames({
        videoEl: previewVideo,
        startTime: sTime,
        endTime: eTime,
        fps,
        targetSize: state.size,
        aspectMode: state.affineLock ? 'orig' : state.aspect,
        onProgress: (p) => updateProgress(p, TEXT.extracting)
      });
      frames = extracted.frames;
      width = extracted.width;
      height = extracted.height;
    }

    let outBlob;
    if (state.format === 'webp') {
      updateProgress(0.52, TEXT.encodingWebP);
      outBlob = await encodeAnimatedWebP(frames, width, height, fps, (p) =>
        updateProgress(p, TEXT.encodingWebP)
      );
    } else {
      updateProgress(0.52, TEXT.encodingGIF);
      outBlob = await encodeGIF89a(frames, width, height, fps, (p) =>
        updateProgress(p, TEXT.encodingGIF)
      );
    }

    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    state.resultBlob = outBlob;
    state.resultUrl = URL.createObjectURL(outBlob);

    const ext = state.format === 'webp' ? 'webp' : 'gif';
    const outFileName = `${state.fileName}-affine.${ext}`;

    resultImg.onload = () => {
      frameEl.classList.remove('busy');
      waitEl.hidden = true;
      resultImg.hidden = false;
      requestAnimationFrame(() => resultImg.classList.add('in'));
      actionsEl.hidden = false;
      metaEl.hidden = false;
    };
    resultImg.src = state.resultUrl;

    downloadBtn.href = state.resultUrl;
    downloadBtn.download = outFileName;

    // Meta stats
    const newSizeStr = formatBytes(outBlob.size);
    let savingsHtml = `<span>${width}×${height}px · ${frames.length} kare · ${ext.toUpperCase()}</span>`;
    if (state.originalBytes > outBlob.size) {
      const pctSaved = Math.round((1 - outBlob.size / state.originalBytes) * 100);
      savingsHtml += `<strong>${formatBytes(state.originalBytes)} → ${newSizeStr} (%${pctSaved} ${TEXT.saved})</strong>`;
    } else {
      savingsHtml += `<strong>${newSizeStr} · ${TEXT.verticalKept}</strong>`;
    }
    metaEl.innerHTML = savingsHtml;
  } catch (err) {
    frameEl.classList.remove('busy');
    stageEl.hidden = true;
    showNotice(err.message || 'Dönüştürme sırasında bir hata oluştu.', true);
  } finally {
    goBtn.disabled = !state.videoUrl && !customFrames;
  }
}

function showNotice(msg, isBad = false) {
  noticeEl.textContent = msg;
  noticeEl.className = isBad ? 'notice bad' : 'notice';
  noticeEl.hidden = false;
}

function hideNotice() {
  noticeEl.hidden = true;
}

// Event Listeners
function initEvents() {
  // Dropzone click & keyboard
  dropzoneEl.addEventListener('click', () => fileInput.click());
  dropzoneEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
  });

  // Drag & Drop on whole box
  ['dragenter', 'dragover'].forEach((evt) => {
    boxEl.addEventListener(evt, (e) => {
      e.preventDefault();
      boxEl.classList.add('dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    boxEl.addEventListener(evt, (e) => {
      e.preventDefault();
      boxEl.classList.remove('dragover');
    });
  });

  boxEl.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelect(file);
  });

  // Global Paste (Ctrl+V video file or video URL!)
  window.addEventListener('paste', (e) => {
    if (document.activeElement === urlInput) return;
    const file = e.clipboardData?.files?.[0];
    if (file) {
      handleFileSelect(file);
      return;
    }
    const text = e.clipboardData?.getData('text');
    if (text && /^https?:\/\//i.test(text.trim())) {
      urlInput.value = text.trim();
      handleUrlExtract(text.trim());
    }
  });

  // URL Fetch button & Enter key
  urlBtn.addEventListener('click', () => handleUrlExtract());
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleUrlExtract();
    }
  });

  // Remove loaded video
  removeBtn.addEventListener('click', () => {
    previewVideo.pause();
    previewVideo.removeAttribute('src');
    state.file = null;
    state.videoUrl = null;
    loadedCard.hidden = true;
    dropzoneEl.hidden = false;
    goBtn.disabled = true;
    stageEl.hidden = true;
  });

  // Form submit -> Convert
  document.getElementById('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.videoUrl) return;
    runConversion();
  });

  // Daily / AFFiNE 1-click Demo button
  if (dailyBtn) {
    dailyBtn.addEventListener('click', async () => {
      state.format = 'webp';
      state.affineLock = true;
      syncUI();
      state.fileName = 'affine-dikey-demo';
      state.originalBytes = 4850000; // 4.85 MB örnek MP4 karşılığı
      const demo = await generateDemoVerticalFrames();
      await runConversion(demo);
    });
  }

  // Copy / Download actions
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      if (!state.resultBlob) return;
      try {
        if (navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([
            new ClipboardItem({ [state.resultBlob.type]: state.resultBlob })
          ]);
          const orig = copyBtn.textContent;
          copyBtn.textContent = TEXT.copied;
          setTimeout(() => (copyBtn.textContent = orig), 2600);
          return;
        }
      } catch {
        // Browsers often restrict image/webp in ClipboardItem; trigger instant download + notify
      }
      downloadBtn.click();
      const orig = copyBtn.textContent;
      copyBtn.textContent = TEXT.copyFail;
      setTimeout(() => (copyBtn.textContent = orig), 3000);
    });
  }

  if (againBtn) {
    againBtn.addEventListener('click', () => {
      removeBtn.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Auto-handle ?url=... & ?format=... from Violentmonkey or share links
  const params = new URLSearchParams(window.location.search);
  const qFormat = params.get('format');
  if (qFormat === 'gif' || qFormat === 'webp') {
    state.format = qFormat;
  }
  const qUrl = params.get('url');
  if (qUrl) {
    urlInput.value = qUrl;
    handleUrlExtract(qUrl);
  }
}

initSegmentedControls();
initEvents();
syncUI();
