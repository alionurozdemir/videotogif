import {
  encodeAnimatedWebP,
  encodeGIF89a,
  extractVideoFrames
} from './converter.js';

const isEn = document.documentElement.lang === 'en';
const UNIT = isEn ? 's' : ' sn';

const TEXT = isEn
  ? {
      extracting: 'Extracting frames...',
      encodingWebP: 'Encoding Animated WebP...',
      encodingGIF: 'Encoding GIF...',
      smaller: 'smaller than GIF',
      frames: 'frames',
      unavailable: 'N/A',
      autoIdle: 'Auto-optimized · Original aspect ratio',
      autoClip: 'Auto-optimized · WebP + GIF',
      fetchingDefault: 'Fetching video...',
      fetchingFrom: (p) => `Fetching ${p} video...`,
      fetchingSub: 'Please wait, resolving video link',
      downloading: 'Downloading video...',
      preparingPreview: 'Preparing preview...',
      preparingSub: 'Loading video frames into trimmer'
    }
  : {
      extracting: 'Kareler ayıklanıyor...',
      encodingWebP: 'Hareketli WebP hazırlanıyor...',
      encodingGIF: 'GIF hazırlanıyor...',
      smaller: 'GIF’ten daha küçük',
      frames: 'kare',
      unavailable: 'Yok',
      autoIdle: 'Otomatik optimize · Orijinal dikey & yatay oran',
      autoClip: 'Otomatik optimize · WebP + GIF',
      fetchingDefault: 'Video getiriliyor...',
      fetchingFrom: (p) => `${p} videosu getiriliyor...`,
      fetchingSub: 'Lütfen bekleyin, video bağlantısı çözümleniyor',
      downloading: 'Video indiriliyor...',
      preparingPreview: 'Önizleme hazırlanıyor...',
      preparingSub: 'Video ve film şeridi kareleri yükleniyor'
    };

// State (zero manual bloat — optimal auto-profile always preserves original orientation)
const state = {
  file: null,
  videoUrl: null,
  fileName: 'video',
  originalBytes: 0,
  duration: 0,
  trimStart: 0,
  trimEnd: 6,
  isDraggingTrim: false,
  videoWidth: 0,
  videoHeight: 0,
  webpBlob: null,
  webpUrl: null,
  gifBlob: null,
  gifUrl: null,
  thumbJobId: 0
};

// DOM Elements
const boxEl = document.getElementById('box');
const dropzoneEl = document.getElementById('dropzone');
const loadingCard = document.getElementById('loading-card');
const loadingTitle = document.getElementById('loading-title');
const loadingSub = document.getElementById('loading-sub');
const loadingBar = document.getElementById('loading-bar');
const loadingBarFill = document.querySelector('#loading-bar i');
const fileInput = document.getElementById('file-input');
const urlInput = document.getElementById('url-input');
const urlBtn = document.getElementById('url-btn');
const loadedCard = document.getElementById('loaded-card');
const videoMonitor = document.getElementById('video-monitor');
const previewVideo = document.getElementById('preview-video');
const monitorTimePill = document.getElementById('monitor-time-pill');
const playToggleBtn = document.getElementById('play-toggle-btn');
const iconPause = document.getElementById('icon-pause');
const iconPlay = document.getElementById('icon-play');
const loadedName = document.getElementById('loaded-name');
const badgeRes = document.getElementById('badge-res');
const badgeSize = document.getElementById('badge-size');
const removeBtn = document.getElementById('remove-btn');
const countEl = document.getElementById('count');
const goBtn = document.getElementById('go');

