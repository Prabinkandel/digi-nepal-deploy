const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('static SEO files, manifest, verification file, and vercel routing are properly configured', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const redirectSources = (vercel.redirects || []).map(r => r.source);
  for (const s of ['/index.html', '/about.html', '/contact.html', '/privacy.html', '/terms.html', '/refund.html']) {
    assert.ok(redirectSources.includes(s), 'Missing canonical redirect for ' + s);
  }
  const has404 = (vercel.rewrites || []).some(r => r.destination === '/404.html' && r.statusCode === 404);
  assert.ok(has404, 'vercel.json must return HTTP 404 via /404.html on unknown paths');

  const hasAdminNoindex = (vercel.headers || []).some(h =>
    h.source.includes('admin') && (h.headers || []).some(x => x.key === 'X-Robots-Tag' && /noindex/i.test(x.value))
  );
  assert.ok(hasAdminNoindex, 'vercel.json must send X-Robots-Tag: noindex on /admin');

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'site.webmanifest'), 'utf8'));
  assert.equal(manifest.lang, 'en-NP');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  const robots = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8');
  assert.match(robots, /Sitemap:\s*https:\/\/www\.diginepalnp\.com\/sitemap\.xml/);
  assert.match(robots, /Disallow:\s*\/admin/);

  const verify = fs.readFileSync(path.join(root, 'google2e8793ea43760990.html'), 'utf8').trim();
  assert.equal(verify, 'google-site-verification: google2e8793ea43760990.html');
});

test('all public static HTML pages have complete metadata, canonicals, and valid JSON-LD', () => {
  const publicPages = [
    { file: 'index.html', canonical: 'https://www.diginepalnp.com/' },
    { file: 'about.html', canonical: 'https://www.diginepalnp.com/about' },
    { file: 'contact.html', canonical: 'https://www.diginepalnp.com/contact' },
    { file: 'privacy.html', canonical: 'https://www.diginepalnp.com/privacy' },
    { file: 'terms.html', canonical: 'https://www.diginepalnp.com/terms' },
    { file: 'refund.html', canonical: 'https://www.diginepalnp.com/refund' }
  ];

  for (const p of publicPages) {
    const html = fs.readFileSync(path.join(root, p.file), 'utf8');
    assert.ok(html.includes('rel="canonical" href="' + p.canonical + '"'), p.file + ' missing canonical');
    assert.ok(html.includes('hreflang="en-NP"'), p.file + ' missing hreflang');
    assert.ok(html.includes('rel="manifest" href="/site.webmanifest"'), p.file + ' missing manifest');
    assert.ok(html.includes('property="og:title"') && html.includes('name="twitter:card"'), p.file + ' missing OG/Twitter');
    assert.ok(html.includes('class="skip-link"'), p.file + ' missing skip-link');
    const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
    assert.equal(h1Count, 1, p.file + ' should have exactly one <h1>');

    const ldBlocks = [...html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)];
    assert.ok(ldBlocks.length >= 2, p.file + ' should include >=2 JSON-LD blocks');
    for (const block of ldBlocks) {
      assert.doesNotThrow(() => JSON.parse(block[1]), p.file + ' has invalid JSON-LD');
    }
  }

  const adminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert.match(adminHtml, /<meta\s+name="robots"\s+content="noindex,\s*nofollow"/i);

  const notFoundHtml = fs.readFileSync(path.join(root, '404.html'), 'utf8');
  assert.match(notFoundHtml, /<meta\s+name="robots"\s+content="noindex,\s*follow"/i);
});
