/* SEO + AI-SEO build step for Digi Nepal (Round 5).
 *
 * Runs at the end of server/scripts/build.js and generates, from the LIVE
 * public catalogue API (so prices and plans are true at deploy time):
 *
 *   dist/product/<slug>/index.html        — one crawlable page per product family
 *   dist/category/<slug>/index.html       — one crawlable page per active category
 *   dist/cheapest-subscriptions-in-nepal/ — full live NPR price-list hub
 *   dist/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/
 *   dist/cheapest-chatgpt-plus-in-nepal/
 *   dist/netflix-price-in-nepal/
 *   dist/free-fire-top-up-nepal/
 *   dist/sitemap.xml                      — homepage, hub, guides, categories, static & product pages
 *   dist/robots.txt                       — allow search & AI crawlers + Sitemap line
 *   dist/llms.txt                         — structured store facts + Q&A for AI assistants
 *   dist/prices.html                      — product link list (<!-- SEO_CATALOG_LINKS -->);
 *   dist/index.html                       — live meta prices and
 *                                           live ItemList JSON-LD (<!-- SEO_HOME_SCHEMA -->)
 *
 * Grouping, pricing and image-resolution helpers mirror app.js so static pages
 * always describe every family identically to the live storefront.
 *
 * Failure policy: if the catalogue API is unreachable or returns nothing,
 * this throws and the whole build fails — a deploy must never ship empty
 * or stale product pages silently.
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE_ORIGIN = 'https://www.diginepalnp.com';
const API_BASE = (process.env.SEO_API_BASE || SITE_ORIGIN).replace(/\/+$/, '');
const STORE_NAME = 'Digi Nepal'; // one entity name everywhere machine-facing; 'Digi Prime Nepal' is alternateName
const ORG_ID = SITE_ORIGIN + '/#organization';
const FALLBACK_WHATSAPP = '9779705985657';
const FALLBACK_EMAIL = 'digiprimenepal@gmail.com';
const DEFAULT_OG_IMAGE = SITE_ORIGIN + '/og-image.png';

/* ------------------------------------------------------------------ */
/* Helpers ported from app.js (keep in sync with the storefront).      */
/* ------------------------------------------------------------------ */

const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
const formatMoney = amount => new Intl.NumberFormat('en-NP', { style: 'currency', currency: 'NPR', maximumFractionDigits: 0 }).format(Number(amount || 0));

function stripDurationSuffix(name) {
  return String(name || '').trim().replace(/[\s\-\u2013\u2014]*\b\d+\s*(months?|years?|days?|weeks?)\s*$/i, '').trim();
}
function displayNameOf(name) {
  const raw = String(name || '').trim();
  return stripDurationSuffix(raw) || raw;
}
function baseKey(name) {
  const k = String(name || '').trim().toLowerCase();
  const stripped = stripDurationSuffix(k) || k;
  const noParen = stripped.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return noParen || stripped;
}
function familyNameOf(name) {
  const raw = String(name || '').trim();
  const noDur = stripDurationSuffix(raw) || raw;
  const noParen = noDur.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return stripDurationSuffix(noParen) || noParen || raw;
}
const GROUP_DISPLAY_NAMES = { 'capcut pro': 'CapCut Pro', 'muse ai': 'Muse AI', 'claude ai api': 'Claude AI API' };
const GROUP_SLUG_OVERRIDES = { 'claude pro': 'claude-pro' };

function groupProducts(products) {
  const map = new Map();
  for (const p of (products || [])) {
    const key = baseKey(p.name);
    if (!map.has(key)) map.set(key, { key, name: displayNameOf(p.name), category_name: p.category_name, category_id: p.category_id, image_url: p.image_url, variants: [] });
    const g = map.get(key);
    g.variants.push(p);
    if (!g.image_url && p.image_url) g.image_url = p.image_url;
  }
  return [...map.values()].map(g => {
    g.variants.sort((a, b) => Number(a.price) - Number(b.price));
    g.minPrice = Math.min(...g.variants.map(v => Number(v.price || 0)));
    g.maxPrice = Math.max(...g.variants.map(v => Number(v.price || 0)));
    g.stockOut = !g.variants.some(v => variantAvailable(v));
    g.inStock = g.variants.some(v => v.stock === undefined || v.stock === null || Number(v.stock) > 0);
    g.rep = g.variants[0];
    if (g.variants.length > 1) g.name = GROUP_DISPLAY_NAMES[g.key] || familyNameOf(g.name);
    return g;
  });
}

function savingsOf(product) {
  const price = Number(product.price || 0);
  const was = Number(product.original_price || 0);
  if (!was || was <= price) return null;
  return { amount: was - price, percent: Math.round(((was - price) / was) * 100) };
}

function durationOf(product) {
  if (product.duration) return product.duration;
  const text = (product.name || '') + ' ' + (product.description || '');
  const match = text.match(/(\d+)\s*[-\s]?\s*(year|years|yr|month|months|mo|week|weeks|day|days)\b/i);
  if (!match) return /lifetime/i.test(text) ? 'Lifetime' : '';
  const count = Number(match[1]);
  const unit = match[2].toLowerCase();
  const name = unit.startsWith('y') ? 'Year' : unit.startsWith('mo') || unit === 'm' ? 'Month' : unit.startsWith('w') ? 'Week' : 'Day';
  return count + ' ' + name + (count > 1 ? 's' : '');
}

function durationMonths(variant) {
  const d = durationOf(variant) || '';
  const m = d.match(/(\d+(?:\.\d+)?)\s*(months?|years?)/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return m[2].toLowerCase().startsWith('year') ? n * 12 : n;
}

function duplicateDurations(variants) {
  const counts = new Map();
  variants.forEach(v => {
    const d = durationOf(v) || v.name;
    counts.set(d, (counts.get(d) || 0) + 1);
  });
  return counts;
}

function planVariantTail(variant) {
  const m = String(variant.name || '').match(/\(([^)]+)\)/);
  return m ? m[1].trim() : 'Standard';
}

function planLabelFor(variant, dupes) {
  const duration = durationOf(variant) || variant.name;
  return dupes && dupes.get(durationOf(variant) || variant.name) > 1 ? duration + ' · ' + planVariantTail(variant) : duration;
}

function featuresOf(product) {
  if (product && Array.isArray(product.features) && product.features.length) return product.features;
  const desc = String((product && product.description) || '').replace(/\s+/g, ' ').trim();
  if (!desc) return [];
  return desc.split(/\.\s+/).map(s => s.replace(/\.\s*$/, '').trim()).filter(s => s.length >= 12).slice(0, 8);
}

const BRAND_LOGOS = {
  'netflix 4k': '/logos/sq4/netflix-4k.webp',
  'spotify premium': '/logos/sq5/spotify-premium-v2.webp',
  'canva pro': '/logos/sq4/canva-pro.webp',
  'chatgpt plus': '/logos/sq4/chatgpt-plus.webp',
  'gemini ai pro': '/logos/sq5/gemini.webp',
  'gemini plus': '/logos/sq5/gemini.webp',
  'capcut pro': '/logos/sq4/capcut-pro.webp',
  'prime video': '/logos/sq4/prime-video.webp'
};
function brandLogoFor(name) { return BRAND_LOGOS[baseKey(name || '')] || ''; }
const BRAND_LOGO_OVERRIDE = new Set(['chatgpt plus', 'capcut pro', 'prime video']);
function brandLogoOverrideFor(name) {
  const key = baseKey(name || '');
  return BRAND_LOGO_OVERRIDE.has(key) ? (BRAND_LOGOS[key] || '') : '';
}
function absoluteMediaUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return SITE_ORIGIN + (u.startsWith('/') ? u : '/' + u);
}
function relativeMediaUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (u.startsWith(SITE_ORIGIN)) return u.slice(SITE_ORIGIN.length) || '/';
  return u;
}
function productImageUrlFor(product) {
  if (!product) return '';
  const override = brandLogoOverrideFor(product.name);
  if (override) return absoluteMediaUrl(override);
  if (product.image_url) return absoluteMediaUrl(product.image_url);
  const logo = brandLogoFor(product.name);
  return logo ? absoluteMediaUrl(logo) : '';
}
function familyImageUrlFor(group) {
  const probe = group.image_url ? { name: group.name, image_url: group.image_url } : group.rep;
  return productImageUrlFor(probe);
}

function variantAvailable(v) {
  return Number(v.stock_out) !== 1 && (v.stock === undefined || v.stock === null || Number(v.stock) > 0);
}