// iPhone Filmstrip Trimmer Elements
const filmstripStage = document.getElementById('filmstrip-stage');
const filmstripThumbs = document.getElementById('filmstrip-thumbs');
const trimMaskLeft = document.getElementById('trim-mask-left');
const trimMaskRight = document.getElementById('trim-mask-right');
const trimWindow = document.getElementById('trim-window');
const trimHandleLeft = document.getElementById('trim-handle-left');
const trimHandleRight = document.getElementById('trim-handle-right');
const trimPlayhead = document.getElementById('trim-playhead');
const trimStartLabel = document.getElementById('trim-start-label');
const trimEndLabel = document.getElementById('trim-end-label');
const trimDurLabel = document.getElementById('trim-dur-label');
const tooltipLeft = document.getElementById('tooltip-left');
const tooltipRight = document.getElementById('tooltip-right');
const tooltipWindow = document.getElementById('tooltip-window');
const presetBtns = document.querySelectorAll('.trim-preset-btn');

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
const downloadWebpBtn = document.getElementById('download-webp');
const downloadGifBtn = document.getElementById('download-gif');
const sizeWebpEl = document.getElementById('size-webp');
const sizeGifEl = document.getElementById('size-gif');
const againBtn = document.getElementById('again');
const metaEl = document.getElementById('meta');

// Smart auto-optimization profile: crisp quality without bloating MB
function getAutoProfile(clipDur) {
  if (clipDur <= 6) {
    return { size: 420, fps: 12, quality: 0.78 };
  }
  if (clipDur <= 12) {
    return { size: 360, fps: 10, quality: 0.75 };
  }
  return { size: 320, fps: 8, quality: 0.72 };
}

function detectPlatformLabel(rawUrl) {
  const u = (rawUrl || '').toLowerCase();
  if (u.includes('facebook.com') || u.includes('fb.watch')) return 'Facebook';
  if (u.includes('pinterest.') || u.includes('pin.it')) return 'Pinterest';
  if (u.includes('youtube.com') || u.includes('youtu.be')) return 'YouTube';
  if (u.includes('instagram.com')) return 'Instagram';
  return '';
}

function showLoadingCard(title, sub, pct = null) {
  if (dropzoneEl) dropzoneEl.hidden = true;
  if (loadedCard) loadedCard.hidden = true;
  if (stageEl) stageEl.hidden = true;
  if (loadingCard) loadingCard.hidden = false;
  if (loadingTitle && title) loadingTitle.textContent = title;
  if (loadingSub && sub) loadingSub.textContent = sub;
  if (loadingBar && loadingBarFill) {
    if (pct === null) {
      loadingBar.hidden = true;
    } else {
      loadingBar.hidden = false;
      loadingBarFill.style.width = `${Math.max(8, Math.min(100, Math.round(pct)))}%`;
    }
  }
}

