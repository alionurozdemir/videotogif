const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept':
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache',
  'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
  'Sec-Ch-Ua-Mobile': '?0',
  'Sec-Ch-Ua-Platform': '"Windows"',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1'
};

function decodeEscapedUrl(raw) {
  if (!raw) return '';
  return raw
    .replace(/\\u0025/g, '%')
    .replace(/\\u0026/g, '&')
    .replace(/\\u002F/g, '/')
    .replace(/\\u003C/g, '<')
    .replace(/\\u003E/g, '>')
    .replace(/\\u003D/g, '=')
    .replace(/\\\//g, '/')
    .replace(/\\/g, '')
    .replace(/&amp;/g, '&')
    .trim();
}

function extractFacebookMp4(html, videoId) {
  // Eğer URL içinde spesifik Reel/Video ID varsa önce o bloğun etrafını tara
  const searchZones = [];
  if (videoId) {
    const idPatterns = [
      `"video_id":"${videoId}"`,
      `"id":"${videoId}"`,
      `/${videoId}/`
    ];
    for (const pat of idPatterns) {
      let idx = html.indexOf(pat);
      while (idx !== -1) {
        const start = Math.max(0, idx - 4000);
        const end = Math.min(html.length, idx + 25000);
        searchZones.push(html.slice(start, end));
        idx = html.indexOf(pat, idx + pat.length);
      }
    }
  }
  // Tam HTML'i de son yedek bölge olarak ekle
  searchZones.push(html);

  const keyPatterns = [
    /"browser_native_hd_url"\s*:\s*"([^"]+)"/i,
    /"browser_native_sd_url"\s*:\s*"([^"]+)"/i,
    /"playable_url_quality_hd"\s*:\s*"([^"]+)"/i,
    /"playable_url"\s*:\s*"([^"]+)"/i,
    /"hd_src_no_ratelimit"\s*:\s*"([^"]+)"/i,
    /"hd_src"\s*:\s*"([^"]+)"/i,
    /"sd_src_no_ratelimit"\s*:\s*"([^"]+)"/i,
    /"sd_src"\s*:\s*"([^"]+)"/i,
    /"progressive_url"\s*:\s*"([^"]+)"/i,
    /"base_url"\s*:\s*"(https?:\\?\/\\?\/video[^"]+?\.mp4[^"]*)"/i,
    /property=["']og:video(?::secure_url|:url)?["']\s+content=["']([^"']+)["']/i
  ];

  for (const zone of searchZones) {
    for (const regex of keyPatterns) {
      const match = zone.match(regex);
      if (match && match[1]) {
        const clean = decodeEscapedUrl(match[1]);
        if (clean.startsWith('http') && !clean.includes('.mpd')) {
          return clean;
        }
      }
    }
  }

  // Son çare: fbcdn.net üzerindeki herhangi bir .mp4 akışı
  const rawMp4 = html.match(/https?:\\?\/\\?\/video[^"'\s\\]+?\.fbcdn\.net[^"'\s\\]+?\.mp4[^"'\s"]*/i);
  if (rawMp4 && rawMp4[0]) {
    return decodeEscapedUrl(rawMp4[0]);
  }

  return null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const rawUrl = (req.query?.url || req.body?.url || '').trim();
  if (!rawUrl) {
    return res.status(400).json({ ok: false, error: 'Lütfen geçerli bir video bağlantısı girin.' });
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ ok: false, error: 'Geçersiz URL formatı.' });
  }

  const host = parsed.hostname.toLowerCase();

  try {
    // 1. Doğrudan video dosyası (.mp4, .webm, .mov) veya fbcdn / pinimg akışı
    if (
      /\.(mp4|webm|mov|m4v)(\?|$)/i.test(parsed.pathname) ||
      host.includes('fbcdn.net') ||
      host.includes('pinimg.com')
    ) {
      return res.status(200).json({
        ok: true,
        source: 'direct',
        videoUrl: rawUrl,
        proxyUrl: `/api/proxy?url=${encodeURIComponent(rawUrl)}`
      });
    }

    // 2. Facebook Reels / Watch / Share (facebook.com / fb.watch)
    if (host.includes('facebook.com') || host.includes('fb.watch') || host.includes('fb.com')) {
      const idMatch =
        rawUrl.match(/\/reel\/(\d+)/i) ||
        rawUrl.match(/\/videos\/(\d+)/i) ||
        rawUrl.match(/[?&]v=(\d+)/i);
      const videoId = idMatch ? idMatch[1] : null;

      // A) Gerçek Tarayıcı Navigasyon Başlıklarıyla SSR Sayfasını Çek
      const response = await fetch(rawUrl, {
        redirect: 'follow',
        headers: BROWSER_HEADERS
      });
      const html = await response.text();
      const finalVideoId =
        videoId ||
        (response.url.match(/\/reel\/(\d+)/i) || response.url.match(/[?&]v=(\d+)/i) || [])[1] ||
        null;

      const fbMp4 = extractFacebookMp4(html, finalVideoId);
      if (fbMp4) {
        return res.status(200).json({
          ok: true,
          source: 'facebook',
          videoUrl: fbMp4,
          proxyUrl: `/api/proxy?url=${encodeURIComponent(fbMp4)}`
        });
      }

      // B) Facebook Embed Plugin Yedeği (plugins/video.php)
      if (finalVideoId) {
        const embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(
          `https://www.facebook.com/watch/?v=${finalVideoId}`
        )}`;
        const embedRes = await fetch(embedUrl, {
          redirect: 'follow',
          headers: BROWSER_HEADERS
        });
        const embedHtml = await embedRes.text();
        const embedMp4 = extractFacebookMp4(embedHtml, finalVideoId);
        if (embedMp4) {
          return res.status(200).json({
            ok: true,
            source: 'facebook',
            videoUrl: embedMp4,
            proxyUrl: `/api/proxy?url=${encodeURIComponent(embedMp4)}`
          });
        }
      }
    }

    // 3. Pinterest (pinterest.com / pin.it)
    if (host.includes('pinterest.') || host.includes('pin.it')) {
      const response = await fetch(rawUrl, {
        redirect: 'follow',
        headers: BROWSER_HEADERS
      });
      const html = await response.text();

      const mp4Matches = html.match(/https?:\\?\/\\?\/v\d*\.pinimg\.com\\?\/videos\\?\/[^"'\s\\]+?\.mp4/gi);
      if (mp4Matches && mp4Matches.length > 0) {
        const best = mp4Matches.find((u) => u.includes('720p')) || mp4Matches[0];
        const cleanUrl = decodeEscapedUrl(best);
        return res.status(200).json({
          ok: true,
          source: 'pinterest',
          videoUrl: cleanUrl,
          proxyUrl: `/api/proxy?url=${encodeURIComponent(cleanUrl)}`
        });
      }
    }

    // 4. YouTube Shorts / Watch (youtube.com / youtu.be)
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      const ytMatch =
        rawUrl.match(/\/shorts\/([a-zA-Z0-9_-]{11})/) ||
        rawUrl.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
        rawUrl.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);

      if (ytMatch && ytMatch[1]) {
        const videoId = ytMatch[1];
        const playerRes = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.57.29 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip'
          },
          body: JSON.stringify({
            videoId,
            context: {
              client: {
                clientName: 'ANDROID_VR',
                clientVersion: '1.57.29',
                androidSdkVersion: 32,
                hl: 'tr',
                gl: 'TR'
              }
            }
          })
        });

        if (playerRes.ok) {
          const playerData = await playerRes.json();
          const formats = [
            ...(playerData?.streamingData?.formats || []),
            ...(playerData?.streamingData?.adaptiveFormats || [])
          ];
          const mp4Format =
            formats.find((f) => f.url && f.mimeType?.includes('video/mp4') && f.height <= 720) ||
            formats.find((f) => f.url && f.mimeType?.includes('video/mp4'));
          if (mp4Format && mp4Format.url) {
            return res.status(200).json({
              ok: true,
              source: 'youtube',
              videoUrl: mp4Format.url,
              proxyUrl: `/api/proxy?url=${encodeURIComponent(mp4Format.url)}`
            });
          }
        }
      }
    }

    // 5. Genel OpenGraph Video Yedeği
    const genericRes = await fetch(rawUrl, {
      redirect: 'follow',
      headers: BROWSER_HEADERS
    });
    const genericHtml = await genericRes.text();
    const ogMatch =
      genericHtml.match(/property=["']og:video(?::secure_url|:url)?["']\s+content=["']([^"']+)["']/i) ||
      genericHtml.match(/content=["'](https?:[^"']+\.mp4[^"']*)["']/i);

    if (ogMatch && ogMatch[1]) {
      const clean = decodeEscapedUrl(ogMatch[1]);
      if (clean.startsWith('http')) {
        return res.status(200).json({
          ok: true,
          source: 'og',
          videoUrl: clean,
          proxyUrl: `/api/proxy?url=${encodeURIComponent(clean)}`
        });
      }
    }

    return res.status(422).json({
      ok: false,
      error:
        'Bu bağlantı gizli veya korumalı bir video içeriyor. Videoyu bilgisayarınıza indirip kutuya sürükleyerek 2 saniyede WebP veya GIF yapabilirsiniz.'
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: 'Video bağlantısı çözümlenirken hata oluştu. Lütfen video dosyasını doğrudan sürükleyip bırakın.'
    });
  }
}