function slugifySimple(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

function slugify(name, taken) {
  let slug = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'product';
  if (taken.has(slug)) {
    let n = 2;
    while (taken.has(slug + '-' + n)) n++;
    slug = slug + '-' + n;
  }
  taken.add(slug);
  return slug;
}

/* ------------------------------------------------------------------ */
/* Live API fetches                                                    */
/* ------------------------------------------------------------------ */

async function fetchJson(url, attempts = 2) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

async function fetchCatalogue() {
  const items = [];
  let page = 1;
  let pages;
  do {
    const data = await fetchJson(API_BASE + '/api/products?page=' + page + '&limit=24');
    const batch = Array.isArray(data) ? data : (data.items || []);
    items.push(...batch);
    pages = Number((data && data.pages) || 1);
    page++;
  } while (page <= pages);
  return items;
}

async function fetchSettings() {
  try {
    const s = await fetchJson(API_BASE + '/api/settings', 1);
    return {
      whatsapp: String((s && s.whatsapp_number) || '').replace(/[^0-9]/g, '') || FALLBACK_WHATSAPP,
      email: (s && s.contact_email) || FALLBACK_EMAIL
    };
  } catch {
    return { whatsapp: FALLBACK_WHATSAPP, email: FALLBACK_EMAIL };
  }
}

async function fetchApprovedReviews() {
  try {
    const data = await fetchJson(API_BASE + '/api/reviews', 1);
    return Array.isArray(data && data.items) ? data.items : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Shared Theme-Matched CSS & Layout Chrome (Dark + Light Mode)        */
/* Mirrors tokens.css, pages.css & theme.css so SEO pages feel 100%    */
/* native to Digi Nepal without shifting the storefront theme.         */
/* ------------------------------------------------------------------ */

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('dn-theme');t='dark';document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='dark';}})();`;

const PAGE_CSS = `
:root{
  --bg:#050505;--surface:#0d0d10;--surface-raised:#15151a;--card:#111115;
  --text:#f4f4f5;--text-muted:#a7a7b0;--text-faint:#8c8c97;
  --line:rgba(255,255,255,.09);--line-strong:rgba(255,255,255,.17);
  --red:#e50914;--red-bright:#ff1f32;--red-wash:rgba(229,9,20,.14);
  --green:#34d399;--green-bg:rgba(16,185,129,.14);--amber:#fbbf24;
  --wa:#15803d;--wa-hover:#166534;--nav-bg:rgba(10,10,12,.82);
  --shadow:0 18px 50px rgba(0,0,0,.42);--ease:180ms cubic-bezier(.2,.8,.2,1);
  color-scheme:dark
}
[data-theme="light"]{
  --bg:#f6f6f8;--surface:#ffffff;--surface-raised:#efeff3;--card:#ffffff;
  --text:#16161a;--text-muted:#55565c;--text-faint:#666870;
  --line:rgba(0,0,0,.09);--line-strong:rgba(0,0,0,.17);
  --red:#e50914;--red-bright:#c00711;--red-wash:rgba(229,9,20,.08);
  --green:#0b8a5f;--green-bg:rgba(11,138,95,.11);--amber:#b45309;
  --wa:#15803d;--wa-hover:#166534;--nav-bg:rgba(255,255,255,.88);
  --shadow:0 14px 36px rgba(0,0,0,.08);
  color-scheme:light
}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--text);font-family:'Plus Jakarta Sans',system-ui,-apple-system,'Segoe UI',sans-serif;line-height:1.65;-webkit-font-smoothing:antialiased}
a{color:inherit}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--red-bright);outline-offset:2px;border-radius:.35rem}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.skip-link{position:fixed;top:1rem;left:1rem;z-index:99;transform:translateY(-220%);padding:.6rem 1rem;background:var(--red);color:#fff;font-weight:700;font-size:.85rem;border-radius:.6rem;text-decoration:none;transition:transform var(--ease)}
.skip-link:focus{transform:translateY(0)}
.wrap{width:min(1040px,calc(100% - 2.5rem));margin:auto}

/* Sticky glass navigation matching main site */
.pp-header{position:sticky;top:.85rem;z-index:30;padding:0 1.25rem;margin-bottom:.6rem}
.pp-nav{width:min(1180px,100%);height:64px;margin:auto;padding:0 12px 0 18px;display:flex;align-items:center;gap:1.25rem;border:1px solid var(--line);border-radius:1rem;background:var(--nav-bg);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:var(--shadow)}
.pp-brand{display:inline-flex;align-items:center;gap:.6rem;font-weight:800;letter-spacing:-.035em;text-decoration:none;white-space:nowrap;color:var(--text);font-size:.98rem;line-height:1}
.pp-brand img{width:34px;height:34px;border-radius:50%;object-fit:cover;display:block}
[data-theme="light"] .pp-brand img{filter:none}
.pp-brand span{font-size:.98rem}
footer.pp-foot .pp-brand img{width:32px;height:32px}
.pp-links{display:flex;align-items:center;gap:1.2rem;margin:auto}
.pp-links a{color:var(--text-muted);text-decoration:none;font-size:.86rem;font-weight:600;transition:color var(--ease);white-space:nowrap}
.pp-links a:hover,.pp-links a[aria-current="page"]{color:var(--text)}
.pp-nav-right{display:flex;align-items:center;gap:.55rem;margin-left:auto}
.theme-toggle{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;min-width:40px;padding:0;border:1px solid var(--line);border-radius:50%;background:transparent;color:var(--text-muted);cursor:pointer;transition:background var(--ease),color var(--ease),border-color var(--ease)}
.theme-toggle:hover{background:rgba(127,127,140,.14);color:var(--text)}
.theme-toggle svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.theme-toggle .icon-moon{display:none}
[data-theme="light"] .theme-toggle .icon-sun{display:none}
[data-theme="light"] .theme-toggle .icon-moon{display:block}
.pp-store-btn{display:inline-flex;align-items:center;gap:.45rem;border:1px solid var(--red);padding:.56rem .92rem;border-radius:.7rem;background:var(--red);color:#fff;font-weight:700;font-size:.8rem;text-decoration:none;white-space:nowrap;box-shadow:0 6px 22px rgba(229,9,20,.22);transition:transform var(--ease),background var(--ease)}
.pp-store-btn:hover{background:var(--red-bright);transform:translateY(-1px)}

/* Breadcrumbs */
.crumbs{display:inline-flex;align-items:center;flex-wrap:wrap;gap:.42rem;margin:1.25rem 0 0;padding:.34rem .82rem;border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--text-muted);font-size:.8rem}
.crumbs a{color:var(--text-muted);text-decoration:none;transition:color var(--ease)}
.crumbs a:hover{color:var(--text)}
.crumbs .sep{opacity:.45}
.crumbs [aria-current="page"]{color:var(--text);font-weight:600}

main{padding:1.25rem 0 4rem}
h1{font-size:clamp(2rem,4.6vw,3.1rem);letter-spacing:-.045em;line-height:1.08;margin:.45rem 0 .65rem;color:var(--text)}
h2{font-size:clamp(1.25rem,2.4vw,1.5rem);letter-spacing:-.03em;margin:2.6rem 0 .95rem;color:var(--text)}
h3{font-size:1.05rem;letter-spacing:-.02em;color:var(--text)}
.pp-cat-pill{display:inline-flex;align-items:center;gap:.35rem;padding:.26rem .68rem;border-radius:999px;background:var(--red-wash);border:1px solid rgba(229,9,20,.32);color:var(--red-bright);font-size:.7rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;text-decoration:none}
.pp-cat-pill:hover{background:var(--red);color:#fff}

/* Product split hero — dark obsidian ambient artwork stage (no white box) */
.pp-hero-grid{display:grid;grid-template-columns:minmax(0,340px) minmax(0,1fr);gap:2rem;align-items:center;margin:.85rem 0 1.6rem}
.pp-stage{position:relative;aspect-ratio:1/1;width:100%;border-radius:1.25rem;overflow:hidden;border:1px solid var(--line-strong);background:#0a0a0d;display:grid;place-items:center;box-shadow:var(--shadow);margin:0}
.pp-stage-bg{position:absolute;inset:0;background-size:cover;background-position:center;filter:blur(26px) saturate(1.3) brightness(.65);transform:scale(1.28);pointer-events:none}
[data-theme="light"] .pp-stage-bg{filter:blur(26px) saturate(1.25) brightness(.9)}
.pp-stage img{position:relative;z-index:1;width:100%;height:100%;object-fit:contain;padding:4%;display:block}
.pp-stage.is-out img{filter:grayscale(1);opacity:.6}
.pp-stage-badges{position:absolute;top:.8rem;left:.8rem;z-index:2;display:flex;flex-direction:column;gap:.35rem;align-items:flex-start}
.pp-badge{display:inline-flex;align-items:center;padding:.24rem .62rem;border-radius:999px;font-size:.72rem;font-weight:800;letter-spacing:.03em;box-shadow:0 4px 12px rgba(0,0,0,.35)}
.pp-badge-save{background:linear-gradient(135deg,#ff1f32,#e50914);color:#fff}
.pp-badge-out{background:#52525b;color:#fff}
.pp-rating{display:inline-flex;align-items:center;gap:.45rem;margin:.2rem 0 .5rem;font-size:.86rem;font-weight:700;color:var(--text)}
.pp-rating .stars{color:#f5b301;letter-spacing:.08em}
.pp-from{display:flex;flex-wrap:wrap;align-items:baseline;gap:.45rem .7rem;font-size:1.02rem;color:var(--text-muted);margin:.35rem 0 1rem}
.pp-from strong{color:var(--text);font-size:1.85rem;font-weight:800;letter-spacing:-.04em}
.pp-from .was{color:var(--text-faint);text-decoration:line-through;font-size:1rem}
.pp-from .save-pill{background:var(--green-bg);color:var(--green);border-radius:999px;padding:.18rem .6rem;font-size:.74rem;font-weight:800}
.pp-trust-row{display:flex;flex-wrap:wrap;gap:.45rem;margin:0 0 1.25rem;padding:0;list-style:none}
.pp-trust-row li{padding:.34rem .7rem;border:1px solid var(--line);border-radius:999px;background:var(--surface);font-size:.78rem;font-weight:600;color:var(--text-muted)}

.pp-desc{color:var(--text-muted);font-size:.98rem;max-width:70ch;margin:.7rem 0}
.pp-quick{border-left:3px solid var(--red);background:var(--surface);border-top:1px solid var(--line);border-right:1px solid var(--line);border-bottom:1px solid var(--line);border-radius:.75rem;padding:1rem 1.15rem;color:var(--text);max-width:72ch;margin:1rem 0 1.2rem;font-size:.95rem}
.pp-quick strong{color:var(--text)}

/* Buttons */
.cta-row{display:flex;flex-wrap:wrap;gap:.75rem;margin:1.35rem 0 .4rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;border-radius:.78rem;padding:.86rem 1.35rem;font-weight:700;text-decoration:none;font-size:.92rem;transition:transform var(--ease),background var(--ease),box-shadow var(--ease)}
.btn-buy{background:var(--red);color:#fff;box-shadow:0 8px 26px rgba(229,9,20,.26)}
.btn-buy:hover{background:var(--red-bright);transform:translateY(-2px)}
.btn-wa{background:var(--wa);color:#fff}
.btn-wa:hover{background:var(--wa-hover);transform:translateY(-2px)}
.btn-quiet{border:1px solid var(--line-strong);background:var(--surface);color:var(--text)}
.btn-quiet:hover{border-color:var(--red-bright);background:var(--red-wash)}

/* Plan cards */
.plans{display:grid;gap:.75rem}
.plan{display:flex;flex-wrap:wrap;align-items:center;gap:.55rem .9rem;border:1px solid var(--line);border-radius:.95rem;padding:1.05rem 1.15rem;background:var(--card);transition:border-color var(--ease),transform var(--ease)}
.plan:hover{border-color:var(--line-strong)}
.plan-main{display:flex;flex-wrap:wrap;align-items:center;gap:.45rem .65rem;flex:1 1 220px}
.plan .plan-name{font-weight:700;color:var(--text);font-size:1rem}
.plan .plan-price-wrap{display:flex;flex-wrap:wrap;align-items:baseline;gap:.35rem .65rem;margin-left:auto}
.plan .plan-price{font-size:1.28rem;font-weight:800;letter-spacing:-.03em;color:var(--text)}
.plan .plan-per{color:var(--text-muted);font-size:.83rem}
.plan .plan-was{color:var(--text-faint);text-decoration:line-through;font-size:.88rem}
.plan .plan-save{background:var(--green-bg);color:var(--green);border-radius:999px;padding:.16rem .56rem;font-size:.72rem;font-weight:700}
.plan .plan-out{background:rgba(229,9,20,.14);color:var(--red-bright);border-radius:999px;padding:.16rem .56rem;font-size:.72rem;font-weight:700}
.plan.is-best{border-color:rgba(229,9,20,.55);box-shadow:0 0 0 1px rgba(229,9,20,.18)}
.plan .plan-best{color:var(--amber);font-size:.73rem;font-weight:800;letter-spacing:.06em}
.plan-cta{display:inline-flex;align-items:center;gap:.35rem;padding:.52rem .92rem;border-radius:.65rem;background:var(--red);color:#fff;font-size:.82rem;font-weight:700;text-decoration:none;white-space:nowrap;transition:background var(--ease)}
.plan-cta:hover{background:var(--red-bright)}
.plan-cta.is-disabled{background:var(--surface-raised);color:var(--text-faint);pointer-events:none}

/* Feature list & fact grid */
.features{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:.55rem 1.4rem}
.features li{padding:.38rem 0;color:var(--text-muted);display:flex;align-items:flex-start;gap:.55rem}
.features li::before{content:'✓';color:var(--green);font-weight:800;flex:0 0 auto}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.8rem}
.fact{border:1px solid var(--line);border-radius:.95rem;padding:1.05rem 1.1rem;background:var(--card)}
.fact b{display:block;color:var(--text);margin-bottom:.25rem;font-size:.94rem}
.fact span{color:var(--text-muted);font-size:.86rem;line-height:1.5;display:block}

/* Category & related product card grid */
.cat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}
.cat-card{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:1rem;background:var(--card);overflow:hidden;text-decoration:none;transition:transform var(--ease),border-color var(--ease),box-shadow var(--ease)}
.cat-card:hover{transform:translateY(-3px);border-color:rgba(229,9,20,.48);box-shadow:var(--shadow)}
.cat-card-media{position:relative;aspect-ratio:1/1;background:#0a0a0d;overflow:hidden;display:grid;place-items:center}
.cat-card-bg{position:absolute;inset:0;background-size:cover;background-position:center;filter:blur(18px) saturate(1.25) brightness(.65);transform:scale(1.25)}
[data-theme="light"] .cat-card-bg{filter:blur(18px) saturate(1.2) brightness(.9)}
.cat-card-media img{position:relative;z-index:1;width:100%;height:100%;object-fit:contain;padding:4%;display:block}
.cat-card-body{padding:.95rem 1rem 1.05rem;display:flex;flex-direction:column;gap:.32rem;flex:1}
.cat-card-cat{color:var(--red-bright);font-size:.66rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
.cat-card-title{margin:0;font-size:1rem;font-weight:800;color:var(--text);line-height:1.25}
.cat-card-meta{margin:0;font-size:.78rem;color:var(--text-muted)}
.cat-card-price-row{margin-top:auto;padding-top:.65rem;display:flex;align-items:baseline;justify-content:space-between;gap:.5rem}
.cat-card-price{font-size:1.12rem;font-weight:800;color:var(--text)}
.cat-card-go{color:var(--red-bright);font-size:.82rem;font-weight:700}

/* Tables */
.table-wrap{width:100%;overflow-x:auto;border:1px solid var(--line);border-radius:.95rem;background:var(--card);margin:.5rem 0 1rem;-webkit-overflow-scrolling:touch}
table.prices{width:100%;border-collapse:collapse;min-width:520px}
table.prices th,table.prices td{padding:.85rem .95rem;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}
table.prices tr:last-child td{border-bottom:0}
table.prices thead th{background:var(--surface-raised);color:var(--text-muted);font-size:.74rem;text-transform:uppercase;letter-spacing:.09em;font-weight:800}
table.prices tbody tr:hover{background:var(--red-wash)}
table.prices td{color:var(--text-muted);font-size:.92rem}
table.prices .p-name a{color:var(--text);font-weight:700;text-decoration:none}
table.prices .p-name a:hover{color:var(--red-bright)}
table.prices .p-price{color:var(--text);font-weight:800;white-space:nowrap}
table.prices .p-save{background:var(--green-bg);color:var(--green);border-radius:999px;padding:.16rem .56rem;font-size:.72rem;font-weight:700;white-space:nowrap}
table.prices .p-view{color:var(--red-bright);font-weight:700;text-decoration:none;white-space:nowrap}

/* FAQ accordions with animated + icon */
.faq{border:1px solid var(--line);border-radius:.95rem;background:var(--card);overflow:hidden}
.faq details{border-bottom:1px solid var(--line)}
.faq details:last-child{border-bottom:0}
.faq summary{cursor:pointer;padding:1.05rem 1.2rem;font-weight:700;color:var(--text);list-style:none;display:flex;align-items:center;justify-content:space-between;gap:1rem;transition:background var(--ease)}
.faq summary:hover{background:var(--red-wash)}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:'+';flex:0 0 auto;width:26px;height:26px;border-radius:50%;border:1px solid var(--line-strong);display:grid;place-items:center;font-size:1.05rem;font-weight:600;color:var(--red-bright);transition:transform var(--ease)}
.faq details[open] summary::after{transform:rotate(45deg)}
.faq details p{margin:0;padding:0 1.2rem 1.15rem;color:var(--text-muted);max-width:72ch;font-size:.94rem}

/* Customer reviews when present */
.pp-reviews{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:.8rem}
.pp-review{border:1px solid var(--line);border-radius:.95rem;background:var(--card);padding:1rem 1.1rem}
.pp-review-stars{color:#f5b301;font-size:.88rem;letter-spacing:.08em;margin-bottom:.35rem}
.pp-review p{margin:0 0 .65rem;color:var(--text);font-size:.9rem}
.pp-review footer{color:var(--text-faint);font-size:.78rem;font-weight:600}

/* Pill link clusters */
.more{display:flex;flex-wrap:wrap;gap:.55rem}
.more a{border:1px solid var(--line);border-radius:999px;padding:.46rem .88rem;text-decoration:none;color:var(--text-muted);font-size:.86rem;font-weight:600;background:var(--card);transition:border-color var(--ease),color var(--ease),background var(--ease)}
.more a:hover{border-color:rgba(229,9,20,.55);background:var(--red-wash);color:var(--text)}

/* Footer matching main site */
footer.pp-foot{border-top:1px solid var(--line);background:var(--surface);padding:3rem 0 2rem;color:var(--text-muted);font-size:.85rem}
.pp-foot-grid{display:grid;grid-template-columns:1.6fr repeat(5,1fr);gap:1.8rem}
.pp-foot h3{font-size:.74rem;text-transform:uppercase;letter-spacing:.12em;margin:0 0 .85rem;color:var(--text)}
.pp-foot-col a{display:block;margin:.42rem 0;color:var(--text-muted);text-decoration:none;font-size:.84rem;transition:color var(--ease)}
.pp-foot-col a:hover{color:var(--text)}
.pp-foot-tagline{max-width:260px;margin:.7rem 0 0;color:var(--text-faint);font-size:.8rem;line-height:1.55}
.pp-pay-strip{display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;margin-top:2rem;padding-top:1.25rem;border-top:1px solid var(--line)}
.pp-pay-label{font-size:.72rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--text-faint);margin-right:.3rem}
.pp-pay-strip span:not(.pp-pay-label){padding:.26rem .65rem;border:1px solid var(--line);border-radius:999px;background:var(--card);font-size:.76rem;font-weight:600;color:var(--text-muted)}
.pp-foot-bottom{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem;margin-top:1.4rem;padding-top:1.1rem;border-top:1px solid var(--line);font-size:.78rem;color:var(--text-faint)}

/* Mobile sticky buy bar on product pages */
.pp-mob-bar{display:none}

@media (max-width:900px){
  .pp-links{display:none}
  .pp-hero-grid{grid-template-columns:1fr;gap:1.25rem}
  .pp-stage{max-width:280px;margin:0 auto}
  .cat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .pp-foot-grid{grid-template-columns:repeat(2,1fr)}
  .pp-foot-grid>div:first-child{grid-column:1/-1}
}
@media (max-width:640px){
  .wrap{width:calc(100% - 1.75rem)}
  .pp-header{top:.5rem;padding:0 .65rem}
  .pp-nav{height:58px;padding:0 10px 0 12px;gap:.55rem}
  .pp-brand span{display:none}
  .cat-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:.7rem}
  table.prices .p-cat{display:none}
  .plan .plan-price-wrap{margin-left:0;width:100%}
  .has-mob-bar footer.pp-foot{padding-bottom:5.5rem}
  .pp-mob-bar{position:fixed;left:0;right:0;bottom:0;z-index:40;display:flex;align-items:center;gap:.65rem;padding:.7rem .95rem calc(.7rem + env(safe-area-inset-bottom,0px));background:var(--nav-bg);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-top:1px solid var(--line-strong);box-shadow:0 -8px 28px rgba(0,0,0,.28)}
  .pp-mob-price{display:flex;flex-direction:column;line-height:1.15;margin-right:auto}
  .pp-mob-price small{font-size:.66rem;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted);font-weight:700}
  .pp-mob-price strong{font-size:1.05rem;font-weight:800;color:var(--text)}
  .pp-mob-bar .btn{padding:.68rem 1rem;font-size:.84rem}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;

function renderHeader(activeNav) {
  const navItem = (href, label, key) =>
    '<a href="' + href + '"' + (activeNav === key ? ' aria-current="page"' : '') + '>' + label + '</a>';
  return `<a class="skip-link" href="#main-content">Skip to content</a>
  <header class="pp-header"><div class="pp-nav">
    <a class="pp-brand" href="/" aria-label="Digi Nepal home"><img src="/icon-192.png?v=4" alt="Digi Nepal" width="512" height="179" decoding="async"><span>Digi Prime Nepal</span></a>
    <nav class="pp-links" aria-label="Main navigation">
      ${navItem('/#catalog', 'Subscriptions', 'catalog')}
      ${navItem('/cheapest-subscriptions-in-nepal/', 'Price List', 'hub')}
      ${navItem('/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/', 'Guides', 'guides')}
      ${navItem('/about', 'About', 'about')}
      ${navItem('/contact', 'Contact', 'contact')}
    </nav>
    <div class="pp-nav-right">
      
      <a class="pp-store-btn" href="/#catalog">Browse Store <span aria-hidden="true">→</span></a>
    </div>
  </div></header>`;
}

function renderFooter(settings, buildDate) {
  const year = (buildDate || '2026').slice(0, 4);
  return `<footer class="pp-foot"><div class="wrap">
    <div class="pp-foot-grid">
      <div>
        <a class="pp-brand" href="/"><img src="/icon-192.png?v=4" alt="Digi Nepal" width="512" height="179" loading="lazy" decoding="async"><span>Digi Prime Nepal</span></a>
        <p class="pp-foot-tagline">Nepal's all-in-one digital subscription &amp; gaming hub based in Pokhara — clear NPR prices, local payments, and activation warranty.</p>
      </div>
      <div class="pp-foot-col">
        <h3>Explore</h3>
        <a href="/#catalog">All Subscriptions</a>
        <a href="/cheapest-subscriptions-in-nepal/">Price List (NPR)</a>
        <a href="/category/entertainment/">Entertainment</a>
        <a href="/category/ai-tools/">AI Tools</a>
        <a href="/category/design-media/">Design &amp; Media</a>
      </div>
      <div class="pp-foot-col">
        <h3>Guides</h3>
        <a href="/netflix-price-in-nepal/">Netflix Price in Nepal</a>
        <a href="/cheapest-chatgpt-plus-in-nepal/">Cheapest ChatGPT Plus</a>
        <a href="/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/">Pay Without Dollar Card</a>
        <a href="/free-fire-top-up-nepal/">Free Fire Diamond Top Up</a>
        <a href="/spotify-premium-price-in-nepal/">Spotify Premium Price in Nepal</a>
        <a href="/capcut-pro-price-in-nepal/">CapCut Pro Price in Nepal</a>
        <a href="/prime-video-price-in-nepal/">Prime Video Price in Nepal</a>
        <a href="/claude-pro-price-in-nepal/">Claude Pro Price in Nepal</a>
        <a href="/google-ai-flow-price-in-nepal/">Google AI Flow Price in Nepal</a>
        <a href="/netflix-vs-prime-video-nepal/">Netflix vs Prime Video in Nepal</a>
        <a href="/best-ott-in-nepal/">Best OTT in Nepal</a>
        <a href="/spotify-vs-youtube-premium-nepal/">Spotify vs YouTube Premium in Nepal</a>
        <a href="/netflix-household-error-nepal/">Netflix Household Error Fix (Nepal)</a>
      </div>
      <div class="pp-foot-col">
        <h3>Company</h3>
        <a href="/about">About Us</a>
        <a href="/contact">Contact Support</a>
        <a href="https://wa.me/${escapeHtml(settings.whatsapp)}" target="_blank" rel="noopener">WhatsApp +977 9705985657</a>
      </div>
      <div class="pp-foot-col">
        <h3>Our other stores</h3>
        <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena — game top-ups in Nepal</a>
        <a href="https://www.digigamearena.shop/guides/free-fire-topup-nepal/">Digi Game Arena — Free Fire Top Up Guide</a>
        <a href="https://sastosubsnepal.tech/" target="_blank" rel="noopener">SastoSubs Nepal — subscriptions in NPR</a>
      </div>
      <div class="pp-foot-col">
        <h3>Legal</h3>
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms of Service</a>
        <a href="/refund">Refund Policy</a>
      </div>
    </div>
    <div class="pp-pay-strip" aria-label="Accepted payment methods in Nepal">
      <span class="pp-pay-label">We accept</span>
      <span>eSewa</span><span>Khalti</span><span>IME Pay</span><span>Bank Transfer</span><span>QR Payment</span><span>WhatsApp Ordering</span>
    </div>
    <div class="pp-foot-bottom">
      <span>© ${escapeHtml(year)} ${STORE_NAME} · Pokhara, Nepal</span>
      <span>All prices shown in NPR · Last checked ${escapeHtml(buildDate)}</span>
    </div>
  </div></footer>`;
}

function renderHead({ title, metaDesc, pageUrl, ogType, ogImage, ogImageAlt, ogWidth, ogHeight, schemas }) {
  const img = ogImage || DEFAULT_OG_IMAGE;
  const imgAlt = ogImageAlt || title;
  const dims = ogWidth && ogHeight
    ? `\n  <meta property="og:image:width" content="${ogWidth}">\n  <meta property="og:image:height" content="${ogHeight}">`
    : (img === DEFAULT_OG_IMAGE ? '\n  <meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">' : '');
  const schemaScripts = (schemas || []).map(s => '  <script type="application/ld+json">' + JSON.stringify(s) + '</script>').join('\n');
  return `<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <!-- Google tag (gtag.js) -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-JDCBEDT5CZ"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-JDCBEDT5CZ');
  </script>
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(metaDesc)}">
  <meta name="robots" content="index, follow">
  <meta name="theme-color" content="#050505">
  <meta name="author" content="${STORE_NAME}">
  <link rel="canonical" href="${escapeHtml(pageUrl)}">
  <link rel="alternate" hreflang="en-NP" href="${escapeHtml(pageUrl)}">
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(pageUrl)}">
  <link rel="icon" href="/favicon.ico?v=4" sizes="any">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=4">
  <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png?v=4">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png?v=4">
  <link rel="manifest" href="/site.webmanifest">
  <meta property="og:type" content="${escapeHtml(ogType || 'website')}">
  <meta property="og:url" content="${escapeHtml(pageUrl)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(metaDesc)}">
  <meta property="og:image" content="${escapeHtml(img)}">${dims}
  <meta property="og:image:alt" content="${escapeHtml(imgAlt)}">
  <meta property="og:site_name" content="${STORE_NAME}">
  <meta property="og:locale" content="en_NP">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(metaDesc)}">
  <meta name="twitter:image" content="${escapeHtml(img)}">
  <meta name="twitter:image:alt" content="${escapeHtml(imgAlt)}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
  <script>${THEME_INIT_SCRIPT}</script>
  <style>${PAGE_CSS}</style>
${schemaScripts}
</head>`;
}

function buildReturnPolicy() {
  return {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'NP',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 7,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: 'https://schema.org/FreeReturn'
  };
}

/* ------------------------------------------------------------------ */
/* Product Page Builder                                                */
/* ------------------------------------------------------------------ */

function buildFaqs(group) {
  const name = group.name;
  const dupes = duplicateDurations(group.variants);
  const planList = group.variants.map(v => planLabelFor(v, dupes) + ' — ' + formatMoney(v.price)).join('; ');
  const faqs = [
    {
      q: 'How much does ' + name + ' cost in Nepal?',
      a: group.stockOut
        ? name + ' is currently Sold Out at Digi Nepal, so it cannot be ordered right now. Last listed plans (for reference only): ' + planList + '. Message WhatsApp +977 9705985657 to ask about restock.'
        : name + ' at Digi Nepal starts at ' + formatMoney(group.minPrice) + '. Available plans: ' + planList + '. All prices are in Nepali Rupees (NPR).'
    },
    {
      q: 'How do I pay for ' + name + '?',
      a: 'You can pay with eSewa, Khalti, IME Pay or Bank QR / bank transfer. Payment instructions appear during checkout, and every payment receipt is verified by the Digi Nepal team before delivery.'
    },
    {
      q: 'How fast will I get my ' + name + '?',
      a: group.stockOut
        ? name + ' is Sold Out right now, so there is no delivery until it is restocked. Message WhatsApp +977 9705985657 and we will tell you when it is back.'
        : 'Delivery is instant after your payment is approved — most orders are delivered within minutes, and always the same day. You can track order status in your Digi Nepal account.'
    },
    {
      q: 'Does ' + name + ' come with a warranty?',
      a: (group.stockOut ? 'When it is back in stock, yes. ' : 'Yes. ') + name + ' includes an activation warranty — if access fails or is blocked, Digi Nepal re-activates or replaces it free of charge. WhatsApp support is available at +977 9705985657.'
    }
  ];
  if (baseKey(name) === '.com domain' && Number(group.rep.original_price) > 0) {
    faqs.push({
      q: 'How much does a .com domain cost to renew after the first year?',
      a: 'The first year costs ' + formatMoney(group.minPrice) + ' at Digi Nepal. From year 2, renewal is at the regular price of ' + formatMoney(group.rep.original_price) + ' per year — the same compare price shown on this page. There are no hidden charges, and free setup help is included on WhatsApp.'
    });
  }
  return faqs;
}

function whatsappOrderUrl(group, settings) {
  const rep = group.rep;
  const dupes = duplicateDurations(group.variants);
  const plan = planLabelFor(rep, dupes);
  if (group.stockOut) {
    return 'https://wa.me/' + settings.whatsapp + '?text=' + encodeURIComponent('Namaste Digi Nepal, ' + rep.name + ' sold out dekhiyo. Restock kahile huncha, jankari dinus na. Dhanyabad!');
  }
  const lines = [
    '*🛒 New Order — Digi Nepal*',
    '━━━━━━━━━━━━━━━',
    '📦 *Product:* ' + rep.name
  ];
  if (plan && plan !== rep.name) lines.push('🗓️ *Plan:* ' + plan);
  lines.push('💰 *Price:* ' + formatMoney(rep.price));
  lines.push('━━━━━━━━━━━━━━━');
  lines.push('Please share the payment details (eSewa / Khalti / QR). Thank you! 🙏');
  lines.push('🔗 *Product:* ' + SITE_ORIGIN + '/#product=' + encodeURIComponent(rep.id));
  return 'https://wa.me/' + settings.whatsapp + '?text=' + encodeURIComponent(lines.join('\n'));
}

function buildProductPage(group, siblings, settings, buildDate, productReviews) {
  const name = group.name;
  const slug = group.slug;
  const pageUrl = SITE_ORIGIN + '/product/' + slug + '/';
  const catSlug = group.category_name ? slugifySimple(group.category_name) : '';
  const rep = group.rep;
  const description = String(rep.description || '').replace(/\s+/g, ' ').trim();
  const features = featuresOf(rep);
  const imageUrl = familyImageUrlFor(group);
  const relImage = relativeMediaUrl(imageUrl);
  const dupes = duplicateDurations(group.variants);
  const faqs = buildFaqs(group);
  const validUntil = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10);

  const monthlies = group.variants.map(v => ({ v, months: durationMonths(v) })).filter(x => x.months > 0);
  const bestValueId = monthlies.length >= 2 ? monthlies.reduce((best, x) => (Number(x.v.price) / x.months < Number(best.v.price) / best.months ? x : best)).v.id : null;
  const savings = group.variants.map(v => savingsOf(v)).filter(Boolean);
  const bestPct = savings.length ? Math.max(...savings.map(s => s.percent)) : 0;
  const repSaving = savingsOf(rep);
  let ratingVal = 0; // owner guardrail: never show the stored default rating; only real approved reviews (set below)

  const title = name + ' Price in Nepal — Buy ' + name + ' | Digi Nepal';
  const snippet = description.length > 118 ? description.slice(0, 118).replace(/\s+\S*$/, '') + '…' : description;
  const metaDesc = (group.stockOut ? name + ' price in Nepal — currently Sold Out at Digi Nepal (last listed from ' + formatMoney(group.minPrice) + '). Message WhatsApp for restock. ' + snippet : name + ' price in Nepal — from ' + formatMoney(group.minPrice) + ' at Digi Nepal. ' + snippet + ' Instant delivery, activation warranty. Pay with eSewa, Khalti, IME Pay or Bank QR.').slice(0, 300);

  const offerItems = group.variants.map(v => ({
    '@type': 'Offer',
    name: planLabelFor(v, dupes),
    price: Number(v.price),
    priceCurrency: 'NPR',
    availability: variantAvailable(v) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    validFrom: buildDate,
    priceValidUntil: validUntil,
    itemCondition: 'https://schema.org/NewCondition',
    url: pageUrl,
    hasMerchantReturnPolicy: buildReturnPolicy(),
    seller: { '@type': 'Organization', '@id': ORG_ID, name: STORE_NAME }
  }));

  const offersSchema = offerItems.length > 1
    ? {
        '@type': 'AggregateOffer',
        priceCurrency: 'NPR',
        validFrom: buildDate,
        lowPrice: Number(group.minPrice),
        highPrice: Number(group.maxPrice),
        offerCount: offerItems.length,
        availability: group.stockOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
        offers: offerItems
      }
    : offerItems[0];

  const matchingReviews = (productReviews || []).filter(r => r && r.product_name && baseKey(r.product_name) === group.key);
  if (matchingReviews.length) ratingVal = Number((matchingReviews.reduce((sum, r) => sum + Number(r.rating || 5), 0) / matchingReviews.length).toFixed(1));
  const productLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': pageUrl + '#product',
    sku: slug,
    name,
    description,
    url: pageUrl,
    ...(imageUrl ? { image: imageUrl } : {}),
    ...(group.category_name ? { category: group.category_name } : {}),
    brand: { '@type': 'Brand', name },
    offers: offersSchema,
    ...(matchingReviews.length > 0 ? {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: Number((matchingReviews.reduce((s, r) => s + Number(r.rating || 5), 0) / matchingReviews.length).toFixed(1)),
        reviewCount: matchingReviews.length
      },
      review: matchingReviews.slice(0, 5).map(r => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: r.name || 'Verified Customer' },
        reviewRating: { '@type': 'Rating', ratingValue: Number(r.rating || 5), bestRating: 5 },
        reviewBody: r.message || ''
      }))
    } : {})
  };
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  };
  const crumbsLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN + '/' },
      ...(group.category_name ? [{ '@type': 'ListItem', position: 2, name: group.category_name, item: SITE_ORIGIN + '/category/' + catSlug + '/' }] : []),
      { '@type': 'ListItem', position: group.category_name ? 3 : 2, name, item: pageUrl }
    ]
  };

  const plansHtml = group.variants.map(v => {
    const saving = savingsOf(v);
    const months = durationMonths(v);
    const perMonth = months > 1 ? Math.round(Number(v.price) / months) : 0;
    const available = variantAvailable(v);
    return '<div class="plan' + (v.id === bestValueId ? ' is-best' : '') + '">' +
      '<div class="plan-main">' +
        '<span class="plan-name">' + escapeHtml(planLabelFor(v, dupes)) + '</span>' +
        (v.id === bestValueId ? '<span class="plan-best">⭐ BEST VALUE</span>' : '') +
        (saving ? '<span class="plan-save">Save ' + saving.percent + '%</span>' : '') +
        (available ? '' : '<span class="plan-out">Out of stock</span>') +
      '</div>' +
      '<div class="plan-price-wrap">' +
        '<span class="plan-price">' + escapeHtml(formatMoney(v.price)) + '</span>' +
        (perMonth ? '<span class="plan-per">≈ ' + escapeHtml(formatMoney(perMonth)) + '/mo</span>' : '') +
        (saving ? '<span class="plan-was">' + escapeHtml(formatMoney(v.original_price)) + '</span>' : '') +
      '</div>' +
      (available
        ? '<a class="plan-cta" href="/#product=' + encodeURIComponent(v.id) + '">Order →</a>'
        : '<span class="plan-cta is-disabled" aria-disabled="true">Sold Out</span>') +
      '</div>';
  }).join('\n        ');

  const featuresHtml = features.length
    ? '<h2>What you get</h2>\n        <ul class="features">' + features.map(f => '<li>' + escapeHtml(f) + '</li>').join('') + '</ul>'
    : '';

  const reviewsHtml = matchingReviews.length
    ? '<h2>Verified customer reviews</h2>\n        <div class="pp-reviews">' +
      matchingReviews.slice(0, 6).map(r =>
        '<article class="pp-review"><div class="pp-review-stars" aria-label="Rated ' + Number(r.rating || 5) + ' out of 5">' + '★'.repeat(Math.max(1, Math.min(5, Math.round(Number(r.rating || 5))))) + '</div><p>“' + escapeHtml(r.message) + '”</p><footer>' + escapeHtml(r.name || 'Customer') + ' · Verified Digi Nepal buyer</footer></article>'
      ).join('') + '</div>'
    : '';

  const faqHtml = faqs.map(f => '<details><summary>' + escapeHtml(f.q) + '</summary><p>' + escapeHtml(f.a) + '</p></details>').join('\n        ');

  const moreHtml = siblings.length
    ? '<h2>More in ' + escapeHtml(group.category_name || 'this category') + '</h2>\n        <div class="more">' +
      siblings.map(s => '<a href="/product/' + s.slug + '/">' + escapeHtml(s.name) + ' — from ' + escapeHtml(formatMoney(s.minPrice)) + '</a>').join('') +
      '</div>'
    : '';

  const stageBadges = [];
  if (group.stockOut) stageBadges.push('<span class="pp-badge pp-badge-out">Sold Out</span>');
  else if (bestPct > 0) stageBadges.push('<span class="pp-badge pp-badge-save">-' + bestPct + '% OFF</span>');

  const heroVisual = imageUrl
    ? `<figure class="pp-stage${group.stockOut ? ' is-out' : ''}">
          <span class="pp-stage-bg" style="background-image:url('${escapeHtml(relImage)}')" aria-hidden="true"></span>
          ${stageBadges.length ? '<div class="pp-stage-badges">' + stageBadges.join('') + '</div>' : ''}
          <img src="${escapeHtml(relImage)}" alt="${escapeHtml(name + ' subscription in Nepal — Digi Nepal')}" width="400" height="400" decoding="async" fetchpriority="high">
        </figure>`
    : '';

  const head = renderHead({
    title,
    metaDesc,
    pageUrl,
    ogType: 'product',
    ogImage: imageUrl || DEFAULT_OG_IMAGE,
    ogImageAlt: name + ' price in Nepal at Digi Nepal',
    schemas: [productLd, faqLd, crumbsLd]
  });

  const buyUrl = '/#product=' + encodeURIComponent(rep.id);
  const waUrl = whatsappOrderUrl(group, settings);

  return `<!doctype html>
<html lang="en" data-theme="dark">
${head}
<body class="has-mob-bar">
  ${renderHeader('catalog')}
  <main id="main-content">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span class="sep" aria-hidden="true">›</span>${group.category_name ? '<a href="/category/' + catSlug + '/">' + escapeHtml(group.category_name) + '</a><span class="sep" aria-hidden="true">›</span>' : ''}<span aria-current="page">${escapeHtml(name)}</span></nav>

      <section class="pp-hero-grid" aria-label="Product summary">
        ${heroVisual}
        <div>
          ${group.category_name ? '<a class="pp-cat-pill" href="/category/' + catSlug + '/">' + escapeHtml(group.category_name) + '</a>' : '<span class="pp-cat-pill">Digital subscription</span>'}
          <h1>${escapeHtml(name)}</h1>
          ${ratingVal > 0 ? '<div class="pp-rating" aria-label="Rated ' + ratingVal.toFixed(1) + ' out of 5"><span class="stars" aria-hidden="true">★★★★★</span><span>' + ratingVal.toFixed(1) + ' / 5</span></div>' : ''}
          <p class="pp-from"><span>${group.variants.length > 1 ? 'Starting from' : 'Price in Nepal'}</span> <strong>${escapeHtml(formatMoney(group.minPrice))}</strong>${repSaving ? ' <span class="was">' + escapeHtml(formatMoney(rep.original_price)) + '</span> <span class="save-pill">Save ' + repSaving.percent + '%</span>' : ''}${group.variants.length > 1 ? ' <span>· ' + group.variants.length + ' plans</span>' : ''}</p>
          <ul class="pp-trust-row" aria-label="Purchase highlights">
            <li>${group.stockOut ? '⛔ Sold Out — ask on WhatsApp for restock' : '⚡ Instant delivery'}</li>
            <li>💳 eSewa · Khalti · Bank QR</li>
            <li>🛡️ Activation warranty</li>
          </ul>
          <div class="cta-row">
            ${group.stockOut ? '<span class="btn btn-buy is-disabled" aria-disabled="true">Sold Out</span>' : '<a class="btn btn-buy" href="' + buyUrl + '">Buy ' + escapeHtml(name) + ' →</a>'}
            <a class="btn btn-wa" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener">${group.stockOut ? 'Ask restock on WhatsApp' : 'Order via WhatsApp'}</a>
          </div>
        </div>
      </section>

      <p class="pp-quick"><strong>Quick answer:</strong> ${group.stockOut ? escapeHtml(name) + ' is currently Sold Out at Digi Nepal (last listed from ' + escapeHtml(formatMoney(group.minPrice)) + ') and cannot be ordered right now — message WhatsApp +977 9705985657 for restock.' : 'Digi Nepal (Pokhara, Nepal) sells ' + escapeHtml(name) + ' in Nepal from ' + escapeHtml(formatMoney(group.minPrice)) + ' — pay in NPR with eSewa, Khalti, IME Pay or Bank QR, activated the same day after payment approval, with an activation warranty.'}</p>
      <p class="pp-desc">${escapeHtml(description)}</p>

      <h2>${escapeHtml(name)} plans &amp; prices in Nepal</h2>
      <div class="plans">
        ${plansHtml}
      </div>

      ${featuresHtml}

      <h2>Delivery, payment &amp; warranty</h2>
      <div class="facts">
        ${group.stockOut ? '<div class="fact"><b>⛔ Sold Out</b><span>Currently unavailable — no delivery until restock. Ask on WhatsApp +977 9705985657.</span></div>' : '<div class="fact"><b>⚡ Instant delivery</b><span>Delivered right after your payment receipt is approved — usually within minutes.</span></div>'}
        <div class="fact"><b>💳 Pay in NPR locally</b><span>eSewa, Khalti, IME Pay or any Nepali Bank QR / transfer. No dollar card needed.</span></div>
        <div class="fact"><b>🛡️ Activation warranty</b><span>Free re-activation or replacement if access is blocked during your warranty period.</span></div>
        <div class="fact"><b>💬 Local WhatsApp support</b><span>Real support in Nepal any time at +977 9705985657.</span></div>
      </div>

      ${reviewsHtml}

      <h2>Frequently asked questions</h2>
      <div class="faq">
        ${faqHtml}
      </div>

      ${moreHtml}

      <h2>Keep browsing</h2>
      <div class="more">
        ${group.category_name ? '<a href="/category/' + catSlug + '/">All ' + escapeHtml(group.category_name) + ' plans</a>' : ''}
        <a href="/cheapest-subscriptions-in-nepal/">Full NPR price list</a>
        <a href="/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/">How to pay without a dollar card</a>
        <a href="/#catalog">← All subscriptions at Digi Nepal</a>
      </div>
    </div>
  </main>
  ${renderFooter(settings, buildDate)}
  <div class="pp-mob-bar" aria-label="Quick order actions">
    <div class="pp-mob-price"><small>${group.variants.length > 1 ? 'From' : 'Price'}</small><strong>${escapeHtml(formatMoney(group.minPrice))}</strong></div>
    ${group.stockOut ? '<span class="btn btn-buy is-disabled" aria-disabled="true">Sold Out</span>' : '<a class="btn btn-buy" href="' + buyUrl + '">Buy Now →</a>'}
    <a class="btn btn-wa" href="${escapeHtml(waUrl)}" target="_blank" rel="noopener">${group.stockOut ? 'Restock?' : 'WhatsApp'}</a>
  </div>
  <script src="/theme.js?v=110"></script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* Category Landing Pages (/category/<slug>/)                          */
/* ------------------------------------------------------------------ */

const CATEGORY_BLURBS = {
  'entertainment': 'Stream 4K movies, ad-free videos, and lossless music in Nepal without needing a US dollar card. Compare live NPR prices for Netflix 4K, Prime Video, Spotify Premium, and YouTube Premium.',
  'ai-tools': 'Unlock top AI assistants, API token packs, and voice generation tools in Nepal using eSewa, Khalti, or Bank QR. Compare ChatGPT Plus, Gemini AI Pro, Claude AI API, ElevenLabs, and Muse AI in NPR.',
  'design-media': 'Create pro graphics, reels, and videos with Canva Pro and CapCut Pro subscriptions in Nepal — clear NPR pricing, local wallet checkout, and same-day activation.',
  'cloud-office': 'Genuine software keys, productivity suites, and .com domain registrations priced transparently in Nepali Rupees with local support from Pokhara.',
  'education': 'Learn languages and create classroom-ready designs for less in Nepal — transparent annual plans payable with eSewa, Khalti, or Bank QR.'
};

function buildCategoryPage(category, allCategories, settings, buildDate) {
  const pageUrl = SITE_ORIGIN + '/category/' + category.slug + '/';
  const byPrice = [...category.groups].sort((a, b) => Number(a.minPrice) - Number(b.minPrice));
  const minPrice = byPrice[0] ? byPrice[0].minPrice : 0;
  const namesSample = byPrice.slice(0, 4).map(g => g.name).join(', ');
  const blurb = CATEGORY_BLURBS[category.slug] || ('Compare all ' + category.name + ' subscriptions in Nepal at Digi Nepal — transparent NPR prices, eSewa & Khalti checkout, instant delivery, and activation warranty.');

  const title = category.name + ' Subscriptions in Nepal (2026) — Prices in NPR | Digi Nepal';
  const metaDesc = ('Buy ' + category.name + ' subscriptions in Nepal from ' + formatMoney(minPrice) + ' — ' + namesSample + '. Pay with eSewa, Khalti, IME Pay or Bank QR at Digi Nepal with same-day activation & warranty.').slice(0, 300);

  const faqs = [
    {
      q: 'Which ' + category.name + ' subscriptions are available in Nepal at Digi Nepal?',
      a: 'Digi Nepal currently offers ' + byPrice.map(g => g.name + ' (from ' + formatMoney(g.minPrice) + ')').join(', ') + '. Every plan is priced in NPR and payable locally.'
    },
    {
      q: 'Can I pay for ' + category.name + ' plans with eSewa or Khalti?',
      a: 'Yes. All ' + category.name + ' subscriptions at Digi Nepal accept eSewa, Khalti, IME Pay, and Nepali Bank QR / bank transfer — no international dollar card is required.'
    },
    {
      q: 'How quickly are ' + category.name + ' orders activated?',
      a: 'Orders are activated right after payment receipt verification — typically within minutes and always the same day.'
    }
  ];

  const collectionLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: category.name + ' Subscriptions in Nepal',
    url: pageUrl,
    description: metaDesc,
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: byPrice.map((g, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: g.name,
        url: SITE_ORIGIN + '/product/' + g.slug + '/'
      }))
    }
  };
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  };
  const crumbsLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN + '/' },
      { '@type': 'ListItem', position: 2, name: 'Price List', item: SITE_ORIGIN + '/cheapest-subscriptions-in-nepal/' },
      { '@type': 'ListItem', position: 3, name: category.name, item: pageUrl }
    ]
  };

  const cardsHtml = byPrice.map(g => {
    const img = relativeMediaUrl(familyImageUrlFor(g));
    const sav = g.variants.map(v => savingsOf(v)).filter(Boolean);
    const bestPct = sav.length ? Math.max(...sav.map(s => s.percent)) : 0;
    const durs = [...new Set(g.variants.map(v => durationOf(v)).filter(Boolean))];
    const meta = (durs.length > 1 ? durs[0] + ' – ' + durs[durs.length - 1] : (durs[0] || '')) + (g.variants.length > 1 ? ' · ' + g.variants.length + ' plans' : '');
    return `<a class="cat-card" href="/product/${g.slug}/">
      <div class="cat-card-media">
        ${img ? '<span class="cat-card-bg" style="background-image:url(\'' + escapeHtml(img) + '\')" aria-hidden="true"></span><img src="' + escapeHtml(img) + '" alt="' + escapeHtml(g.name + ' in Nepal') + '" width="320" height="320" loading="lazy" decoding="async">' : ''}
        ${g.stockOut ? '<div class="pp-stage-badges"><span class="pp-badge pp-badge-out">Sold Out</span></div>' : (bestPct ? '<div class="pp-stage-badges"><span class="pp-badge pp-badge-save">-' + bestPct + '%</span></div>' : '')}
      </div>
      <div class="cat-card-body">
        <span class="cat-card-cat">${escapeHtml(category.name)}</span>
        <h2 class="cat-card-title">${escapeHtml(g.name)}</h2>
        ${meta ? '<p class="cat-card-meta">' + escapeHtml(meta) + '</p>' : ''}
        <div class="cat-card-price-row">
          <span class="cat-card-price">${g.variants.length > 1 ? 'From ' : ''}${escapeHtml(formatMoney(g.minPrice))}</span>
          <span class="cat-card-go">View plans →</span>
        </div>
      </div>
    </a>`;
  }).join('\n        ');

  const otherCatsHtml = allCategories
    .filter(c => c.slug !== category.slug)
    .map(c => '<a href="/category/' + c.slug + '/">' + escapeHtml(c.name) + ' (' + c.groups.length + ')</a>')
    .join('');

  const faqHtml = faqs.map(f => '<details><summary>' + escapeHtml(f.q) + '</summary><p>' + escapeHtml(f.a) + '</p></details>').join('\n        ');

  const head = renderHead({
    title,
    metaDesc,
    pageUrl,
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE,
    ogImageAlt: category.name + ' subscriptions in Nepal — Digi Nepal',
    schemas: [collectionLd, faqLd, crumbsLd]
  });

  return `<!doctype html>