function hideLoadingCard() {
  if (loadingCard) loadingCard.hidden = true;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtSec(sec) {
  const s = Math.max(0, Number(sec) || 0);
  return `${s.toFixed(1)}${UNIT}`;
}

function fmtClock(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

function syncUI() {
  if (!countEl) return;
  if (state.videoUrl) {
    const clipDur = Math.max(0.3, state.trimEnd - state.trimStart).toFixed(1);
    countEl.textContent = `${TEXT.autoClip} · ${clipDur}${UNIT}`;
  } else {
    countEl.textContent = TEXT.autoIdle;
  }
}

// ============================================================
// iPHONE FILMSTRIP TRIMMER LOGIC
// ============================================================
function updateTrimmerVisuals() {
  const dur = Math.max(0.1, state.duration);
  const startPct = Math.max(0, Math.min(100, (state.trimStart / dur) * 100));
  const endPct = Math.max(startPct, Math.min(100, (state.trimEnd / dur) * 100));
  const rightMaskPct = Math.max(0, 100 - endPct);
  const clipDur = Math.max(0.2, state.trimEnd - state.trimStart);

  if (trimMaskLeft) trimMaskLeft.style.width = `${startPct}%`;
  if (trimMaskRight) trimMaskRight.style.width = `${rightMaskPct}%`;
  if (trimWindow) {
    trimWindow.style.left = `${startPct}%`;
    trimWindow.style.right = `${rightMaskPct}%`;
  }

  if (trimStartLabel) trimStartLabel.textContent = fmtSec(state.trimStart);
  if (trimEndLabel) trimEndLabel.textContent = fmtSec(state.trimEnd);
  if (trimDurLabel) trimDurLabel.textContent = `✂ ${clipDur.toFixed(1)}${UNIT}`;

  if (tooltipLeft) tooltipLeft.textContent = fmtSec(state.trimStart);
  if (tooltipRight) tooltipRight.textContent = fmtSec(state.trimEnd);
  if (tooltipWindow) {
    tooltipWindow.textContent = `${state.trimStart.toFixed(1)} – ${state.trimEnd.toFixed(1)}${UNIT}`;
  }

  presetBtns.forEach((btn) => {
    const val = btn.dataset.dur;
    if (val === 'all') {
      btn.classList.toggle('active', Math.abs(clipDur - dur) < 0.25);
    } else {
      const target = Math.min(dur, Number(val));
      btn.classList.toggle('active', Math.abs(clipDur - target) < 0.25 && Math.abs(clipDur - dur) >= 0.25);
    }
  });

  syncUI();
}

function updatePlayheadVisual(currentTime) {
  const dur = Math.max(0.1, state.duration);
  const pct = Math.max(0, Math.min(100, (currentTime / dur) * 100));
  if (trimPlayhead) trimPlayhead.style.left = `${pct}%`;
  if (monitorTimePill) {
    const clipCurrent = Math.max(0, currentTime - state.trimStart);
    const clipTotal = Math.max(0.2, state.trimEnd - state.trimStart);
    monitorTimePill.textContent = `${fmtClock(currentTime)}  (${clipCurrent.toFixed(1)} / ${clipTotal.toFixed(1)}${UNIT})`;
  }
}

async function generateFilmstripThumbnails(srcUrl, duration, jobId) {
  if (!filmstripThumbs) return;
  filmstripThumbs.innerHTML = '';
  const thumbCount = 9;
  const placeholders = [];

  for (let i = 0; i < thumbCount; i++) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 120;
    const ctx = c.getContext('2d');
    ctx.fillStyle = i % 2 === 0 ? '#1c1c1f' : '#252529';
    ctx.fillRect(0, 0, c.width, c.height);
    filmstripThumbs.appendChild(c);
    placeholders.push(c);
  }

  const thumbVid = document.createElement('video');
  thumbVid.crossOrigin = 'anonymous';
  thumbVid.muted = true;
  thumbVid.playsInline = true;
  thumbVid.src = srcUrl;

  await new Promise((resolve) => {
    thumbVid.onloadeddata = resolve;
    thumbVid.onerror = resolve;
    setTimeout(resolve, 2000);
  });

  for (let i = 0; i < thumbCount; i++) {
    if (state.thumbJobId !== jobId) break;
    const t = Math.min(Math.max(0.05, duration - 0.1), ((i + 0.5) / thumbCount) * duration);
    await new Promise((resolve) => {
      const done = () => {
        thumbVid.removeEventListener('seeked', done);
        resolve();
      };
      thumbVid.addEventListener('seeked', done, { once: true });
      try {
        thumbVid.currentTime = t;
      } catch {
        resolve();
      }
      setTimeout(done, 350);
    });

    if (state.thumbJobId !== jobId) break;
    const c = placeholders[i];
    if (c && thumbVid.videoWidth > 0 && thumbVid.videoHeight > 0) {
      const ctx = c.getContext('2d');
      const vw = thumbVid.videoWidth;
      const vh = thumbVid.videoHeight;
      const targetRatio = c.width / c.height;
      const srcRatio = vw / vh;
      let sx = 0, sy = 0, sw = vw, sh = vh;
      if (srcRatio > targetRatio) {
        sw = vh * targetRatio;
        sx = (vw - sw) / 2;
      } else {
        sh = vw / targetRatio;
        sy = (vh - sh) / 2;
      }
      ctx.drawImage(thumbVid, sx, sy, sw, sh, 0, 0, c.width, c.height);
    }
  }

  thumbVid.removeAttribute('src');
  thumbVid.load();
}

function initFilmstripInteractions() {
  if (!filmstripStage) return;

  let dragMode = null;
  let startX = 0;
  let initialStart = 0;
  let initialEnd = 0;
  let wasPlayingBeforeDrag = true;

  const MIN_CLIP = 0.5;

  const getRatioDelta = (clientX) => {
    const rect = filmstripStage.getBoundingClientRect();
    if (!rect.width) return 0;
    return (clientX - startX) / rect.width;
  };

  const getTimeAtClientX = (clientX) => {
    const rect = filmstripStage.getBoundingClientRect();
    if (!rect.width) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * state.duration;
  };

  const onPointerDown = (e, mode) => {
    if (!state.duration) return;
    e.preventDefault();
    e.stopPropagation();

    dragMode = mode;
    startX = e.clientX;
    initialStart = state.trimStart;
    initialEnd = state.trimEnd;
    state.isDraggingTrim = true;
    wasPlayingBeforeDrag = !previewVideo.paused;
    previewVideo.pause();

    if (mode === 'left') trimHandleLeft.classList.add('dragging');
    if (mode === 'right') trimHandleRight.classList.add('dragging');
    if (mode === 'window') trimWindow.classList.add('dragging');

    if (mode === 'scrub') {
      const t = getTimeAtClientX(e.clientX);
      const clamped = Math.max(state.trimStart, Math.min(state.trimEnd, t));
      previewVideo.currentTime = clamped;
      updatePlayheadVisual(clamped);
    }

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp, { once: true });
  };

  const onPointerMove = (e) => {
    if (!dragMode || !state.duration) return;
    const deltaSec = getRatioDelta(e.clientX) * state.duration;

    if (dragMode === 'left') {
      const nextStart = Math.max(0, Math.min(state.trimEnd - MIN_CLIP, initialStart + deltaSec));
      state.trimStart = Number(nextStart.toFixed(1));
      updateTrimmerVisuals();
      previewVideo.currentTime = state.trimStart;
      updatePlayheadVisual(state.trimStart);
    } else if (dragMode === 'right') {
      const nextEnd = Math.min(
        state.duration,
        Math.max(state.trimStart + MIN_CLIP, initialEnd + deltaSec)
      );
      state.trimEnd = Number(nextEnd.toFixed(1));
      updateTrimmerVisuals();
      previewVideo.currentTime = state.trimEnd;
      updatePlayheadVisual(state.trimEnd);
    } else if (dragMode === 'window') {
      const span = initialEnd - initialStart;
      let nextStart = initialStart + deltaSec;
      if (nextStart < 0) nextStart = 0;
      if (nextStart + span > state.duration) nextStart = state.duration - span;
      state.trimStart = Number(nextStart.toFixed(1));
      state.trimEnd = Number((nextStart + span).toFixed(1));
      updateTrimmerVisuals();
      previewVideo.currentTime = state.trimStart;
      updatePlayheadVisual(state.trimStart);
    } else if (dragMode === 'scrub') {
      const t = getTimeAtClientX(e.clientX);
      const clamped = Math.max(state.trimStart, Math.min(state.trimEnd, t));
      previewVideo.currentTime = clamped;
      updatePlayheadVisual(clamped);
    }
  };

  const onPointerUp = () => {
    window.removeEventListener('pointermove', onPointerMove);
    trimHandleLeft.classList.remove('dragging');
    trimHandleRight.classList.remove('dragging');
    trimWindow.classList.remove('dragging');

    const lastMode = dragMode;
    dragMode = null;
    state.isDraggingTrim = false;

    if (lastMode === 'left' || lastMode === 'right' || lastMode === 'window') {
      previewVideo.currentTime = state.trimStart;
    }
    if (wasPlayingBeforeDrag) {
      previewVideo.play().catch(() => {});
    }
  };

  trimHandleLeft.addEventListener('pointerdown', (e) => onPointerDown(e, 'left'));
  trimHandleRight.addEventListener('pointerdown', (e) => onPointerDown(e, 'right'));
  trimWindow.addEventListener('pointerdown', (e) => {
    if (e.target === trimHandleLeft || e.target === trimHandleRight) return;
    onPointerDown(e, 'window');
  });
  filmstripStage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.trim-handle') || e.target.closest('.trim-window')) return;
    onPointerDown(e, 'scrub');
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.duration) return;
      const val = btn.dataset.dur;
      if (val === 'all') {
        state.trimStart = 0;
        state.trimEnd = Number(state.duration.toFixed(1));
      } else {
        const span = Math.min(state.duration, Number(val));
        if (state.trimStart + span <= state.duration) {
          state.trimEnd = Number((state.trimStart + span).toFixed(1));
        } else {
          state.trimStart = 0;
          state.trimEnd = Number(span.toFixed(1));
        }
      }
      updateTrimmerVisuals();
      previewVideo.currentTime = state.trimStart;
      previewVideo.play().catch(() => {});
    });
  });

  previewVideo.addEventListener('timeupdate', () => {
    if (state.isDraggingTrim) return;
    const t = previewVideo.currentTime;
    if (t >= state.trimEnd - 0.04 || t < state.trimStart - 0.1) {
      previewVideo.currentTime = state.trimStart;
      if (!previewVideo.paused) previewVideo.play().catch(() => {});
    }
    updatePlayheadVisual(previewVideo.currentTime);
  });

  previewVideo.addEventListener('play', () => {
    videoMonitor.classList.remove('paused');
    if (iconPause) iconPause.hidden = false;
    if (iconPlay) iconPlay.hidden = true;
  });

  previewVideo.addEventListener('pause', () => {
    if (!state.isDraggingTrim) videoMonitor.classList.add('paused');
    if (iconPause) iconPause.hidden = true;
    if (iconPlay) iconPlay.hidden = false;
  });

  const togglePlay = () => {
    if (previewVideo.paused) {
      if (previewVideo.currentTime >= state.trimEnd || previewVideo.currentTime < state.trimStart) {
        previewVideo.currentTime = state.trimStart;
      }
      previewVideo.play().catch(() => {});
    } else {
      previewVideo.pause();
    }
  };

  videoMonitor.addEventListener('click', togglePlay);
  if (playToggleBtn) playToggleBtn.addEventListener('click', togglePlay);
}

