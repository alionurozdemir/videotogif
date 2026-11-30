// ==UserScript==
// @name         videogif — Pinterest, Facebook & Shorts Tek Tıkla GIF / WebP Dönüştürücü
// @namespace    https://videogif.vercel.app/
// @version      1.2.0
// @description  Pinterest, Facebook Reels ve YouTube Shorts videolarının köşesine "⚡ GIF / WebP Yap" butonu ekler. AFFiNE için dikey kesilmeden indirir.
// @author       Ali Onur Özdemir
// @match        *://*.pinterest.com/*
// @match        *://*.facebook.com/*
// @match        *://*.youtube.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const APP_URL = 'https://videogif.vercel.app';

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

    // 2. Facebook Reel / Watch sayfasındaysak sayfa içi Relay JSON scriptlerinden aktif Reel ID'nin MP4 akışını bul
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

  const btn = document.createElement('button');
  btn.textContent = '⚡ GIF / WebP Yap';
  Object.assign(btn.style, {
    position: 'fixed',
    bottom: '22px',
    right: '22px',
    zIndex: '2147483647',
    padding: '10px 18px',
    borderRadius: '999px',
    background: '#0b0b0c',
    color: '#fbfbfa',
    border: '1px solid rgba(255,255,255,0.16)',
    boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
    fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'transform 0.12s ease'
  });

  btn.addEventListener('mousedown', () => (btn.style.transform = 'scale(0.96)'));
  btn.addEventListener('mouseup', () => (btn.style.transform = 'scale(1)'));

  btn.addEventListener('click', () => {
    const target = findDirectMp4InDom();
    window.open(`${APP_URL}/?url=${encodeURIComponent(target)}&format=webp`, '_blank', 'noopener');
  });

  document.body.appendChild(btn);
})();