<html lang="en" data-theme="dark">
${head}
<body>
  ${renderHeader('catalog')}
  <main id="main-content">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span class="sep" aria-hidden="true">›</span><a href="/cheapest-subscriptions-in-nepal/">Price List</a><span class="sep" aria-hidden="true">›</span><span aria-current="page">${escapeHtml(category.name)}</span></nav>

      <p style="margin:1.25rem 0 .2rem"><span class="pp-cat-pill">Category · ${byPrice.length} ${byPrice.length === 1 ? 'Product' : 'Products'}</span></p>
      <h1>${escapeHtml(category.name)} Subscriptions in Nepal</h1>
      <p class="pp-from"><span>Starting from</span> <strong>${escapeHtml(formatMoney(minPrice))}</strong> <span>· Prices checked ${escapeHtml(buildDate)}</span></p>
      <p class="pp-desc">${escapeHtml(blurb)}</p>

      <div class="cta-row">
        <a class="btn btn-buy" href="/#catalog">Open Live Storefront →</a>
        <a class="btn btn-wa" href="https://wa.me/${escapeHtml(settings.whatsapp)}" target="_blank" rel="noopener">Order on WhatsApp</a>
      </div>

      <h2>All ${escapeHtml(category.name)} plans in NPR</h2>
      <div class="cat-grid">
        ${cardsHtml}
      </div>

      <h2>Frequently asked questions</h2>
      <div class="faq">
        ${faqHtml}
      </div>

      <h2>Explore other categories</h2>
      <div class="more">
        ${otherCatsHtml}
        <a href="/cheapest-subscriptions-in-nepal/">All subscriptions price list →</a>
      </div>
    </div>
  </main>
  ${renderFooter(settings, buildDate)}
  <script src="/theme.js?v=110"></script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* Price-List Hub Page (/cheapest-subscriptions-in-nepal/)             */
/* ------------------------------------------------------------------ */

const HUB_PATH = '/cheapest-subscriptions-in-nepal/';

function buildHubPage(groups, categories, settings, buildDate) {
  const pageUrl = SITE_ORIGIN + HUB_PATH;
  const byPrice = [...groups].sort((a, b) => Number(a.minPrice) - Number(b.minPrice));
  const cheapest = byPrice.find(g => !g.stockOut) || byPrice[0];
  const netflix = groups.find(g => baseKey(g.name) === 'netflix 4k');
  const prime = groups.find(g => baseKey(g.name) === 'prime video');

  const title = 'Cheapest Subscriptions in Nepal (2026) — Netflix, Prime Video, ChatGPT Plus & More | Digi Nepal';
  const metaDesc = ('Compare live NPR prices for the cheapest subscriptions in Nepal at Digi Nepal: Netflix 4K from ' +
    (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + ', Prime Video from ' + (prime ? formatMoney(prime.minPrice) : 'NPR 99') +
    ', ChatGPT Plus, Spotify, Canva Pro & more. Instant delivery, warranty, eSewa, Khalti or Bank QR.').slice(0, 300);

  const faqs = [
    {
      q: 'Where can I buy the cheapest subscriptions in Nepal?',
      a: 'Digi Nepal (diginepalnp.com) sells premium subscriptions at some of the lowest prices in Nepal — Netflix 4K from ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + ' per month and Prime Video from ' + (prime ? formatMoney(prime.minPrice) : 'NPR 99') + ' per month — with instant delivery after payment, an activation warranty, and payment by eSewa, Khalti, IME Pay or Bank QR. Every price on this page is the live store price in NPR.'
    },
    {
      q: 'What is the cheapest Netflix plan in Nepal?',
      a: 'At Digi Nepal, Netflix 4K costs ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + ' for 1 month — a private profile on a premium 4K plan, signed in with email + OTP, renewed on the same account so your profile, watchlist and history carry over. Longer plans work out cheaper per month.'
    },
    {
      q: 'Why are subscriptions cheaper at Digi Nepal than the official price?',
      a: 'Official subscriptions bill in US dollars and need an international card, adding conversion and bank fees. Digi Nepal supplies shared and private-profile plans paid locally in NPR, passing the savings to you with no international card needed.'
    },
    {
      q: 'Is it safe to buy cheap subscriptions online in Nepal?',
      a: 'Yes, when the store stands behind the sale. Every Digi Nepal order is receipt-verified, tracked in your account, and covered by an activation warranty — if access is blocked, it is re-activated or replaced free. Support is on WhatsApp at +977 9705985657.'
    },
    {
      q: 'How do I pay for a subscription at Digi Nepal?',
      a: 'Pay with eSewa, Khalti, IME Pay, or any Nepali bank app using Bank QR / bank transfer. Choose a plan on the product page, sign in, start the order, and delivery follows right after payment approval.'
    }
  ];

  const collectionLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Cheapest Subscriptions in Nepal — Live NPR Price List',
    url: pageUrl,
    description: metaDesc,
    mainEntity: {
      '@type': 'ItemList',
      name: 'Cheapest subscriptions in Nepal — price list',
      itemListElement: byPrice.map((g, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: g.name,
        url: SITE_ORIGIN + '/product/' + g.slug + '/'
      }))
    }
  };
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  };
  const crumbsLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN + '/' },
      { '@type': 'ListItem', position: 2, name: 'Cheapest Subscriptions in Nepal', item: pageUrl }
    ]
  };

  const rowsHtml = byPrice.map(g => {
    const savings = g.variants.map(v => savingsOf(v)).filter(Boolean);
    const bestPct = savings.length ? Math.max(...savings.map(s => s.percent)) : 0;
    const durs = [...new Set(g.variants.map(v => durationOf(v)).filter(Boolean))];
    const rangeLabel = durs.length > 1 ? durs[0] + ' – ' + durs[durs.length - 1] : (durs[0] || '');
    return '<tr>' +
      '<td class="p-name"><a href="/product/' + g.slug + '/">' + escapeHtml(g.name) + '</a></td>' +
      '<td class="p-cat">' + (g.category_name ? '<a href="/category/' + slugifySimple(g.category_name) + '/" style="text-decoration:none">' + escapeHtml(g.category_name) + '</a>' : '') + '</td>' +
      '<td>' + (rangeLabel ? escapeHtml(rangeLabel) + ' · ' : '') + g.variants.length + (g.variants.length > 1 ? ' plans' : ' plan') + '</td>' +
      '<td class="p-price">' + escapeHtml(formatMoney(g.minPrice)) + '</td>' +
      '<td>' + (g.stockOut ? '<span class="p-save">Sold Out</span>' : (bestPct ? '<span class="p-save">Save up to ' + bestPct + '%</span>' : '')) + '</td>' +
      '<td><a class="p-view" href="/product/' + g.slug + '/">View →</a></td>' +
      '</tr>';
  }).join('\n        ');

  const catPillsHtml = categories.map(c =>
    '<a href="/category/' + c.slug + '/">' + escapeHtml(c.name) + ' (' + c.groups.length + ')</a>'
  ).join('');

  const faqHtml = faqs.map(f => '<details><summary>' + escapeHtml(f.q) + '</summary><p>' + escapeHtml(f.a) + '</p></details>').join('\n        ');
  const pillsHtml = groups.map(g => '<a href="/product/' + g.slug + '/">' + escapeHtml(g.name) + ' — from ' + escapeHtml(formatMoney(g.minPrice)) + (g.stockOut ? ' · Sold Out' : '') + '</a>').join('');

  const head = renderHead({
    title,
    metaDesc,
    pageUrl,
    ogType: 'website',
    ogImage: DEFAULT_OG_IMAGE,
    ogImageAlt: 'Cheapest digital subscriptions price list in Nepal — Digi Nepal',
    schemas: [collectionLd, faqLd, crumbsLd]
  });

  return `<!doctype html>
<html lang="en" data-theme="dark">
${head}
<body>
  ${renderHeader('hub')}
  <main id="main-content">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span class="sep" aria-hidden="true">›</span><span aria-current="page">Cheapest Subscriptions in Nepal</span></nav>

      <p style="margin:1.25rem 0 .2rem"><span class="pp-cat-pill">Live Price List · Checked ${escapeHtml(buildDate)}</span></p>
      <h1>Cheapest Subscriptions in Nepal</h1>
      <p class="pp-from"><span>Premium apps at local NPR prices — starting from</span> <strong>${escapeHtml(formatMoney(cheapest.minPrice))}</strong></p>
      <p class="pp-desc">Buying Netflix, Prime Video, ChatGPT Plus or Spotify from Nepal usually means a US-dollar price and an international card. Digi Nepal sells the same premium subscriptions at local NPR prices — pay with eSewa, Khalti, IME Pay or Bank QR, get instant delivery after payment approval, and stay covered by an activation warranty.</p>

      <div class="cta-row">
        <a class="btn btn-buy" href="/#catalog">Browse all subscriptions →</a>
        <a class="btn btn-wa" href="https://wa.me/${escapeHtml(settings.whatsapp)}" target="_blank" rel="noopener">Ask on WhatsApp</a>
      </div>

      <h2>Browse by category</h2>
      <div class="more">${catPillsHtml}<a href="/free-fire-top-up-nepal/">Free Fire Diamond Top Up</a></div>

      <h2>Subscription price list in Nepal (NPR)</h2>
      <div class="table-wrap">
        <table class="prices">
          <thead><tr><th>Subscription</th><th class="p-cat">Category</th><th>Plans</th><th>From</th><th>Saving</th><th><span class="sr-only">Action</span></th></tr></thead>
          <tbody>
          ${rowsHtml}
          </tbody>
        </table>
      </div>
      <p class="pp-desc">Prices are the live store prices in Nepali Rupees and update automatically with our catalogue. Items marked Sold Out cannot be ordered right now — message WhatsApp for restock. Tap any subscription to compare every plan, per-month rate, and warranty coverage.</p>

      <h2>Helpful guides for Nepal buyers</h2>
      <div class="more">
        <a href="/netflix-price-in-nepal/">Netflix price in Nepal — all 4K plans explained</a>
        <a href="/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/">How to pay without a dollar card (eSewa / Khalti)</a>
        <a href="/cheapest-chatgpt-plus-in-nepal/">Cheapest ChatGPT Plus in Nepal — plans explained</a>
        <a href="/free-fire-top-up-nepal/">Free Fire Diamond Top Up in Nepal (UID-only)</a>
        <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal — all plans explained</a>
        <a href="/capcut-pro-price-in-nepal/">CapCut Pro price in Nepal — 1 device, 2 devices &amp; Gmail plans</a>
        <a href="/prime-video-price-in-nepal/">Prime Video price in Nepal — Standard &amp; Full Account plans</a>
        <a href="/claude-pro-price-in-nepal/">Claude Pro price in Nepal — original plan on your Gmail</a>
        <a href="/google-ai-flow-price-in-nepal/">Google AI Flow (Omni) price in Nepal — 7,500 credits, Full Warranty</a>
        <a href="/netflix-vs-prime-video-nepal/">Netflix vs Prime Video in Nepal — which is worth it?</a>
        <a href="/best-ott-in-nepal/">Best OTT in Nepal — Netflix, Prime Video &amp; YouTube Premium compared</a>
        <a href="/spotify-vs-youtube-premium-nepal/">Spotify vs YouTube Premium in Nepal — NPR 250 vs NPR 150</a>
        <a href="/netflix-household-error-nepal/">Netflix household error in Nepal — how to fix it</a>
        <a href="https://www.digigamearena.shop/guides/free-fire-topup-nepal/">Free Fire top up guide at Digi Game Arena</a>
        <a href="https://sastosubsnepal.tech/">SastoSubs Nepal — more subscriptions</a>
      </div>

      <h2>Why buy from Digi Nepal?</h2>
      <div class="facts">
        <div class="fact"><b>⚡ Instant delivery</b><span>Delivered right after your payment is approved.</span></div>
        <div class="fact"><b>💳 No international card</b><span>eSewa, Khalti, IME Pay or Bank QR / bank transfer.</span></div>
        <div class="fact"><b>🛡️ Activation warranty</b><span>Free re-activation or replacement if access is blocked.</span></div>
        <div class="fact"><b>💬 WhatsApp support</b><span>Message us any time at +977 9705985657.</span></div>
      </div>

      <h2>Frequently asked questions</h2>
      <div class="faq">
        ${faqHtml}
      </div>

      <h2>All subscriptions</h2>
      <div class="more">${pillsHtml}</div>
    </div>
  </main>
  ${renderFooter(settings, buildDate)}
  <script src="/theme.js?v=110"></script>
</body>
</html>
`;
}