// Load video file into preview & filmstrip
function loadVideoSource(srcUrl, name, byteSize = 0) {
  hideNotice();
  if (state.videoUrl && state.videoUrl.startsWith('blob:')) {
    URL.revokeObjectURL(state.videoUrl);
  }

  state.videoUrl = srcUrl;
  state.fileName = name.replace(/\.[^.]+$/, '') || 'video';
  state.originalBytes = byteSize;
  const currentJobId = ++state.thumbJobId;

  previewVideo.crossOrigin = 'anonymous';
  previewVideo.src = srcUrl;
  previewVideo.muted = true;
  previewVideo.playsInline = true;

  previewVideo.onloadedmetadata = () => {
    const dur = Math.max(0.5, previewVideo.duration || 6);
    state.duration = dur;
    state.videoWidth = previewVideo.videoWidth || 720;
    state.videoHeight = previewVideo.videoHeight || 1280;

    state.trimStart = 0;
    state.trimEnd = Number(Math.min(dur, 6).toFixed(1));

    const isVertical = state.videoHeight > state.videoWidth;
    const orientText = isVertical ? (isEn ? 'Vertical' : 'Dikey') : (isEn ? 'Horizontal' : 'Yatay');

    loadedName.textContent = name;
    badgeRes.textContent = `${state.videoWidth}×${state.videoHeight} · ${orientText}`;
    badgeSize.textContent = byteSize > 0 ? formatBytes(byteSize) : `${dur.toFixed(1)}s`;

    hideLoadingCard();
    dropzoneEl.hidden = true;
    loadedCard.hidden = false;
    goBtn.disabled = false;

    updateTrimmerVisuals();
    updatePlayheadVisual(0);
    previewVideo.currentTime = 0;
    previewVideo.play().catch(() => {});

    generateFilmstripThumbnails(srcUrl, dur, currentJobId);
  };

  previewVideo.onerror = () => {
    hideLoadingCard();
    dropzoneEl.hidden = false;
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
  showLoadingCard(TEXT.preparingPreview, TEXT.preparingSub, null);
  const blobUrl = URL.createObjectURL(file);
  loadVideoSource(blobUrl, file.name, file.size);
}

async function handleUrlExtract(rawUrl) {
  const url = (rawUrl || urlInput.value || '').trim();
  if (!url) return;

  hideNotice();
  urlBtn.disabled = true;
  goBtn.disabled = true;
  const origText = urlBtn.textContent;
  urlBtn.textContent = '...';

  const platform = detectPlatformLabel(url);
  showLoadingCard(
    platform ? TEXT.fetchingFrom(platform) : TEXT.fetchingDefault,
    TEXT.fetchingSub,
    18
  );

  try {
    const res = await fetch(`/api/extract?url=${encodeURIComponent(url)}`);
    const data = await res.json();

    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Bağlantıdan video çekilemedi.');
    }

    showLoadingCard(TEXT.downloading, TEXT.fetchingSub, 35);
    const vidRes = await fetch(data.proxyUrl);
    if (!vidRes.ok) throw new Error('Video akışı indirilemedi.');

    const totalBytes = Number(vidRes.headers.get('content-length')) || 0;
    let blob;

    if (vidRes.body && typeof vidRes.body.getReader === 'function') {
      const reader = vidRes.body.getReader();
      const chunks = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        if (totalBytes > 0) {
          const pct = 35 + (received / totalBytes) * 58;
          showLoadingCard(
            TEXT.downloading,
            `${formatBytes(received)} / ${formatBytes(totalBytes)}`,
            pct
          );
        } else {
          showLoadingCard(TEXT.downloading, `${formatBytes(received)}`, 68);
        }
      }
      blob = new Blob(chunks, { type: vidRes.headers.get('content-type') || 'video/mp4' });
    } else {
      blob = await vidRes.blob();
    }

    showLoadingCard(TEXT.preparingPreview, TEXT.preparingSub, 96);
    const blobUrl = URL.createObjectURL(blob);
    const name = `${data.source || 'video'}-${Date.now().toString().slice(-4)}.mp4`;
    loadVideoSource(blobUrl, name, blob.size);
  } catch (err) {
    hideLoadingCard();
    if (!state.videoUrl) {
      dropzoneEl.hidden = false;
    } else {
      loadedCard.hidden = false;
      goBtn.disabled = false;
    }
    showNotice(err.message, true);
  } finally {
    urlBtn.disabled = false;
    urlBtn.textContent = origText;
  }
}

