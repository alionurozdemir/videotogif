// ==UserScript==
// @name         freegif — Pinterest, Facebook & Shorts Tek Tıkla GIF / WebP Dönüştürücü
// @namespace    https://freegif.vercel.app/
// @version      1.0.0
// @description  Pinterest, Facebook Reels ve YouTube Shorts videolarının köşesine "GIF / WebP Yap" butonu ekler. AFFiNE için dikey kesilmeden indirir.
// @author       Ali Onur Özdemir
// @match        *://*.pinterest.com/*
// @match        *://*.facebook.com/*
// @match        *://*.youtube.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const APP_URL = window.location.origin.includes('localhost')
    ? window.location.origin
    : 'https://videogif.vercel.app';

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
    // Sayfada doğrudan erişilebilir mp4 varsa onu, yoksa sayfa URL'sini gönder
    const videoEl = document.querySelector('video');
    const src = videoEl && videoEl.currentSrc && !videoEl.currentSrc.startsWith('blob:')
      ? videoEl.currentSrc
      : window.location.href;
    window.open(`${APP_URL}/?url=${encodeURIComponent(src)}&format=webp`, '_blank', 'noopener');
  });

  document.body.appendChild(btn);
})();