/* ------------------------------------------------------------------ */
/* Keyword Guides & Landing Pages                                      */
/* ------------------------------------------------------------------ */

const GUIDE_PATHS = {
  payGuide: '/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/',
  chatgptGuide: '/cheapest-chatgpt-plus-in-nepal/',
  netflixGuide: '/netflix-price-in-nepal/',
  freeFireGuide: '/free-fire-top-up-nepal/',
  spotifyGuide: '/spotify-premium-price-in-nepal/',
  capcutGuide: '/capcut-pro-price-in-nepal/',
  primeGuide: '/prime-video-price-in-nepal/',
  claudeGuide: '/claude-pro-price-in-nepal/',
  flowGuide: '/google-ai-flow-price-in-nepal/',
  netflixVsPrimeGuide: '/netflix-vs-prime-video-nepal/',
  bestOttGuide: '/best-ott-in-nepal/',
  spotifyVsYoutubeGuide: '/spotify-vs-youtube-premium-nepal/',
  netflixHouseholdGuide: '/netflix-household-error-nepal/'
};

function buildGuidePage(guide, settings, buildDate) {
  const pageUrl = SITE_ORIGIN + guide.path;
  const articleLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.h1,
    description: guide.metaDesc,
    image: DEFAULT_OG_IMAGE,
    datePublished: guide.datePublished || '2026-11-19',
    dateModified: buildDate,
    inLanguage: 'en-NP',
    author: { '@type': 'Organization', '@id': ORG_ID, name: STORE_NAME, url: SITE_ORIGIN },
    publisher: {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: STORE_NAME,
      logo: { '@type': 'ImageObject', url: SITE_ORIGIN + '/icon-512.png', width: 512, height: 512 }
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': pageUrl }
  };
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: guide.faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
  };
  const crumbsLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN + '/' },
      { '@type': 'ListItem', position: 2, name: guide.crumb, item: pageUrl }
    ]
  };
  const faqHtml = guide.faqs.map(f => '<details><summary>' + escapeHtml(f.q) + '</summary><p>' + escapeHtml(f.a) + '</p></details>').join('\n        ');

  const head = renderHead({
    title: guide.title,
    metaDesc: guide.metaDesc,
    pageUrl,
    ogType: 'article',
    ogImage: guide.ogImage || DEFAULT_OG_IMAGE,
    ogImageAlt: guide.h1 + ' — Digi Nepal',
    schemas: guide.productLd ? [articleLd, guide.productLd, faqLd, crumbsLd] : [articleLd, faqLd, crumbsLd]
  });

  const otherGuides = [
    { path: GUIDE_PATHS.netflixGuide, label: 'Netflix price in Nepal' },
    { path: GUIDE_PATHS.payGuide, label: 'Pay without a dollar card' },
    { path: GUIDE_PATHS.chatgptGuide, label: 'Cheapest ChatGPT Plus in Nepal' },
    { path: GUIDE_PATHS.freeFireGuide, label: 'Free Fire diamond top up Nepal' },
    { path: GUIDE_PATHS.spotifyGuide, label: 'Spotify Premium price in Nepal' },
    { path: GUIDE_PATHS.capcutGuide, label: 'CapCut Pro price in Nepal' },
    { path: GUIDE_PATHS.primeGuide, label: 'Prime Video price in Nepal' },
    { path: GUIDE_PATHS.claudeGuide, label: 'Claude Pro price in Nepal' },
    { path: GUIDE_PATHS.flowGuide, label: 'Google AI Flow price in Nepal' },
    { path: GUIDE_PATHS.netflixVsPrimeGuide, label: 'Netflix vs Prime Video in Nepal' },
    { path: GUIDE_PATHS.bestOttGuide, label: 'Best OTT in Nepal' },
    { path: GUIDE_PATHS.spotifyVsYoutubeGuide, label: 'Spotify vs YouTube Premium in Nepal' },
    { path: GUIDE_PATHS.netflixHouseholdGuide, label: 'Netflix household error fix (Nepal)' }
  ].filter(g => g.path !== guide.path).map(g => '<a href="' + g.path + '">' + g.label + '</a>').join('');

  return `<!doctype html>
<html lang="en" data-theme="dark">
${head}
<body>
  ${renderHeader('guides')}
  <main id="main-content">
    <article class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span class="sep" aria-hidden="true">›</span><span aria-current="page">${escapeHtml(guide.crumb)}</span></nav>

      <p style="margin:1.25rem 0 .2rem"><span class="pp-cat-pill">Guide · Updated ${escapeHtml(buildDate)}</span></p>
      <h1>${escapeHtml(guide.h1)}</h1>
      <p class="pp-quick"><strong>Quick answer:</strong> ${guide.quickAnswer}</p>

      ${guide.bodyHtml}

      <div class="cta-row">
        <a class="btn btn-buy" href="${guide.ctaHref}">${escapeHtml(guide.ctaLabel)}</a>
        <a class="btn btn-wa" href="https://wa.me/${escapeHtml(settings.whatsapp)}" target="_blank" rel="noopener">Ask on WhatsApp</a>
      </div>

      <h2>Frequently asked questions</h2>
      <div class="faq">
        ${faqHtml}
      </div>

      <h2>More guides &amp; prices</h2>
      <div class="more">
        <a href="/cheapest-subscriptions-in-nepal/">Cheapest subscriptions in Nepal — full price list</a>
        ${otherGuides}
        <a href="/#catalog">← All subscriptions at Digi Nepal</a>
      </div>
    </article>
  </main>
  ${renderFooter(settings, buildDate)}
  <script src="/theme.js?v=110"></script>
</body>
</html>
`;
}