async function runConversion() {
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
    waitBig.textContent = isEn ? `${pct}%` : `%${pct}`;
    if (label) waitSmall.textContent = label;
    if (progressBar) progressBar.style.width = `${pct}%`;
  };

  stageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  try {
    previewVideo.pause();
    const sTime = Math.max(0, state.trimStart);
    const eTime = Math.min(state.duration || 6, Math.max(sTime + 0.3, state.trimEnd));
    const clipDur = Math.max(0.3, eTime - sTime);
    const profile = getAutoProfile(clipDur);

    // 1) Kareleri orijinal en-boy oranında tek seferde ayıkla (%0 -> %45)
    updateProgress(0.03, TEXT.extracting);
    const { frames, width, height } = await extractVideoFrames({
      videoEl: previewVideo,
      startTime: sTime,
      endTime: eTime,
      fps: profile.fps,
      targetSize: profile.size,
      aspectMode: 'orig',
      onProgress: (p) => updateProgress(p * 0.45, TEXT.extracting)
    });

    // 2) Optimize Hareketli WebP üret (%45 -> %70)
    let webpBlob = null;
    try {
      updateProgress(0.46, TEXT.encodingWebP);
      webpBlob = await encodeAnimatedWebP(
        frames,
        width,
        height,
        profile.fps,
        (p) => updateProgress(0.45 + p * 0.25, TEXT.encodingWebP),
        profile.quality
      );
    } catch {
      webpBlob = null;
    }

    // 3) Optimize GIF89a üret (%70 -> %100)
    updateProgress(0.71, TEXT.encodingGIF);
    const gifBlob = await encodeGIF89a(frames, width, height, profile.fps, (p) =>
      updateProgress(0.70 + p * 0.30, TEXT.encodingGIF)
    );

    if (state.webpUrl) URL.revokeObjectURL(state.webpUrl);
    if (state.gifUrl) URL.revokeObjectURL(state.gifUrl);

    state.webpBlob = webpBlob;
    state.webpUrl = webpBlob ? URL.createObjectURL(webpBlob) : null;
    state.gifBlob = gifBlob;
    state.gifUrl = URL.createObjectURL(gifBlob);

    if (webpBlob && state.webpUrl) {
      downloadWebpBtn.href = state.webpUrl;
      downloadWebpBtn.download = `${state.fileName}.webp`;
      downloadWebpBtn.classList.remove('disabled');
      sizeWebpEl.textContent = formatBytes(webpBlob.size);
    } else {
      downloadWebpBtn.removeAttribute('href');
      downloadWebpBtn.classList.add('disabled');
      sizeWebpEl.textContent = TEXT.unavailable;
    }

    downloadGifBtn.href = state.gifUrl;
    downloadGifBtn.download = `${state.fileName}.gif`;
    downloadGifBtn.classList.remove('disabled');
    sizeGifEl.textContent = formatBytes(gifBlob.size);

    const previewUrl = state.webpUrl || state.gifUrl;
    resultImg.onload = () => {
      frameEl.classList.remove('busy');
      waitEl.hidden = true;
      resultImg.hidden = false;
      requestAnimationFrame(() => resultImg.classList.add('in'));
      actionsEl.hidden = false;
      metaEl.hidden = false;
    };
    resultImg.src = previewUrl;

    let metaHtml = `<span>${width}×${height}px · ${frames.length} ${TEXT.frames}</span>`;
    if (webpBlob && gifBlob.size > webpBlob.size) {
      const pct = Math.round((1 - webpBlob.size / gifBlob.size) * 100);
      metaHtml += ` · <strong>WebP %${pct} ${TEXT.smaller}</strong>`;
    }
    metaEl.innerHTML = metaHtml;
  } catch (err) {
    frameEl.classList.remove('busy');
    stageEl.hidden = true;
    showNotice(err.message || 'Dönüştürme sırasında bir hata oluştu.', true);
  } finally {
    goBtn.disabled = !state.videoUrl;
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

function initEvents() {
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

  urlBtn.addEventListener('click', () => handleUrlExtract());
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleUrlExtract();
    }
  });

  removeBtn.addEventListener('click', () => {
    state.thumbJobId++;
    previewVideo.pause();
    previewVideo.removeAttribute('src');
    state.file = null;
    state.videoUrl = null;
    hideLoadingCard();
    loadedCard.hidden = true;
    dropzoneEl.hidden = false;
    goBtn.disabled = true;
    stageEl.hidden = true;
    syncUI();
  });

  document.getElementById('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.videoUrl) return;
    runConversion();
  });

  if (againBtn) {
    againBtn.addEventListener('click', () => {
      removeBtn.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  const params = new URLSearchParams(window.location.search);
  const qUrl = params.get('url');
  if (qUrl) {
    urlInput.value = qUrl;
    handleUrlExtract(qUrl);
  }
}

initFilmstripInteractions();
initEvents();
syncUI();
