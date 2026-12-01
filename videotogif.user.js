// ==UserScript==
// @name         videogif — Pinterest, Facebook & Shorts Tek Tıkla GIF / WebP Dönüştürücü
// @namespace    https://videogif.vercel.app/
// @version      1.3.0
// @description  Pinterest, Facebook Reels ve YouTube Shorts sayfalarına iPhone AssistiveTouch tarzı küçük, sürüklenebilir "⚡ GIF" butonu ekler.
// @author       Ali Onur Özdemir
// @match        *://*.pinterest.com/*
// @match        *://*.facebook.com/*
// @match        *://*.youtube.com/*
// @downloadURL  https://videogif.vercel.app/videotogif.user.js
// @updateURL    https://videogif.vercel.app/videotogif.user.js
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // Sadece ana pencerede çalış (iframe'lerde çift buton çıkmasın)
  if (window.top !== window.self) return;

  const APP_URL = 'https://videogif.vercel.app';
  const STORAGE_KEY = 'videogif_assistive_pos_v1';
  const MARGIN = 12;

  function decodeFbUrl(raw) {
    return raw
      .replace(/\\u0025/g, '%')
      .replace(/\\u0026/g, '&')
      .replace(/\\u002F/g, '/')
      .replace(/\\u003C/g, '<')
      .replace(/\\u003E/g, '>')
      .replace(/\\u003D/g, '=')
      .replace(/\\\//g, '/')
      .replace(/\\/g, '')
      .replace(/&amp;/g, '&');
  }

  function findDirectMp4InDom() {
    // 1. Doğrudan <video src="https://...mp4"> varsa (Pinterest vb.)
    const videos = Array.from(document.querySelectorAll('video'));
    for (const v of videos) {
      const src = v.currentSrc || v.src || '';
      if (src && src.startsWith('http') && !src.startsWith('blob:')) {
        return src;
      }
    }

    // 2. Facebook Reel / Watch sayfasındaysak sayfa içi Relay JSON verisinden MP4 bul
    if (location.hostname.includes('facebook.com')) {
      const idMatch =
        location.pathname.match(/\/reel\/(\d+)/) ||
        location.pathname.match(/\/videos\/(\d+)/) ||
        location.search.match(/[?&]v=(\d+)/);
      const videoId = idMatch ? idMatch[1] : null;
      const html = document.documentElement.innerHTML;

      const zones = [];
      if (videoId) {
        let idx = html.indexOf(videoId);
        while (idx !== -1) {
          zones.push(html.slice(Math.max(0, idx - 3000), Math.min(html.length, idx + 20000)));
          idx = html.indexOf(videoId, idx + videoId.length);
        }
      }
      zones.push(html);

      const patterns = [
        /"browser_native_hd_url"\s*:\s*"([^"]+)"/,
        /"browser_native_sd_url"\s*:\s*"([^"]+)"/,
        /"playable_url_quality_hd"\s*:\s*"([^"]+)"/,
        /"playable_url"\s*:\s*"([^"]+)"/,
        /"base_url"\s*:\s*"(https?:\\?\/\\?\/video[^"]+?\.mp4[^"]*)"/
      ];

      for (const z of zones) {
        for (const pat of patterns) {
          const m = z.match(pat);
          if (m && m[1]) {
            const url = decodeFbUrl(m[1]);
            if (url.startsWith('http') && !url.includes('.mpd')) return url;
          }
        }
      }
    }

    return window.location.href;
  }

  // Stil izole olsun diye Shadow DOM kullan
  const host = document.createElement('div');
  host.id = 'videogif-assistive-host';
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    zIndex: '2147483647',
    pointerEvents: 'none'
  });

  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    .orb {
      position: fixed;
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0;
      height: 38px;
      min-width: 38px;
      padding: 0 9px;
      border-radius: 999px;
      background: rgba(18, 18, 20, 0.72);
      -webkit-backdrop-filter: blur(14px) saturate(160%);
      backdrop-filter: blur(14px) saturate(160%);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.18);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28), inset 0 0 0 2px rgba(255, 255, 255, 0.06);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
      font-size: 12px;
      font-weight: 650;
      letter-spacing: -0.01em;
      cursor: grab;
      user-select: none;
      touch-action: none;
      opacity: 0.62;
      transition: opacity 0.2s ease, transform 0.14s ease, padding 0.2s ease, background 0.2s ease;
    }

    .orb:hover {
      opacity: 1;
      background: rgba(12, 12, 14, 0.92);
      padding: 0 12px;
      gap: 5px;
    }

    .orb:hover .label {
      max-width: 72px;
      opacity: 1;
    }

    .orb.dragging {
      cursor: grabbing;
      opacity: 1;
      background: rgba(12, 12, 14, 0.96);
      transform: scale(1.06);
      transition: opacity 0.12s ease, transform 0.12s ease;
    }

    .orb.snapping {
      transition: left 0.24s cubic-bezier(0.22, 1, 0.36, 1), right 0.24s cubic-bezier(0.22, 1, 0.36, 1), top 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
    }

    .bolt {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 18px;
      height: 18px;
      flex: 0 0 auto;
    }

    .label {
      max-width: 0;
      opacity: 0;
      overflow: hidden;
      white-space: nowrap;
      transition: max-width 0.22s ease, opacity 0.18s ease;
    }
  `;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'orb';
  btn.title = 'GIF / WebP Yap · Sürükleyip istediğin yere bırak';
  btn.innerHTML = `
    <span class="bolt" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="15" height="15">
        <path fill="#fbbf24" d="M9.6.6a.6.6 0 0 1 .38.72L8.86 6h3.94a.6.6 0 0 1 .46.98l-6.4 8.4a.6.6 0 0 1-1.06-.5L6.94 10H3a.6.6 0 0 1-.47-.97L8.93.82A.6.6 0 0 1 9.6.6Z"></path>
      </svg>
    </span>
    <span class="label">GIF/WebP</span>
  `;

  shadow.appendChild(style);
  shadow.appendChild(btn);

  function clampPos(x, y) {
    const w = btn.offsetWidth || 38;
    const h = btn.offsetHeight || 38;
    const maxX = Math.max(MARGIN, window.innerWidth - w - MARGIN);
    const maxY = Math.max(MARGIN, window.innerHeight - h - MARGIN);
    return {
      x: Math.max(MARGIN, Math.min(maxX, x)),
      y: Math.max(MARGIN, Math.min(maxY, y))
    };
  }

  function applyPos(x, y, animate = false, allowRightAnchor = false) {
    const pos = clampPos(x, y);
    if (animate) {
      btn.classList.add('snapping');
      setTimeout(() => btn.classList.remove('snapping'), 260);
    }
    const w = btn.offsetWidth || 38;
    if (allowRightAnchor && pos.x + 115 > window.innerWidth) {
      const rightDist = Math.max(MARGIN, Math.round(window.innerWidth - (pos.x + w)));
      btn.style.left = 'auto';
      btn.style.right = `${rightDist}px`;
    } else {
      btn.style.right = 'auto';
      btn.style.left = `${Math.round(pos.x)}px`;
    }
    btn.style.top = `${Math.round(pos.y)}px`;
    return pos;
  }

  function savePos(pos) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          x: pos.x,
          y: pos.y
        })
      );
    } catch {}
  }

  function loadInitialPos() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return applyPos(parsed.x, parsed.y, false, true);
        }
      }
    } catch {}
    // Varsayılan konum: sağ orta kenar (Facebook mesaj kutusunun üstüne asla gelmez)
    return applyPos(window.innerWidth - 38 - MARGIN, Math.round(window.innerHeight * 0.48), false, true);
  }

  // Sürükle & Bırak (iPhone AssistiveTouch mantığı)
  let dragging = false;
  let moved = false;
  let startPointerX = 0;
  let startPointerY = 0;
  let startLeft = 0;
  let startTop = 0;

  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    startPointerX = e.clientX;
    startPointerY = e.clientY;
    const rect = btn.getBoundingClientRect();
    startLeft = rect.left;
    startTop = rect.top;
    btn.style.right = 'auto';
    btn.style.left = `${Math.round(startLeft)}px`;

    btn.setPointerCapture(e.pointerId);
    btn.classList.add('dragging');
  });

  btn.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startPointerX;
    const dy = e.clientY - startPointerY;
    if (!moved && Math.hypot(dx, dy) > 6) {
      moved = true;
    }
    if (moved) {
      applyPos(startLeft + dx, startTop + dy, false, false);
    }
  });

  btn.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    btn.classList.remove('dragging');
    try {
      btn.releasePointerCapture(e.pointerId);
    } catch {}

    if (moved) {
      const rect = btn.getBoundingClientRect();
      let finalX = rect.left;
      const finalY = rect.top;
      // Kenara çok yakınsa yumuşakça kenara oturt; ortada bıraktıysa tam bıraktığın yerde kalsın
      const distLeft = rect.left;
      const distRight = window.innerWidth - (rect.left + rect.width);
      let snap = false;
      if (distLeft < 28) {
        finalX = MARGIN;
        snap = true;
      } else if (distRight < 28) {
        finalX = window.innerWidth - rect.width - MARGIN;
        snap = true;
      }
      const saved = applyPos(finalX, finalY, snap, true);
      savePos(saved);
    } else {
      const rect = btn.getBoundingClientRect();
      applyPos(rect.left, rect.top, false, true);
    }
  });

  btn.addEventListener('click', (e) => {
    if (moved) {
      e.preventDefault();
      e.stopPropagation();
      moved = false;
      return;
    }
    const target = findDirectMp4InDom();
    window.open(`${APP_URL}/?url=${encodeURIComponent(target)}`, '_blank', 'noopener');
  });

  window.addEventListener('resize', () => {
    const rect = btn.getBoundingClientRect();
    applyPos(rect.left, rect.top, false, true);
  });

  document.documentElement.appendChild(host);
  loadInitialPos();
})();