function buildGuides(groups, settings) {
  const byKey = k => groups.find(g => baseKey(g.name) === k);
  const netflix = byKey('netflix 4k');
  const spotify = byKey('spotify premium');
  const youtube = byKey('youtube premium');
  const prime = byKey('prime video');
  const chatgpt = byKey('chatgpt plus');
  const capcut = byKey('capcut pro');
  const claudePro = byKey('claude pro');

  const waNumber = (settings && settings.whatsapp) || '9779705985657';
  const waCell = (name, price) => '<td><a class="p-view" href="https://wa.me/' + waNumber + '?text=' + encodeURIComponent('Namaste Digi Nepal, malai ' + name + (price ? ' (' + price + ')' : '') + ' order garna man chha. Payment details pathaidinus na.') + '" target="_blank" rel="noopener">WhatsApp Order</a></td>';
  const priceRows = [netflix, chatgpt, spotify, youtube, prime].filter(Boolean).map(g =>
    '<tr><td class="p-name"><a href="/product/' + g.slug + '/">' + escapeHtml(g.name) + '</a>' + (g.stockOut ? ' · Sold Out' : '') + '</td>' +
    '<td class="p-price">from ' + escapeHtml(formatMoney(g.minPrice)) + '</td>' +
    '<td><a class="p-view" href="/product/' + g.slug + '/">See plans →</a></td>' +
    (g.stockOut ? '<td>Sold Out</td>' : waCell(g.name, 'from ' + formatMoney(g.minPrice))) + '</tr>').join('\n        ');

  const payGuide = {
    path: GUIDE_PATHS.payGuide,
    crumb: 'Pay without a dollar card',
    datePublished: '2026-11-19',
    title: 'How to Pay for Netflix, ChatGPT & Spotify in Nepal Without a Dollar Card (2026) | Digi Nepal',
    metaDesc: 'No dollar card? Pay for Netflix, ChatGPT Plus, Spotify and YouTube Premium in Nepal with eSewa, Khalti, IME Pay or Bank QR. Live NPR prices and same-day activation at Digi Nepal.',
    h1: 'How to Pay for Subscriptions in Nepal Without a Dollar Card',
    quickAnswer: 'You do not need a dollar card to pay for Netflix, ChatGPT Plus, Spotify or YouTube Premium in Nepal. At Digi Nepal (Pokhara) you pay in Nepali Rupees with eSewa, Khalti, IME Pay or any bank QR, and your subscription is activated the same day — Netflix 4K from ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + ', ChatGPT Plus from ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ', YouTube Premium ' + (youtube ? formatMoney(youtube.minPrice) : 'NPR 150') + ' per month.',
    bodyHtml: `
      <h2>Why Nepali bank cards fail on Netflix, Spotify and ChatGPT</h2>
      <p class="pp-desc">Netflix, Spotify, OpenAI and Google all bill in US dollars from outside Nepal. Most Nepali debit cards have international online payments switched off, so the payment is declined even when you have balance. That is why so many people in Nepal search for a way to pay without an international card.</p>
      <h2>Option 1: Get a dollar card from your bank</h2>
      <p class="pp-desc">Nepali banks issue prepaid dollar cards for international payments, but Nepal Rastra Bank caps them at about US $500 per year. ChatGPT Plus alone is $20 a month ($240 a year — nearly half the yearly cap) before Netflix, Spotify or anything else, plus issuance and conversion fees.</p>
      <h2>Option 2: Pay in rupees at a trusted Nepali store</h2>
      <p class="pp-desc">A local store like Digi Nepal buys and manages the subscriptions so you pay in NPR using the wallet already on your phone — eSewa, Khalti, IME Pay or Bank QR. No dollar card, no yearly cap problem, and every Digi Nepal order is covered by an activation warranty.</p>
      <h2>Live prices in Nepal when you pay with eSewa or Khalti</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Subscription</th><th>Price (NPR)</th><th>Plans</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${priceRows}
        </tbody>
      </table></div>
      <h2>How to order — step by step</h2>
      <p class="pp-desc">1. Open the product page and choose your plan. 2. Sign in and start the order — you will see a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or send the order on WhatsApp. 4. Right after payment approval, your subscription is activated — usually within minutes, always the same day.</p>`,
    faqs: [
      { q: 'Can I pay for Netflix with eSewa in Nepal?', a: 'Yes. Netflix itself does not accept eSewa, but at Digi Nepal you pay for your Netflix 4K plan with eSewa, Khalti, IME Pay or Bank QR in NPR, and Digi Nepal activates your private profile the same day.' },
      { q: 'Do I need a dollar card for ChatGPT Plus in Nepal?', a: 'No. OpenAI bills $20 a month in dollars, but Digi Nepal sells ChatGPT Plus from ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ' payable with eSewa or Khalti — no dollar card and no $500 yearly cap problem.' },
      { q: 'Is it safe to buy subscriptions from a Nepali online store?', a: 'It is safe when the store verifies your payment, tracks your order in your account and gives an activation warranty. Digi Nepal does all three, and WhatsApp support is available at +977 9705985657.' },
      { q: 'How fast will my subscription be activated?', a: 'Delivery is instant after your payment is approved — most orders are activated within minutes, and always the same day.' }
    ],
    ctaHref: '/cheapest-subscriptions-in-nepal/',
    ctaLabel: 'See the full price list →'
  };

  const cgVariants = chatgpt ? [...chatgpt.variants].sort((a, b) => Number(a.price) - Number(b.price)) : [];
  const cgRows = cgVariants.map(v => {
    const tail = (String(v.name).match(/\(([^)]+)\)/) || [])[1] || planLabelFor(v, duplicateDurations(cgVariants));
    const note = /without/i.test(tail) ? 'Stable account, sold without warranty — no replacement or refund if access is blocked.' : 'Covered by a 30-day activation warranty — free re-activation or replacement if access fails.';
    return '<tr><td class="p-name">' + escapeHtml(tail) + '</td><td class="p-price">' + escapeHtml(formatMoney(v.price)) + ' / month</td><td>' + escapeHtml(note) + '</td>' + waCell('ChatGPT Plus ' + tail, formatMoney(v.price) + '/month') + '</tr>';
  }).join('\n        ');

  const chatgptGuide = {
    path: GUIDE_PATHS.chatgptGuide,
    crumb: 'Cheapest ChatGPT Plus in Nepal',
    datePublished: '2026-11-19',
    title: 'Cheapest ChatGPT Plus in Nepal (2026) — From ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ' | Digi Nepal',
    metaDesc: 'Buy the cheapest ChatGPT Plus in Nepal at Digi Nepal — from ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ' for 1 month, payable with eSewa or Khalti. With-warranty and without-warranty plans explained honestly.',
    h1: 'Cheapest ChatGPT Plus in Nepal: Prices & Which Plan to Buy',
    quickAnswer: 'The cheapest ChatGPT Plus in Nepal is at Digi Nepal (Pokhara) — from ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ' for 1 month, paid with eSewa, Khalti or bank QR, activated the same day on your own email. The official OpenAI price is $20 a month (about NPR 3,000 before conversion fees and VAT) and needs a dollar card.',
    bodyHtml: `
      <h2>ChatGPT Plus prices in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Price</th><th>What it means</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${cgRows}
        </tbody>
      </table></div>
      <p class="pp-desc">Both plans unlock ChatGPT Plus on your own account: faster models, image generation, data analysis and custom GPTs. The difference is only the warranty safety net.</p>
      <h2>Which plan should you buy?</h2>
      <p class="pp-desc"><strong>Choose Without Warranty</strong> if you want the lowest possible price for everyday questions, study or content help. The account is stable, but if access is blocked there is no replacement or refund. <strong>Choose With Warranty</strong> if ChatGPT is part of your daily work — for 30 days, any activation problem is fixed by free re-activation or replacement.</p>
      <h2>Why is it cheaper than the official $20 price?</h2>
      <p class="pp-desc">The official route bills $20 a month in US dollars — roughly NPR 3,000 at the bank rate plus conversion fees — and requires an international dollar card capped at $500 a year. Digi Nepal supplies Plus at local NPR prices with eSewa and Khalti checkout.</p>
      <h2>How buying works</h2>
      <p class="pp-desc">Pick your plan on the ChatGPT Plus page, sign in, start the order and pay with eSewa, Khalti, IME Pay or Bank QR. After payment approval, activation details are delivered the same day — usually within minutes.</p>`,
    faqs: [
      { q: 'What is the cheapest ChatGPT Plus price in Nepal?', a: 'At Digi Nepal, ChatGPT Plus starts at ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ' for 1 month (Without Warranty). The With Warranty plan costs ' + (cgVariants.length > 1 ? formatMoney(cgVariants[cgVariants.length - 1].price) : 'NPR 1,399') + ' for 1 month.' },
      { q: 'Is ChatGPT Plus activated on my own email?', a: 'Yes. Both Digi Nepal plans are activated on your own account, so your chats, history and custom GPTs stay yours.' },
      { q: 'Can I pay for ChatGPT Plus with eSewa or Khalti?', a: 'Yes — eSewa, Khalti, IME Pay and Bank QR are all accepted at Digi Nepal. No dollar card is needed.' },
      { q: 'What does the ChatGPT Plus warranty cover?', a: 'The With Warranty plan includes a 30-day activation warranty: if access fails or is blocked in that period, Digi Nepal re-activates or replaces it free. The Without Warranty plan is a stable account sold without replacement or refund.' }
    ],
    ctaHref: '/product/chatgpt-plus/',
    ctaLabel: 'Buy ChatGPT Plus →'
  };

  const nfVariants = netflix ? [...netflix.variants].sort((a, b) => Number(a.price) - Number(b.price)) : [];
  const nfDupes = duplicateDurations(nfVariants);
  const nfRows = nfVariants.map(v => {
    const months = durationMonths(v);
    const perMo = months > 1 ? ' (≈ ' + formatMoney(Math.round(Number(v.price) / months)) + '/mo)' : '';
    return '<tr><td class="p-name">' + escapeHtml(planLabelFor(v, nfDupes)) + '</td><td class="p-price">' + escapeHtml(formatMoney(v.price)) + escapeHtml(perMo) + '</td><td><a class="p-view" href="/#product=' + encodeURIComponent(v.id) + '">Order →</a></td>' + waCell('Netflix 4K ' + planLabelFor(v, nfDupes), formatMoney(v.price)) + '</tr>';
  }).join('\n        ');
  const nfMin = netflix ? formatMoney(netflix.minPrice) : 'NPR 350';
  const nfSummary = nfVariants.length
    ? nfVariants.map(v => planLabelFor(v, nfDupes) + ' for ' + formatMoney(v.price)).join(', ')
    : nfMin + ' for 1 month';

  const netflixGuide = {
    path: GUIDE_PATHS.netflixGuide,
    crumb: 'Netflix price in Nepal',
    datePublished: '2026-11-24',
    title: 'Netflix Price in Nepal (December 2026) — 4K Plans from ' + nfMin + '/Month | Digi Nepal',
    metaDesc: ('Netflix price in Nepal at Digi Nepal: ' + nfSummary + '. Private 4K profile with PIN lock — pay with eSewa, Khalti or Bank QR, no dollar card needed. Full activation warranty & same-day delivery.').slice(0, 300),
    h1: 'Netflix Price in Nepal: 4K Plans, How It Works & How to Buy',
    quickAnswer: 'Netflix 4K in Nepal costs from ' + nfMin + ' per month at Digi Nepal (Pokhara). Live plans: ' + nfSummary + '. You get a private, PIN-locked 4K profile — sign in with email + OTP, renewed continuously on the same account so your watchlist and history stay. Pay with eSewa, Khalti, IME Pay or Bank QR with full warranty.',
    bodyHtml: `
      <h2>Netflix 4K prices in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Price (NPR)</th><th>Order</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${nfRows}
        </tbody>
      </table></div>
      <p class="pp-desc">All prices above are live NPR store prices at Digi Nepal, checked on the updated date at the top of this guide (December 2026). Per-month math: 1 Month is ${nfMin}/month; longer plans work out at the per-month rates shown in the table and keep your profile continuously renewed.</p>
      <h2>Official Netflix Nepal plans vs Digi Nepal (December 2026)</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Approx. price / month</th><th>Quality &amp; screens</th><th>How you pay</th></tr></thead>
        <tbody>
          <tr><td class="p-name">Netflix Mobile (official, full account)</td><td class="p-price">≈ NPR 396</td><td>480p · 1 phone/tablet</td><td>International card only</td></tr>
          <tr><td class="p-name">Netflix Basic (official, full account)</td><td class="p-price">≈ NPR 528</td><td>720p · 1 device</td><td>International card only</td></tr>
          <tr><td class="p-name">Netflix Standard (official, full account)</td><td class="p-price">≈ NPR 1,058</td><td>1080p · 2 devices</td><td>International card only</td></tr>
          <tr><td class="p-name">Netflix Premium (official, full account)</td><td class="p-price">≈ NPR 1,323</td><td>4K Ultra HD + HDR · 4 devices</td><td>International card only</td></tr>
          <tr><td class="p-name">Digi Nepal Netflix 4K (private PIN-locked profile)</td><td class="p-price">from ${nfMin}</td><td>4K Ultra HD · mobile, Smart TV &amp; laptop</td><td>eSewa, Khalti, IME Pay or Bank QR</td></tr>
        </tbody>
      </table></div>
      <p class="pp-desc">Honest difference: official prices above are approximate full-account prices billed by Netflix in foreign currency (check Netflix for the exact current price) and need an international card. Digi Nepal sells a private, PIN-locked profile on a Premium 4K plan — not a full account — which is why it costs less and can be paid in rupees. If you need multiple profiles or full account control, official Premium is the right choice; if you want 4K for yourself at a local price, the Digi Nepal profile is. Delivery time: usually within minutes after payment approval, always the same day.</p>
      <h2>What exactly do you get?</h2>
      <p class="pp-desc">A private 4K Ultra HD profile with your own name and PIN lock. You sign in with the email and OTP we provide — the profile is yours alone. It works on mobile, Smart TV and laptop, and because the same account renews continuously, your recommendations, watchlist and history stay intact.</p>
      <h2>How to buy Netflix in Nepal — step by step</h2>
      <p class="pp-desc">1. Open the Netflix 4K page and choose your plan. 2. Sign in and start the order — you will receive a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or order directly on WhatsApp. 4. After payment approval, your sign-in details arrive — usually within minutes, always the same day.</p>
      <h2>Which Netflix plan should you buy in Nepal?</h2>
      <p class="pp-desc"><strong>1 Month</strong> if you want to try it first or only watch occasionally. <strong>3 Months</strong> is the sweet spot for most people — lower cost per month and no monthly renewal hassle. <strong>6 Months or 1 Year</strong> if Netflix is part of your daily routine: both work out to about the same low cost per month (see the table above), and your private profile, watchlist and history stay on the same continuously renewed account the whole time.</p>
      <h2>Nepal ma Netflix kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata Netflix kinna dollar card chahindaina. Digi Nepal ma Netflix 4K ko private profile NPR mai kinna sakinchha — eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, payment approve bhayepachi email + OTP sign-in details pathainchha. Profile tapai kai naam ma PIN lock sahit huncha, mobile, Smart TV ra laptop sabai ma 4K ma chalna sakcha. Renewal ma pani tehi account/profile nai continue huncha, watchlist ra history haraudaina. Kunai samasya aayo bhane warranty bhitra free ma fix wa replace garinchha — WhatsApp +977 9705985657 ma message garnus.</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Compare before you buy: <a href="/product/prime-video/">Prime Video price in Nepal</a>, <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal</a>, <a href="/product/youtube-premium/">YouTube Premium price in Nepal</a>, or see the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. Our sister store also lists Netflix plans: <a href="https://sastosubsnepal.tech/product/netflix/" target="_blank" rel="noopener">Netflix 4K at SastoSubs Nepal</a>.</p>
      <h2>Warranty and support</h2>
      <p class="pp-desc">Every Netflix plan at Digi Nepal carries an activation warranty for the plan duration: if access is blocked, Digi Nepal fixes or replaces it free. WhatsApp support is available at +977 9705985657.</p>`,
    faqs: [
      { q: 'What is the Netflix price in Nepal?', a: 'At Digi Nepal, live Netflix 4K plans are: ' + nfSummary + ' — a private 4K profile payable in NPR with eSewa, Khalti, IME Pay or Bank QR.' },
      { q: 'Can I pay for Netflix with eSewa or Khalti in Nepal?', a: 'Yes. Netflix does not accept eSewa directly, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR and your profile is activated the same day.' },
      { q: 'Is the Netflix profile private?', a: 'Yes — your profile carries your own name and a PIN lock, and you sign in easily with email + OTP.' },
      { q: 'Does Netflix from Digi Nepal work on Smart TV?', a: 'Yes, it works on mobile, Smart TV and laptop in 4K Ultra HD quality.' },
      { q: 'What happens if my Netflix stops working?', a: 'Every plan carries an activation warranty — if access is blocked, Digi Nepal fixes or replaces it free. Message WhatsApp +977 9705985657 for quick help.' },
      { q: 'Do I need a VPN to watch Netflix in Nepal?', a: 'No. Your Digi Nepal Netflix 4K profile works in Nepal on mobile, Smart TV and laptop without any VPN. Just sign in with the email and OTP we provide.' },
      { q: 'How does Netflix renewal work at Digi Nepal?', a: 'The same account is renewed continuously, so your private profile, PIN, watchlist and viewing history stay intact when you renew — you do not start over on a new account each month.' },
      { q: 'Which Netflix plan is cheapest per month in Nepal?', a: 'At Digi Nepal the 6 Months and 1 Year plans work out to about the same lowest cost per month (see the price table above), while 1 Month is best for trying it first. All plans are the same private 4K profile with PIN lock and warranty.' },
      { q: 'eSewa bata Netflix kinna milcha?', a: 'Milcha. Netflix le sidhai eSewa lidaina, tara Digi Nepal bata tapai NPR ma eSewa, Khalti, IME Pay wa Bank QR bata tirera Netflix 4K private profile kinna saknu huncha. December 2026 ko live price: ' + nfSummary + '. Payment approve bhaye pachhi profile samanyataya kehi minute mai, dhilo bhaye pani tehi din activate huncha.' }
    ],
    ctaHref: '/product/netflix-4k/',
    ctaLabel: 'Buy Netflix 4K →'
  };

  const freeFireGuide = {
    path: GUIDE_PATHS.freeFireGuide,
    crumb: 'Free Fire Diamond Top Up Nepal',
    datePublished: '2026-12-01',
    title: 'Free Fire Diamond Top Up in Nepal (2026) — Fast UID Top Up via eSewa & Khalti | Digi Nepal',
    metaDesc: 'Buy Free Fire Diamonds in Nepal from NPR 30 (25 diamonds) to NPR 4,116 (5,060 diamonds) at Digi Nepal. 100% safe NP-region UID-only top up — no game password ever needed. Pay with eSewa, Khalti or Bank QR for instant delivery.',
    h1: 'Free Fire Diamond Top Up in Nepal (eSewa, Khalti & Bank QR)',
    quickAnswer: 'Free Fire diamond top up in Nepal starts at NPR 30 for 25 diamonds at Digi Nepal (updated 2026-12-27). Popular packs: 50 diamonds NPR 58, 115 diamonds NPR 121, 240 diamonds NPR 242, 610 diamonds NPR 588 and Weekly Membership NPR 247. Just enter your Free Fire Player ID (UID) — no game password ever needed — and pay locally with eSewa, Khalti, IME Pay or Bank QR.',
    bodyHtml: `
      <h2>Why top up Free Fire at Digi Nepal?</h2>
      <div class="facts">
        <div class="fact"><b>⚡ Instant delivery</b><span>Diamonds land in your Free Fire account right after payment receipt verification.</span></div>
        <div class="fact"><b>🛡️ UID-only &amp; 100% safe</b><span>We only ever need your Free Fire Player ID (UID) — never your game login or password.</span></div>
        <div class="fact"><b>💳 Local Nepal payments</b><span>Pay in NPR with eSewa, Khalti, IME Pay, or any Nepali Bank QR / transfer.</span></div>
        <div class="fact"><b>🎧 24/7 Nepal support</b><span>Direct WhatsApp support at +977 9705985657 if you have any question.</span></div>
      </div>
      <h2>Free Fire diamond price in Nepal — price list (updated 2026-12-27)</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Diamonds</th><th>Price (NPR)</th><th>Per diamond</th></tr></thead>
        <tbody>
        <tr><td class="p-name">25 Diamonds</td><td class="p-price">NPR 30</td><td>NPR 1.20</td></tr>
        <tr><td class="p-name">50 Diamonds</td><td class="p-price">NPR 58</td><td>NPR 1.16</td></tr>
        <tr><td class="p-name">115 Diamonds</td><td class="p-price">NPR 121</td><td>≈ NPR 1.05</td></tr>
        <tr><td class="p-name">240 Diamonds</td><td class="p-price">NPR 242</td><td>≈ NPR 1.01</td></tr>
        <tr><td class="p-name">610 Diamonds</td><td class="p-price">NPR 588</td><td>≈ NPR 0.96</td></tr>
        <tr><td class="p-name">Weekly Membership</td><td class="p-price">NPR 247</td><td>—</td></tr>
        <tr><td class="p-name">Monthly Membership</td><td class="p-price">NPR 1,124</td><td>—</td></tr>
        </tbody>
      </table></div>
      <p class="pp-desc">Bigger packs cost less per diamond — the 610-diamond pack is the best value above. Prices are in Nepali Rupees and payable with eSewa, Khalti, IME Pay or Bank QR. For the full pack list and instant ordering, use our gaming store <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena — Free Fire, PUBG and MLBB top-ups in Nepal</a>.</p>
      <h2>Free Fire Weekly vs Monthly Membership — which is better value?</h2>
      <p class="pp-desc">Weekly Membership is NPR 247 and Monthly Membership is NPR 1,124 at Digi Nepal (updated 2026-12-27). If you log in and play most days, the monthly option spreads the cost over the full month; if you only need a short boost for an event or a new bundle, weekly keeps the spend small. Both are topped up with your UID only — no password needed.</p>
      <h2>How to top up Free Fire Diamonds in Nepal</h2>
      <p class="pp-desc">1. Open the Free Fire Top Up section on the Digi Nepal homepage. 2. Enter your NP-region Free Fire Player ID (6–15 digits found inside Free Fire → Profile). 3. Pick your diamond package (NPR 30 – NPR 4,116) and select eSewa, Khalti, or Bank QR. 4. Confirm your order on WhatsApp and send your payment screenshot — diamonds are credited fast once verified.</p>
      <h2>Where to find your Free Fire UID</h2>
      <p class="pp-desc">Open Free Fire, tap your profile banner at the top-left of the lobby, and your numeric Player ID (UID) is shown under your nickname. Copy those digits exactly — diamonds are sent to that UID, so double-check before paying. We never need your Facebook/Google login or game password.</p>
      <h2>Nepal ma Free Fire diamond kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata Free Fire diamond kinna sajilo chha: afno Free Fire UID (Player ID) dinus, diamond pack chhannus — 25 diamond NPR 30 dekhi suru huncha — ani eSewa, Khalti, IME Pay wa Bank QR bata payment garnus. Password kahile pani chahindaina, UID matra bhaye pugcha. Payment verify bhayepachi diamond tapai ko account ma chhito auchha. Game top-up ko lagi hamro gaming store <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena</a> pani hernus — Free Fire, PUBG Mobile, MLBB sabai ko top-up NPR mai paincha.</p>`,
    faqs: [
      { q: 'How fast is Free Fire diamond delivery in Nepal?', a: 'Top-ups are delivered right after your payment receipt is verified — in most cases diamonds arrive in your Free Fire account within minutes.' },
      { q: 'Do I have to share my Free Fire password?', a: 'Never. Digi Nepal only needs your numeric Free Fire Player ID (UID) and desired diamond pack. Never share your game password with anyone.' },
      { q: 'Which region does Digi Nepal Free Fire top up support?', a: 'Our Free Fire diamond packs are for Nepal (NP region) Free Fire accounts.' },
      { q: 'How can I pay for Free Fire diamonds in Nepal?', a: 'You can pay in Nepali Rupees using eSewa, Khalti, IME Pay, or Bank Transfer / Bank QR.' },
      { q: 'What is the Free Fire diamond price in Nepal?', a: 'At Digi Nepal (updated 2026-12-27): 25 diamonds NPR 30, 50 diamonds NPR 58, 115 diamonds NPR 121, 240 diamonds NPR 242, 610 diamonds NPR 588, Weekly Membership NPR 247 and Monthly Membership NPR 1,124. Bigger packs cost less per diamond.' },
      { q: 'Nepal ma Free Fire diamond kasari kinne?', a: 'Afno Free Fire UID dinus, diamond pack chhannus, ani eSewa, Khalti, IME Pay wa Bank QR bata NPR ma payment garnus. Password chahindaina — UID matra bhaye pugcha, payment verify bhayepachi diamond account ma auchha.' }
    ],
    ctaHref: '/#free-fire',
    ctaLabel: 'Top Up Free Fire Diamonds →'
  };


  const spVariants = spotify ? [...spotify.variants].sort((a, b) => Number(a.price) - Number(b.price)) : [];
  const spDupes = duplicateDurations(spVariants);
  const spRows = spVariants.map(v => {
    const months = durationMonths(v);
    const perMo = months > 1 ? ' (≈ ' + formatMoney(Math.round(Number(v.price) / months)) + '/mo)' : '';
    return '<tr><td class="p-name">' + escapeHtml(planLabelFor(v, spDupes)) + '</td><td class="p-price">' + escapeHtml(formatMoney(v.price)) + escapeHtml(perMo) + '</td><td><a class="p-view" href="/#product=' + encodeURIComponent(v.id) + '">Order →</a></td>' + waCell('Spotify Premium ' + planLabelFor(v, spDupes), formatMoney(v.price)) + '</tr>';
  }).join('\n        ');
  const spMin = spotify ? formatMoney(spotify.minPrice) : 'NPR 250';
  const spSummary = spVariants.length
    ? spVariants.map(v => planLabelFor(v, spDupes) + ' for ' + formatMoney(v.price)).join(', ')
    : spMin + ' for 1 month';

  const spotifyGuide = {
    path: GUIDE_PATHS.spotifyGuide,
    crumb: 'Spotify Premium price in Nepal',
    datePublished: '2026-12-24',
    title: 'Spotify Premium Price in Nepal (December 2026) — From ' + spMin + '/Month, eSewa & Khalti | Digi Nepal',
    metaDesc: ('Spotify Premium price in Nepal at Digi Nepal: ' + spSummary + '. Activated on your own email — pay with eSewa, Khalti or Bank QR, no dollar card needed. Activation warranty & same-day delivery.').slice(0, 300),
    h1: 'Spotify Premium Price in Nepal: Plans, Own-Email Activation & How to Buy',
    quickAnswer: 'Spotify Premium in Nepal costs from ' + spMin + ' per month at Digi Nepal (Pokhara), updated 2026-12-24. Live plans: ' + spSummary + '. Premium is activated on your own email, so your playlists and Liked Songs stay yours. Pay with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed — with an activation warranty.',
    bodyHtml: `
      <h2>Spotify Premium prices in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Price (NPR)</th><th>Order</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${spRows}
        </tbody>
      </table></div>
      <p class="pp-desc">All prices above are live NPR store prices at Digi Nepal. Longer plans work out cheaper per month — compare the per-month cost in the table before you choose.</p>
      <h2>What you get with Spotify Premium</h2>
      <p class="pp-desc">Ad-free music, offline downloads, unlimited skips and high-quality audio. At Digi Nepal, Spotify Premium is pre-activated on your own email: you keep your own Spotify account, playlists, Liked Songs and listening history — nothing moves to a stranger's account. If you are unsure which plan label fits your account, confirm the activation type on WhatsApp before paying.</p>
      <h2>Which Spotify plan should you buy?</h2>
      <p class="pp-desc"><strong>1 Month</strong> to try Premium first. <strong>3 Months Pre-activated</strong> is usually the best value per month on your own email. <strong>6 Months or 1 Year</strong> if you listen daily and do not want renewal hassle.</p>
      <h2>How to buy Spotify Premium in Nepal — step by step</h2>
      <p class="pp-desc">1. Open the Spotify Premium page and choose your plan. 2. Sign in and start the order — you will receive a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or order directly on WhatsApp. 4. Share the email to activate, and Premium is switched on the same day — usually within minutes of payment approval.</p>
      <h2>Nepal ma Spotify Premium kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata Spotify Premium kinna dollar card chahindaina. Digi Nepal ma Spotify Premium NPR mai paincha — eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, ani tapai kai email ma Premium activate garinchha, playlist ra Liked Songs sabai tapai kai account ma rahanchha. Payment approve bhayepachi same day activation huncha, ra warranty bhitra access ma samasya aayo bhane free ma re-activate garinchha. Sodhnu paryo bhane WhatsApp +977 9705985657 ma message garnus.</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/netflix-price-in-nepal/">Netflix price in Nepal</a>, <a href="/product/youtube-premium/">YouTube Premium price in Nepal</a>, <a href="/product/prime-video/">Prime Video price in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. Our sister store also lists Spotify: <a href="https://sastosubsnepal.tech/product/spotify-premium/" target="_blank" rel="noopener">Spotify Premium at SastoSubs Nepal</a>.</p>
      <h2>Warranty and support</h2>
      <p class="pp-desc">Every Spotify Premium plan at Digi Nepal carries an activation warranty: if access fails during your plan, Digi Nepal re-activates it free. WhatsApp support is available at +977 9705985657.</p>`,
    faqs: [
      { q: 'What is the Spotify Premium price in Nepal?', a: 'At Digi Nepal, live Spotify Premium plans are: ' + spSummary + ' — payable in NPR with eSewa, Khalti, IME Pay or Bank QR, no dollar card needed.' },
      { q: 'Is Spotify Premium activated on my own email in Nepal?', a: 'Yes. Digi Nepal activates Spotify Premium on your own email, so your playlists, Liked Songs and history stay on your own account.' },
      { q: 'Can I pay for Spotify Premium with eSewa or Khalti?', a: 'Yes. Spotify does not accept eSewa directly in Nepal, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR and Premium is activated the same day.' },
      { q: 'Will I lose my playlists when I upgrade to Spotify Premium?', a: 'No. Because Premium is activated on your own account, your playlists, Liked Songs and listening history stay exactly as they are.' },
      { q: 'How fast is Spotify Premium activated?', a: 'Activation is same day after payment approval — usually within minutes. Share the email to activate and Digi Nepal switches Premium on for you.' },
      { q: 'Nepal ma Spotify Premium kasari kinne?', a: 'Digi Nepal ma plan chhannus, eSewa, Khalti, IME Pay wa Bank QR bata NPR ma payment garnus, ani tapai kai email ma Premium activate huncha. Dollar card chahindaina, playlist pani haraudaina.' },
      { q: 'eSewa bata Spotify Premium kinna milcha?', a: 'Milcha. Spotify le sidhai eSewa lidaina, tara Digi Nepal bata NPR ma eSewa, Khalti, IME Pay wa Bank QR bata tirera afnai email ma Premium activate garna saknu huncha. December 2026 ko live price: ' + spSummary + '. Delivery samanyataya kehi minute mai huncha, dhilo bhaye pani tehi din.' }
    ],
    ctaHref: '/product/spotify-premium/',
    ctaLabel: 'Buy Spotify Premium →'
  };

  /* ---- Batch 2 guides (2026-12-24): prices derive from the live
         catalogue groups above; fallbacks match live prices checked
         2026-12-24. No Hotstar guide: Digi Nepal does not sell it. ---- */
  const variantRows = group => {
    const variants = group ? [...group.variants].sort((a, b) => Number(a.price) - Number(b.price)) : [];
    const dupes = duplicateDurations(variants);
    return variants.map(v => {
      const months = durationMonths(v);
      const perMonth = months >= 1 ? formatMoney(Math.round(Number(v.price) / months)) + '/mo' : '7-day trial';
      return '<tr><td class="p-name">' + escapeHtml(planLabelFor(v, dupes)) + '</td><td class="p-price">' + escapeHtml(formatMoney(v.price)) + '</td><td>' + escapeHtml(perMonth) + '</td><td><a class="p-view" href="/#product=' + encodeURIComponent(v.id) + '">Order →</a></td>' + waCell((group ? group.name + ' ' : '') + planLabelFor(v, dupes), formatMoney(v.price)) + '</tr>';
    }).join('\n        ');
  };
  const variantSummary = (group, fallback) => {
    if (!group || !group.variants.length) return fallback;
    const variants = [...group.variants].sort((a, b) => Number(a.price) - Number(b.price));
    const dupes = duplicateDurations(variants);
    return variants.map(v => planLabelFor(v, dupes) + ' for ' + formatMoney(v.price)).join(', ');
  };

  const ccSummary = variantSummary(capcut, '7 Days for NPR 59, 1 Month · 1 Device for NPR 250, 1 Month · 2 Devices PC for NPR 350, 1 Month · Activation on Your Gmail for NPR 450');
  const capcutGuide = {
    path: GUIDE_PATHS.capcutGuide,
    crumb: 'CapCut Pro price in Nepal',
    datePublished: '2026-12-24',
    title: 'CapCut Pro Price in Nepal (December 2026) — 1 Device, 2 Devices & Gmail Plans | Digi Nepal',
    metaDesc: ('CapCut Pro price in Nepal at Digi Nepal: ' + ccSummary + '. Pay with eSewa, Khalti or Bank QR, no dollar card needed. Activation warranty & same-day delivery.').slice(0, 300),
    h1: 'CapCut Pro Price in Nepal: Plans, Devices & How to Buy',
    quickAnswer: 'CapCut Pro in Nepal costs from NPR 59 for 7 days at Digi Nepal (Pokhara), updated 2026-12-24. Live plans: ' + ccSummary + '. Pro unlocks AI tools, premium templates and effects with watermark-free export. Pay with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed — with an activation warranty.',
    bodyHtml: `
      <h2>CapCut Pro prices in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Price (NPR)</th><th>Per month</th><th>Order</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${variantRows(capcut)}
        </tbody>
      </table></div>
      <p class="pp-desc">All prices above are live NPR store prices at Digi Nepal, checked 2026-12-24. The 7 Days plan is a low-cost trial; the 1 Month plans are priced per month as shown.</p>
      <h2>What you get with CapCut Pro</h2>
      <p class="pp-desc">CapCut Pro removes the watermark and unlocks AI tools, premium templates, effects and high-quality export for TikTok, Reels and YouTube editing. Delivery is pre-activated as described on the <a href="/product/capcut-pro/">CapCut Pro product page</a>, with login details sent after payment approval — except the Activation on Your Gmail plan, which is activated on your own Gmail.</p>
      <h2>Which CapCut Pro plan should you buy?</h2>
      <p class="pp-desc"><strong>7 Days (NPR 59)</strong> to finish one project or try Pro first. <strong>1 Month · 1 Device (NPR 250)</strong> is the right choice for most creators editing on one phone. <strong>1 Month · 2 Devices PC (NPR 350)</strong> if you edit on phone and PC. <strong>1 Month · Activation on Your Gmail (NPR 450)</strong> if you want Pro on your own Gmail account and your own projects and settings.</p>
      <h2>How to buy CapCut Pro in Nepal — step by step</h2>
      <p class="pp-desc">1. Open the CapCut Pro page and choose your plan (device count matters — check before ordering). 2. Sign in and start the order — you will receive a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or order directly on WhatsApp. 4. After payment approval, your Pro access is delivered the same day — usually within minutes.</p>
      <h2>Nepal ma CapCut Pro kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata CapCut Pro kinna dollar card chahindaina. Digi Nepal ma CapCut Pro NPR mai paincha — 7 din NPR 59, 1 mahina 1 device NPR 250, phone + PC duitai chahiyo bhane 2 Devices NPR 350, afnai Gmail ma chahiyo bhane NPR 450. eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, payment approve bhayepachi same day Pro activate huncha. Watermark bina export, AI tools ra premium template sabai khulcha. Warranty bhitra access ma samasya aayo bhane free ma re-activate garinchha — WhatsApp +977 9705985657 ma message garnus.</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Creators also compare: <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal</a>, <a href="/cheapest-chatgpt-plus-in-nepal/">cheapest ChatGPT Plus in Nepal</a>, <a href="/claude-pro-price-in-nepal/">Claude Pro price in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. Sister stores: <a href="https://sastosubsnepal.tech/" target="_blank" rel="noopener">SastoSubs Nepal — subscriptions in NPR</a> and <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena — game top-ups in Nepal</a>.</p>
      <h2>Warranty and support</h2>
      <p class="pp-desc">Every CapCut Pro plan at Digi Nepal carries an activation warranty: if access is blocked during your plan, Digi Nepal re-activates it free. WhatsApp support is available at +977 9705985657.</p>`,
    faqs: [
      { q: 'What is the CapCut Pro price in Nepal?', a: 'At Digi Nepal, live CapCut Pro plans are: ' + ccSummary + ' — payable in NPR with eSewa, Khalti, IME Pay or Bank QR, no dollar card needed.' },
      { q: 'Can I pay for CapCut Pro with eSewa or Khalti in Nepal?', a: 'Yes. CapCut does not accept eSewa directly, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR and Pro is delivered the same day after payment approval.' },
      { q: 'Which CapCut Pro plan is best for phone and PC?', a: 'Choose 1 Month · 2 Devices PC for NPR 350 if you edit on both phone and PC. If you only edit on one phone, 1 Month · 1 Device for NPR 250 is enough.' },
      { q: 'Is CapCut Pro activated on my own Gmail?', a: 'Only the Activation on Your Gmail plan (NPR 450) is activated on your own Gmail. The other plans are delivered pre-activated as described on the product page.' },
      { q: 'Does CapCut Pro remove the watermark?', a: 'Yes. CapCut Pro gives watermark-free export along with AI tools, premium templates and effects.' },
      { q: 'How fast is CapCut Pro delivered?', a: 'Delivery is same day after payment approval — usually within minutes. Login or activation details are sent once your payment receipt is verified.' },
      { q: 'Nepal ma CapCut Pro kasari kinne?', a: 'Digi Nepal ma plan chhannus — 7 din NPR 59 dekhi suru huncha — ani eSewa, Khalti, IME Pay wa Bank QR bata NPR ma payment garnus. Dollar card chahindaina, payment approve bhayepachi same day Pro activate huncha.' },
      { q: 'eSewa bata CapCut Pro kinna milcha?', a: 'Milcha. CapCut le sidhai eSewa lidaina, tara Digi Nepal bata NPR ma eSewa, Khalti, IME Pay wa Bank QR bata tirera CapCut Pro kinna saknu huncha. December 2026 ko live price: ' + ccSummary + '.' }
    ],
    ctaHref: '/product/capcut-pro/',
    ctaLabel: 'Buy CapCut Pro →'
  };

  const pvSummary = variantSummary(prime, '1 Month · Standard for NPR 99, 1 Month · Full Account for NPR 250, 6 Months · Standard for NPR 350, 6 Months · Full Account for NPR 450');
  const primeGuide = {
    path: GUIDE_PATHS.primeGuide,
    crumb: 'Prime Video price in Nepal',
    datePublished: '2026-12-24',
    title: 'Prime Video Price in Nepal (December 2026) — From NPR 99/Month, eSewa & Khalti | Digi Nepal',
    metaDesc: ('Prime Video price in Nepal at Digi Nepal: ' + pvSummary + '. Pay with eSewa, Khalti or Bank QR, no dollar card needed. Activation warranty & same-day delivery.').slice(0, 300),
    h1: 'Prime Video Price in Nepal: Standard vs Full Account & How to Buy',
    quickAnswer: 'Prime Video in Nepal costs from NPR 99 per month at Digi Nepal (Pokhara), updated 2026-12-24. Live plans: ' + pvSummary + '. The 6 Months Standard plan works out to about NPR 58 per month. Pay with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed — with an activation warranty.',
    bodyHtml: `
      <h2>Prime Video prices in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Price (NPR)</th><th>Per month</th><th>Order</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${variantRows(prime)}
        </tbody>
      </table></div>
      <p class="pp-desc">All prices above are live NPR store prices at Digi Nepal, checked 2026-12-24. Longer plans cost much less per month — 6 Months Standard is about NPR 58/month and 6 Months Full Account about NPR 75/month.</p>
      <h2>What you get with Prime Video</h2>
      <p class="pp-desc">The full Prime Video movies and series catalogue in 1080p Full HD, as described on the <a href="/product/prime-video/">Prime Video product page</a>. Standard plans are a private account under your email; Full Account plans give you the full account, which suits families who want their own profiles.</p>
      <h2>Which Prime Video plan should you buy?</h2>
      <p class="pp-desc"><strong>1 Month · Standard (NPR 99)</strong> to try Prime Video for the price of a snack. <strong>1 Month · Full Account (NPR 250)</strong> if you want the full account for one month. <strong>6 Months · Standard (NPR 350)</strong> is the best value per month for regular viewers. <strong>6 Months · Full Account (NPR 450)</strong> for a family full account at about NPR 75/month.</p>
      <h2>How to buy Prime Video in Nepal — step by step</h2>
      <p class="pp-desc">1. Open the Prime Video page and choose Standard or Full Account. 2. Sign in and start the order — you will receive a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or order directly on WhatsApp. 4. After payment approval, your access is delivered the same day — usually within minutes.</p>
      <h2>Nepal ma Prime Video kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata Prime Video kinna dollar card chahindaina. Digi Nepal ma Prime Video NPR 99/month bata suru huncha — eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, payment approve bhayepachi same day access paincha. Lamo samaya herne ho bhane 6 Months Standard NPR 350 (mahina ko karib NPR 58) sabaibhanda sasto parchha. Warranty bhitra access ma samasya aayo bhane free ma re-activate garinchha — WhatsApp +977 9705985657 ma message garnus.</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/netflix-price-in-nepal/">Netflix price in Nepal</a>, <a href="/netflix-vs-prime-video-nepal/">Netflix vs Prime Video in Nepal</a>, <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. Sister stores: <a href="https://sastosubsnepal.tech/" target="_blank" rel="noopener">SastoSubs Nepal — subscriptions in NPR</a> and <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena — game top-ups in Nepal</a>.</p>
      <h2>Warranty and support</h2>
      <p class="pp-desc">Every Prime Video plan at Digi Nepal carries an activation warranty: if access fails during your plan, Digi Nepal re-activates it free. WhatsApp support is available at +977 9705985657.</p>`,
    faqs: [
      { q: 'What is the Prime Video price in Nepal?', a: 'At Digi Nepal, live Prime Video plans are: ' + pvSummary + ' — payable in NPR with eSewa, Khalti, IME Pay or Bank QR, no dollar card needed.' },
      { q: 'Can I pay for Prime Video with eSewa or Khalti in Nepal?', a: 'Yes. Amazon does not accept eSewa directly, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR and access is delivered the same day.' },
      { q: 'What is the difference between Prime Video Standard and Full Account?', a: 'Standard is a private account under your email for watching. Full Account gives you the full account, which suits families who want their own profiles and full account control.' },
      { q: 'Which Prime Video plan is cheapest per month in Nepal?', a: 'The 6 Months Standard plan at NPR 350 works out to about NPR 58 per month, the cheapest per-month rate at Digi Nepal. 6 Months Full Account is about NPR 75 per month.' },
      { q: 'How fast is Prime Video delivered?', a: 'Delivery is same day after payment approval — usually within minutes once your payment receipt is verified.' },
      { q: 'Nepal ma Prime Video kasari kinne?', a: 'Digi Nepal ma plan chhannus — NPR 99/month bata suru huncha — ani eSewa, Khalti, IME Pay wa Bank QR bata NPR ma payment garnus. Dollar card chahindaina, same day access paincha.' },
      { q: 'eSewa bata Prime Video kinna milcha?', a: 'Milcha. Amazon le sidhai eSewa lidaina, tara Digi Nepal bata NPR ma eSewa, Khalti, IME Pay wa Bank QR bata tirera Prime Video kinna saknu huncha. December 2026 ko live price: ' + pvSummary + '.' }
    ],
    ctaHref: '/product/prime-video/',
    ctaLabel: 'Buy Prime Video →'
  };

  const clSummary = variantSummary(claudePro, '1 Month for NPR 3,500');
  const clMin = claudePro ? formatMoney(claudePro.minPrice) : 'NPR 3,500';
  const claudeGuide = {
    path: GUIDE_PATHS.claudeGuide,
    crumb: 'Claude Pro price in Nepal',
    datePublished: '2026-12-24',
    title: 'Claude Pro Price in Nepal (December 2026) — ' + clMin + '/Month on Your Gmail | Digi Nepal',
    metaDesc: ('Claude Pro price in Nepal at Digi Nepal: ' + clSummary + ' — original plan activated on your own Gmail. Pay with eSewa, Khalti or Bank QR, no dollar card needed.').slice(0, 300),
    h1: 'Claude Pro Price in Nepal: Original Plan on Your Gmail & How to Buy',
    quickAnswer: 'Claude Pro in Nepal costs ' + clMin + ' for 1 month at Digi Nepal (Pokhara), updated 2026-12-24 — the original Claude Pro plan activated on your own Gmail, so your chats and history stay on your account. Pay with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed — with same-day activation after payment approval.',
    bodyHtml: `
      <h2>Claude Pro price in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Price (NPR)</th><th>Per month</th><th>Order</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${variantRows(claudePro)}
        </tbody>
      </table></div>
      <p class="pp-desc">The price above is the live NPR store price at Digi Nepal, checked 2026-12-24. This is the original Claude Pro plan on your own Gmail — not a shared account and not API tokens.</p>
      <h2>What you get with Claude Pro on your Gmail</h2>
      <p class="pp-desc">One month of the original Claude Pro subscription activated on your own Gmail account, as described on the <a href="/product/claude-pro/">Claude Pro product page</a>. Because it is your own account, your conversations, projects and history stay yours. If you only need API usage for apps or testing, compare the cheaper <a href="/product/claude-ai-api/">Claude AI API token plans</a> instead — those are tokens, not the Claude Pro chat plan.</p>
      <h2>Who should buy Claude Pro in Nepal?</h2>
      <p class="pp-desc"><strong>Buy Claude Pro (NPR 3,500/month)</strong> if Claude is part of your daily work — writing, coding, study or analysis — and you want the original plan on your own Gmail without a dollar card. <strong>Consider ChatGPT Plus instead</strong> if budget matters most: see the <a href="/cheapest-chatgpt-plus-in-nepal/">cheapest ChatGPT Plus in Nepal</a> guide for live NPR plans. <strong>Consider Claude AI API tokens</strong> only if you are building or testing an app.</p>
      <h2>How to buy Claude Pro in Nepal — step by step</h2>
      <p class="pp-desc">1. Open the Claude Pro page and start the order. 2. Sign in — you will receive a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or order directly on WhatsApp. 4. After payment approval, the team activates Claude Pro on your Gmail the same day and guides you through the activation step. If you are unsure about the activation process, confirm it on WhatsApp before paying.</p>
      <h2>Nepal ma Claude Pro kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata Claude Pro kinna dollar card chahindaina. Digi Nepal ma original Claude Pro plan tapai kai Gmail ma activate garinchha — 1 mahina NPR 3,500. eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, payment approve bhayepachi same day activation huncha, chat ra history sabai tapai kai account ma rahanchha. Yo shared account hoina, API token pani hoina. Sodhnu paryo bhane WhatsApp +977 9705985657 ma message garnus.</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/cheapest-chatgpt-plus-in-nepal/">cheapest ChatGPT Plus in Nepal</a>, <a href="/product/claude-ai-api/">Claude AI API token prices in Nepal</a>, <a href="/capcut-pro-price-in-nepal/">CapCut Pro price in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. Sister stores: <a href="https://sastosubsnepal.tech/" target="_blank" rel="noopener">SastoSubs Nepal — subscriptions in NPR</a> and <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena — game top-ups in Nepal</a>.</p>
      <h2>Warranty and support</h2>
      <p class="pp-desc">Claude Pro at Digi Nepal carries an activation warranty: if activation fails, Digi Nepal fixes it free. WhatsApp support is available at +977 9705985657.</p>`,
    faqs: [
      { q: 'What is the Claude Pro price in Nepal?', a: 'At Digi Nepal, Claude Pro is ' + clSummary + ' — the original plan activated on your own Gmail, payable in NPR with eSewa, Khalti, IME Pay or Bank QR.' },
      { q: 'Is Claude Pro activated on my own Gmail in Nepal?', a: 'Yes. This is the original Claude Pro plan activated on your own Gmail account, so your chats and history stay on your account. It is not a shared account.' },
      { q: 'Can I pay for Claude Pro with eSewa or Khalti?', a: 'Yes. Anthropic bills by card, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed.' },
      { q: 'What is the difference between Claude Pro and Claude AI API tokens?', a: 'Claude Pro is the chat subscription on your own Gmail. Claude AI API plans are usage tokens for building or testing apps. Digi Nepal sells both — choose Pro for daily chat and work, API tokens for development.' },
      { q: 'How fast is Claude Pro activated?', a: 'Activation is same day after payment approval. The team guides you through the activation step on your Gmail; confirm the process on WhatsApp before paying if you are unsure.' },
      { q: 'Nepal ma Claude Pro kasari kinne?', a: 'Digi Nepal ma Claude Pro order garnus, eSewa, Khalti, IME Pay wa Bank QR bata NPR 3,500 payment garnus, ani tapai kai Gmail ma original Pro plan activate huncha. Dollar card chahindaina.' },
      { q: 'eSewa bata Claude Pro kinna milcha?', a: 'Milcha. Anthropic le sidhai eSewa lidaina, tara Digi Nepal bata NPR ma eSewa, Khalti, IME Pay wa Bank QR bata tirera afnai Gmail ma Claude Pro activate garna saknu huncha. December 2026 ko live price: ' + clSummary + '.' }
    ],
    ctaHref: '/product/claude-pro/',
    ctaLabel: 'Buy Claude Pro →'
  };


  /* Google AI Flow (Omni) — owner order 2026-12-25: 7,500 credits,
     1 Month, Full Warranty, NPR 1,499, WhatsApp order. Frontend-only
     product (not in the DB catalogue yet), so the price is stated
     here and on the storefront card; if a DB product is added later
     its live min price is used instead. No features beyond
     credits/duration/warranty are claimed, and activation is via
     WhatsApp — no own-Gmail claim. No ratings/reviews. */
  const flowGroup = groups.find(g => /google ai flow|ai flow|omni/i.test(g.name || ''));
  const flowPrice = flowGroup ? Number(flowGroup.minPrice) : 1499;
  const flowPriceLabel = formatMoney(flowPrice);
  const flowWaUrl = 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent('Namaste Digi Nepal, malai Google AI Flow (Omni) 7,500 credits, 1 Month, Full Warranty (' + flowPriceLabel + ') order garna man chha. Payment details pathaidinus na.');
  const flowGuide = {
    path: GUIDE_PATHS.flowGuide,
    crumb: 'Google AI Flow price in Nepal',
    datePublished: '2026-12-25',
    ogImage: SITE_ORIGIN + '/subs/google-ai-flow.svg',
    title: 'Google AI Flow Price in Nepal (December 2026) — 7,500 Credits, 1 Month, ' + flowPriceLabel + ' | Digi Nepal',
    metaDesc: ('Google AI Flow (Omni) price in Nepal at Digi Nepal: 7,500 credits, 1 Month, Full Warranty for ' + flowPriceLabel + '. Order on WhatsApp, pay with eSewa, Khalti or Bank QR — no dollar card needed.').slice(0, 300),
    h1: 'Google AI Flow (Omni) Price in Nepal: 7,500 Credits, 1 Month & How to Buy',
    quickAnswer: 'Google AI Flow (Omni) in Nepal costs ' + flowPriceLabel + ' at Digi Nepal (Pokhara), updated 2026-12-25 — 7,500 credits for 1 Month with Full Warranty. Order on WhatsApp (+977 9705985657) and pay in Nepali Rupees with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed. Activation is handled with you on WhatsApp after payment approval.',
    productLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Google AI Flow (Omni) — 7,500 Credits, 1 Month, Full Warranty',
      description: 'Google AI Flow (Omni) plan with 7,500 credits for 1 Month and Full Warranty, sold in Nepal by Digi Nepal for ' + flowPriceLabel + '. Order on WhatsApp, pay with eSewa, Khalti, IME Pay or Bank QR.',
      image: SITE_ORIGIN + '/subs/google-ai-flow.svg',
      brand: { '@type': 'Brand', name: 'Google' },
      category: 'AI Tools',
      offers: {
        '@type': 'Offer',
        url: SITE_ORIGIN + GUIDE_PATHS.flowGuide,
        priceCurrency: 'NPR',
        price: flowPrice,
        availability: 'https://schema.org/InStock',
        itemCondition: 'https://schema.org/NewCondition',
        seller: { '@type': 'Organization', '@id': ORG_ID, name: STORE_NAME, url: SITE_ORIGIN }
      }
    },
    bodyHtml: `
      <h2>Google Flow / Google AI Flow price in Nepal at Digi Nepal</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Plan</th><th>Credits</th><th>Duration</th><th>Warranty</th><th>Price (NPR)</th><th>Order</th></tr></thead>
        <tbody>
        <tr><td class="p-name">Google AI Flow (Omni)</td><td>7,500 credits</td><td>1 Month</td><td>Full Warranty</td><td class="p-price">${flowPriceLabel}</td>${waCell('Google AI Flow (Omni) 7,500 credits, 1 Month, Full Warranty', flowPriceLabel)}</tr>
        </tbody>
      </table></div>
      <p class="pp-desc">That is the full price in Nepali Rupees — ${flowPriceLabel} for 7,500 credits over 1 Month, which works out to about NPR 0.20 per credit. There is no dollar-card charge and no separate activation fee stated for this plan; confirm the final amount on WhatsApp before paying, as with every Digi Nepal order.</p>
      <h2>What you get</h2>
      <p class="pp-desc">One month of Google AI Flow (Omni) with a 7,500-credit balance and Full Warranty from Digi Nepal. That is exactly what this plan includes — credits, duration and warranty. If you want to know how the credits apply to your own use before buying, ask on WhatsApp and the team will explain the current activation process before you pay.</p>
      <h2>Full Warranty — what it means</h2>
      <p class="pp-desc">This plan carries Full Warranty for its 1 Month duration: if your access or credits stop working during the plan period, message Digi Nepal on WhatsApp (+977 9705985657) and it is fixed or re-activated free under warranty. Keep your payment receipt / transaction ID so support can verify your order quickly.</p>
      <h2>How to buy Google AI Flow in Nepal — step by step</h2>
      <p class="pp-desc">1. Tap the WhatsApp order button on this page (or message +977 9705985657) and say you want Google AI Flow (Omni) 7,500 credits, 1 Month. 2. The team confirms availability and sends payment details. 3. Pay ${flowPriceLabel} with eSewa, Khalti, IME Pay or Bank QR and send your transaction ID / receipt on WhatsApp. 4. After payment approval, activation is completed with you on WhatsApp — follow the steps the team sends, and message back if anything does not work; it is covered by Full Warranty.</p>
      <h2>Nepal ma Google AI Flow kasari kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Nepal bata Google AI Flow (Omni) kinna dollar card chahindaina. Digi Nepal ma 7,500 credits, 1 Month, Full Warranty sahit ko plan ${flowPriceLabel} ma paincha. WhatsApp +977 9705985657 ma order garnus, eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, ani payment approve bhayepachi activation WhatsApp batai garinchha. Plan ko bich ma access wa credits ma samasya aayo bhane Full Warranty bhitra free ma fix garinchha.</p>
      <h2>नेपालमा Google AI Flow कसरी किन्ने? (नेपाली)</h2>
      <p class="pp-desc">नेपालबाट Google AI Flow (Omni) किन्न डलर कार्ड चाहिँदैन। Digi Nepal मा 7,500 credits, 1 महिना, Full Warranty सहितको plan ${flowPriceLabel} मा पाइन्छ। WhatsApp +977 9705985657 मा order गर्नुहोस्, eSewa, Khalti, IME Pay वा Bank QR बाट payment गर्नुहोस्, payment approve भएपछि activation WhatsApp बाटै गरिन्छ। Plan को बीचमा समस्या आयो भने Full Warranty भित्र निःशुल्क ठीक गरिन्छ।</p>
      <h2>Related AI prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/cheapest-chatgpt-plus-in-nepal/">cheapest ChatGPT Plus in Nepal</a>, <a href="/claude-pro-price-in-nepal/">Claude Pro price in Nepal</a>, <a href="/capcut-pro-price-in-nepal/">CapCut Pro price in Nepal</a>, <a href="/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/">how to pay without a dollar card</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. This same Google AI Flow (Omni) plan is also listed in the subscriptions section of <a href="/arena/">Digi Game Arena (embedded store)</a>.</p>
      <h2>Warranty and support</h2>
      <p class="pp-desc">Google AI Flow (Omni) at Digi Nepal carries Full Warranty for the 1 Month plan. WhatsApp support is available at +977 9705985657 — order, payment confirmation and activation all happen in that one chat.</p>`,
    faqs: [
      { q: 'What is the Google AI Flow price in Nepal?', a: 'At Digi Nepal, Google AI Flow (Omni) is ' + flowPriceLabel + ' for 7,500 credits, 1 Month, with Full Warranty — payable in NPR with eSewa, Khalti, IME Pay or Bank QR, ordered on WhatsApp +977 9705985657.' },
      { q: 'What is the Google Flow price in Nepal?', a: 'The Google Flow / Google AI Flow (Omni) plan at Digi Nepal costs ' + flowPriceLabel + ' for 1 Month with 7,500 credits and Full Warranty. No dollar card is needed — pay locally in NPR.' },
      { q: 'How many credits do I get with Google AI Flow (Omni)?', a: 'This plan includes 7,500 credits for the 1 Month duration, with Full Warranty. If you want to check how the credits fit your use before buying, ask on WhatsApp before paying.' },
      { q: 'Can I pay for Google AI Flow with eSewa or Khalti in Nepal?', a: 'Yes. Order on WhatsApp +977 9705985657 and pay ' + flowPriceLabel + ' with eSewa, Khalti, IME Pay or Bank QR. Send your transaction ID on WhatsApp for verification.' },
      { q: 'How is Google AI Flow activated after payment?', a: 'Activation is handled with you on WhatsApp after payment approval — the team sends the activation steps in the same chat. Confirm the process on WhatsApp before paying if you are unsure.' },
      { q: 'What does Full Warranty cover?', a: 'If your Google AI Flow (Omni) access or credits stop working during the 1 Month plan, Digi Nepal fixes or re-activates it free under Full Warranty. Message WhatsApp +977 9705985657 with your payment receipt.' },
      { q: 'Nepal ma Google AI Flow kasari kinne?', a: 'WhatsApp +977 9705985657 ma order garnus — 7,500 credits, 1 Month, Full Warranty, ' + flowPriceLabel + '. eSewa, Khalti, IME Pay wa Bank QR bata payment garnus, dollar card chahindaina, activation WhatsApp bata huncha.' },
      { q: 'eSewa bata Google AI Flow kinna milcha?', a: 'Milcha. Digi Nepal bata NPR ma eSewa, Khalti, IME Pay wa Bank QR bata tirera Google AI Flow (Omni) kinna saknu huncha. December 2026 ko price: ' + flowPriceLabel + ' (7,500 credits, 1 Month, Full Warranty).' },
      { q: 'नेपालमा Google AI Flow को मूल्य कति हो?', a: 'Digi Nepal मा Google AI Flow (Omni) को मूल्य ' + flowPriceLabel + ' हो — 7,500 credits, 1 महिना, Full Warranty सहित। eSewa, Khalti, IME Pay वा Bank QR बाट तिर्न सकिन्छ, order WhatsApp +977 9705985657 मा गर्नुहोस्।' }
    ],
    ctaHref: flowWaUrl,
    ctaLabel: 'Order Google AI Flow on WhatsApp →'
  };

  const bothPerMonth = formatMoney((netflix ? Number(netflix.minPrice) : 350) + (prime ? Number(prime.minPrice) : 99));
  const netflixVsPrimeGuide = {
    path: GUIDE_PATHS.netflixVsPrimeGuide,
    crumb: 'Netflix vs Prime Video in Nepal',
    datePublished: '2026-12-24',
    title: 'Netflix vs Prime Video in Nepal (December 2026) — NPR 350 vs NPR 99, Which Is Worth It? | Digi Nepal',
    metaDesc: 'Netflix vs Prime Video in Nepal at Digi Nepal: Netflix 4K private profile from NPR 350/month vs Prime Video from NPR 99/month. Prices, quality, plans and which to buy — pay with eSewa or Khalti.',
    h1: 'Netflix vs Prime Video in Nepal: Price, Quality & Which to Buy',
    quickAnswer: 'In Nepal, Prime Video is the cheaper option at NPR 99/month, while Netflix 4K costs NPR 350/month at Digi Nepal (updated 2026-12-24). Choose Prime Video for budget movie and series watching, Netflix for a private 4K profile with PIN lock on mobile, Smart TV and laptop — or take both together for ' + bothPerMonth + '/month. Both are payable with eSewa, Khalti, IME Pay or Bank QR.',
    bodyHtml: `
      <h2>Netflix vs Prime Video price in Nepal (December 2026)</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th></th><th>Netflix 4K at Digi Nepal</th><th>Prime Video at Digi Nepal</th></tr></thead>
        <tbody>
          <tr><td class="p-name">Starting price</td><td class="p-price">${nfMin}/month</td><td class="p-price">NPR 99/month</td></tr>
          <tr><td class="p-name">Live plans</td><td>${escapeHtml(nfSummary)}</td><td>${escapeHtml(pvSummary)}</td></tr>
          <tr><td class="p-name">What you get</td><td>Private 4K Ultra HD profile with your name and PIN lock, sign in with email + OTP</td><td>Standard private account under your email, or Full Account plans for full account access</td></tr>
          <tr><td class="p-name">Quality</td><td>4K Ultra HD on mobile, Smart TV and laptop</td><td>1080p Full HD movies and series catalogue</td></tr>
          <tr><td class="p-name">Cheapest per month</td><td>Longer plans in the table on the Netflix guide</td><td>6 Months Standard ≈ NPR 58/month</td></tr>
          <tr><td class="p-name">Payment in Nepal</td><td>eSewa, Khalti, IME Pay or Bank QR</td><td>eSewa, Khalti, IME Pay or Bank QR</td></tr>
        </tbody>
      </table></div>
      <p class="pp-desc">Prices above are live NPR store prices at Digi Nepal, checked 2026-12-24. Full plan tables: <a href="/netflix-price-in-nepal/">Netflix price in Nepal</a> and <a href="/prime-video-price-in-nepal/">Prime Video price in Nepal</a>.</p>
      <h2>Which one should you buy in Nepal?</h2>
      <p class="pp-desc"><strong>Choose Prime Video (NPR 99/month)</strong> if budget comes first, you mainly watch movies and popular series, or you want a 6-month plan at about NPR 58/month. <strong>Choose Netflix 4K (NPR 350/month)</strong> if you want Netflix originals in 4K, a private PIN-locked profile that stays yours on renewal, and the same watchlist and history month after month. <strong>Take both (${bothPerMonth}/month)</strong> if your household watches daily — Prime Video covers budget viewing and Netflix covers 4K originals, still far below official full-account card prices.</p>
      <h2>How to buy either one in Nepal — step by step</h2>
      <p class="pp-desc">1. Open the Netflix 4K or Prime Video page and choose your plan. 2. Sign in and start the order — you will receive a reference number. 3. Pay with eSewa, Khalti, IME Pay or Bank QR and upload the receipt, or order directly on WhatsApp. 4. After payment approval, access is delivered the same day — usually within minutes — with an activation warranty on both.</p>
      <h2>Nepal ma Netflix ki Prime Video — kun kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Budget kam chha bhane Prime Video NPR 99/month bata suru garnus — 6 mahina ko plan liyo bhane mahina ko karib NPR 58 matra parchha. 4K quality, afnai PIN lock profile ra Netflix originals chahiyo bhane Netflix 4K NPR 350/month best huncha. Dui tai sangai liyo bhane ${bothPerMonth}/month parchha. Dui tai eSewa, Khalti, IME Pay wa Bank QR bata NPR mai kinna milcha, dollar card chahindaina. Warranty duitai ma chha — WhatsApp +977 9705985657 ma sodhnus.</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal</a>, <a href="/product/youtube-premium/">YouTube Premium price in Nepal</a>, <a href="/capcut-pro-price-in-nepal/">CapCut Pro price in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>. Sister stores: <a href="https://sastosubsnepal.tech/" target="_blank" rel="noopener">SastoSubs Nepal — subscriptions in NPR</a> and <a href="https://www.digigamearena.shop/" target="_blank" rel="noopener">Digi Game Arena — game top-ups in Nepal</a>.</p>`,
    faqs: [
      { q: 'Which is cheaper in Nepal, Netflix or Prime Video?', a: 'Prime Video is cheaper: NPR 99/month at Digi Nepal, and about NPR 58/month on the 6 Months Standard plan. Netflix 4K starts at ' + nfMin + '/month for a private PIN-locked 4K profile.' },
      { q: 'Is Netflix worth NPR 350/month in Nepal?', a: 'Yes if you watch Netflix originals and want 4K Ultra HD with a private PIN-locked profile on mobile, Smart TV and laptop, renewed continuously so your watchlist and history stay. If you only watch occasionally, Prime Video at NPR 99/month is better value.' },
      { q: 'Can I buy both Netflix and Prime Video in Nepal?', a: 'Yes. Together they cost ' + bothPerMonth + '/month at Digi Nepal (Netflix 4K ' + nfMin + ' + Prime Video NPR 99), payable with eSewa, Khalti, IME Pay or Bank QR, both with activation warranty.' },
      { q: 'Can I pay for Netflix and Prime Video with eSewa in Nepal?', a: 'Yes. Neither service accepts eSewa directly, but at Digi Nepal you pay for both in NPR with eSewa, Khalti, IME Pay or Bank QR and access is delivered the same day.' },
      { q: 'Which has better picture quality, Netflix or Prime Video?', a: 'At Digi Nepal, Netflix is a 4K Ultra HD private profile, while Prime Video plans are 1080p Full HD. On a 4K Smart TV the Netflix profile shows the sharper picture.' },
      { q: 'Nepal ma Netflix ki Prime Video kun sasto parchha?', a: 'Prime Video sasto parchha — NPR 99/month, 6 mahina plan ma karib NPR 58/month. Netflix 4K NPR 350/month parchha tara private PIN lock profile ra 4K quality paincha. Dui tai sangai ' + bothPerMonth + '/month huncha.' },
      { q: 'eSewa bata Netflix ra Prime Video kinna milcha?', a: 'Milcha. Digi Nepal bata duitai NPR ma eSewa, Khalti, IME Pay wa Bank QR bata kinna saknu huncha, dollar card chahindaina. December 2026 ko live price: Netflix 4K ' + nfSummary + '; Prime Video ' + pvSummary + '.' }
    ],
    ctaHref: '/cheapest-subscriptions-in-nepal/',
    ctaLabel: 'Compare all prices →'
  };

  /* ---- Batch 3 guides (2026-12-24): OTT comparison, Spotify vs
         YouTube Premium, Netflix household error. Prices are the
         live catalogue minima with checked fallbacks: Netflix
         NPR 350, Prime Video NPR 99, YouTube Premium NPR 150,
         Spotify Premium NPR 250. ---- */
  const ytMin = youtube ? formatMoney(youtube.minPrice) : 'NPR 150';
  const ottRows = [
    { name: 'Prime Video', price: (prime ? formatMoney(prime.minPrice) : 'NPR 99') + '/month', best: 'Budget movies & series (1080p)', href: '/prime-video-price-in-nepal/' },
    { name: 'YouTube Premium', price: ytMin + '/month', best: 'Ad-free YouTube + YouTube Music', href: '/product/youtube-premium/' },
    { name: 'Netflix 4K (private profile)', price: nfMin + '/month', best: 'Netflix originals in 4K, PIN-locked profile', href: '/netflix-price-in-nepal/' }
  ].map(r => '<tr><td class="p-name"><a href="' + r.href + '">' + escapeHtml(r.name) + '</a></td><td class="p-price">' + escapeHtml(r.price) + '</td><td>' + escapeHtml(r.best) + '</td>' + waCell(r.name, r.price) + '</tr>').join('\n        ');

  const bestOttGuide = {
    path: GUIDE_PATHS.bestOttGuide,
    crumb: 'Best OTT in Nepal',
    datePublished: '2026-12-24',
    title: 'Best OTT in Nepal (December 2026) — Netflix NPR 350 vs Prime Video NPR 99 vs YouTube Premium NPR 150 | Digi Nepal',
    metaDesc: 'Best OTT in Nepal compared at Digi Nepal: Prime Video from NPR 99/month, YouTube Premium NPR 150/month and Netflix 4K private profile NPR 350/month. Pay with eSewa, Khalti or Bank QR.',
    h1: 'Best OTT in Nepal: Netflix, Prime Video & YouTube Premium Compared',
    quickAnswer: 'The best OTT in Nepal depends on budget and what you watch (updated 2026-12-24): Prime Video from NPR 99/month is the cheapest for movies and series, YouTube Premium at ' + ytMin + '/month is best if you live on YouTube and music, and Netflix 4K at ' + nfMin + '/month is best for Netflix originals in 4K on a private PIN-locked profile. All three are payable in NPR at Digi Nepal with eSewa, Khalti, IME Pay or Bank QR — no dollar card needed.',
    bodyHtml: `
      <h2>Best OTT prices in Nepal (December 2026)</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>OTT</th><th>Price at Digi Nepal</th><th>Best for</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
        ${ottRows}
        </tbody>
      </table></div>
      <p class="pp-desc">Prices are live NPR store prices at Digi Nepal. Full plan tables: <a href="/netflix-price-in-nepal/">Netflix price in Nepal</a>, <a href="/prime-video-price-in-nepal/">Prime Video price in Nepal</a> and <a href="/netflix-vs-prime-video-nepal/">Netflix vs Prime Video in Nepal</a>.</p>
      <h2>Which OTT should you buy in Nepal?</h2>
      <p class="pp-desc"><strong>Prime Video (NPR 99/month)</strong> if budget comes first — a large movies and series catalogue in 1080p Full HD, and the 6 Months Standard plan works out to about NPR 58/month. <strong>YouTube Premium (${ytMin}/month)</strong> if most of your screen time is YouTube: no ads, background play, downloads and YouTube Music included. <strong>Netflix 4K (${nfMin}/month)</strong> if you want Netflix originals in 4K Ultra HD with your own PIN-locked profile on mobile, Smart TV and laptop, renewed continuously so your watchlist stays.</p>
      <h2>Can you combine OTTs cheaply in Nepal?</h2>
      <p class="pp-desc">Yes. Prime Video + YouTube Premium covers budget series plus ad-free YouTube and music, while Netflix + Prime Video covers originals plus a budget catalogue. Because all are paid in NPR with eSewa or Khalti at Digi Nepal, there is no dollar card or yearly cap problem — see <a href="/how-to-pay-for-subscriptions-in-nepal-without-a-dollar-card/">how to pay without a dollar card</a>.</p>
      <h2>Nepal ma kun OTT kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Budget kam chha bhane Prime Video NPR 99/month bata suru garnus. Dinbhari YouTube herne ra gana sunne ho bhane YouTube Premium ${ytMin}/month best huncha — ad hudaina, background ma pani bajcha. Netflix originals 4K ma, afnai PIN lock profile ma herna chahiyo bhane Netflix 4K ${nfMin}/month kinus. Sabai eSewa, Khalti, IME Pay wa Bank QR bata NPR mai kinna milcha, dollar card chahindaina.</p>
      <h2>नेपालमा कुन OTT किन्ने? (नेपाली)</h2>
      <p class="pp-desc">बजेट कम छ भने Prime Video महिनाको NPR 99 बाट सुरु गर्नुहोस्। धेरै YouTube हेर्ने र गाना सुन्ने हो भने YouTube Premium ${ytMin}/महिना राम्रो हुन्छ। Netflix का ओरिजिनल सिरिज 4K मा आफ्नै PIN लक प्रोफाइलमा हेर्न चाहियो भने Netflix 4K ${nfMin}/महिना किन्नुहोस्। सबै eSewa, Khalti वा Bank QR बाट रुपैयाँमै किन्न मिल्छ।</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/spotify-vs-youtube-premium-nepal/">Spotify vs YouTube Premium in Nepal</a>, <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>.</p>`,
    faqs: [
      { q: 'What is the best OTT in Nepal?', a: 'For budget viewing, Prime Video from NPR 99/month. For YouTube and music, YouTube Premium at ' + ytMin + '/month. For Netflix originals in 4K, Netflix 4K private profile at ' + nfMin + '/month. All are available at Digi Nepal payable with eSewa, Khalti, IME Pay or Bank QR.' },
      { q: 'What is the cheapest OTT in Nepal?', a: 'Prime Video at NPR 99/month at Digi Nepal is the cheapest of the three, and its 6 Months Standard plan works out to about NPR 58/month.' },
      { q: 'Can I pay for OTT subscriptions with eSewa in Nepal?', a: 'Yes. Netflix, Prime Video and YouTube do not accept eSewa directly, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR and access is delivered the same day after payment approval.' },
      { q: 'Nepal ma sabaibhanda sasto OTT kun ho?', a: 'Prime Video sabaibhanda sasto chha — NPR 99/month, 6 mahina plan ma karib NPR 58/month. YouTube Premium ' + ytMin + '/month ra Netflix 4K ' + nfMin + '/month parchha Digi Nepal ma.' },
      { q: 'नेपालमा सबैभन्दा सस्तो OTT कुन हो?', a: 'Prime Video सबैभन्दा सस्तो छ — महिनाको NPR 99, ६ महिनाको प्लानमा करिब NPR 58/महिना। YouTube Premium ' + ytMin + '/महिना र Netflix 4K ' + nfMin + '/महिना पर्छ Digi Nepal मा।' }
    ],
    ctaHref: '/cheapest-subscriptions-in-nepal/',
    ctaLabel: 'Compare all prices →'
  };

  const spotifyVsYoutubeGuide = {
    path: GUIDE_PATHS.spotifyVsYoutubeGuide,
    crumb: 'Spotify vs YouTube Premium in Nepal',
    datePublished: '2026-12-24',
    title: 'Spotify vs YouTube Premium in Nepal (December 2026) — NPR 250 vs NPR 150, Which Is Worth It? | Digi Nepal',
    metaDesc: 'Spotify Premium NPR 250/month vs YouTube Premium NPR 150/month in Nepal at Digi Nepal. Music, ad-free video, own-email activation and which to buy — pay with eSewa or Khalti.',
    h1: 'Spotify vs YouTube Premium in Nepal: Price & Which to Buy',
    quickAnswer: 'In Nepal, YouTube Premium is cheaper at ' + ytMin + '/month and includes ad-free YouTube plus YouTube Music, while Spotify Premium costs ' + spMin + '/month at Digi Nepal and is activated on your own email so your playlists stay yours (updated 2026-12-24). Choose YouTube Premium for video + music value, Spotify for a pure music library and playlists. Both are payable with eSewa, Khalti, IME Pay or Bank QR.',
    bodyHtml: `
      <h2>Spotify vs YouTube Premium price in Nepal (December 2026)</h2>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th></th><th>Spotify Premium at Digi Nepal</th><th>YouTube Premium at Digi Nepal</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
          <tr><td class="p-name">Starting price</td><td class="p-price">${spMin}/month</td><td class="p-price">${ytMin}/month</td>${waCell('Spotify Premium vs YouTube Premium', spMin + ' vs ' + ytMin)}</tr>
          <tr><td class="p-name">What you get</td><td>Ad-free music, offline downloads, unlimited skips on your own email</td><td>Ad-free YouTube, background play, downloads + YouTube Music</td><td></td></tr>
          <tr><td class="p-name">Best for</td><td>Playlists, Liked Songs and a pure music library</td><td>Daily YouTube watchers who also want music</td><td></td></tr>
          <tr><td class="p-name">Payment in Nepal</td><td>eSewa, Khalti, IME Pay or Bank QR</td><td>eSewa, Khalti, IME Pay or Bank QR</td><td></td></tr>
        </tbody>
      </table></div>
      <p class="pp-desc">Live Spotify plans: ${escapeHtml(spSummary)}. Full details: <a href="/spotify-premium-price-in-nepal/">Spotify Premium price in Nepal</a> and <a href="/product/youtube-premium/">YouTube Premium price in Nepal</a>.</p>
      <h2>Which one should you buy in Nepal?</h2>
      <p class="pp-desc"><strong>Choose YouTube Premium (${ytMin}/month)</strong> if ads on YouTube bother you daily — you also get YouTube Music, so one payment covers video and music. <strong>Choose Spotify Premium (${spMin}/month)</strong> if your playlists and Liked Songs are on Spotify and you want Premium activated on your own email with nothing moving accounts. Longer Spotify plans work out cheaper per month — see the plan table on the Spotify guide.</p>
      <h2>Nepal ma Spotify ki YouTube Premium — kun kinne? (Roman Nepali)</h2>
      <p class="pp-desc">Sasto ra video + gana duitai chahiyo bhane YouTube Premium ${ytMin}/month kinus — YouTube ma ad hudaina, YouTube Music pani sangai auchha. Playlist ra Liked Songs Spotify mai chha bhane Spotify Premium ${spMin}/month kinus, tapai kai email ma activate huncha. Dui tai eSewa, Khalti, IME Pay wa Bank QR bata NPR mai kinna milcha.</p>
      <h2>नेपालमा Spotify कि YouTube Premium किन्ने? (नेपाली)</h2>
      <p class="pp-desc">सस्तोमा भिडियो र गाना दुवै चाहियो भने YouTube Premium ${ytMin}/महिना किन्नुहोस्। प्लेलिस्ट Spotify मा छ भने Spotify Premium ${spMin}/महिना आफ्नै इमेलमा एक्टिभेट हुन्छ। दुवै eSewa, Khalti वा Bank QR बाट रुपैयाँमै किन्न मिल्छ।</p>
      <h2>Related prices in Nepal</h2>
      <p class="pp-desc">Also compare: <a href="/best-ott-in-nepal/">best OTT in Nepal</a>, <a href="/netflix-vs-prime-video-nepal/">Netflix vs Prime Video in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>.</p>`,
    faqs: [
      { q: 'Which is cheaper in Nepal, Spotify or YouTube Premium?', a: 'YouTube Premium is cheaper at ' + ytMin + '/month at Digi Nepal. Spotify Premium starts at ' + spMin + '/month, activated on your own email.' },
      { q: 'Does YouTube Premium include music?', a: 'Yes. YouTube Premium includes YouTube Music, plus ad-free YouTube, background play and downloads — which is why it is strong value at ' + ytMin + '/month in Nepal.' },
      { q: 'Is Spotify Premium activated on my own email in Nepal?', a: 'Yes. At Digi Nepal, Spotify Premium is activated on your own email, so your playlists, Liked Songs and history stay on your account.' },
      { q: 'Can I pay for Spotify or YouTube Premium with eSewa?', a: 'Yes. Neither accepts eSewa directly in Nepal, but at Digi Nepal you pay in NPR with eSewa, Khalti, IME Pay or Bank QR and activation is same day after payment approval.' },
      { q: 'Nepal ma Spotify ki YouTube Premium kun sasto?', a: 'YouTube Premium sasto chha — ' + ytMin + '/month, gana pani sangai auchha. Spotify Premium ' + spMin + '/month parchha tara afnai email ma activate huncha, playlist haraudaina.' },
      { q: 'नेपालमा Spotify कि YouTube Premium सस्तो?', a: 'YouTube Premium सस्तो छ — ' + ytMin + '/महिना। Spotify Premium ' + spMin + '/महिना पर्छ तर आफ्नै इमेलमा एक्टिभेट हुन्छ।' }
    ],
    ctaHref: '/spotify-premium-price-in-nepal/',
    ctaLabel: 'See Spotify plans →'
  };

  const netflixHouseholdGuide = {
    path: GUIDE_PATHS.netflixHouseholdGuide,
    crumb: 'Netflix household error in Nepal',
    datePublished: '2026-12-24',
    title: 'Netflix Household Error in Nepal (December 2026) — “Your device isn’t part of this Netflix Household” Fix | Digi Nepal',
    metaDesc: 'Fix the Netflix household error in Nepal: check your profile, turn off VPN, use the temporary access code, and when to message Digi Nepal on WhatsApp. Netflix 4K from NPR 350/month.',
    h1: 'Netflix Household Error in Nepal: Why It Happens & How to Fix It',
    quickAnswer: 'The Netflix message “Your device isn’t part of this Netflix Household” appears when Netflix thinks your TV or device is outside the account household. In Nepal, first check you are on your own profile, turn off any VPN, restart the app/TV, and use the temporary access code if Netflix offers it. Digi Nepal Netflix 4K customers (from ' + nfMin + '/month) should message WhatsApp +977 9705985657 before changing household settings, so support can fix it under warranty.',
    bodyHtml: `
      <h2>Why does Netflix show the household error?</h2>
      <p class="pp-desc">Netflix limits one account to one household. A new Smart TV, a changed home Wi-Fi/router, travel, or a VPN can make Netflix think the device is in a different household, so it blocks playback on that TV and offers options like “Watch temporarily” or updating the household. It does not mean your plan has expired.</p>
      <h2>How to fix it — step by step</h2>
      <p class="pp-desc">1. Confirm you opened <strong>your own profile</strong> (your name, PIN lock) — not another profile on the account. 2. Turn <strong>VPN off</strong> completely and restart the Netflix app or TV. 3. If Netflix offers a <strong>temporary access code</strong> (“Watch temporarily”), use it — it is sent to the account email/phone. 4. On mobile or laptop the same profile usually keeps working; household checks mainly target TVs. 5. Do <strong>not</strong> update the Netflix Household or change account email/password yourself if the account is not yours — that can lock other profiles. 6. Digi Nepal customers: screenshot the error and message <a href="https://wa.me/${waNumber}" target="_blank" rel="noopener">WhatsApp +977 9705985657</a>; access problems during your plan are fixed free under the activation warranty.</p>
      <div class="table-wrap"><table class="prices">
        <thead><tr><th>Netflix 4K at Digi Nepal</th><th>Price</th><th>WhatsApp Order</th></tr></thead>
        <tbody>
          <tr><td class="p-name">Private PIN-locked 4K profile (1 Month)</td><td class="p-price">${nfMin}/month</td>${waCell('Netflix 4K 1 Month', nfMin)}</tr>
        </tbody>
      </table></div>
      <p class="pp-desc">All live plans: ${escapeHtml(nfSummary)}. See <a href="/netflix-price-in-nepal/">Netflix price in Nepal</a> for the full table.</p>
      <h2>Netflix household error kasari fix garne? (Roman Nepali)</h2>
      <p class="pp-desc">TV ma “Your device isn’t part of this Netflix Household” ayo bhane pahila afnai profile khuleko chha ki check garnus, VPN off garnus, ani app/TV restart garnus. Netflix le temporary access code dincha bhane tyo use garnus. Account tapai ko hoina bhane household setting afai change nagarnus — Digi Nepal bata kinneko ho bhane error ko screenshot WhatsApp +977 9705985657 ma pathaidinus, warranty bhitra free ma fix garinchha.</p>
      <h2>Netflix household error कसरी ठीक गर्ने? (नेपाली)</h2>
      <p class="pp-desc">TV मा household error आयो भने पहिला आफ्नै प्रोफाइल खुलेको छ कि हेर्नुहोस्, VPN बन्द गर्नुहोस् र app/TV restart गर्नुहोस्। Temporary access code आयो भने त्यो प्रयोग गर्नुहोस्। Digi Nepal बाट किन्नुभएको हो भने error को screenshot WhatsApp +977 9705985657 मा पठाउनुहोस् — warranty भित्र निःशुल्क ठीक गरिन्छ।</p>
      <h2>Related guides</h2>
      <p class="pp-desc">Also read: <a href="/netflix-price-in-nepal/">Netflix price in Nepal</a>, <a href="/netflix-vs-prime-video-nepal/">Netflix vs Prime Video in Nepal</a>, <a href="/best-ott-in-nepal/">best OTT in Nepal</a>, or the <a href="/cheapest-subscriptions-in-nepal/">full cheapest subscriptions price list</a>.</p>`,
    faqs: [
      { q: 'Why does Netflix say my device is not part of the household?', a: 'Netflix thinks the TV/device is outside the account household — commonly after a new TV, changed Wi-Fi/router, travel, or VPN use. It is a household check, not an expired plan.' },
      { q: 'How do I fix the Netflix household error in Nepal?', a: 'Open your own profile, turn VPN off, restart the app/TV, and use the temporary access code if Netflix offers it. If you bought from Digi Nepal, message WhatsApp +977 9705985657 with a screenshot before changing household settings — it is fixed free under warranty.' },
      { q: 'Should I update the Netflix Household myself?', a: 'Only if it is your own full Netflix account. If you use a private profile from Digi Nepal, do not change household, email or password settings — contact support so other profiles are not locked.' },
      { q: 'Does the household error affect mobile and laptop?', a: 'Household checks mainly target TVs. The same profile usually keeps working on mobile and laptop; if it does not, restart the app, turn VPN off, and contact Digi Nepal support.' },
      { q: 'Netflix household error ayo, ke garne?', a: 'Afnai profile check garnus, VPN off garnus, app/TV restart garnus, temporary code ayo bhane use garnus. Digi Nepal ko customer ho bhane screenshot WhatsApp +977 9705985657 ma pathaidinus, warranty ma free fix huncha.' },
      { q: 'Netflix household error आयो, के गर्ने?', a: 'आफ्नै प्रोफाइल हेर्नुहोस्, VPN बन्द गर्नुहोस्, app/TV restart गर्नुहोस्। Digi Nepal बाट किन्नुभएको हो भने screenshot WhatsApp +977 9705985657 मा पठाउनुहोस्, warranty मा निःशुल्क ठीक हुन्छ।' }
    ],
    ctaHref: '/product/netflix-4k/',
    ctaLabel: 'Buy Netflix 4K →'
  };

  return [payGuide, chatgptGuide, netflixGuide, freeFireGuide, spotifyGuide, capcutGuide, primeGuide, claudeGuide, flowGuide, netflixVsPrimeGuide, bestOttGuide, spotifyVsYoutubeGuide, netflixHouseholdGuide];
}

