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
    // 1. Doğrudan video dosyası (.mp4, .webm, .mov)
    if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(parsed.pathname)) {
      return res.status(200).json({
        ok: true,
        source: 'direct',
        videoUrl: rawUrl,
        proxyUrl: `/api/proxy?url=${encodeURIComponent(rawUrl)}`
      });
    }

    // 2. Pinterest (pinterest.com / pin.it)
    if (host.includes('pinterest.') || host.includes('pin.it') || host.includes('pinimg.com')) {
      const response = await fetch(rawUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
        }
      });
      const html = await response.text();

      // Look for direct mp4 URLs on pinimg.com
      const mp4Matches = html.match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s\\]+\.mp4/gi);
      if (mp4Matches && mp4Matches.length > 0) {
        // Prefer 720p or mc mp4
        const best = mp4Matches.find(u => u.includes('720p')) || mp4Matches[0];
        const cleanUrl = best.replace(/\\u002F/g, '/').replace(/\\/g, '');
        return res.status(200).json({
          ok: true,
          source: 'pinterest',
          videoUrl: cleanUrl,
          proxyUrl: `/api/proxy?url=${encodeURIComponent(cleanUrl)}`
        });
      }

      // Check og:video
      const ogVideo = html.match(/property=["']og:video(?::secure_url|:url)?["']\s+content=["']([^"']+\.mp4[^"']*)["']/i)
        || html.match(/content=["']([^"']+\.mp4[^"']*)["']\s+property=["']og:video/i);
      if (ogVideo && ogVideo[1]) {
        return res.status(200).json({
          ok: true,
          source: 'pinterest',
          videoUrl: ogVideo[1],
          proxyUrl: `/api/proxy?url=${encodeURIComponent(ogVideo[1])}`
        });
      }
    }

    // 3. Facebook Reels / Watch (facebook.com / fb.watch)
    if (host.includes('facebook.com') || host.includes('fb.watch') || host.includes('fb.com')) {
      const response = await fetch(rawUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
          'Sec-Fetch-Mode': 'navigate'
        }
      });
      const html = await response.text();

      const patterns = [
        /"browser_native_hd_url":"([^"]+)"/,
        /"browser_native_sd_url":"([^"]+)"/,
        /"playable_url_quality_hd":"([^"]+)"/,
        /"playable_url":"([^"]+)"/,
        /"hd_src_no_ratelimit":"([^"]+)"/,
        /"hd_src":"([^"]+)"/,
        /"sd_src_no_ratelimit":"([^"]+)"/,
        /"sd_src":"([^"]+)"/,
        /property=["']og:video(?::secure_url|:url)?["']\s+content=["']([^"']+)["']/i
      ];

      for (const regex of patterns) {
        const match = html.match(regex);
        if (match && match[1]) {
          const decoded = match[1]
            .replace(/\\u0025/g, '%')
            .replace(/\\u0026/g, '&')
            .replace(/\\u002F/g, '/')
            .replace(/\\\//g, '/')
            .replace(/&amp;/g, '&');
          if (decoded.startsWith('http')) {
            return res.status(200).json({
              ok: true,
              source: 'facebook',
              videoUrl: decoded,
              proxyUrl: `/api/proxy?url=${encodeURIComponent(decoded)}`
            });
          }
        }
      }
    }

    // 4. Generic OpenGraph Video Fallback for any other site
    const genericRes = await fetch(rawUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
      }
    });
    const genericHtml = await genericRes.text();
    const ogMatch = genericHtml.match(/property=["']og:video(?::secure_url|:url)?["']\s+content=["']([^"']+)["']/i)
      || genericHtml.match(/content=["']([^"']+\.mp4[^"']*)["']/i);

    if (ogMatch && ogMatch[1] && ogMatch[1].startsWith('http')) {
      const clean = ogMatch[1].replace(/&amp;/g, '&');
      return res.status(200).json({
        ok: true,
        source: 'og',
        videoUrl: clean,
        proxyUrl: `/api/proxy?url=${encodeURIComponent(clean)}`
      });
    }

    return res.status(422).json({
      ok: false,
      error: 'Bu platform bağlantıyı korumalı akış (stream) olarak sunuyor. Videoyu indirip kutuya sürükleyerek 2 saniyede WebP veya GIF yapabilirsin.'
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: 'Video bağlantısı çözümlenirken hata oluştu. Lütfen video dosyasını doğrudan sürükleyip bırakın.'
    });
  }
}