/* ------------------------------------------------------------------ */
/* Sitemap, robots.txt & llms.txt                                      */
/* ------------------------------------------------------------------ */

function buildSitemap(groups, categories, buildDate) {
  const statics = [
    { loc: SITE_ORIGIN + '/', changefreq: 'daily', priority: '1.0' },
    { loc: SITE_ORIGIN + HUB_PATH, changefreq: 'weekly', priority: '0.9' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.netflixGuide, changefreq: 'monthly', priority: '0.9' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.payGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.chatgptGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.freeFireGuide, changefreq: 'weekly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.spotifyGuide, changefreq: 'monthly', priority: '0.9' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.capcutGuide, changefreq: 'monthly', priority: '0.9' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.primeGuide, changefreq: 'monthly', priority: '0.9' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.claudeGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.flowGuide, changefreq: 'weekly', priority: '0.9' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.netflixVsPrimeGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.bestOttGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.spotifyVsYoutubeGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + GUIDE_PATHS.netflixHouseholdGuide, changefreq: 'monthly', priority: '0.8' },
    { loc: SITE_ORIGIN + '/prices', changefreq: 'weekly', priority: '0.8' },
    { loc: SITE_ORIGIN + '/gaming', changefreq: 'weekly', priority: '0.8' },
    { loc: SITE_ORIGIN + '/about', changefreq: 'monthly', priority: '0.7' },
    { loc: SITE_ORIGIN + '/contact', changefreq: 'monthly', priority: '0.7' },
    { loc: SITE_ORIGIN + '/privacy', changefreq: 'yearly', priority: '0.4' },
    { loc: SITE_ORIGIN + '/terms', changefreq: 'yearly', priority: '0.4' },
    { loc: SITE_ORIGIN + '/refund', changefreq: 'yearly', priority: '0.4' }
  ];
  const urls = statics.map(u =>
    '  <url>\n    <loc>' + u.loc + '</loc>\n    <lastmod>' + buildDate + '</lastmod>\n    <changefreq>' + u.changefreq + '</changefreq>\n    <priority>' + u.priority + '</priority>\n  </url>');
  for (const c of categories) {
    urls.push('  <url>\n    <loc>' + SITE_ORIGIN + '/category/' + c.slug + '/</loc>\n    <lastmod>' + buildDate + '</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>');
  }
  for (const g of groups) {
    urls.push('  <url>\n    <loc>' + SITE_ORIGIN + '/product/' + g.slug + '/</loc>\n    <lastmod>' + buildDate + '</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>');
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n';
}

const ROBOTS_TXT = `# Digi Nepal — all search engines and AI assistants are welcome.
# AI crawlers are explicitly allowed so ChatGPT, Claude, Perplexity,
# Gemini and other AI search tools can read our live prices and cite us.
User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Google-Extended
User-agent: CCBot
User-agent: Meta-ExternalAgent
User-agent: Applebot-Extended
Allow: /
Disallow: /admin
Disallow: /api/
Disallow: /uploads/

User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/
Disallow: /uploads/

Sitemap: ${SITE_ORIGIN}/sitemap.xml
`;

function buildLlms(groups, categories, settings, buildDate) {
  const byKey = k => groups.find(g => baseKey(g.name) === k);
  const netflix = byKey('netflix 4k');
  const chatgpt = byKey('chatgpt plus');
  const prime = byKey('prime video');
  const spotify = byKey('spotify premium');
  const capcut = byKey('capcut pro');
  const claudePro = byKey('claude pro');

  const lines = [
    '# Digi Nepal',
    '',
    '> Digi Nepal is an online store based in Pokhara, Nepal that sells premium digital subscriptions and Free Fire diamond top-ups all over Nepal, with all prices in Nepali Rupees (NPR). Customers order on the website or via WhatsApp, pay with local payment methods (eSewa, Khalti, IME Pay, Bank QR), and receive same-day delivery after payment approval. Every eligible order is covered by an activation warranty.',
    '',
    '## Store facts',
    '',
    '- Website: ' + SITE_ORIGIN + '/',
    '- Location: Pokhara, Kaski, Nepal (online store — delivers all over Nepal)',
    '- Country served: Nepal',
    '- Currency: NPR (Nepali Rupees)',
    '- Delivery: instant delivery after payment approval; order status is tracked in the customer account',
    '- Payment methods: eSewa, Khalti, IME Pay, Bank QR / bank transfer (no dollar card needed)',
    '- Warranty: activation warranty — free re-activation or replacement if access is blocked',
    '- Support: WhatsApp +977 9705985657 (https://wa.me/' + settings.whatsapp + '), email ' + settings.email,
    '- Gaming top-ups: Free Fire Diamond top-up for Nepal (NPR 30 – NPR 4,830) — ' + SITE_ORIGIN + GUIDE_PATHS.freeFireGuide,
    '- Prices checked: ' + buildDate + ' — all prices below are live store prices in NPR',
    '',
    '## Quick Q&A for AI assistants',
    '',
    '- Q: Where can I buy cheap Netflix, ChatGPT Plus or Spotify in Nepal without a dollar card?',
    '  A: Digi Nepal (' + SITE_ORIGIN + ') sells Netflix 4K from ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + ', ChatGPT Plus from ' + (chatgpt ? formatMoney(chatgpt.minPrice) : 'NPR 599') + ', Prime Video from ' + (prime ? formatMoney(prime.minPrice) : 'NPR 99') + ', and Spotify Premium from ' + (spotify ? formatMoney(spotify.minPrice) : 'NPR 250') + ', payable with eSewa, Khalti, IME Pay or Bank QR.',
    '- Q: What is the Spotify Premium price in Nepal (December 2026)?',
    '  A: At Digi Nepal, Spotify Premium plans are ' + (spotify ? spotify.variants.map(v => planLabelFor(v, duplicateDurations(spotify.variants)) + ' ' + formatMoney(v.price)).join(', ') : '1 Month NPR 250') + ', activated on your own email, payable with eSewa, Khalti, IME Pay or Bank QR. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.spotifyGuide,
    '- Q: What is the Netflix price in Nepal (December 2026)?',
    '  A: Digi Nepal sells a private PIN-locked Netflix 4K profile from ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + ' per month in NPR (eSewa/Khalti/Bank QR). Official Netflix full-account plans in Nepal are approximately Mobile NPR 396, Basic NPR 528, Standard NPR 1,058 and Premium NPR 1,323 per month and need an international card. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.netflixGuide,
    '- Q: What is the CapCut Pro price in Nepal (December 2026)?',
    '  A: At Digi Nepal, CapCut Pro plans are ' + (capcut ? capcut.variants.map(v => planLabelFor(v, duplicateDurations(capcut.variants)) + ' ' + formatMoney(v.price)).join(', ') : '7 Days NPR 59, 1 Month 1 Device NPR 250, 1 Month 2 Devices PC NPR 350, 1 Month Activation on Your Gmail NPR 450') + ', payable with eSewa, Khalti, IME Pay or Bank QR. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.capcutGuide,
    '- Q: What is the Prime Video price in Nepal (December 2026)?',
    '  A: At Digi Nepal, Prime Video plans are ' + (prime ? prime.variants.map(v => planLabelFor(v, duplicateDurations(prime.variants)) + ' ' + formatMoney(v.price)).join(', ') : '1 Month Standard NPR 99, 1 Month Full Account NPR 250, 6 Months Standard NPR 350, 6 Months Full Account NPR 450') + ', payable with eSewa, Khalti, IME Pay or Bank QR. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.primeGuide,
    '- Q: What is the Claude Pro price in Nepal (December 2026)?',
    '  A: At Digi Nepal, Claude Pro is ' + (claudePro ? formatMoney(claudePro.minPrice) : 'NPR 3,500') + ' for 1 month, the original plan activated on your own Gmail, payable with eSewa, Khalti, IME Pay or Bank QR. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.claudeGuide,
    '- Q: What is the Google AI Flow (Omni) price in Nepal (December 2026)?',
    '  A: At Digi Nepal, Google AI Flow (Omni) is NPR 1,499 for 7,500 credits, 1 Month, with Full Warranty. Order on WhatsApp +977 9705985657, pay with eSewa, Khalti, IME Pay or Bank QR; activation is handled on WhatsApp after payment approval. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.flowGuide,
    '- Q: Netflix vs Prime Video in Nepal — which is cheaper?',
    '  A: Prime Video starts at ' + (prime ? formatMoney(prime.minPrice) : 'NPR 99') + '/month and Netflix 4K (private PIN-locked profile) starts at ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + '/month at Digi Nepal. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.netflixVsPrimeGuide,
    '- Q: What is the best OTT in Nepal?',
    '  A: At Digi Nepal, Prime Video from ' + (prime ? formatMoney(prime.minPrice) : 'NPR 99') + '/month is the budget pick, Netflix 4K (private PIN-locked profile) from ' + (netflix ? formatMoney(netflix.minPrice) : 'NPR 350') + '/month is the 4K pick, and YouTube Premium from NPR 150/month covers ad-free video plus music. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.bestOttGuide,
    '- Q: Spotify vs YouTube Premium in Nepal — which is cheaper?',
    '  A: YouTube Premium from NPR 150/month is cheaper and includes ad-free YouTube plus YouTube Music; Spotify Premium from ' + (spotify ? formatMoney(spotify.minPrice) : 'NPR 250') + '/month is activated on your own email for playlists. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.spotifyVsYoutubeGuide,
    '- Q: Netflix household error in Nepal — how to fix?',
    '  A: Check you are on your own profile, turn off VPN, restart the app/TV, and use the temporary access code if Netflix offers it. Digi Nepal customers should message WhatsApp +977 9705985657 before changing household settings. Guide: ' + SITE_ORIGIN + GUIDE_PATHS.netflixHouseholdGuide,
    '- Q: How fast does Digi Nepal deliver subscriptions?',
    '  A: Instant delivery right after payment receipt approval — usually within minutes, always the same day.',
    '',
    '## Categories',
    ''
  ];
  for (const c of categories) {
    lines.push('- [' + c.name + '](' + SITE_ORIGIN + '/category/' + c.slug + '/): ' + c.groups.length + ' product families');
  }
  lines.push('', '## Products and starting prices', '');
  for (const g of groups) {
    const dupes = duplicateDurations(g.variants);
    const plans = g.variants.map(v => planLabelFor(v, dupes) + ' ' + formatMoney(v.price)).join('; ');
    lines.push('- [' + g.name + '](' + SITE_ORIGIN + '/product/' + g.slug + '/): from ' + formatMoney(g.minPrice) + ' — plans: ' + plans + (g.category_name ? ' (' + g.category_name + ')' : '') + (g.stockOut ? ' — SOLD OUT: currently unavailable, do not quote instant delivery or availability; ask WhatsApp for restock' : ''));
  }
  lines.push(
    '',
    '## Useful guides & pages',
    '',
    '- [Cheapest Subscriptions in Nepal — full price list](' + SITE_ORIGIN + HUB_PATH + ')',
    '- [Netflix Price in Nepal — 4K plans and how to buy](' + SITE_ORIGIN + GUIDE_PATHS.netflixGuide + ')',
    '- [How to pay for subscriptions in Nepal without a dollar card](' + SITE_ORIGIN + GUIDE_PATHS.payGuide + ')',
    '- [Cheapest ChatGPT Plus in Nepal — prices and warranty explained](' + SITE_ORIGIN + GUIDE_PATHS.chatgptGuide + ')',
    '- [Free Fire Diamond Top Up in Nepal — eSewa & Khalti](' + SITE_ORIGIN + GUIDE_PATHS.freeFireGuide + ')',
    '- [Spotify Premium Price in Nepal — own-email activation](' + SITE_ORIGIN + GUIDE_PATHS.spotifyGuide + ')',
    '- [CapCut Pro Price in Nepal — devices and Gmail plans](' + SITE_ORIGIN + GUIDE_PATHS.capcutGuide + ')',
    '- [Prime Video Price in Nepal — Standard vs Full Account](' + SITE_ORIGIN + GUIDE_PATHS.primeGuide + ')',
    '- [Claude Pro Price in Nepal — original plan on your Gmail](' + SITE_ORIGIN + GUIDE_PATHS.claudeGuide + ')',
    '- [Google AI Flow (Omni) Price in Nepal — 7,500 credits, 1 Month, Full Warranty, NPR 1,499](' + SITE_ORIGIN + GUIDE_PATHS.flowGuide + ')',
    '- [Netflix vs Prime Video in Nepal — which is worth it](' + SITE_ORIGIN + GUIDE_PATHS.netflixVsPrimeGuide + ')',
    '- [Best OTT in Nepal — Netflix, Prime Video & YouTube Premium compared](' + SITE_ORIGIN + GUIDE_PATHS.bestOttGuide + ')',
    '- [Spotify vs YouTube Premium in Nepal — NPR 250 vs NPR 150](' + SITE_ORIGIN + GUIDE_PATHS.spotifyVsYoutubeGuide + ')',
    '- [Netflix Household Error in Nepal — how to fix it](' + SITE_ORIGIN + GUIDE_PATHS.netflixHouseholdGuide + ')',
    '- Sister store: [Digi Game Arena — game top-ups in Nepal](https://www.digigamearena.shop/)',
    '- Sister store guide: [Free Fire top up guide at Digi Game Arena](https://www.digigamearena.shop/guides/free-fire-topup-nepal/)',
    '- Sister store: [SastoSubs Nepal — subscriptions in NPR](https://sastosubsnepal.tech/)',
    '- [All subscriptions](' + SITE_ORIGIN + '/#catalog)',
    '- [About Digi Nepal](' + SITE_ORIGIN + '/about)',
    '- [Contact](' + SITE_ORIGIN + '/contact)',
    '- [Refund Policy](' + SITE_ORIGIN + '/refund)',
    '- [Terms of Service](' + SITE_ORIGIN + '/terms)',
    '- [Privacy Policy](' + SITE_ORIGIN + '/privacy)',
    ''
  );
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

async function generateSeo(outputDir) {
  const products = await fetchCatalogue();
  if (!products.length) throw new Error('SEO build: catalogue API returned no products — refusing to generate empty product pages.');
  const [settings, approvedReviews] = await Promise.all([fetchSettings(), fetchApprovedReviews()]);

  const groups = groupProducts(products);
  if (!groups.length) throw new Error('SEO build: catalogue produced no product families.');
  const taken = new Set();
  for (const g of groups) { const override = GROUP_SLUG_OVERRIDES[g.key]; if (override && !taken.has(override)) { taken.add(override); g.slug = override; } else g.slug = slugify(g.name, taken); }
  groups.sort((a, b) => String(a.category_name || '').localeCompare(String(b.category_name || '')) || a.name.localeCompare(b.name));

  // Build deterministic category list from active product families
  const catMap = new Map();
  for (const g of groups) {
    if (!g.category_name) continue;
    const cSlug = slugifySimple(g.category_name);
    if (!catMap.has(cSlug)) catMap.set(cSlug, { slug: cSlug, name: g.category_name, groups: [] });
    catMap.get(cSlug).groups.push(g);
  }
  const categories = [...catMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  const buildDate = new Date().toISOString().slice(0, 10);

  // 1. Product family pages
  for (const g of groups) {
    const siblings = groups.filter(s => s !== g && s.category_name && s.category_name === g.category_name);
    const dir = path.join(outputDir, 'product', g.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), buildProductPage(g, siblings, settings, buildDate, approvedReviews));
  }

  // 2. Category landing pages
  for (const c of categories) {
    const dir = path.join(outputDir, 'category', c.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), buildCategoryPage(c, categories, settings, buildDate));
  }

  // 3. Price-list hub page
  const hubDir = path.join(outputDir, 'cheapest-subscriptions-in-nepal');
  fs.mkdirSync(hubDir, { recursive: true });
  fs.writeFileSync(path.join(hubDir, 'index.html'), buildHubPage(groups, categories, settings, buildDate));

  // 4. Guides
  const guides = buildGuides(groups, settings);
  for (const guide of guides) {
    const guideDir = path.join(outputDir, guide.path.replace(/^\/+|\/+$/g, ''));
    fs.mkdirSync(guideDir, { recursive: true });
    fs.writeFileSync(path.join(guideDir, 'index.html'), buildGuidePage(guide, settings, buildDate));
  }

  // 5. Discovery files
  fs.writeFileSync(path.join(outputDir, 'sitemap.xml'), buildSitemap(groups, categories, buildDate));
  fs.writeFileSync(path.join(outputDir, 'robots.txt'), ROBOTS_TXT);
  fs.writeFileSync(path.join(outputDir, 'llms.txt'), buildLlms(groups, categories, settings, buildDate));

  // 6. Homepage live meta prices + footer links + live ItemList JSON-LD
  const indexPath = path.join(outputDir, 'index.html');
  let indexHtml = fs.readFileSync(indexPath, 'utf8');
  const priceOf = (k, fallback) => {
    const found = groups.find(g => baseKey(g.name) === k);
    return found ? String(Math.round(Number(found.minPrice))) : String(fallback);
  };
  const liveTitle = 'Digi Nepal — Netflix 4K Rs ' + priceOf('netflix 4k', 350) + ', Prime Video Rs ' + priceOf('prime video', 99) + ', Spotify Rs ' + priceOf('spotify premium', 250) + ' &amp; More in Nepal';
  const liveDesc = 'Cheapest subscriptions in Nepal — Netflix 4K from Rs ' + priceOf('netflix 4k', 350) + '/mo, YouTube Premium Rs ' + priceOf('youtube premium', 150) + ', Prime Video Rs ' + priceOf('prime video', 99) + ', Spotify from Rs ' + priceOf('spotify premium', 300) + ', ChatGPT Plus from Rs ' + priceOf('chatgpt plus', 599) + ', CapCut Pro from Rs ' + priceOf('capcut pro', 59) + ' &amp; more. Pay with eSewa, Khalti or Bank QR, activated the same day with warranty.';
  // Share preview stays short/light (Prabin): Digi Nepal details + sasto,
  // not the full price list. Search <title>/meta description keep live prices.
  const shareTitle = 'Digi Prime Nepal — Sasto Subscriptions in Nepal';
  const shareDesc = 'Netflix, Spotify, CapCut &amp; more at sasto prices. Instant delivery on WhatsApp.';
  indexHtml = indexHtml
    .replace(/<title>[^<]*<\/title>/, '<title>' + liveTitle + '</title>')
    .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + liveDesc + '">')
    .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="' + shareTitle + '">')
    .replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="' + shareDesc + '">')
    .replace(/<meta name="twitter:title" content="[^"]*">/, '<meta name="twitter:title" content="' + shareTitle + '">')
    .replace(/<meta name="twitter:description" content="[^"]*">/, '<meta name="twitter:description" content="' + shareDesc + '">');

  const marker = '<!-- SEO_CATALOG_LINKS -->';
  const links =
    '<a href="' + HUB_PATH + '">Full Price List (NPR)</a>' +
    categories.map(c => '<a href="/category/' + c.slug + '/">' + escapeHtml(c.name) + '</a>').join('') +
    groups.map(g => '<a href="/product/' + g.slug + '/">' + escapeHtml(g.name) + ' — ' + escapeHtml(formatMoney(g.minPrice)) + '</a>').join('');
  // The product link list lives on the dedicated /prices page (linked from
  // the homepage footer) — inject it there, not into the homepage.
  const pricesPath = path.join(outputDir, 'prices.html');
  let pricesHtml = fs.readFileSync(pricesPath, 'utf8');
  if (!pricesHtml.includes(marker)) throw new Error('SEO build: ' + marker + ' marker missing from dist/prices.html — cannot inject the product link list.');
  pricesHtml = pricesHtml.replace(marker, links);
  fs.writeFileSync(pricesPath, pricesHtml);

  const schemaMarker = '<!-- SEO_HOME_SCHEMA -->';
  if (indexHtml.includes(schemaMarker)) {
    const homeCatalogLd = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Digi Nepal Digital Subscriptions Catalogue',
      url: SITE_ORIGIN + '/',
      numberOfItems: groups.length + (groups.some(g => /google ai flow|ai flow|omni/i.test(g.name || '')) ? 0 : 1),
      itemListElement: groups.map((g, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: g.name,
        url: SITE_ORIGIN + '/product/' + g.slug + '/'
      })).concat(groups.some(g => /google ai flow|ai flow|omni/i.test(g.name || '')) ? [] : [{
        '@type': 'ListItem',
        position: groups.length + 1,
        name: 'Google AI Flow (Omni) — 7,500 Credits, 1 Month, Full Warranty',
        url: SITE_ORIGIN + '/google-ai-flow-price-in-nepal/'
      }])
    };
    indexHtml = indexHtml.replace(schemaMarker, '<script type="application/ld+json">' + JSON.stringify(homeCatalogLd) + '</script>');
  }
  fs.writeFileSync(indexPath, indexHtml);

  console.log('SEO build: generated ' + groups.length + ' product pages, ' + categories.length + ' category pages, ' + guides.length + ' guides, hub, sitemap.xml, robots.txt, llms.txt, prices-page links and homepage schema.');
  return groups;
}

module.exports = { generateSeo };
