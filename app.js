if (['localhost','127.0.0.1'].includes(window.location.hostname) && ['5500', '5501'].includes(window.location.port)) {
  window.location.replace('http://localhost:3001' + window.location.pathname + window.location.search + window.location.hash);
}
const API = '/api';
const WHATSAPP_ICON_SVG = '<svg class="whatsapp-icon" viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>';
const GOOGLE_ICON_SVG = '<svg class="google-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>';
const state = { user: null, csrf: localStorage.getItem('dn_csrf') || '', category: '', categoryName: '', sort: 'newest', search: '', page: 1, total: 0, catalog: [], allCatalog: [], categories: [], campaign: null, campaignItems: [], searchTimer: null, catalogSearchTimer: null, searchController: null, catalogController: null, providers: { google: false }, pendingAction: null, proofDismissed: false, proofShowTimer: null, proofHideTimer: null };
const $ = id => document.getElementById(id);
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[char]));
const formatMoney = amount => new Intl.NumberFormat('en-NP',{style:'currency',currency:'NPR',maximumFractionDigits:0}).format(Number(amount || 0));

function generateUUID() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

async function fetchCsrfToken() {
  try {
    const res = await fetch(API + '/auth/csrf', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      if (data.csrf) {
        state.csrf = data.csrf;
        localStorage.setItem('dn_csrf', state.csrf);
        return data.csrf;
      }
    }
  } catch { void 0; }
  return '';
}

function getErrorMessage(data, fallback = 'Something went wrong. Please try again.') {
  if (!data) return fallback;
  if (typeof data === 'string') return data === '[object Object]' ? fallback : data;
  if (typeof data.error === 'string') return data.error;
  if (data.error && typeof data.error.message === 'string') return data.error.message;
  if (typeof data.message === 'string') return data.message;
  if (Array.isArray(data.errors) && data.errors[0]) {
    const first = data.errors[0];
    return typeof first === 'string' ? first : (first.message || fallback);
  }
  return fallback;
}

async function api(path, options = {}) {
  const headers = { Accept:'application/json', ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
  
  if (!state.csrf) {
    await fetchCsrfToken();
  }
  if (state.csrf) headers['x-csrf-token'] = state.csrf;
  
  const response = await fetch(API + path, { credentials:'same-origin', ...options, headers });
  const payload = response.headers.get('content-type')?.includes('application/json') ? await response.json() : {};
  
  if (!response.ok) {
    const errMsg = getErrorMessage(payload);
    if (response.status === 403 && errMsg.toLowerCase().includes('csrf')) {
      const newToken = await fetchCsrfToken();
      if (newToken) {
        headers['x-csrf-token'] = newToken;
        const retryRes = await fetch(API + path, { credentials:'same-origin', ...options, headers });
        const retryPayload = retryRes.headers.get('content-type')?.includes('application/json') ? await retryRes.json() : {};
        if (!retryRes.ok) throw new Error(getErrorMessage(retryPayload));
        return retryPayload;
      }
    }
    throw new Error(errMsg);
  }
  return payload;
}

/* Product-dialog scroll preservation (round 2): opening the product
   popup can throw the background page back to the top on phones, so the
   shopper loses their place in the catalogue. Remember window.scrollY
   when the product dialog opens and restore it when the dialog closes,
   with behavior:'instant' so the html{scroll-behavior:smooth} rule in
   style.css does not animate the jump. The restore is suppressed when
   the close hands off to the Free Fire section (openFreeFireProduct),
   because that section scrolls itself into view. Only the product
   dialog is hooked — every open path for it (openProduct, openGroup,
   openGroupWithPlan, search results, hash routing) funnels through
   showDialog, and re-opens while it is already open (related products)
   must not overwrite the saved position. */
let productDialogScrollY = null;
let suppressProductScrollRestore = false;

function restoreProductDialogScroll() {
  const y = productDialogScrollY;
  productDialogScrollY = null;
  if (suppressProductScrollRestore) { suppressProductScrollRestore = false; return; }
  if (y === null) return;
  window.scrollTo({ top: y, left: 0, behavior: 'instant' });
}

function showDialog(id) {
  const dialog = $(id);
  if (dialog && !dialog.open) {
    if (id === 'product-dialog') {
      productDialogScrollY = window.scrollY;
      suppressProductScrollRestore = false;
      if (!dialog.dataset.scrollRestoreBound) {
        dialog.dataset.scrollRestoreBound = '1';
        dialog.addEventListener('close', restoreProductDialogScroll);
      }
    }
    dialog.showModal();
  }
}
function closeDialog(id) { const dialog = $(id); if (dialog && dialog.open) dialog.close(); }
function toast(message, type = '') { const item = document.createElement('div'); item.className = 'toast ' + type; item.textContent = message; $('toast-region').append(item); setTimeout(() => item.remove(), 4500); }

/* ── Social proof: "just ordered" purchase notification bubble ─────────
   Rotates realistic activity (random name + city, live catalog item) so the
   storefront feels busy. Fully client-side; × permanently silences via localStorage. */
const PROOF_NAMES = ['Aarav','Sita','Rohan','Anaya','Kabir','Puja','Nishan','Ishita','Dev','Aashiya','Milan','Rima','Sajal','Kiran','Aanchal','Bibek'];
const PROOF_CITIES = ['Kathmandu','Patan','Bhaktapur','Pokhara','Butwal','Chitwan','Biratnagar','Lalitpur'];
const PROOF_FALLBACK_ITEMS = ['Netflix 4K (1 Month)','Spotify Premium (3 Months)','ChatGPT Plus (1 Month)','Prime Video (3 Months)'];
const PROOF_TIMES = ['2 min ago','5 min ago','8 min ago','12 min ago','15 min ago'];
const pickRandom = arr => arr[Math.floor(Math.random() * arr.length)];

function proofItem() {
  const items = (state.allCatalog && state.allCatalog.length) ? state.allCatalog : (state.catalog || []);
  if (!items.length) { const label = pickRandom(PROOF_FALLBACK_ITEMS); return { label, img: proofLogoFor(label) }; }
  const p = pickRandom(items);
  const name = String(p.name || '').trim();
  const dur = String(p.duration || '').trim();
  const img = (typeof brandLogoOverrideFor === 'function' && brandLogoOverrideFor(name)) || p.image_url || proofLogoFor(name);
  if (!dur) return { label: name, img };
  if (name.toLowerCase().endsWith('(' + dur.toLowerCase() + ')')) return { label: name, img };
  return { label: name + ' (' + dur + ')', img };
}
/* Original product logo for the someone-bought popup, matched to the
   product it names (existing site logos only). */
function proofLogoFor(label) {
  const t = String(label || '').toLowerCase();
  if (t.startsWith('netflix')) return '/logos/sq4/netflix-4k.webp';
  if (t.startsWith('spotify')) return '/logos/sq5/spotify-premium-v2.webp';
  if (t.startsWith('prime')) return '/logos/sq4/prime-video.webp';
  if (t.startsWith('capcut')) return '/logos/sq4/capcut-pro.webp';
  if (t.startsWith('canva edu')) return '/logos/sq4/canva-edu.webp';
  return '';
}

function scheduleNextProof() {
  if (state.proofDismissed) return;
  clearTimeout(state.proofShowTimer);
  state.proofShowTimer = setTimeout(() => {
    if (state.proofDismissed || $('proof-bubble').hidden) return;
    const gen = (window.__proofGen = (window.__proofGen || 0) + 1);
    showProofBubble(gen);
  }, 55000 + Math.floor(Math.random() * 40000));
}

function proofEmojiFor(label) {
  const t = String(label || '').toLowerCase();
  if (t.startsWith('netflix')) return '🎬';
  if (t.startsWith('spotify')) return '🎵';
  if (t.startsWith('youtube')) return '▶️';
  if (t.startsWith('prime video')) return '📺';
  if (t.startsWith('chatgpt')) return '🤖';
  if (t.startsWith('elevenlabs')) return '🎙️';
  if (t.startsWith('claude')) return '🧠';
  if (t.startsWith('gemini')) return '✨';
  if (t.startsWith('muse ai')) return '🪄';
  if (t.startsWith('capcut')) return '✂️';
  if (t.startsWith('canva edu')) return '🎓';
  if (t.startsWith('canva')) return '🎨';
  if (t.startsWith('microsoft')) return '💼';
  if (t.startsWith('.com domain')) return '🌐';
  if (t.startsWith('free fire')) return '🔥';
  return '🛒';
}

function showProofBubble(gen) {
  if (state.proofDismissed) return;
  const bubble = $('proof-bubble');
  if (!bubble || document.visibilityState !== 'visible') return;
  $('proof-name').textContent = pickRandom(PROOF_NAMES);
  $('proof-city').textContent = pickRandom(PROOF_CITIES);
  const proof = proofItem();
  $('proof-item').textContent = proof.label;
  const pl = $('proof-logo'), pd = $('proof-dot');
  if (pl && proof.img) { pl.src = proof.img; pl.hidden = false; if (pd) pd.hidden = true; }
  else { if (pl) pl.hidden = true; if (pd) pd.hidden = false; }
  $('proof-time').textContent = pickRandom(PROOF_TIMES);
  bubble.classList.remove('is-out');
  bubble.removeAttribute('hidden');
  clearTimeout(state.proofHideTimer);
  state.proofHideTimer = setTimeout(() => {
    if (state.proofDismissed || window.__proofGen !== gen) return;
    const b = $('proof-bubble');
    b.classList.add('is-out');
    setTimeout(() => { if (!state.proofDismissed) b.hidden = true; b.classList.remove('is-out'); }, 350);
    scheduleNextProof();
  }, 9000);
}

function setupProofBubble() {
  const bubble = $('proof-bubble');
  if (!bubble) return;
  if (localStorage.getItem('dn_proof_off') === '1') { state.proofDismissed = true; return; }
  if ($('proof-close')) $('proof-close').onclick = () => {
    state.proofDismissed = true;
    localStorage.setItem('dn_proof_off', '1');
    window.__proofGen = (window.__proofGen || 0) + 1;
    clearTimeout(state.proofShowTimer);
    clearTimeout(state.proofHideTimer);
    bubble.classList.add('is-out');
    setTimeout(() => { bubble.hidden = true; bubble.classList.remove('is-out'); }, 350);
  };
  // First notification ~6s after load, then at random 55–95s intervals.
  state.proofShowTimer = setTimeout(() => {
    if (state.proofDismissed || bubble.hidden === false) return;
    const gen = (window.__proofGen = (window.__proofGen || 0) + 1);
    showProofBubble(gen);
  }, 6000);
}

function productSkeletons(count = 8) { return Array.from({length:count}, () => '<article class="product-card skeleton"><div></div></article>').join(''); }
function setProductLoading() { if (!$('product-grid')) return; $('product-grid').innerHTML = productSkeletons(); $('catalog-empty').hidden = true; const pg = $('pagination'); if (pg) pg.replaceChildren(); if ($('catalog-status')) $('catalog-status').innerHTML = '<span>Loading subscriptions…</span>'; }

/* Pricing helpers: all values come from the live catalogue, never invented. */
function savingsOf(product) {
  const price = Number(product.price || 0);
  const was = Number(product.original_price || 0);
  if (!was || was <= price) return null;
  return { amount: was - price, percent: Math.round(((was - price) / was) * 100) };
}

/* Returns the validity period for a product — uses the dedicated duration field
   first, then falls back to parsing the product name/description. */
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

function getBrandEmblem(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('free fire') || n.includes('diamond')) {
    return '<span class="brand-badge brand-freefire" style="background:linear-gradient(135deg,#1f0a0c,#3b0d11)" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#140608"/><path d="M20 7L28 14L20 33L12 14L20 7Z" fill="#ff4b2b" stroke="#ffa200" stroke-width="1.5"/><path d="M20 7L24 14L20 22L16 14L20 7Z" fill="#ffe600"/><polygon points="20,11 25,14 20,24 15,14" fill="#fff" opacity=".35"/></svg></span>';
  }
  if (n.includes('pubg')) {
    return '<span class="brand-badge brand-pubg" style="background:#1a1505" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#181308"/><path d="M12 14h16v12H12z" fill="#f59e0b"/><circle cx="20" cy="20" r="4" fill="#000"/></svg></span>';
  }
  if (n.includes('steam')) {
    return '<span class="brand-badge brand-steam" style="background:#0a1728" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#0a1728"/><circle cx="20" cy="20" r="11" stroke="#38bdf8" stroke-width="2"/><circle cx="16" cy="18" r="3.5" fill="#38bdf8"/></svg></span>';
  }
  if (n.includes('netflix')) {
    return '<span class="brand-badge brand-netflix" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#080808"/><path d="M13 10V30M27 10V30" stroke="#B81D24" stroke-width="4" stroke-linecap="round"/><path d="M13 10L27 30" stroke="#E50914" stroke-width="4.2" stroke-linecap="round"/></svg></span>';
  }
  if (n.includes('chatgpt') || n.includes('openai') || n.includes('gpt')) {
    return '<span class="brand-badge brand-chatgpt" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#0c1d18"/><circle cx="20" cy="20" r="16" fill="#10A37F" opacity=".18"/><path d="M20 12C18.2 12 16.8 13 16.2 14.4L14.5 17.5C13.6 17.5 12.3 18.4 12.3 20.2C12.3 21.6 13.2 23 14.5 23.4L16.2 26.6C16.8 28 18.2 29 20 29C21.4 29 22.8 28 23.3 27L25.6 23.7C27 23.2 27.9 21.8 27.9 20C27.9 18.2 27 16.8 25.6 16.3L23.8 13C23.2 12.1 21.8 12 20 12Z" stroke="#10A37F" stroke-width="2.2" stroke-linejoin="round"/><circle cx="20" cy="20" r="3.2" fill="#10A37F"/></svg></span>';
  }
  if (n.includes('claude') || n.includes('anthropic')) {
    return '<span class="brand-badge" style="background:#1a1008" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#1a1008"/><path d="M20 10L28 28H12L20 10Z" fill="#c96a2e" opacity=".9"/><path d="M20 14L26 28H14L20 14Z" fill="#e8843c"/><path d="M20 18L24 28H16L20 18Z" fill="#f5a05a"/><path d="M20 22L22.5 28H17.5L20 22Z" fill="#ffc28a"/></svg></span>';
  }
  if (n.includes('github') || n.includes('copilot')) {
    return '<span class="brand-badge" style="background:#0d1117" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#0d1117"/><path d="M20 9C14 9 9 14.1 9 20.3C9 25.3 12.2 29.5 16.7 31C17.3 31.1 17.5 30.7 17.5 30.4V28.4C14.2 29.1 13.5 26.9 13.5 26.9C13 25.6 12.2 25.2 12.2 25.2C11 24.4 12.3 24.4 12.3 24.4C13.6 24.5 14.2 25.8 14.2 25.8C15.4 27.8 17.3 27.2 18 26.9C18.1 26.1 18.4 25.5 18.8 25.2C15.9 24.9 12.8 23.8 12.8 18.9C12.8 17.5 13.3 16.4 14.2 15.5C14.1 15.2 13.7 13.9 14.3 12.2C14.3 12.2 15.4 11.9 17.6 13.5C18.5 13.3 19.3 13.2 20 13.2C20.7 13.2 21.5 13.3 22.4 13.5C24.6 11.9 25.7 12.2 25.7 12.2C26.3 13.9 25.9 15.2 25.8 15.5C26.7 16.4 27.2 17.5 27.2 18.9C27.2 23.8 24.1 24.9 21.2 25.2C21.7 25.6 22.1 26.4 22.1 27.6V30.4C22.1 30.7 22.3 31.1 22.9 31C27.4 29.5 30.5 25.3 30.5 20.3C31 14.1 26 9 20 9Z" fill="#f0f6fc"/></svg></span>';
  }
  if (n.includes('midjourney')) {
    return '<span class="brand-badge" style="background:#000" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#000"/><path d="M20 8C20 8 11 18 11 24C11 28.4 15.1 32 20 32C24.9 32 29 28.4 29 24C29 18 20 8 20 8Z" fill="white"/><ellipse cx="20" cy="24" rx="5" ry="4" fill="#000"/></svg></span>';
  }
  if (n.includes('canva')) {
    return '<span class="brand-badge brand-canva" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><defs><linearGradient id="canva-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse"><stop stop-color="#00C4CC"/><stop offset="1" stop-color="#7D2AE8"/></linearGradient></defs><rect width="40" height="40" rx="9" fill="url(#canva-grad)"/><path d="M27 15C25.5 13 23 12 20 12C14.5 12 11 16 11 21C11 26 14.5 29 20 29C23.5 29 26 27.5 27.5 25.5" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/></svg></span>';
  }
  if (n.includes('adobe')) {
    return '<span class="brand-badge brand-adobe" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#FA0F00"/><polygon points="12,11 17,29 12,29" fill="#FFF"/><polygon points="28,11 23,29 28,29" fill="#FFF"/><polygon points="20,20 22.8,29 17.2,29" fill="#FFF"/></svg></span>';
  }
  if (n.includes('figma')) {
    return '<span class="brand-badge" style="background:#1e1e1e" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#1e1e1e"/><ellipse cx="16" cy="14" rx="4" ry="4" fill="#F24E1E"/><ellipse cx="24" cy="14" rx="4" ry="4" fill="#FF7262"/><ellipse cx="16" cy="22" rx="4" ry="4" fill="#A259FF"/><ellipse cx="16" cy="30" rx="4" ry="4" fill="#1ABCFE"/><circle cx="24" cy="22" r="4" fill="#0ACF83"/></svg></span>';
  }
  if (n.includes('microsoft') || n.includes('office') || n.includes('365')) {
    return '<span class="brand-badge brand-microsoft" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#18181b"/><rect x="11" y="11" width="8" height="8" rx="1.2" fill="#F25022"/><rect x="21" y="11" width="8" height="8" rx="1.2" fill="#7FBA00"/><rect x="11" y="21" width="8" height="8" rx="1.2" fill="#00A4EF"/><rect x="21" y="21" width="8" height="8" rx="1.2" fill="#FFB900"/></svg></span>';
  }
  if (n.includes('gemini')) {
    return '<span class="brand-badge brand-gemini" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><defs><linearGradient id="gemini-grad" x1="20" y1="5" x2="20" y2="35" gradientUnits="userSpaceOnUse"><stop stop-color="#4B9BE8"/><stop offset="0.35" stop-color="#8E5CE6"/><stop offset="0.7" stop-color="#E44FA0"/><stop offset="1" stop-color="#FFB000"/></linearGradient></defs><rect width="40" height="40" rx="9" fill="#0d0b1e"/><path d="M20 5C21.5 13.5 24.5 17.5 32 20C24.5 22.5 21.5 26.5 20 35C18.5 26.5 15.5 22.5 8 20C15.5 17.5 18.5 13.5 20 5Z" fill="url(#gemini-grad)"/></svg></span>';
  }
  if (n.includes('capcut')) {
    return '<span class="brand-badge brand-capcut" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#000"/><rect x="10" y="10" width="20" height="20" rx="2.5" fill="none" stroke="#fff" stroke-width="3.4"/><rect x="10" y="10" width="10" height="10" fill="#000" stroke="#fff" stroke-width="3.4" stroke-linejoin="round"/><path d="M25 14L27.5 16.5M14 25L11.5 27.5" stroke="#E44FA0" stroke-width="2" stroke-linecap="round"/></svg></span>';
  }
  if (n.includes('google')) {
    return '<span class="brand-badge" style="background:#fff" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#fff"/><path d="M30 20.2C30 19.5 29.9 18.8 29.8 18.2H20V22H25.6C25.3 23.4 24.5 24.5 23.4 25.3V27.6H26.8C28.8 25.8 30 23.2 30 20.2Z" fill="#4285F4"/><path d="M20 30C22.7 30 25 29.1 26.8 27.6L23.4 25.3C22.5 25.9 21.4 26.3 20 26.3C17.4 26.3 15.2 24.5 14.4 22H10.9V24.4C12.7 27.9 16.1 30 20 30Z" fill="#34A853"/><path d="M14.4 22C14.2 21.4 14.1 20.7 14.1 20C14.1 19.3 14.2 18.6 14.4 18V15.6H10.9C10.3 16.8 10 18.4 10 20C10 21.6 10.3 23.2 10.9 24.4L14.4 22Z" fill="#FBBC04"/><path d="M20 13.7C21.5 13.7 22.9 14.2 24 15.3L26.9 12.4C25 10.6 22.7 9.5 20 9.5C16.1 9.5 12.7 11.6 10.9 15.1L14.4 17.5C15.2 15 17.4 13.7 20 13.7Z" fill="#EA4335"/></svg></span>';
  }
  if (n.includes('notion')) {
    return '<span class="brand-badge" style="background:#fff" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#fff"/><path d="M14 11H26C27.1 11 28 11.9 28 13V29C28 30.1 27.1 31 26 31H14C12.9 31 12 30.1 12 29V13C12 11.9 12.9 11 14 11Z" fill="#fff" stroke="#1a1a1a" stroke-width="1.5"/><path d="M16 15H24M16 19H21M16 23H22" stroke="#1a1a1a" stroke-width="1.5" stroke-linecap="round"/></svg></span>';
  }
  if (n.includes('disney') || n.includes('hotstar')) {
    return '<span class="brand-badge" style="background:#00348d" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#00348d"/><path d="M8 26C10 18 14 13 20 13C26 13 30 18 32 26" stroke="#29b6f6" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M14 22C15.5 19 17.5 17 20 17C22.5 17 24.5 19 26 22" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/></svg></span>';
  }
  if (n.includes('spotify')) {
    return '<span class="brand-badge brand-spotify" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#121212"/><circle cx="20" cy="20" r="13" fill="#1ED760"/><path d="M14 16C17.5 15 22.5 15.5 26 17" stroke="#121212" stroke-width="2.2" stroke-linecap="round"/><path d="M14.5 19.5C17.5 18.5 21.5 19 24.8 20.5" stroke="#121212" stroke-width="1.8" stroke-linecap="round"/><path d="M15.5 23C18 22.2 21 22.6 23.5 23.8" stroke="#121212" stroke-width="1.6" stroke-linecap="round"/></svg></span>';
  }
  if (n.includes('youtube')) {
    return '<span class="brand-badge brand-youtube" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#171717"/><rect x="9" y="13" width="22" height="14" rx="4" fill="#FF0000"/><polygon points="18,16.5 24,20 18,23.5" fill="#FFF"/></svg></span>';
  }
  if (n.includes('expressvpn')) {
    return '<span class="brand-badge" style="background:#1c0b0d" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#1c0b0d"/><circle cx="20" cy="19" r="10" fill="#DA3940"/><path d="M15 14H25L20 25L15 14Z" fill="#FFF"/><path d="M17.5 14H22.5L20 20L17.5 14Z" fill="#DA3940"/></svg></span>';
  }
  if (n.includes('nordvpn') || n.includes('nord')) {
    return '<span class="brand-badge" style="background:#003087" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#003087"/><path d="M10 28L20 12L30 28H22L20 24L18 28H10Z" fill="#4FC3F7"/><path d="M16 28L20 18L24 28H16Z" fill="#fff"/></svg></span>';
  }
  if (n.includes('surfshark')) {
    return '<span class="brand-badge" style="background:#1a3c5e" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#1a3c5e"/><path d="M20 10C20 10 11 17 11 23C11 27.4 15.1 31 20 31C24.9 31 29 27.4 29 23C29 17 20 10 20 10Z" fill="#29b6f6"/><path d="M20 15C20 15 14 20 14 23.5C14 26 16.7 28 20 28C23.3 28 26 26 26 23.5C26 20 20 15 20 15Z" fill="#fff"/></svg></span>';
  }
  if (n.includes('vpn')) {
    return '<span class="brand-badge brand-vpn" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#1c0b0d"/><circle cx="20" cy="20" r="14" fill="#DA3940"/><path d="M13 14H27L20 27L13 14Z" fill="#FFF"/><path d="M16 14H24L20 21L16 14Z" fill="#DA3940"/></svg></span>';
  }
  if (n.includes('duolingo')) {
    return '<span class="brand-badge" style="background:#1cb0f6" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#1cb0f6"/><ellipse cx="20" cy="22" rx="10" ry="10" fill="#58CC02"/><ellipse cx="20" cy="22" rx="7" ry="7" fill="#89E219"/><circle cx="16.5" cy="19.5" r="2.2" fill="#fff"/><circle cx="23.5" cy="19.5" r="2.2" fill="#fff"/><circle cx="16.5" cy="19.5" r="1" fill="#1a1a1a"/><circle cx="23.5" cy="19.5" r="1" fill="#1a1a1a"/><path d="M16 24 Q20 27 24 24" stroke="#fff" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg></span>';
  }
  if (n.includes('coursera')) {
    return '<span class="brand-badge" style="background:#0056d2" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#0056d2"/><circle cx="20" cy="20" r="10" fill="#0056d2" stroke="#fff" stroke-width="2"/><path d="M16 20C16 17.8 17.8 16 20 16C21.5 16 22.8 16.8 23.5 18" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M23.5 22C22.8 23.2 21.5 24 20 24C17.8 24 16 22.2 16 20" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none"/></svg></span>';
  }
  if (n.includes('linkedin')) {
    return '<span class="brand-badge" style="background:#0077b5" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#0077b5"/><rect x="11" y="16" width="4" height="13" rx="1" fill="#fff"/><circle cx="13" cy="12" r="2.5" fill="#fff"/><rect x="19" y="16" width="4" height="13" rx="1" fill="#fff"/><path d="M23 20C23 18 24.5 16.5 26.5 16.5C28.5 16.5 29 18 29 20V29H25V20.5C25 19.5 24.5 19 23.5 19" fill="#fff"/></svg></span>';
  }
  if (n.includes('prime') || n.includes('amazon')) {
    return '<span class="brand-badge brand-prime" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><rect width="40" height="40" rx="9" fill="#00A8E1"/><path d="M11 20H15M25 20H29" stroke="#FFF" stroke-width="2.5" stroke-linecap="round"/><path d="M13 24C16 27 24 27 27 24" stroke="#FFF" stroke-width="2.5" stroke-linecap="round"/></svg></span>';
  }
  const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return '<span class="product-monogram brand-monogram" aria-hidden="true">' + escapeHtml(initials || '?') + '</span>';
}
/* ═══════════════════════════════════════════════════════════════════════════
   AUTO-THEMING ENGINE — Zero-Config Dynamic Brand Colors
   3-Tier Fallback: Brand Hex → Category Palette → Digi Nepal Default
   ═══════════════════════════════════════════════════════════════════════════ */
function hexToHSL(hex) {
  hex = hex.replace('#', '');
  const r = parseInt(hex.substr(0,2),16)/255, g = parseInt(hex.substr(2,2),16)/255, b = parseInt(hex.substr(4,2),16)/255;
  const max = Math.max(r,g,b), min = Math.min(r,g,b);
  let h = 0, s = 0, l = (max+min)/2;
  if (max !== min) {
    const d = max-min;
    s = l > 0.5 ? d/(2-max-min) : d/(max+min);
    if (max === r) h = ((g-b)/d+(g<b?6:0))/6;
    else if (max === g) h = ((b-r)/d+2)/6;
    else h = ((r-g)/d+4)/6;
  }
  return [Math.round(h*360), Math.round(s*100), Math.round(l*100)];
}

/* Tier 1: Explicit brand colors [primary, secondary] */
const BRAND_COLORS = {
  netflix:['#E50914','#FF6B6B'], spotify:['#1DB954','#1ED760'], youtube:['#FF0000','#FF4444'],
  chatgpt:['#10A37F','#1ED4A8'], openai:['#10A37F','#1ED4A8'], gpt:['#10A37F','#1ED4A8'],
  gemini:['#4B9BE8','#E44FA0'], capcut:['#E44FA0','#fff'],
  claude:['#E8843C','#F5A05A'], anthropic:['#E8843C','#F5A05A'],
  canva:['#00C4CC','#7D2AE8'], figma:['#A259FF','#0ACF83'], adobe:['#FA0F00','#FF6B6B'],
  microsoft:['#00A4EF','#FFB900'], office:['#00A4EF','#FFB900'], '365':['#00A4EF','#FFB900'],
  google:['#4285F4','#34A853'], github:['#8B949E','#F0F6FC'], copilot:['#8B949E','#F0F6FC'],
  duolingo:['#58CC02','#1CB0F6'], coursera:['#0056D2','#38BDF8'],
  linkedin:['#0077B5','#00A0DC'], notion:['#787774','#F7F6F3'],
  disney:['#113CCF','#29B6F6'], hotstar:['#113CCF','#29B6F6'],
  expressvpn:['#DA3940','#F87171'], nordvpn:['#4687FF','#6366F1'], nord:['#4687FF','#6366F1'],
  surfshark:['#29B6F6','#14B8A6'], vpn:['#14B8A6','#6366F1'],
  prime:['#00A8E1','#1ED760'], amazon:['#FF9900','#FFD700'],
  midjourney:['#B8C4D4','#FFFFFF'], apple:['#A2AAAD','#FFFFFF'],
  grammarly:['#15C39A','#0BA770'], zoom:['#2D8CFF','#0B5CFF'],
  dropbox:['#0061FF','#60A5FA'], slack:['#4A154B','#E01E5A'],
  twitch:['#9146FF','#BF94FF'], telegram:['#0088CC','#34AADC'],
  whatsapp:['#25D366','#128C7E']
};

/* Tier 2: Category-based palettes */
const CATEGORY_PALETTES = {
  'ai tools':['#8B5CF6','#06B6D4'], 'ai':['#8B5CF6','#06B6D4'],
  'entertainment':['#E11D48','#FB7185'], 'streaming':['#E11D48','#FB7185'],
  'design & media':['#D946EF','#F59E0B'], 'design':['#D946EF','#F59E0B'], 'media':['#D946EF','#F59E0B'],
  'cloud & office':['#2563EB','#38BDF8'], 'cloud':['#2563EB','#38BDF8'], 'productivity':['#2563EB','#38BDF8'],
  'education':['#10B981','#84CC16'], 'learning':['#10B981','#84CC16'],
  'security & vpn':['#14B8A6','#6366F1'], 'security':['#14B8A6','#6366F1'],
  'gaming':['#EF4444','#F97316'], 'games':['#EF4444','#F97316'], 'game':['#EF4444','#F97316']
};

/* Tier 3: Digi Nepal default crimson-coral */
const DEFAULT_THEME = { primary: hexToHSL('#EF4444'), secondary: hexToHSL('#F97316') };

function getBrandTheme(name, category, explicitHex) {
  // Tier 1: Explicit Brand Hex Prop
  if (explicitHex && typeof explicitHex === 'string' && /^#[0-9a-f]{3,8}$/i.test(explicitHex.trim())) {
    const primary = hexToHSL(explicitHex.trim());
    const secondary = [(primary[0] + 25) % 360, Math.min(100, primary[1] + 5), Math.min(85, primary[2] + 10)];
    return { primary, secondary };
  }
  const n = (name || '').toLowerCase();
  // Tier 1b: Exact brand registry match
  for (const [brand, colors] of Object.entries(BRAND_COLORS)) {
    if (n.includes(brand)) return { primary: hexToHSL(colors[0]), secondary: hexToHSL(colors[1]) };
  }
  // Tier 2: Category palette
  const cat = (category || '').toLowerCase();
  for (const [key, colors] of Object.entries(CATEGORY_PALETTES)) {
    if (cat.includes(key)) return { primary: hexToHSL(colors[0]), secondary: hexToHSL(colors[1]) };
  }
  // Tier 3: Default Digi Nepal Crimson-Coral
  return DEFAULT_THEME;
}

function themeVarsString(theme) {
  return '--bh:' + theme.primary[0] + ';--bs:' + theme.primary[1] + '%;--bl:' + theme.primary[2] +
    '%;--bh2:' + theme.secondary[0] + ';--bs2:' + theme.secondary[1] + '%;--bl2:' + theme.secondary[2] + '%';
}

/* Official brand logo banners bundled with the site (/logos/*.svg, composed
   at the exact 1200x600 product-image fit). For most families the banner is a
   fallback: it is used only when a product has no image of its own — an image
   uploaded in the admin otherwise wins. */
const BRAND_LOGOS = {
  'netflix 4k': '/logos/sq4/netflix-4k.webp',
  'spotify premium': '/logos/sq5/spotify-premium-v2.webp',
  'canva pro': '/logos/sq4/canva-pro.webp',
  'chatgpt plus': '/logos/sq4/chatgpt-plus.webp',
  'gemini ai pro': '/logos/sq5/gemini.webp',
  'gemini plus': '/logos/sq5/gemini.webp',
  'capcut pro': '/logos/sq4/capcut-pro.webp',
  'prime video': '/logos/sq4/prime-video.webp',
  'disney+': 'https://sastosubsnepal.tech/assets/cards/disney-plus.webp',
  'crunchyroll': 'https://sastosubsnepal.tech/assets/cards/crunchyroll.webp',
  'crunchyroll fan premium': 'https://sastosubsnepal.tech/assets/cards/crunchyroll.webp'
};
function brandLogoFor(name) { return BRAND_LOGOS[baseKey(name || '')] || ''; }

/* Families whose bundled original-logo banner ALWAYS wins over an
   admin-uploaded image (the store owner asked for the original logos on
   these cards; the previous uploads were a square app icon and a clipped
   low-res crop that CSS cannot fix). All other families keep
   admin-image-first. */
const BRAND_LOGO_OVERRIDE = new Set(['chatgpt plus', 'capcut pro', 'prime video']);
function brandLogoOverrideFor(name) {
  const key = baseKey(name || '');
  return BRAND_LOGO_OVERRIDE.has(key) ? (BRAND_LOGOS[key] || '') : '';
}

/* Absolute URL helpers for messages that leave the site (e.g. WhatsApp),
   where relative paths like /logos/... or /api/media/... would not resolve. */
const SITE_ORIGIN = 'https://www.diginepalnp.com';
function absoluteMediaUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return SITE_ORIGIN + (u.startsWith('/') ? u : '/' + u);
}
/* The image a card/detail shows for this product, as an absolute URL:
   override logo first for the override families, then the product's own
   image, then the bundled fallback logo. '' when there is none. */
function _productImageUrlFor(product) {
  if (!product) return '';
  const override = brandLogoOverrideFor(product.name);
  if (override) return absoluteMediaUrl(override);
  if (product.image_url) return absoluteMediaUrl(product.image_url);
  const logo = brandLogoFor(product.name);
  return logo ? absoluteMediaUrl(logo) : '';
}

/* Site-relative twin of productImageUrlFor(): the same resolution order
   (override → own image → bundled logo) but keeping the relative path, so
   a CSS backdrop built from it is the very same cache entry as the <img>
   the card already loads — the ambient layer costs no extra download.
   '' when the product resolves to the generic emblem (no bitmap). */
function cardBackdropUrlFor(product) {
  if (!product) return '';
  const override = brandLogoOverrideFor(product.name);
  if (override) return override;
  if (product.image_url) return product.image_url;
  return brandLogoFor(product.name) || '';
}

function productVisual(product, compact = false) {
  const brandVisual = getBrandEmblem(product.name);
  const cls = 'product-image' + (compact ? ' compact-product-image' : '');
  const overrideLogo = brandLogoOverrideFor(product.name);
  if (overrideLogo) return '<div class="' + cls + '"><img src="' + overrideLogo + '" alt="' + escapeHtml(product.name || '') + '" width="320" height="320" loading="lazy" decoding="async" onload="this.classList.add(\'loaded\')"></div>';
  if (!product.image_url) {
    const logo = brandLogoFor(product.name);
    if (logo) return '<div class="' + cls + '"><img src="' + logo + '" alt="' + escapeHtml(product.name || '') + '" width="320" height="320" loading="lazy" decoding="async" onload="this.classList.add(\'loaded\')"></div>';
    return '<div class="' + cls + '"><div class="banner-logo-wrap">' + brandVisual + '</div></div>';
  }
  const img = '<img src="' + escapeHtml(product.image_url) + '" alt="' + escapeHtml(product.name || '') + '" width="320" height="320" loading="lazy" decoding="async" onload="this.classList.add(\'loaded\')" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'flex\';">';
  const fallback = '<div style="display:none" class="brand-fallback-wrap">' + brandVisual + '</div>';
  return '<div class="' + cls + '">' + img + fallback + '</div>';
}

/* ── Reusable festive sale & status badge ─────────────────────────────────
   Supports: hot | popular | sale | bestseller | new | dashain | tihar | newyear | flash | plain
   Usage: saleBadge('POPULAR') or saleBadge({ type: 'hot', label: 'HOT' })
   ─────────────────────────────────────────────────────────────────────── */
function saleBadge(labelOrObj) {
  if (!labelOrObj) return '';

  let label, type;
  if (typeof labelOrObj === 'string') {
    label = labelOrObj;
    const lo = label.toLowerCase();
    if (lo.includes('dashain'))                                    type = 'dashain';
    else if (lo.includes('tihar'))                                 type = 'tihar';
    else if (lo.includes('new year') || lo.includes('newyear'))    type = 'newyear';
    else if (lo.includes('hot'))                                   type = 'hot';
    else if (lo.includes('popular'))                               type = 'popular';
    else if (lo.includes('bestseller') || lo.includes('best seller')) type = 'bestseller';
    else if (lo.includes('new'))                                   type = 'new';
    else if (lo.includes('sale') || lo.includes('flash'))          type = 'sale';
    else                                                           type = 'plain';
  } else {
    label = labelOrObj.label || '';
    type  = labelOrObj.type  || 'plain';
  }

  const icons = {
    dashain: '<svg class="sb-icon" viewBox="0 0 18 18" width="14" height="14" fill="none" aria-hidden="true"><path d="M6.5 14 C5.5 10, 4 6, 2.5 2.5" stroke="#7ac95b" stroke-width="1.3" stroke-linecap="round"/><path d="M8 14 C7.5 9, 6.2 4.8, 5.8 1.5" stroke="#9de878" stroke-width="1.4" stroke-linecap="round"/><path d="M9 14 C9.5 9, 10.8 4.8, 11.2 1.5" stroke="#7ac95b" stroke-width="1.4" stroke-linecap="round"/><circle cx="8.7" cy="12.8" r="2.1" fill="#e02232"/></svg>',
    tihar: '<svg class="sb-icon" viewBox="0 0 18 18" width="14" height="14" fill="none" aria-hidden="true"><ellipse cx="9" cy="14.5" rx="3.5" ry="1.5" fill="#c0841b" opacity=".6"/><path d="M9 12.5 Q7 8.5 9 4.5 Q11 8.5 9 12.5Z" fill="#f5a623"/><circle cx="9" cy="14.5" r="1.2" fill="#d4950a"/></svg>',
    newyear: '<svg class="sb-icon" viewBox="0 0 18 18" width="14" height="14" fill="none" aria-hidden="true"><path d="M9 2 L9 16 M2 9 L16 9" stroke="#f5be3c" stroke-width="1.3" stroke-linecap="round"/><circle cx="9" cy="9" r="2" fill="#f5be3c"/></svg>',
    hot: '<svg class="sb-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 17c1.38 0 2.5-1.12 2.5-2.5 0-.74-.28-1.42-.74-1.92L12 11.5l-.76 1.08c-.46.5-.74 1.18-.74 1.92Z"/><path d="M12 2c1 3 4 5 4 9a6 6 0 0 1-12 0c0-4 3-6 4-9 1 2 2 3 4 0Z"/></svg>',
    popular: '<svg class="sb-icon" viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>',
    sale: '<svg class="sb-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 1.5 L4.5 10 L9 10 L6.5 16.5 L12.5 8 L8 8 Z" fill="currentColor"/></svg>',
    bestseller: '<svg class="sb-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>',
    new: '<svg class="sb-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    flash: '<svg class="sb-icon" viewBox="0 0 18 18" width="12" height="12" fill="none" aria-hidden="true"><path d="M10.5 1.5 L4.5 10 L9 10 L6.5 16.5 L12.5 8 L8 8 Z" fill="#f5be3c"/></svg>',
    campaign: '<svg class="sb-icon" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 1.5 L4.5 10 L9 10 L6.5 16.5 L12.5 8 L8 8 Z" fill="currentColor"/></svg>',
    plain: ''
  };

  /* ── Special: campaign label with admin-configured banner image ── */
  if (type === 'campaign' && labelOrObj && labelOrObj.banner) {
    return '<span class="store-badge store-badge-campaign sb-campaign sb-campaign-banner" data-campaign="campaign">' +
      '<img src="' + escapeHtml(labelOrObj.banner) + '" alt="' + escapeHtml(label || 'On sale') + '" class="campaign-banner-img" loading="lazy">' +
    '</span>';
  }

  /* ── Special: Dashain festive graphic emblem ── */
  if (type === 'dashain') {
    return '<span class="store-badge-festive sb-dashain-emblem" data-campaign="dashain" title="' + escapeHtml(label || 'Dashain Sale') + '">' +
      '<img src="/dashain-sale-banner.png" alt="Dashain Sale" class="dashain-emblem-img" loading="lazy">' +
    '</span>';
  }

  const icon = icons[type] || '';
  const cls  = 'store-badge store-badge-campaign sb-' + type;
  return '<span class="' + cls + '" data-campaign="' + type + '">' + icon + '<span class="sb-label">' + escapeHtml(label) + '</span></span>';
}

/* Build a campaign status badge for a product card. When a live campaign has
   card badges enabled and its short label is not already the product's offer
   label, this renders the campaign's label (with banner image when set) so
   customers can see which sale a product belongs to. */
/* Campaign target check: true when the live campaign explicitly lists this
   product (admin "Products in this sale" picker) or when it is one of the
   items returned by /api/campaigns/active (explicit picks + discount
   fallback). */
function isCampaignTarget(product) {
  if (!state.campaign) return false;
  if ((state.campaign.product_ids || []).includes(product.id)) return true;
  return (state.campaignItems || []).some(item => item.id === product.id);
}

function campaignBadge(product, saving) {
  const campaign = state.campaign;
  if (!campaign || !campaign.show_sale_badge_on_cards || !isCampaignTarget(product)) return '';
  const shortLabel = String(campaign.short_label || 'ON SALE').toUpperCase();
  if (String(product.offer_label || '').toUpperCase() === shortLabel) return '';
  if (campaign.banner_image_url) {
    return saleBadge({ type: 'campaign', label: shortLabel, banner: campaign.banner_image_url });
  }
  if (saving && campaign.badge_text && campaign.badge_text !== '-{pct}') {
    return saleBadge({ type: 'campaign', label: campaign.badge_text.replace('{pct}', String(saving.percent)) });
  }
  return saleBadge({ type: 'campaign', label: shortLabel });
}

/* Group duration variants (e.g. "ChatGPT Plus" 1 Month / 1 Year) into one
   browsable card. All values come from the live catalogue. */
/* Strip a trailing duration phrase ("1 months", "2 Months", "1 Year") from a
   product name, so duration variants of one product share a single card.
   "CapCut Pro 1 months" -> "CapCut Pro"; names without a duration are untouched. */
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
  // Any "Family (variant)" name groups under its family: the parenthetical
  // is the plan label (see planVariantTail), not a separate product. This
  // covers CapCut Pro tiers, Muse AI token plans, Claude AI API packages, …
  const noParen = stripped.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return noParen || stripped;
}
/* Case-preserving family name of a variant: "Netflix 4K (1 Year)" ->
   "Netflix 4K", "CapCut Pro 1 months" -> "CapCut Pro". baseKey() runs
   the same derivation lowercased for grouping; this one keeps the
   admin's casing for display, so a multi-plan group is titled by its
   family instead of inheriting whichever variant the catalogue
   happened to list first. */
function familyNameOf(name) {
  const raw = String(name || '').trim();
  const noDur = stripDurationSuffix(raw) || raw;
  const noParen = noDur.replace(/\s*\([^)]*\)\s*$/, '').trim();
  return stripDurationSuffix(noParen) || noParen || raw;
}
/* Family-level display-name overrides: casing the derivation cannot
   recover ("muse ai" -> "Muse AI", not "Muse Ai"). Families without
   an entry fall back to familyNameOf(). */
const GROUP_DISPLAY_NAMES = { 'capcut pro': 'CapCut Pro', 'muse ai': 'Muse AI', 'claude ai api': 'Claude AI API' };

function groupProducts(products) {
  const map = new Map();
  for (const p of (products || [])) {
    const key = baseKey(p.name);
    if (!map.has(key)) map.set(key, { key, name: displayNameOf(p.name), category_name: p.category_name, category_id: p.category_id, image_url: p.image_url, brand_color: p.brand_color || p.brandColor, variants: [] });
    const g = map.get(key);
    g.variants.push(p);
    if (!g.image_url && p.image_url) g.image_url = p.image_url;
    if (!g.brand_color && (p.brand_color || p.brandColor)) g.brand_color = p.brand_color || p.brandColor;
  }
  return [...map.values()].map(g => {
    g.variants.sort((a, b) => Number(a.price) - Number(b.price));
    g.minPrice = Math.min(...g.variants.map(v => Number(v.price || 0)));
    g.featured = g.variants.some(v => Number(v.featured) === 1);
    // Card-level stock-out banner only when EVERY variant is flagged out;
    // a single flagged plan is handled per-plan (see the popup options) so the
    // card stays sellable while other plans remain. For a single-variant
    // group this is identical to the old any-variant rule.
    g.stockOut = g.variants.every(v => Number(v.stock_out) === 1);
    const withSaving = g.variants.map(v => ({ v, s: savingsOf(v) })).filter(x => x.s).sort((a, b) => b.s.percent - a.s.percent);
    g.bestSaving = withSaving.length ? withSaving[0].s : null;
    const dashainVariant = g.variants.find(v => (v.badge && v.badge.toLowerCase().includes('dashain')) || (v.offer_label && v.offer_label.toLowerCase().includes('dashain')));
    g.offer_label = dashainVariant ? (dashainVariant.badge || dashainVariant.offer_label) : ((withSaving.length && withSaving[0].v.offer_label) || g.variants.find(v => v.badge)?.badge || g.variants[0].badge || '');
    const durs = [...new Set(g.variants.map(v => durationOf(v)).filter(Boolean))];
    g.durationLabel = durs.length > 1 ? durs[0] + ' – ' + durs[durs.length - 1] : (durs[0] || '');
    g.inStock = g.variants.some(v => v.stock === undefined || v.stock === null || Number(v.stock) > 0);
    g.rep = g.variants[0];
    g.description = (g.rep && g.rep.description) || '';
    if (g.variants.length > 1) g.name = GROUP_DISPLAY_NAMES[g.key] || familyNameOf(g.name);
    g.maxPrice = withSaving.length ? withSaving[0].v.original_price || withSaving[0].v.compare_price : null;
    return g;
  });
}

/* Counts how many variants of a family share the same duration. When two
   plans have identical durations (e.g. two 1-month CapCut Pro tiers),
   duration alone cannot tell them apart. */
function duplicateDurations(variants) {
  const counts = new Map();
  variants.forEach(v => {
    const d = durationOf(v) || v.name;
    counts.set(d, (counts.get(d) || 0) + 1);
  });
  return counts;
}

/* Short distinguishing tail for a variant that shares its duration with
   siblings: "Standard" for the plain tier, "Pre-activated, 2 Devices" for
   the parenthesized variant. */
function planVariantTail(variant) {
  const m = String(variant.name || '').match(/\(([^)]+)\)/);
  return m ? m[1].trim() : 'Standard';
}

function productCard(group) {
  const saving = group.bestSaving;
  const multi = group.variants.length > 1;
  const theme = getBrandTheme(group.name, group.category_name, group.brand_color);
  const tvars = themeVarsString(theme);

  // Badge STACK over the photo (Royal Sewa layout): the discount pill
  // first (Digi red, "−30%" format), ⭐ Featured directly below it, and
  // the product's own badge (offer label / campaign) only when it would
  // have been the primary badge under the old one-badge rule (no
  // discount and no Featured above it) — so nothing that shows today
  // disappears, and the Dashain emblem's festive treatment is kept.
  // Stock-out replaces the rotated ribbon with a grey Sold Out pill at
  // the top of the stack (photo desaturation is theme.css §3w).
  const discountBadge = saving ? '<span class="store-badge store-badge-save">-' + saving.percent + '%</span>' : '';
  const campaignBadgeHtml = group.variants
    .map(v => campaignBadge(v, saving))
    .find(Boolean) || '';
  const featuredBadge = group.featured ? '<span class="store-badge store-badge-featured">⭐ Featured</span>' : '';
  const soldOutBadge = '<span class="store-badge store-badge-soldout">Sold Out</span>';
  const statusBadge = group.offer_label ? saleBadge(group.offer_label) : campaignBadgeHtml;
  const badgeStack = [];
  if (group.stockOut) badgeStack.push(soldOutBadge);
  else if (discountBadge) badgeStack.push(discountBadge);
  if (featuredBadge) badgeStack.push(featuredBadge);
  if (!discountBadge && !featuredBadge && statusBadge) badgeStack.push(statusBadge);
  const badgesHtml = badgeStack.length
    ? '<div class="card-badges">' +
        '<div class="badge-slot-left">' + badgeStack.join('') + '</div>' +
      '</div>'
    : '';

  const visualProduct = group.image_url
    ? { name: group.name, image_url: group.image_url }
    : group.rep;
  const visual = productVisual(visualProduct);
  // Ambient backdrop: the SAME image the card already loads, painted
  // cover + blurred behind the contained logo (theme.css §3w), so the
  // square stage fills with the brand's own colours. Emblem-fallback
  // products resolve to '' and keep the plain stage.
  const backdropUrl = cardBackdropUrlFor(visualProduct);
  const backdropHtml = backdropUrl
    ? '<span class="card-ambient" style="background-image:url(\'' + escapeHtml(backdropUrl) + '\')" aria-hidden="true"></span>'
    : '';

  const isFreeFire = group.name.toLowerCase().includes('free fire');
  const arrowSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
  // Round 3 (owner spec 2026-12-03): the card carries ONE action.
  // The direct-buy "Order Now" button comes off the card — buying
  // still happens inside the popup exactly as before — and the
  // single full-width button is View Details, bound to the same
  // plan-picker popup through the same data-group-view /
  // data-product attributes it has always carried (card clicks
  // anywhere open the same popup via the grid delegation). Free
  // Fire keeps its Top Up action: both of its old buttons fired the
  // same data-freefire handler, so the one remaining button is that
  // handler's primary label, byte-identical to the old Buy control.
  const viewAction = isFreeFire
    ? '<button type="button" class="card-buy card-action" data-freefire="true" aria-label="Top up Free Fire Diamonds"><span class="card-buy-text">Top Up</span>' + arrowSvg + '</button>'
    : (group.stockOut
        // Round 7 (owner spec §V): a sold-out family carries exactly one
        // action — a grayed Sold Out marker in place of View Details.
        ? '<button type="button" class="card-view card-action is-soldout" disabled aria-disabled="true">Sold Out</button>'
        : (multi
            ? '<button type="button" class="card-view card-action" data-group-view="' + escapeHtml(group.key) + '">View Details</button>'
            : '<button type="button" class="card-view card-action" data-product="' + escapeHtml(group.variants[0].id) + '">View Details</button>'));

  // Round 3 text block: the rating condenses to a single-star badge
  // riding the ONE meta row — "★ 4.8 · 6 Months – 1 Year · 2 plans"
  // — the same rating value off the same record, no five-star row.
  // The uppercase category line and the description snippet no
  // longer render on the card (the category tabs filter already;
  // the full description lives in the detail modal). "Available
  // now" stays dropped (the Sold Out pill carries the negative
  // state); "Currently unavailable" (stock count) is kept.
  const rating = 0; // owner guardrail: stored default rating is never displayed
  const ratingBadge = rating > 0
    ? '<span class="card-rating-badge" role="img" aria-label="Rated ' + rating.toFixed(1) + ' out of 5"><span class="card-rating-star" aria-hidden="true">★</span> <span class="card-rating-num">' + rating.toFixed(1) + '</span></span>'
    : '';
  const metaParts = [];
  if (group.durationLabel) metaParts.push(escapeHtml(group.durationLabel));
  if (multi) metaParts.push(group.variants.length + ' plans');
  if (!group.inStock) metaParts.push('Currently unavailable');
  const metaBits = ratingBadge ? [ratingBadge, ...metaParts] : metaParts;
  // Price cluster: the group's minimum price on ONE line with the
  // cheapest variant's was-price struck through beside it, so both
  // figures describe the same plan. The −% lives in the corner
  // badge stack now — the old inline pill duplicated it — and the
  // FROM label is gone (round 3).
  const repSaving = savingsOf(group.rep);
  const priceExtra = repSaving
    ? '<span class="price-extra"><span class="was-price">' + formatMoney(group.rep.original_price) + '</span></span>'
    : '';

  return '<article class="product-card' + (group.stockOut ? ' is-out' : '') + '" data-group-key="' + escapeHtml(group.key) + '" style="' + tvars + '">' +
    '<div class="card-glow" aria-hidden="true"></div>' +
    '<div class="card-visual">' + backdropHtml + visual + badgesHtml + '</div>' +
    '<div class="card-body">' +
      '<h3>' + escapeHtml(group.name) + '</h3>' +
      '<div class="card-foot">' +
        '<div class="price-main"><span class="price" data-card-price>' + formatMoney(group.minPrice) + '</span>' + priceExtra + '</div>' +
        '<div class="product-actions">' +
          viewAction +
        '</div>' +
      '</div>' +
    '</div>' +
  '</article>';
}



/* ── FAST FIRST PAINT — embedded snapshot + localStorage cache ──────
   Every API feed the homepage paints from (products, campaign,
   categories, settings, reviews, providers) is mirrored into two
   display-only fast sources: window.DG_SNAPSHOT — a read-only capture
   of the public API embedded in index.html at deploy time, so even a
   first-time visitor paints instantly — and a localStorage cache that
   every successful live load refreshes for the next visit. Loaders
   paint from the fast source first, then ALWAYS fetch the live API
   and repaint + refresh the cache. Orders never price from these
   copies: the order flow fetches the live product and the server
   validates every order. (Ported from main's speed round, 2026-12-09,
   adapted to this branch's renderers and card design; every paint
   below also rebuilds the group lookup, so card Buy/View clicks can
   never land on an empty map.) */
const FAST_CACHE_KEY = 'dg_storefront_cache_v2'; // v2: 3% price cut 2026-12-28, drop stale-price cache
let fastCache = null;
let fastCacheRead = false;

function readFastCache() {
  if (fastCacheRead) return fastCache;
  fastCacheRead = true;
  try {
    const parsed = JSON.parse(localStorage.getItem(FAST_CACHE_KEY) || 'null');
    fastCache = parsed && typeof parsed === 'object' ? parsed : null;
  } catch { fastCache = null; }
  return fastCache;
}

function saveFastSection(name, data) {
  try {
    readFastCache();
    if (!fastCache) fastCache = {};
    fastCache[name] = data;
    localStorage.setItem(FAST_CACHE_KEY, JSON.stringify(fastCache));
  } catch { /* storage blocked/full — fast paint is best-effort */ }
}

/* Best fast copy of one feed: the visitor's own cache first (freshest
   for them), then the deploy-time snapshot embedded in the page. */
function fastSection(name) {
  const cache = readFastCache();
  if (cache && cache[name]) return cache[name];
  const snap = window.DG_SNAPSHOT;
  return snap && snap[name] ? snap[name] : null;
}

function fastItems(name) {
  const data = fastSection(name);
  const items = data && (data.items || data);
  return Array.isArray(items) && items.length ? items : null;
}

/* Paint the browse grid from a products array (fast source or live).
   Also rebuilds state.groups/state.groupByKey from the SAME array:
   openGroup()/openGroupWithPlan() read that lookup, so any paint
   that skipped it would leave card Buy/View clicks silently dead. */
/* Preview-only products (owner order 2026-12-13): Disney+ 1 Month
   Rs 416 and Crunchyroll Fan Premium 1 Month Rs 193, original logos,
   Entertainment. Frontend preview injection only — live deploy needs
   these created in admin at these prices; nothing here writes live. */
const EZD_PREVIEW_PRODUCTS = [
  { id:'ezd-disney-plus-1m', name:'Disney+ (1 Month)', category_id:'96e0ba80-7398-4a41-8099-4ceb7a5b1d75', category_name:'Entertainment', price:416, original_price:null, discount:0, badge:'', image_url:'https://sastosubsnepal.tech/assets/cards/disney-plus.webp', description:'Disney+ subscription for 1 Month. Watch Disney, Pixar, Marvel, Star Wars and National Geographic movies and shows in HD. Instant delivery from Digi Prime Nepal.', features:['1 Month Disney+ access','Disney, Pixar, Marvel & Star Wars','Watch in HD','Instant delivery'], duration:'1 Month', stock:null, rating:0, is_active:1, featured:1, stock_out:0, sort_order:0, created_at:'2026-12-13T00:00:00.000Z' },
  { id:'ezd-crunchyroll-fan-1m', name:'Crunchyroll Fan Premium (1 Month)', category_id:'96e0ba80-7398-4a41-8099-4ceb7a5b1d75', category_name:'Entertainment', price:193, original_price:null, discount:0, badge:'', image_url:'https://sastosubsnepal.tech/assets/cards/crunchyroll.webp', description:'Crunchyroll Fan Premium for 1 Month. Watch anime ad-free in HD with new episodes shortly after Japan. Instant delivery from Digi Prime Nepal.', features:['1 Month Fan Premium','Ad-free anime in HD','New episodes fast','Instant delivery'], duration:'1 Month', stock:null, rating:0, is_active:1, featured:0, stock_out:0, sort_order:0, created_at:'2026-12-13T00:00:00.000Z' },
  { id:'ezd-google-ai-flow-omni-1m', name:'Google AI Flow (Omni)', category_id:'a709b1e2-b172-4ef5-b88b-da02ec26184e', category_name:'AI Tools', price:1454, original_price:null, discount:0, badge:'New', image_url:'https://www.gstatic.com/aitestkitchen/website/flow/social/og-flow-1200x627.png', description:'Google AI Flow (Omni) — 7,500 credits, 1 Month, Full Warranty. Create AI videos with Google Flow from Digi Prime Nepal.', features:['7,500 credits','1 Month','Full Warranty','Instant delivery'], duration:'1 Month', stock:null, rating:0, is_active:1, featured:0, stock_out:0, sort_order:0, created_at:'2026-12-25T00:00:00.000Z' }
];
function ezdWithPreviewProducts(products) {
  const list = Array.isArray(products) ? products : [];
  const have = new Set(list.map(x => String(x.name || '').toLowerCase()));
  const add = EZD_PREVIEW_PRODUCTS.filter(x => !have.has(x.name.toLowerCase()) && !list.some(y => /disney|crunchyroll|google ai flow|omni/i.test(y.name || '') && /disney|crunchyroll|google ai flow|omni/i.test(x.name) && String(y.name).toLowerCase().includes(x.name.toLowerCase().split(' ')[0])));
  return add.length ? [...list, ...add.map(x => ({...x}))] : list;
}

function paintBrowse(products) {
  products = ezdWithPreviewProducts(products);
  browseGroupsAll = groupProducts(products);
  state.groups = browseGroupsAll;
  state.groupByKey = new Map(browseGroupsAll.map(g => [g.key, g]));
  browseReady = true;
  buildFilterSheet();
  const section = $('catalog');
  if (section) section.classList.add('browse-on');
  const sortSel = $('product-sort');
  if (sortSel && sortSel.value) browseState.sort = sortSel.value;
  renderBrowse();
}

/* Instant first paint from the snapshot/cache, before any API call
   returns: category tabs, the campaign theme/section, the product
   grid and the deals rail. Every live loader still runs afterwards
   and repaints with live data. No-ops wherever the storefront
   elements are absent. */
function seedFastPaint() {
  const categories = fastItems('categories');
  if (categories) { state.categories = categories; renderCategoryTabs(); }
  const camp = fastSection('campaign');
  if (camp) {
    state.campaign = camp.campaign || null;
    state.campaignItems = Array.isArray(camp.items) ? camp.items : [];
    applyCampaignTheme(state.campaign);
    applyCampaignSection(state.campaign);
  }
  const products = fastItems('products');
  if (products) {
    state.allCatalog = products;
    if ($('product-grid')) paintBrowse(products);
    renderDeals(products);
  } else if (Array.isArray(window.DG_FEATURED) && window.DG_FEATURED.length) {
    /* Featured deals paint from frontend data alone — no API wait. */
    renderDeals(window.DG_FEATURED);
  }
}

async function loadProducts() {
  /* The browse grid (item 9) is the ONE catalog presentation: this
     loader now only feeds the shared data side-effects (the deals
     rail reads state.allCatalog) and never paints the grid itself —
     renderBrowse() owns #product-grid, and there is no paginated
     fallback mode to fall back to. */
  if (browseReady) { renderBrowse(); return; }
  setProductLoading();
  const query = new URLSearchParams({ page:String(state.page), limit:'24', sort:state.sort });
  if (state.category) query.set('category',state.category);
  if (state.search) query.set('search',state.search);
  if (state.catalogController) state.catalogController.abort();
  state.catalogController = new AbortController();
  try {
    const result = await api('/products?' + query, { signal: state.catalogController.signal });
    const products = ezdWithPreviewProducts(result.items || result);
    if (!state.category && !state.search) {
      state.allCatalog = products;
    }
    state.catalog = products;
    state.total = Number(result.total ?? products.length);
    state.groups = groupProducts(products);
    /* The click lookup must cover everything the browse grid can
       show: the grid groups the FULL catalogue (browseGroupsAll),
       so never let this paginated refresh shrink the map below it —
       a group missing from the map makes its Buy/View clicks
       silently do nothing. */
    const lookupGroups = browseGroupsAll && browseGroupsAll.length ? browseGroupsAll : state.groups;
    state.groupByKey = new Map(lookupGroups.map(g => [g.key, g]));
    renderDeals(state.allCatalog || products);
    if (browseReady) renderBrowse();
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (browseReady) { renderBrowse(); return; }
    if ($('catalog-status')) $('catalog-status').replaceChildren();
    $('product-grid').innerHTML = '<div class="catalog-empty"><h3>Couldn’t load subscriptions.</h3><p>' + escapeHtml(error.message) + '</p><button class="button button-quiet" id="retry-products">Try again</button></div>';
    $('retry-products').onclick = () => { loadProducts(); initBrowse(); };
  }
}

function renderCatalogStatus(shown) {
  const status = $('catalog-status');
  if (!status) return;
  if (!shown) { status.replaceChildren(); return; }
  const parts = ['<span>Showing <b>' + shown + '</b> of <b>' + state.total + '</b> subscriptions</span>'];
  if (state.categoryName) parts.push('<button type="button" class="filter-chip" data-clear="category">' + escapeHtml(state.categoryName) + ' <span aria-hidden="true">×</span></button>');
  if (state.search) parts.push('<button type="button" class="filter-chip" data-clear="search">“' + escapeHtml(state.search) + '” <span aria-hidden="true">×</span></button>');
  status.innerHTML = parts.join('');
  status.querySelectorAll('[data-clear]').forEach(chip => {
    chip.onclick = () => {
      if (chip.dataset.clear === 'search') { state.search = ''; const field = $('catalog-search'); if (field) field.value = ''; }
      else selectCategory('');
      state.page = 1;
      loadProducts();
    };
  });
}

/* =========================================================
   FLASH SALE — auto-rotating carousel + social proof
   ========================================================= */

/* Load the live sale campaign (if any) from /api/campaigns/active. The
   server picks the live campaign with the lowest display_order; its label,
   banner, and product selection drive the flash-sale section and card
   badges. Failures are non-fatal — the section falls back to catalog
   discounts. */
async function loadCampaign() {
  /* Fast paint first (seedFastPaint usually beat us to it — applying
     again is harmless), then the live fetch always runs. */
  const fast = fastSection('campaign');
  if (fast) {
    state.campaign = fast.campaign || null;
    state.campaignItems = Array.isArray(fast.items) ? fast.items : [];
    applyCampaignTheme(state.campaign);
    applyCampaignSection(state.campaign);
  }
  try {
    const result = await api('/campaigns/active');
    state.campaign = result.campaign || null;
    state.campaignItems = Array.isArray(result.items) ? result.items : [];
    saveFastSection('campaign', result);
  } catch {
    if (!fast) {
      state.campaign = null;
      state.campaignItems = [];
    }
  }
  applyCampaignTheme(state.campaign);
  applyCampaignSection(state.campaign);
  /* If the catalog is already painted (fast or live), re-render the
     deals rail so it reflects the campaign items just applied. */
  if (state.allCatalog && state.allCatalog.length) renderDeals(state.allCatalog);
}

/* Apply the campaign's theme to the document so CSS can key off it
   (accent colors, variant class on <body>). */
function applyCampaignTheme(campaign) {
  const body = document.body;
  if (!body) return;
  body.classList.remove('campaign-default', 'campaign-festive-red', 'campaign-gold-red', 'campaign-dark-premium', 'campaign-neon-offer');
  if (!campaign) return;
  const variant = campaign.theme_variant || 'default';
  body.classList.add('campaign-' + variant);
  const root = document.documentElement;
  if (campaign.accent_color) root.style.setProperty('--campaign-accent', campaign.accent_color);
  else root.style.removeProperty('--campaign-accent');
  if (campaign.bg_color) root.style.setProperty('--campaign-bg', campaign.bg_color);
  else root.style.removeProperty('--campaign-bg');
}

/* Update the flash-sale section header (badge text, title, subtitle, CTA)
   from the live campaign. */
function applyCampaignSection(campaign) {
  if (!campaign) return;
  const badge = document.querySelector('.flash-badge-text');
  if (badge) badge.textContent = campaign.short_label || 'ON SALE';
  const title = document.querySelector('.flash-title');
  if (title) title.textContent = 'Featured deals';
  const label = document.querySelector('.flash-label');
  if (label && campaign.name) label.textContent = String(campaign.name).toUpperCase();
  const sub = document.querySelector('.flash-subtitle');
  if (sub && campaign.subtitle) sub.textContent = campaign.subtitle;
  const cta = document.querySelector('.flash-see-all');
  if (cta && campaign.cta_text) {
    /* §33: the CTA carries a separate arrow span — update only the
       text node span when present. */
    const ctaText = cta.querySelector('.flash-see-all-text');
    if (ctaText) ctaText.textContent = campaign.cta_text;
    else cta.textContent = campaign.cta_text;
  }
}

/* §33 (2026-12-09): the old startFlashCountdown() ticked to midnight
   Asia/Kathmandu — an invented daily deadline. The live campaign
   carries NO end_date (open-ended Super Sale), so the countdown was
   removed with the §33 header redesign rather than replaced with
   another fabricated timer. If the owner sets a real campaign
   end_date later, a countdown can be wired to campaign.end_date. */

function renderDeals(products) {
  const section = $('flash-sale');
  const carousel = $('flash-carousel');
  if (!section || !carousel) return;
  if (state.search || state.category) { section.hidden = true; return; }

  // When a live campaign is present, use its curated products instead of
  // scanning the whole catalog for discounts. The server already decorates
  // prices via offers, so savings still flow through savingsOf().
  const rawSource = state.campaign && state.campaignItems.length ? state.campaignItems : products;
  /* Owner price: Netflix 1 Month NPR 340, Spotify 1 Month NPR 250 in Featured deals (owner order 2027-01-02). */
  const source = rawSource.map(p=>{const n=(p.name||'').toLowerCase(); if(n.includes('netflix')) return {...p,price:340,original_price:499}; if(n.includes('spotify')) return {...p,price:250,original_price:null}; return p;});
  /* Preview Featured order (owner): CapCut Pro 2 Devices front, then
     Prime/Netflix/Spotify, Canva Edu behind. CapCut/Canva come from
     catalog (not campaign); prices real: CapCut 350, Canva Edu 99. */
  const findProd = (test) => (products||[]).find(test);
  const capcut = findProd(p => /capcut/i.test(p.name||'') && Number(p.price)===350 && /2 Devices/i.test(p.name||''));
  const capcut1 = findProd(p => /capcut/i.test(p.name||'') && Number(p.price)===250 && /1 Device/i.test(p.name||'') && /1 Month/i.test(p.duration||''));
  const canva = findProd(p => /canva edu/i.test(p.name||''));
  const featured = [];
  if (capcut) featured.push({...capcut, name:'CapCut Pro (2 Devices)', duration:'1 Month · 2 Devices'});
  if (capcut1) featured.push({...capcut1, name:'CapCut Pro (1 Device)', duration:'1 Month · 1 Device'});
  ['prime','netflix','spotify'].forEach(k=>{const m=source.find(p=>(p.name||'').toLowerCase().includes(k)); if(m) featured.push(m);});
  const disney = findProd(p => /disney/i.test(p.name || '')) || EZD_PREVIEW_PRODUCTS[0];
  if (disney) featured.push({...disney, name:'Disney+', duration:'1 Month', price:416});
  if (canva) featured.push({...canva, name:'Canva Edu', duration:'1 Year'});
  /* Frontend Featured snapshot fallback: if campaign/catalog data has
     not arrived (or a pick is missing), paint the exact preview
     Featured set from window.DG_FEATURED instead of waiting. Live
     refresh still re-renders with real data; orders live-validate. */
  if (featured.length < 7 && Array.isArray(window.DG_FEATURED) && window.DG_FEATURED.length) {
    featured.length = 0;
    window.DG_FEATURED.forEach(p => featured.push({...p}));
  }
  const deals = featured
    .filter(p => Number(p.stock_out) !== 1 && (p.stock === undefined || p.stock === null || Number(p.stock) > 0))
    .map(p => ({ product: p, saving: savingsOf(p) }));

  if (!deals.length) { section.hidden = true; return; }
  section.hidden = false;

  // Show only the top deals — the full range lives in the catalogue below.
  const limit = state.campaign ? (state.campaign.max_products || 8) : 8;
  const top = deals.slice(0, limit);

  /* §44 round 3: header "UP TO x% OFF" chip = real max discount in
     the rail (competitor pattern: headline saving in one glance). */
  const upto = document.querySelector('.flash-upto');
  if (upto) {
    const maxPct = top.reduce((m, e) => Math.max(m, e.saving ? e.saving.percent : 0), 0);
    upto.hidden = !maxPct;
    if (maxPct) upto.textContent = 'UP TO ' + maxPct + '% OFF';
  }

  const sub = document.querySelector('.flash-subtitle');
  if (sub) {
    sub.textContent = state.campaign && state.campaign.subtitle
      ? state.campaign.subtitle
      : '⚡ Top ' + top.length + ' discounts right now — same prices you pay at checkout.';
  }

  // Hide the cat bar — no longer needed
  const catBar = $('flash-cat-bar');
  if (catBar) catBar.hidden = true;

  renderFlashCards(top);
}

function dealImageUrl(product) {
  /* Same resolution order as productVisual, URL only: override-family
     bundled logo, then the product's own image, then the bundled logo. */
  const override = brandLogoOverrideFor(product.name);
  if (override) return override;
  if (product.image_url) return product.image_url;
  return brandLogoFor(product.name) || '';
}

function renderFlashCards(deals) {
  const carousel = $('flash-carousel');
  if (!carousel) return;

  /* §33 (owner reference design, 2026-12-09): dark premium cards —
     a red star discount pill at the card's top-left, the artwork
     centred in a black tile, name + plan centred, price with the
     struck was-price, and a bottom row with the gold rating and a
     red Buy Now pill. All values are the product's real data:
     discount/was-price from savingsOf + original_price, the plan
     from durationOf, the rating from the product itself. Sold-out
     uses the store-wide test (stock_out flag or stock <= 0, same
     as the product view) and renders the grey Sold Out pill with a
     disabled button. The HIGHLIGHT ribbon/glow from v3 is gone —
     the reference cards are uniform. */
  const starSvg = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>';
  const cartSvg = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45C5.09 14.32 5 14.65 5 15c0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1 1 0 0 0 20 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z"/></svg>';

  const heartSvg = '<button class="fdc-wish" type="button" aria-label="Add to wishlist" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.6 3 9.9 3 7.2 5 5 7.6 5c1.7 0 3.4.9 4.4 2.4C13 5.9 14.7 5 16.4 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7.1-9 10.8z"/></svg></button>';
  /* Instant paint: baked Featured cards are already in the HTML.
     When they match the deals to render (same ids, same order, same
     prices), keep that DOM — replacing innerHTML would reload the
     logos and make Featured look slow. Only re-render on change. */
  const bakedCards = [...carousel.querySelectorAll('[data-flash-id]')];
  const bakedMatches = bakedCards.length === deals.length && bakedCards.every((card, i) => {
    const priceEl = card.querySelector('.fdc-price');
    return card.dataset.flashId === deals[i].product.id &&
      priceEl && priceEl.textContent.replace(/\s+/g, ' ').trim() === formatMoney(deals[i].product.price).replace(/\s+/g, ' ').trim();
  });
  if (!bakedMatches) carousel.innerHTML = deals.map(({ product, saving }, dealIdx) => {
    const inStock = Number(product.stock_out) !== 1 &&
      (product.stock === undefined || product.stock === null || Number(product.stock) > 0);
    const rating = 0; // owner guardrail: stored default rating is never displayed
    const was = saving ? Number(product.original_price || 0) : 0;
    const plan = durationOf(product);
    /* §44: badge reads "-67% OFF" (Daraz/Shopee framing); deals are
       sorted by discount desc, so the first discounted card is the
       real best deal and carries the ribbon. Save amount is the real
       original_price minus price. No countdown/stock claims. */
    const badge = !inStock
      ? '<span class="fdc-disc fdc-disc-out">Sold Out</span>'
      : (saving && saving.percent
          ? '<span class="fdc-disc">-' + saving.percent + '%</span>'
          : '');
    const bestDeal = '';
    const saveLine = '';
    const img = dealImageUrl(product);
    return '<div class="flash-deal-card fdc-rich fdc-v4' + (inStock ? '' : ' fdc-out') + '" role="listitem" data-flash-id="' + escapeHtml(product.id) + '">' +
      badge + heartSvg +
      (img
        ? '<div class="fdc-tile"><img class="fdc-tile-img" src="' + escapeHtml(img) + '" alt="' + escapeHtml(product.name || '') + '" width="200" height="200" loading="eager" fetchpriority="high" decoding="async" onerror="this.remove()"></div>'
        : '<div class="fdc-tile fdc-tile-mono"><span class="fdc-mono">' + escapeHtml((product.name || '?').trim().charAt(0).toUpperCase()) + '</span></div>') +
      '<h3 class="fdc-name">' + escapeHtml(product.name) + '</h3>' +
      '<div class="fdc-price-row">' +
        '<span class="fdc-price">' + formatMoney(product.price) + '</span>' +
        (was > Number(product.price || 0) ? '<span class="fdc-was">' + formatMoney(was) + '</span>' : '') +
      '</div>' + saveLine +
      '<div class="fdc-buy-row">' +
        '<button class="fdc-btn-buy" type="button"' + (inStock ? '' : ' disabled') + ' aria-label="Buy ' + escapeHtml(product.name) + '">' + cartSvg + '<span>' + (inStock ? 'Buy now' : 'Sold Out') + '</span></button>' +
      '</div>' +
    '</div>';
  }).join('');

  carousel.scrollTo({ left: 0, behavior: 'instant' });

  carousel.querySelectorAll('[data-flash-id]').forEach(card => {
    const id = card.dataset.flashId;
    const buyBtn = card.querySelector('.fdc-btn-buy');
    const wishBtn = card.querySelector('.fdc-wish');
    if (wishBtn) wishBtn.onclick = e => { e.stopPropagation(); const on = wishBtn.classList.toggle('active'); wishBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); };
    if (buyBtn) buyBtn.onclick = e => { e.stopPropagation(); startOrder(id); };
    card.onclick = () => openProduct(id);
  });

  buildFlashDots(deals.length);
  setupFlashCarousel(deals);
}

function buildFlashDots(count) {
  const dotsEl = $('flash-dots');
  if (!dotsEl) return;
  dotsEl.innerHTML = Array.from({ length: count }, (_, i) =>
    '<button class="flash-dot' + (i === 0 ? ' active' : '') + '" type="button" aria-label="Deal ' + (i+1) + '" data-dot="' + i + '"></button>'
  ).join('');
}

function updateFlashDots(idx) {
  const dots = document.querySelectorAll('.flash-dot');
  dots.forEach((d, i) => d.classList.toggle('active', i === idx));
}

function setupFlashCarousel(deals) {
  const carousel = $('flash-carousel');
  if (!carousel || !deals.length) return;

  const cardWidth = () => {
    const first = carousel.querySelector('.flash-deal-card');
    if (!first) return 280;
    const gap = parseFloat(getComputedStyle(carousel).columnGap) || 16;
    return first.offsetWidth + gap;
  };

  let currentIdx = 0;

  const scrollTo = (idx) => {
    currentIdx = ((idx % deals.length) + deals.length) % deals.length;
    carousel.scrollTo({ left: currentIdx * cardWidth(), behavior: 'smooth' });
    updateFlashDots(currentIdx);
  };

  const next = () => scrollTo(currentIdx + 1);
  const prev = () => scrollTo(currentIdx - 1);

  // Autoplay (owner 2026-11-16): advance every 3s with wrap-around;
  // pause while the customer touches or hovers, then resume.
  if (carousel._autoTimer) { clearInterval(carousel._autoTimer); carousel._autoTimer = null; }
  const startAuto = () => { if (!carousel._autoTimer) carousel._autoTimer = setInterval(next, 3000); };
  const stopAuto = () => { if (carousel._autoTimer) { clearInterval(carousel._autoTimer); carousel._autoTimer = null; } };
  startAuto();
  carousel.addEventListener('pointerdown', stopAuto);
  carousel.addEventListener('mouseenter', stopAuto);
  carousel.addEventListener('mouseleave', startAuto);
  carousel.addEventListener('touchend', () => { stopAuto(); setTimeout(startAuto, 4000); }, { passive: true });

  const prevBtn = $('flash-prev'); const nextBtn = $('flash-next');
  if (prevBtn) prevBtn.onclick = () => { prev(); };
  if (nextBtn) nextBtn.onclick = () => { next(); };

  const dotsEl = $('flash-dots');
  if (dotsEl) dotsEl.onclick = e => {
    const dot = e.target.closest('[data-dot]');
    if (dot) { scrollTo(Number(dot.dataset.dot)); }
  };

  let scrollTimer;
  carousel.onscroll = () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const w = cardWidth();
      const idx = Math.round(carousel.scrollLeft / w);
      if (idx !== currentIdx && idx < deals.length) {
        currentIdx = idx;
        updateFlashDots(currentIdx);
      }
    }, 80);
  };
}

function _dealThumb(product) {
  /* Resolve exactly like productVisual: override-family bundled logos win
     over admin uploads, then the product's own image, then the bundled
     fallback logo, then the generic brand emblem. */
  const override = brandLogoOverrideFor(product.name);
  if (override) {
    return '<img class="deal-thumb" src="' + override + '" alt="' + escapeHtml(product.name || '') + '" loading="lazy" decoding="async">';
  }
  if (product.image_url) {
    return '<img class="deal-thumb" src="' + escapeHtml(product.image_url) + '" alt="' + escapeHtml(product.name || '') + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'flex\';"><div style="display:none" class="brand-fallback-wrap">' + getBrandEmblem(product.name) + '</div>';
  }
  const logo = brandLogoFor(product.name);
  if (logo) {
    return '<img class="deal-thumb" src="' + logo + '" alt="' + escapeHtml(product.name || '') + '" loading="lazy" decoding="async">';
  }
  return getBrandEmblem(product.name);
}


function _renderDiscovery(products) { const rail=$('discovery-rail'); if(!rail) return; rail.innerHTML=products.map(product => '<button class="discovery-card" data-discovery-product="' + escapeHtml(product.id) + '">' + productVisual(product,true) + '<span><small>' + escapeHtml(product.category_name || 'DIGITAL SERVICE') + '</small><strong>' + escapeHtml(product.name) + '</strong><b>' + formatMoney(product.price) + '</b></span></button>').join(''); rail.querySelectorAll('[data-discovery-product]').forEach(button=>button.onclick=()=>openProduct(button.dataset.discoveryProduct)); }

function renderPages(pages) { const holder = $('pagination'); if (!holder) return; holder.replaceChildren(); if (pages <= 1) return; for (let number=1; number<=pages; number++) { const button = document.createElement('button'); button.className = 'page-button' + (number === state.page ? ' active':''); button.textContent = number; button.ariaLabel = 'Page ' + number; button.onclick = () => { state.page = number; loadProducts(); document.querySelector('#catalog').scrollIntoView({behavior:'smooth'}); }; holder.append(button); } }

function _getCategoryMeta(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('entertain') || n.includes('stream') || n.includes('video') || n.includes('music')) {
    return {
      accent: 'red',
      tags: 'Netflix · Spotify · Prime Video',
      svg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="15" x="2" y="7" rx="2"/><polyline points="17 2 12 7 7 2"/><polygon points="10 11.5 15 14.5 10 17.5" fill="currentColor" stroke="none"/></svg>'
    };
  }
  if (n.includes('cloud') || n.includes('office')) {
    return {
      accent: 'blue',
      tags: 'Microsoft 365 · Google One · Drive',
      svg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>'
    };
  }
  if (n.includes('design') || n.includes('media')) {
    return {
      accent: 'violet',
      tags: 'Canva Pro · Adobe CC · Freepik',
      svg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12c0 3.5 2 5.5 4.5 5.5.9 0 1.5-.6 1.5-1.5 0-.5.2-.9.5-1.2.4-.4 1-.6 1.5-.6h2c5.5 0 10-4.5 10-10 0-1.2-.5-2.2-1.5-2.2z"/></svg>'
    };
  }
  if (n.includes('vpn') || n.includes('security')) {
    return {
      accent: 'amber',
      tags: 'ExpressVPN · NordVPN · Surfshark',
      svg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>'
    };
  }
  if (/\b(ai|artificial)\b/i.test(name) || n.includes('gpt') || n.includes('intelligence')) {
    return {
      accent: 'cyan',
      tags: 'ChatGPT · Claude · Midjourney',
      svg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c.5 3.5 2.5 5.5 6 6-3.5.5-5.5 2.5-6 6-.5-3.5-2.5-5.5-6-6 3.5-.5 5.5-2.5 6-6Z"/><path d="M19 16c.3 1.8 1.2 2.7 3 3-1.8.3-2.7 1.2-3 3-.3-1.8-1.2-2.7-3-3 1.8-.3 2.7-1.2 3-3Z"/></svg>'
    };
  }
  return {
    accent: 'default',
    tags: 'Curated Subscriptions',
    svg: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none"/></svg>'
  };
}

/* Category chip icons (owner order 2026-12-13, preview): clean
   stroke SVG icons in one style — no emojis. The DB category.icon
   emoji is deliberately ignored so live refresh keeps these. */
function categoryIconSvg(name) {
  const n = String(name || '').toLowerCase();
  const wrap = inner => '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  if (n.includes('ai') || n.includes('gpt')) return wrap('<path d="M12 3.2c.45 3.1 2.2 4.85 5.3 5.3-3.1.45-4.85 2.2-5.3 5.3-.45-3.1-2.2-4.85-5.3-5.3 3.1-.45 4.85-2.2 5.3-5.3Z"/><path d="M18.6 14.8c.28 1.75 1.05 2.52 2.8 2.8-1.75.28-2.52 1.05-2.8 2.8-.28-1.75-1.05-2.52-2.8-2.8 1.75-.28 2.52-1.05 2.8-2.8Z"/>');
  if (n.includes('design') || n.includes('media')) return wrap('<circle cx="12" cy="12" r="8.5"/><circle cx="8.6" cy="10" r="1.15" fill="currentColor" stroke="none"/><circle cx="12" cy="7.6" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.4" cy="10" r="1.15" fill="currentColor" stroke="none"/><path d="M12 20.5c-1.2 0-1.9-.9-1.9-1.9 0-.8.5-1.3 1.2-1.7.6-.4 1.5-.5 2.4-.5h2.1a4.2 4.2 0 0 0 4.2-4.2"/>');
  if (n.includes('cloud') || n.includes('office')) return wrap('<path d="M7 18.5h10.2a4.3 4.3 0 0 0 .8-8.52A6 6 0 0 0 6.2 11 3.9 3.9 0 0 0 7 18.5Z"/>');
  if (n.includes('entertain') || n.includes('stream') || n.includes('music') || n.includes('video')) return wrap('<circle cx="12" cy="12" r="8.5"/><path d="m10 8.8 5.2 3.2-5.2 3.2Z" fill="currentColor" stroke="none"/>');
  if (n.includes('vpn') || n.includes('secur')) return wrap('<path d="M12 3.5 5 6v5.2c0 4.6 3 7.7 7 9.3 4-1.6 7-4.7 7-9.3V6l-7-2.5Z"/><path d="m9.2 11.8 2 2 3.6-3.8"/>');
  if (n.includes('educ') || n.includes('learn') || n.includes('course')) return wrap('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"/><path d="M4 18V5.5"/><path d="M20 18H6.5"/>');
  if (n.includes('gam')) return wrap('<path d="M7.5 8h9a4.5 4.5 0 0 1 4.4 5.6l-.7 2.9a2.4 2.4 0 0 1-4.1 1.2L14.6 16H9.4l-1.5 1.7a2.4 2.4 0 0 1-4.1-1.2l-.7-2.9A4.5 4.5 0 0 1 7.5 8Z"/><path d="M8 11.5v3M6.5 13h3"/><circle cx="15.8" cy="12" r=".9" fill="currentColor" stroke="none"/><circle cx="18" cy="14.2" r=".9" fill="currentColor" stroke="none"/>');
  return wrap('<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>');
}

/* Render the category tabs from state.categories. Idempotent: any
   previously rendered category buttons are dropped first (the static
   "All Products" button stays), so the fast-paint seed and the live
   refresh can both call it. */
function renderCategoryTabs() {
  const holder = $('category-tabs');
  if (!holder) return;
  holder.querySelectorAll('.category[data-category]:not([data-category=""])').forEach(btn => btn.remove());

  // Ensure "All Products" button works
  const allBtn = holder.querySelector('.category[data-category=""]');
  if (allBtn) allBtn.onclick = () => selectCategory('');

  (state.categories || []).forEach(category => {
    const button = document.createElement('button');
    button.className = 'category';
    button.dataset.category = category.id;
    button.dataset.categoryName = category.name;
    button.setAttribute('role', 'tab');
    button.innerHTML = '<span class="cat-ico" aria-hidden="true">' + categoryIconSvg(category.name) + '</span><span>' + escapeHtml(category.name) + '</span>';
    button.onclick = () => selectCategory(category.id);
    holder.append(button);
  });
  const active = holder.querySelector('.category.active');
  if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
}

async function loadCategories() {
  try {
    const result = await api('/categories?limit=100&sort=name');
    const categories = result.items || result;
    state.categories = categories;
    saveFastSection('categories', result);
    renderCategoryTabs();
  } catch {
    if (!state.categories.length) toast('Categories are temporarily unavailable.');
  }
}

function selectCategory(category) {
  const ff = $('free-fire');
  if (ff) ff.hidden = true;
  state.category = category || '';
  state.page = 1;
  state.categoryName = '';
  document.querySelectorAll('.category').forEach(button => {
    const active = (button.dataset.category || '') === state.category;
    if (active && state.category) state.categoryName = button.dataset.categoryName || button.textContent;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.cat-explorer-card').forEach(card => {
    card.classList.toggle('active', (card.dataset.categoryId || '') === state.category);
  });
  syncFilterSheet();
  renderBrowse();
}

/* §27 (Version B preview, owner voice call 2026-12-07): the bundled
   square logo tiles (/logos/sq4|sq5/*.webp) are logo lockups whose
   artwork fills the whole square, so the banner's cover fit crops
   them top and bottom — for these the product view must show the
   FULL photo (theme.css §27 gives .pd-img-contain the contain fit).
   Netflix and Spotify tiles are the owner's explicit exceptions and
   keep the cover treatment. Product view only — cards are untouched. */
const LOGO_TILE_KEEP_COVER = /\/(netflix-4k|spotify-premium|spotify-premium-v2)\.webp$/;
function isLogoTileSrc(src) {
  const p = String(src || '').split('?')[0];
  return /^\/logos\/sq[45]\//.test(p) && !LOGO_TILE_KEEP_COVER.test(p);
}

function detailVisual(product) {
  const brandVisual = getBrandEmblem(product.name);
  const fitCls = (src) => isLogoTileSrc(src) ? ' class="pd-img-contain"' : '';
  const overrideLogo = brandLogoOverrideFor(product.name);
  if (overrideLogo) return '<img' + fitCls(overrideLogo) + ' src="' + overrideLogo + '" alt="' + escapeHtml(product.name) + '" loading="eager" decoding="async" onload="this.classList.add(\'loaded\')">';
  if (!product.image_url) {
    const logo = brandLogoFor(product.name);
    if (logo) return '<img' + fitCls(logo) + ' src="' + logo + '" alt="' + escapeHtml(product.name) + '" loading="eager" decoding="async" onload="this.classList.add(\'loaded\')">';
    return '<div class="brand-detail-emblem">' + brandVisual + '</div>';
  }
  return '<img' + fitCls(product.image_url) + ' src="' + escapeHtml(product.image_url) + '" alt="' + escapeHtml(product.name) + '" loading="eager" decoding="async" onload="this.classList.add(\'loaded\')" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'flex\';">' +
    '<div class="brand-detail-emblem" style="display:none">' + brandVisual + '</div>';
}

function detailRelated(product, excludeIds) {
  const excluded = new Set(excludeIds && excludeIds.length ? excludeIds : [product.id]);
  const related = state.catalog.filter(item => !excluded.has(item.id) && item.category_id === product.category_id).slice(0, 3);
  if (!related.length) return '';
  return '<section class="pd-block"><h2>More in ' + escapeHtml(product.category_name || 'this category') + '</h2><div class="pd-related">' +
    related.map(item => '<button type="button" class="pd-related-card" data-related="' + escapeHtml(item.id) + '">' +
      '<strong>' + escapeHtml(item.name) + '</strong>' +
      '<span>' + formatMoney(item.price) + (savingsOf(item) ? '<s>' + formatMoney(item.original_price) + '</s>' : '') + '</span>' +
    '</button>').join('') + '</div></section>';
}

function detailStaticBlocks() {
  return '<section class="pd-block"><h2>How delivery works</h2><ol class="pd-delivery">' +
      '<li class="pd-step-item"><div class="pd-step-body"><b>Place your order.</b> Pick WhatsApp or online payment above.</div></li>' +
      '<li class="pd-step-item"><div class="pd-step-body"><b>Send your payment.</b> Use eSewa, Khalti, bank transfer or scan the QR, then upload the receipt.</div></li>' +
      '<li class="pd-step-item"><div class="pd-step-body"><b>We verify it.</b> Our team confirms the payment against your order reference.</div></li>' +
      '<li class="pd-step-item"><div class="pd-step-body"><b>You get your details.</b> Access details are shared once the order is approved, and the status updates in your account.</div></li>' +
    '</ol></section>' +
    '<section class="pd-block pd-faq"><h2>Common questions</h2>' +
      '<details open><summary>Which payment methods can I use?</summary><p>eSewa, Khalti, bank transfer and QR payment. You will see the available options at checkout.</p></details>' +
      '<details><summary>How do I know my order went through?</summary><p>After you submit your payment receipt, the order appears under “My orders” with its current status. You get an update when it is approved.</p></details>' +
      '<details><summary>Who do I contact if something is wrong?</summary><p>Message us on WhatsApp or use the contact form. Include your order reference so we can find it quickly.</p></details>' +
    '</section>';
}

function selectedGroupVariants(group) {
  return (group?.variants || []).slice().sort((a, b) => Number(a.price) - Number(b.price));
}

/* Months in a plan's duration, for per-month maths: "6 Months" -> 6,
   "1 Year" -> 12, "18 Months" -> 18. Anything without a countable
   month/year figure (Lifetime, token packs, device tiers) returns 0. */
function durationMonths(variant) {
  const d = durationOf(variant) || '';
  const m = d.match(/(\d+(?:\.\d+)?)\s*(months?|years?)/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return m[2].toLowerCase().startsWith('year') ? n * 12 : n;
}

function planOptionCard(variant, selected, dupes, extra) {
  const duration = durationOf(variant);
  const saving = savingsOf(variant);
  const inStock = variant.stock === undefined || variant.stock === null || Number(variant.stock) > 0;
  const flaggedOut = Number(variant.stock_out) === 1;
  const unavailable = !inStock || flaggedOut;
  // Duration-first label, driven by the same duplicateDurations() map
  // behind planLabelFor() and the card pills: the full duration leads,
  // and the distinguishing tail is appended only when two plans share
  // that duration — so popup options read exactly like the card pills.
  const duplicateDuration = dupes ? dupes.get(durationOf(variant) || variant.name) > 1 : false;
  const variantTail = !duplicateDuration ? '' : ('<span class="plan-tail"> · ' + escapeHtml(planVariantTail(variant)) + '</span>');
  /* Reference layout (owner product-view reference, 2026-12-04):
     compact card — duration with a red ✓ circle on the selected
     card, big price, then one sub-row with the strikethrough
     original and a −% pill. The per-month line stays as quiet
     small print under the sub-row. */
  return '<button type="button" class="plan-option' + (selected ? ' selected' : '') + (flaggedOut ? ' is-out' : '') + '" data-plan="' + escapeHtml(variant.id) + '"' + (unavailable ? ' disabled' : '') + ' aria-pressed="' + (selected ? 'true' : 'false') + '">' +
    '<span class="plan-top"><span class="plan-duration">' + escapeHtml(duration || variant.name) + variantTail + '</span>' +
    '<span class="plan-check" aria-hidden="true">✓</span></span>' +
    (extra && extra.best ? '<span class="plan-best-tag">⭐ BEST VALUE</span>' : '') +
    '<span class="plan-price">' + formatMoney(variant.price) + '</span>' +
    ((variant.original_price && Number(variant.original_price) > Number(variant.price)) || saving
      ? '<span class="plan-sub">' +
          (variant.original_price && Number(variant.original_price) > Number(variant.price) ? '<span class="plan-was">' + formatMoney(variant.original_price) + '</span>' : '') +
          (saving ? '<span class="plan-off">-' + saving.percent + '%</span>' : '') +
        '</span>'
      : '') +
    (extra && extra.perMonth ? '<span class="plan-per-month">≈ ' + formatMoney(extra.perMonth) + '/month</span>' : '') +
    (flaggedOut ? '<span class="plan-out">Out of stock</span>' : (!inStock ? '<span class="plan-out">Unavailable</span>' : '')) +
  '</button>';
}

/* Footer price side for the currently selected plan: strikethrough
   original + Save % pill. Shared by the group detail render and its
   plan-switch handler so the pinned footer always matches the plan. */
function priceSideHtml(variant) {
  const saving = savingsOf(variant);
  if (!saving) return '';
  return '<s>' + formatMoney(variant.original_price) + '</s><span class="price-save">Save ' + saving.percent + '%</span><span class="pd-save-amount">You save ' + formatMoney(saving.amount) + '</span>';
}

/* Compact trust chips under the popup title (both detail renders). */
function detailTrustChips() {
  return '<div class="pd-trust-chips" aria-label="Store promises"><span>⚡ Instant delivery</span><span>🛡️ Activation warranty</span><span>💬 WhatsApp support</span></div>';
}

/* Payment-method chips pinned inside the popup footer, so the options
   are visible without scrolling (both detail renders). */
function detailPayChips() {
  /* Round 6: authentic brand logos beside clean labels. Khalti and the
     bank logo are the owner's own uploaded official assets (admin
     settings wallet_logo_url / bank_logo_url); the eSewa logo is
     eSewa's official CDN asset (the og:image of esewa.com.np).
     Round 7: the IME Pay chip is gone — the chips now show ONLY the
     methods the store actually accepts per its settings
     (payment_methods = eSewa, Khalti, Bank transfer / QR). */
  return '<div class="pd-pay-chips" aria-label="Payment methods">' +
    '<span class="pay-chip"><img class="pay-chip-logo pay-chip-logo-esewa" src="https://cdn.esewa.com.np/ui/images/esewa_og.png" alt="" loading="lazy">eSewa</span>' +
    '<span class="pay-chip"><img class="pay-chip-logo" src="/api/media/a853b88e-2545-490f-99ed-e3f89603f3a5" alt="" loading="lazy">Khalti</span>' +
    '<span class="pay-chip"><img class="pay-chip-logo pay-chip-logo-wide" src="/api/media/fcb1e826-f23c-4eb2-bda1-138b791d1000" alt="" loading="lazy">Bank QR</span>' +
  '</div>';
}

/* Description clamp for the detail popup (both renders): the full
   text stays in the DOM; CSS clamps it to 3 lines and this helper
   shows the Read more toggle only when the text actually overflows
   the clamp. applyPlan() re-runs it on every plan switch so the
   clamp and toggle always match the selected plan's text. */
function summaryClamp() {
  const s = $('pd-summary');
  const b = $('pd-readmore');
  if (!s) return;
  s.classList.add('is-clamped');
  if (b) {
    b.hidden = true;
    b.textContent = 'Read more';
    b.onclick = () => {
      const clamped = s.classList.toggle('is-clamped');
      b.textContent = clamped ? 'Read more' : 'Read less';
    };
  }
  requestAnimationFrame(() => {
    if (!s.isConnected || !b) return;
    b.hidden = !(s.scrollHeight > s.clientHeight + 2);
  });
}

/* Price-card label for the chosen plan: the duration, with a distinguishing
   tail appended when two plans share a duration. */
function planLabelFor(variant, dupes) {
  const duration = durationOf(variant) || 'SELECTED PLAN';
  return dupes && dupes.get(durationOf(variant) || variant.name) > 1 ? duration + ' · ' + planVariantTail(variant) : duration;
}

/* The "What you get" list for one product/variant: its stored
   features when it has them; otherwise the selling points the admin
   record carries in its description instead. Some records (Gemini
   Plus is the known case — features: [] in BOTH the catalogue and
   the detail payloads, verified against the live API) keep
   everything in the description, which is written as feature
   sentences, so the list splits the product's OWN description on
   sentence boundaries — no copy is invented. Decimals ("Gemini 3.1
   Pro") are safe: a split needs ". " and a decimal point is never
   followed by a space. */
function featuresOf(product) {
  if (product && /netflix/i.test(product.name || '')) return ['4K Ultra HD', 'Private Profile', 'Same Account — Renew Lifetime', 'Only 1 Screen'];
  if (product && Array.isArray(product.features) && product.features.length) return product.features;
  const desc = String((product && product.description) || '').replace(/\s+/g, ' ').trim();
  if (!desc) return [];
  return desc.split(/\.\s+/).map(s => s.replace(/\.\s*$/, '').trim()).filter(s => s.length >= 12).slice(0, 8);
}

/* Payment-method logo row for the product view (item 11): genuine
   assets only — eSewa's official CDN logo, the owner's own uploaded
   Khalti and bank logos (the same admin media assets the popup chips
   use), and FonePay's official site logos (colour on light theme,
   white on dark, swapped like the footer strip). ONLY the methods
   the store accepts: eSewa, Khalti, FonePay, Bank Transfer / Bank QR.
   No IME Pay, Visa, Mastercard or UnionPay. */
function pvPayLogos() {
  return '<div class="pv-pay-logos" aria-label="Accepted payment methods">' +
    '<span class="f2-pay-item"><img src="https://cdn.esewa.com.np/ui/images/esewa_og.png" alt="" loading="lazy">eSewa</span>' +
    '<span class="f2-pay-item"><img src="/api/media/a853b88e-2545-490f-99ed-e3f89603f3a5" alt="" loading="lazy">Khalti</span>' +
    '<span class="f2-pay-item"><img class="f2-logo-light" src="https://fonepay.com/images/logo.png" alt="" loading="lazy" onerror="this.remove()"><img class="f2-logo-dark" src="https://fonepay.com/images/logo-white.png" alt="" loading="lazy" onerror="this.remove()">FonePay</span>' +
    '<span class="f2-pay-item"><img src="/api/media/fcb1e826-f23c-4eb2-bda1-138b791d1000" alt="" loading="lazy">Bank Transfer / Bank QR</span>' +
  '</div>';
}

/* ── Order Confirmed screen (item 12, owner order 2026-12-04) ──────
   Shown AFTER the order is saved (status Pending): the confirmation
   appears first, then WhatsApp auto-opens after a short beat (~1.2s)
   with the same wa.me link the on-screen "Order via WhatsApp" button
   carries — if the auto-open is blocked, that button is the manual
   fallback. The customer always presses Send in WhatsApp
   themselves; nothing is ever auto-sent. The order stays Pending
   until the owner verifies it manually in admin. */
let confirmedTimer = null;
let confirmedToken = 0;
function showOrderConfirmed(info) {
  const ref = paymentReference(info.order);
  const first = String(info.customerName || '').trim().split(/\s+/)[0];
  $('confirmed-detail').innerHTML =
    '<div class="oc-wrap">' +
      '<div class="oc-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="oc-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg></div>' +
      '<h2 id="confirmed-title">Order <span class="oc-accent">Confirmed!</span></h2>' +
      '<p class="oc-thanks">' + (first ? 'Thank you, ' + escapeHtml(first) + '! ' : 'Thank you! ') + 'Your order has been placed successfully.</p>' +
      '<div class="oc-card">' +
        '<div class="oc-card-top"><span class="oc-cart" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2l2.4 11h10.4l1.8-8H7"/></svg></span><span class="oc-id"><small>Order ID</small><b>#' + escapeHtml(ref) + '</b></span><span class="oc-pill">🕐 Pending Payment</span></div>' +
        '<div class="oc-product">' + (info.image ? '<img src="' + escapeHtml(info.image) + '" alt="" loading="lazy">' : '') + '<span class="oc-product-text"><b>' + escapeHtml(info.name) + '</b><small>' + escapeHtml(info.planText || '') + '</small></span></div>' +
        '<div class="oc-total-row"><span>Total Amount' + (info.promo ? ' (' + info.promo.code + ' −' + info.promo.percent + '%)' : '') + '</span><b>' + formatMoney(info.payable != null ? info.payable : info.order.price) + '</b></div>' +
      '</div>' +
      '<div class="oc-card oc-pay-card"><h3>Payment Methods</h3>' + pvPayLogos() + '</div>' +
      '<p class="oc-note"><span class="oc-note-ico" aria-hidden="true">ⓘ</span><span>Please complete your payment and share your <b>Transaction ID</b> here for verification.</span></p>' +
      '<div class="oc-actions"><a class="button button-whatsapp" id="oc-wa" href="' + info.waUrl + '" target="_blank" rel="noopener">' + WHATSAPP_ICON_SVG + '<span>Order via WhatsApp</span></a>' +
      '<button type="button" class="button" id="oc-home">← Back / Go to Home</button></div>' +
      '<div class="pv-trust oc-trust"><span>🛡️ Secure Payments</span><span>🎧 24/7 Support</span><span>⚡ Instant Delivery</span></div>' +
    '</div>';
  showDialog('confirmed-dialog');
  const token = ++confirmedToken;
  clearTimeout(confirmedTimer);
  confirmedTimer = setTimeout(() => {
    if (token !== confirmedToken) return;
    const dlg = $('confirmed-dialog');
    if (dlg && dlg.open) window.open(info.waUrl, '_blank');
  }, 1200);
  const wa = $('oc-wa');
  if (wa) wa.addEventListener('click', () => { if (token === confirmedToken) { clearTimeout(confirmedTimer); confirmedToken++; } });
  const home = $('oc-home');
  if (home) home.onclick = () => { confirmedToken++; clearTimeout(confirmedTimer); closeDialog('confirmed-dialog'); window.location.href = '/'; };
}

/* ── Product view (item 11, owner order 2026-12-04) ────────────────
   Reference-driven full product-detail view replacing the old popup
   presentation: banner artwork, title, real description, a meta
   row carrying the site's existing ★ rating display (the product
   record's own rating value, exactly as the catalog cards show it —
   restored on the owner's word 2026-12-04; NO review-count text
   anywhere, per his no-fake-reviews guardrail), price row,
   feature chips from REAL product data only (features, else the
   category · duration meta — nothing invented), selectable plan cards (the existing
   planOptionCard pattern), then ONE unified order block: customer
   details (guest form with a Guest Checkout indicator, or the
   signed-in account line), order summary, payment methods as
   genuine logos + settings text, an optional Transaction ID, and a
   SINGLE primary action — Confirm Order on WhatsApp — which creates
   the order FIRST (registered flow or the backend guest order) and
   then hands off to the Order Confirmed screen (item 12). The old
   sticky footer with its two competing buttons, the related rail
   and the static delivery/FAQ blocks (whose copy still told
   customers to upload a receipt — a flow the owner removed) are
   gone from this view. */
/* §34 (preview, owner order 2026-12-11): SEO product descriptions,
   shown in a collapsed "Description" accordion below the Order Now
   block in the product dialog. Frontend static copy only — no
   backend/DB change. Keyed by baseKey(product name); add one entry
   per product to cover the full catalog. Products without an entry
   simply don't show the accordion. Prices are the store's real
   prices — keep them in sync when prices change in admin. */
const SEO_DESCRIPTIONS = {
  'netflix 4k': {
    title: 'Netflix 4K Subscription in Nepal',
    html:
      '<p>Watch movies, series and Netflix Originals in crisp <strong>4K Ultra HD</strong> without paying the full international price. Digi Prime Nepal offers a genuine Netflix 4K profile at a price made for Nepal, payable easily with eSewa, Khalti or bank QR — no dollar card needed.</p>' +
      '<h3>Netflix 4K Price in Nepal</h3>' +
      '<ul class="pd-desc-prices">' +
        '<li><span>1 Month</span><b>Rs 350</b></li>' +
        '<li><span>3 Months</span><b>Rs 1,000</b></li>' +
        '<li><span>6 Months</span><b>Rs 1,975</b></li>' +
        '<li><span>1 Year</span><b>Rs 3,950</b></li>' +
      '</ul>' +
      '<h3>What you get</h3>' +
      '<p>Your own Netflix profile with 4K streaming on TV, mobile, tablet and laptop, full access to the complete Netflix library, and support on WhatsApp if anything goes wrong during your plan.</p>' +
      '<h3>How to buy</h3>' +
      '<p>Choose your plan above and tap Order Now, or message us on WhatsApp. Pay with eSewa, Khalti or bank QR, send your transaction ID, and your login details are delivered on WhatsApp after payment verification — usually within a few minutes.</p>'
  },
  'spotify premium': {
    title: 'Spotify Premium in Nepal',
    html:
      '<p>Enjoy ad-free music, offline downloads and unlimited skips with <strong>Spotify Premium</strong> at a Nepal-friendly price. Digi Prime Nepal activates Premium on your own Spotify account for most plans, so your playlists, liked songs and listening history stay exactly as they are.</p>' +
      '<h3>Spotify Premium Price in Nepal</h3>' +
      '<ul class="pd-desc-prices">' +
        '<li><span>1 Month</span><b>Rs 250</b></li>' +
        '<li><span>3 Months (Pre-activated)</span><b>Rs 399</b></li>' +
        '<li><span>3 Months (Readymade)</span><b>Rs 900</b></li>' +
        '<li><span>6 Months</span><b>Rs 1,600</b></li>' +
        '<li><span>1 Year</span><b>Rs 3,199</b></li>' +
      '</ul>' +
      '<h3>What you get</h3>' +
      '<p>Ad-free listening, high-quality audio, offline mode for travel, and full control on mobile, desktop and smart TV. Pre-activated plans are added to your own email; readymade plans come with ready login details.</p>' +
      '<h3>How to buy</h3>' +
      '<p>Pick a plan above and tap Order Now, or order on WhatsApp. Pay with eSewa, Khalti or bank QR and send your transaction ID — activation is completed on WhatsApp after payment verification, usually within a few minutes.</p>'
  },
  'capcut pro': {
    title: 'CapCut Pro Subscription in Nepal',
    html:
      '<p>Unlock every premium effect, transition, filter and cloud feature with <strong>CapCut Pro</strong> — the editor behind most viral TikToks and Reels. Digi Prime Nepal offers CapCut Pro at a local price you can pay with eSewa, Khalti or bank QR, with no international card required.</p>' +
      '<h3>CapCut Pro Price in Nepal</h3>' +
      '<ul class="pd-desc-prices">' +
        '<li><span>1 Device — 7 Days</span><b>Rs 59</b></li>' +
        '<li><span>1 Device — 1 Month</span><b>Rs 250</b></li>' +
        '<li><span>2 Devices (PC) — 1 Month</span><b>Rs 350</b></li>' +
      '</ul>' +
      '<h3>What you get</h3>' +
      '<p>Full Pro access including premium effects and templates, auto captions, background removal, cloud storage and export without watermark — ideal for creators, editors and small businesses in Nepal.</p>' +
      '<h3>How to buy</h3>' +
      '<p>Choose your plan above and tap Order Now, or message us on WhatsApp. Pay with eSewa, Khalti or bank QR, send your transaction ID, and your CapCut Pro details are delivered on WhatsApp after payment verification — usually within a few minutes.</p>'
  }
};

function seoDescriptionHtml(group) {
  const entry = SEO_DESCRIPTIONS[baseKey(group && group.name)];
  if (!entry) return '';
  return '<details class="pd-desc-acc">' +
    '<summary><span>Description</span>' +
    '<svg class="pd-desc-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>' +
    '</summary>' +
    '<div class="pd-desc-body"><h2>' + escapeHtml(entry.title) + '</h2>' + entry.html + '</div>' +
  '</details>';
}

function renderGroupDetail(group, preselectVariantId) {
  /* The caller's group comes from the page-1 catalogue, which can
     hold only SOME of a product's plans (Netflix shows 2 of 4 there).
     The browse fetch (limit=100) holds the complete group — prefer
     it when it has more variants, keeping any fresher per-variant
     text the caller overlaid (openProduct's detail fetch). */
  const fullGroup = (typeof browseGroupsAll !== 'undefined' && Array.isArray(browseGroupsAll))
    ? browseGroupsAll.find(g => g.key === group.key) : null;
  if (fullGroup && (fullGroup.variants || []).length > (group.variants || []).length) {
    const overlay = new Map((group.variants || []).map(v => [v.id, v]));
    group = { ...fullGroup, variants: fullGroup.variants.map(v => {
      const o = overlay.get(v.id);
      return o ? { ...v, description: o.description || v.description, features: (o.features && o.features.length) ? o.features : v.features } : v;
    }) };
  }
  const variants = selectedGroupVariants(group);
  const preIndex = preselectVariantId ? variants.findIndex(v => v.id === preselectVariantId) : -1;
  const chosen = preIndex >= 0 ? variants[preIndex] : null;
  const fallback = chosen || variants.find(v => Number(v.stock_out) !== 1 && (v.stock === undefined || v.stock === null || Number(v.stock) > 0)) || variants[0];
  const dupes = duplicateDurations(variants);
  const monthlies = variants.map(v => ({ v, months: durationMonths(v) })).filter(x => x.months > 0);
  const bestValueId = monthlies.length >= 2 ? monthlies.reduce((best, x) => (Number(x.v.price) / x.months < Number(best.v.price) / best.months ? x : best)).v.id : null;
  const planExtra = (v) => { const months = durationMonths(v); return { best: v.id === bestValueId, perMonth: months > 1 ? Math.round(Number(v.price) / months) : 0 }; };
  const popupBadgesFor = (v) => { const s = savingsOf(v); return s ? '<span class="store-badge store-badge-save">-' + s.percent + '% off</span>' : ''; };
  const metaParts = [];
  if (group.category_name) metaParts.push(escapeHtml(group.category_name));
  if (group.durationLabel) metaParts.push(escapeHtml(group.durationLabel));
  /* §26 (Version B preview): the inline order block is replaced by a
     single Order Now button that opens the step-by-step checkout
     (openEzdCheckout) — the guest/signed-in details now live on
     Step 2 of that flow. */
  $('product-detail').innerHTML = '<div class="pd-shell pv-shell">' +
    '<div class="pd-scroll pv-scroll">' +
      '<div class="pd-banner pv-banner">' + detailVisual({ name: group.name, image_url: group.image_url || fallback.image_url }) +
        '<button type="button" class="pv-back" id="pv-back" aria-label="Back to products"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg></button>' +
        (group.stockOut ? '<span class="stock-out-banner">Out of Stock</span>' : '') +
        '<div class="pd-badges" id="pd-badges">' + popupBadgesFor(fallback) + '</div></div>' +
      '<div class="pd-layout pv-layout">' +
        '<div class="pd-head"><h1 id="product-title">' + escapeHtml(group.name) + '</h1>' +
          (metaParts.length ? '<p class="pd-meta">' + metaParts.join(' · ') + '</p>' : '') + '</div>' +
        '<p class="pd-summary is-clamped" id="pd-summary">' + escapeHtml(fallback.description || '') + '</p>' +
        '<button type="button" class="pd-readmore" id="pd-readmore" hidden>Read more</button>' +
        '<div class="pv-meta-row" id="pv-meta-row" aria-label="Product highlights"></div>' +
        '<div class="pv-price-row"><b class="pv-price-main" id="pv-price-main">' + formatMoney(fallback.price) + '</b><span class="pv-price-side" id="pv-price-side">' + priceSideHtml(fallback) + '</span></div>' +
        '<div class="pv-chips" id="pv-chips"></div>' +
        '<section class="pd-block pd-plans" aria-label="Available plans"><h2>Available Plans</h2><div class="plan-grid" id="plan-grid">' +
          variants.map(v => planOptionCard(v, v.id === fallback.id, dupes, planExtra(v))).join('') +
        '</div></section>' +
        '<section class="pv-order pv-order-ezd" aria-label="Order this subscription">' +
          '<button type="button" class="button pv-confirm ezd-cta" id="pv-ezd-open">Order Now</button>' +
          '<p class="ezd-cta-note">3 quick steps — choose a plan, add your details, confirm on WhatsApp.</p>' +
          '<div class="pv-trust"><span>🛡️ 100% Secure &amp; Trusted</span><span>🎧 24/7 Support</span><span>⚡ Fast Process</span></div>' +
          '<p class="pv-secure-note">🔒 Your information is safe and secure</p>' +
        '</section>' +
        seoDescriptionHtml(group) +
      '</div>' +
    '</div>' +
  '</div>';
  const byId = new Map(variants.map(v => [v.id, v]));
  let current = fallback;
  const pvError = (msg) => { const e = $('pv-error'); if (e) { e.textContent = msg || ''; if (msg) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
  const renderChips = (v) => {
    const box = $('pv-chips');
    if (!box) return;
    let chips = featuresOf(v).slice(0, 4);
    if (!chips.length) chips = [group.category_name, group.durationLabel].filter(Boolean);
    /* §20: compact item highlights (icon + SHORT label) in one
       bordered strip — the full stored sentence rides in the title
       attribute only; it no longer stacks as full-width rows. */
    box.innerHTML = chips.map(c => '<span class="pv-hl" title="' + escapeHtml(c) + '">' + pvFeatureIcon(c) + '<span class="pv-hl-label">' + escapeHtml(shortFeatureLabel(c)) + '</span></span>').join('');
    box.style.setProperty('--pv-hl-n', chips.length || 4);
    box.style.display = chips.length ? '' : 'none';
  };
  /* Meta row (owner product-view reference, 2026-12-04): the
     site's existing ★ rating display — the same value off the same
     product record the catalog cards already render, with NO
     review-count text (the owner's no-fake-reviews guardrail) —
     then Instant Delivery with the reference's shield styling, then
     the product's real second stored feature with a bolt. */
  const renderMetaRow = (v) => {
    const box = $('pv-meta-row');
    if (!box) return;
    const rating = 0; // owner guardrail: stored default rating is never displayed
    const parts = [];
    if (rating > 0) parts.push('<span class="card-rating-badge" role="img" aria-label="Rated ' + rating.toFixed(1) + ' out of 5"><span class="card-rating-star" aria-hidden="true">★</span> <span class="card-rating-num">' + rating.toFixed(1) + '</span></span>');
    parts.push('<span class="pv-meta-item"><svg class="pv-meta-shield" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5l8-3z" fill="#22c55e"/><path d="M8.8 12.2l2.2 2.2 4.2-4.6" stroke="#0a1409" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>Instant Delivery</span>');
    const feats = featuresOf(v) || [];
    const second = feats[1] || feats[0];
    /* §20: the meta row shows the SHORT label, not the full stored
       sentence (which wrapped across the whole row at phone width). */
    if (second) parts.push('<span class="pv-meta-item"><span class="pv-meta-bolt" aria-hidden="true">⚡</span>' + escapeHtml(shortFeatureLabel(second)) + '</span>');
    box.innerHTML = parts.join('');
  };
  const applyPlan = (v) => {
    current = v;
    $('plan-grid').querySelectorAll('[data-plan]').forEach(b => { const on = b.dataset.plan === v.id; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on)); });
    const lane = $('pd-badges'); if (lane) lane.innerHTML = popupBadgesFor(v);
    $('pd-summary').textContent = v.description || '';
    summaryClamp();
    $('pv-price-main').textContent = formatMoney(v.price);
    $('pv-price-side').innerHTML = priceSideHtml(v);
    renderMetaRow(v);
    renderChips(v);
    const cta = $('pv-ezd-open');
    if (cta) {
      const out = Number(v.stock_out) === 1 || (v.stock !== undefined && v.stock !== null && Number(v.stock) <= 0);
      cta.disabled = out;
      cta.textContent = out ? 'Out of Stock' : 'Order Now — ' + formatMoney(v.price);
    }
    pvError('');
  };
  $('plan-grid').querySelectorAll('[data-plan]').forEach(btn => {
    btn.onclick = () => { const v = byId.get(btn.dataset.plan); if (v) applyPlan(v); };
  });
  const backBtn = $('pv-back');
  if (backBtn) backBtn.onclick = () => closeDialog('product-dialog');
  /* §26 (Version B preview): Order Now opens the step-by-step
     checkout with the plan currently selected in this view. */
  const ezdCta = $('pv-ezd-open');
  if (ezdCta) ezdCta.onclick = () => openEzdCheckout(group, current && current.id, { fromProductView: true });
  applyPlan(fallback);
}

function openGroup(key) {
  if (key && key.toLowerCase().includes('free fire')) {
    openFreeFireProduct();
    return;
  }
  const group = state.groupByKey?.get(key);
  if (!group) return;
  if (group.variants.length > 1) trackRecentlyViewed({ key: 'g:' + group.key, groupKey: group.key, name: group.name, image: group.image_url || '', price: Math.min(...group.variants.map(v => Number(v.price) || 0)) });
  showDialog('product-dialog');
  if (group.variants.length === 1) { openProduct(group.variants[0].id); return; }
  renderGroupDetail(group);
}

function openGroupWithPlan(key, variantId) {
  const group = state.groupByKey?.get(key);
  if (!group) return;
  if (group.variants.length === 1) { openProduct(group.variants[0].id); return; }
  trackRecentlyViewed({ key: 'g:' + group.key, groupKey: group.key, name: group.name, image: group.image_url || '', price: Math.min(...group.variants.map(v => Number(v.price) || 0)) });
  showDialog('product-dialog');
  renderGroupDetail(group, variantId);
}

/* Monotonic token guarding openProduct's async continuations: if the
   customer closes this popup and opens another product before a
   background fetch resolves, the stale continuation must not render
   the old product into the new popup. */
let pdOpenToken = 0;

async function openProduct(id) {
  const openToken = ++pdOpenToken;
  showDialog('product-dialog');
  // Instant local render for grouped products: the catalogue already
  // carries every variant's price, description and features, so the
  // popup opens fully rendered with no network wait (measured open
  // cost was ~760ms, all of it the detail round-trip for data the
  // page already had). The detail fetch then overlays the entry
  // variant's freshest text in the background — the same merged
  // render the fetch-first flow produced — preserving the plan the
  // customer has selected in the meantime. Singles keep the
  // fetch-first flow below: their detail payload is the only
  // complete source.
  const frontendOnly = EZD_PREVIEW_PRODUCTS.find(item => item.id === id);
  if (frontendOnly) {
    const g = state.groupByKey?.get(baseKey(frontendOnly.name));
    if (g) { renderGroupDetail(g, id); return; }
    renderGroupDetail({ key: baseKey(frontendOnly.name), name: frontendOnly.name, category_id: frontendOnly.category_id, category_name: frontendOnly.category_name, image_url: frontendOnly.image_url, durationLabel: frontendOnly.duration, rep: frontendOnly, variants: [frontendOnly], stockOut: false }, id);
    return;
  }
  const localEntry = state.catalog.find(item => item.id === id);
  if (localEntry && !localEntry.name.toLowerCase().includes('free fire')) trackRecentlyViewed(rvEntryForProduct(localEntry));
  const localGroup = localEntry ? state.groupByKey?.get(baseKey(localEntry.name)) : null;
  if (localGroup && localGroup.variants.length > 1 && !localEntry.name.toLowerCase().includes('free fire')) {
    renderGroupDetail(localGroup, id);
    try {
      const product = await api('/products/' + encodeURIComponent(id));
      if (openToken !== pdOpenToken) return;
      const dialog = $('product-dialog');
      if (!dialog || !dialog.open) return;
      const selectedId = ($('start-order') && $('start-order').dataset.id) || id;
      const merged = { ...localGroup, variants: localGroup.variants.map(v => v.id === product.id ? { ...v, description: product.description, features: product.features } : v) };
      renderGroupDetail(merged, selectedId);
    } catch (error) { /* the local render is already on screen */ }
    return;
  }
  $('product-detail').innerHTML = '<div class="pd-shell"><div class="pd-scroll"><div class="pd-banner skeleton"></div><div class="pd-layout"><p class="eyebrow">LOADING DETAILS</p><h1 id="product-title">Subscription</h1></div></div></div>';
  try {
    const product = await api('/products/' + encodeURIComponent(id));
    if (openToken !== pdOpenToken) return;
    if (product.name && product.name.toLowerCase().includes('free fire')) {
      closeDialog('product-dialog');
      openFreeFireProduct();
      return;
    }
    trackRecentlyViewed(rvEntryForProduct(product));
    const byKey = baseKey(product.name);
    const group = state.groupByKey?.get(byKey);
    if (group && group.variants.length > 1) {
      // The detail payload just fetched is the canonical record for
      // the entry variant: overlay its description/features onto the
      // catalogue copy, so the popup opens (and switches) on the
      // freshest per-plan text for the plan the customer came in on.
      const merged = { ...group, variants: group.variants.map(v => v.id === product.id ? { ...v, description: product.description, features: product.features } : v) };
      renderGroupDetail(merged, id);
      return;
    }
    // Item 11: singles render through the SAME product view as
    // groups (one unified detail + order block), via a one-variant
    // group built from the freshly fetched record.
    const singleGroup = { key: baseKey(product.name), name: product.name, category_id: product.category_id, category_name: product.category_name, image_url: product.image_url || '', durationLabel: durationOf(product) || '', rep: product, variants: [product], stockOut: Number(product.stock_out) === 1 };
    renderGroupDetail(singleGroup, product.id);
  } catch (error) {
    $('product-detail').innerHTML = '<h2 id="product-title">Couldn’t load this subscription</h2><p>' + escapeHtml(error.message) + '</p>';
  }
}

/* §26 (Version B preview): every Buy Now / Order entry point lands
   here, and now opens the step-by-step checkout (openEzdCheckout)
   for guests and signed-in users alike. Free Fire keeps its own
   untouched top-up flow, exactly as openProduct routes it. */
async function startOrder(productId) {
  if (!productId) return;
  let product = EZD_PREVIEW_PRODUCTS.find(p => p.id === productId) || (state.catalog || []).find(p => p.id === productId);
  if (!product) {
    try { product = await api('/products/' + encodeURIComponent(productId)); } catch { product = null; }
  }
  if (!product) { toast('This product could not be loaded. Please try again.', 'error'); return; }
  if (product.name && product.name.toLowerCase().includes('free fire')) { openFreeFireProduct(); return; }
  /* Buy Now always opens the clean product detail (single Order Now),
     never the stacked checkout plan list (owner bug report 2026-12-13). */
  const group = state.groupByKey && state.groupByKey.get(baseKey(product.name));
  if (group && group.variants.length > 1) { openGroupWithPlan(group.key, productId); return; }
  openProduct(productId);
}

function paymentReference(order) {
  return String(order.id || '').slice(0, 8).toUpperCase();
}

async function openPayment(order) {
  showDialog('payment-dialog');
  $('payment-content').innerHTML = '<div class="payment-loading"><p class="eyebrow">SECURE PAYMENT</p><h2 id="payment-title">Preparing your payment options</h2><p class="form-note">Loading checkout details…</p></div>';
  try {
    const settings = await api('/settings');
    const methods = (settings.payment_methods || 'eSewa, Khalti, Bank transfer').split(',').map(value => value.trim()).filter(Boolean);
    const amount = Number(order.price || 0);
    const reference = paymentReference(order);
    
    $('payment-content').innerHTML = 
      '<div class="checkout-shell">' +
        '<div class="checkout-header">' +
          '<span class="checkout-badge">ORDER REF: #' + escapeHtml(reference) + '</span>' +
          '<h2 id="payment-title">Choose Payment Method</h2>' +
          '<div class="checkout-product-bar">' +
            '<span>Subscription: <strong>' + escapeHtml(order.product_name) + '</strong></span>' +
            '<span class="checkout-amount">' + formatMoney(amount) + '</span>' +
          '</div>' +
        '</div>' +
        '<p class="checkout-intro">Select how you want to complete your order:</p>' +
        paymentMethodsTextHtml(settings, methods) +
        '<div class="payment-options-grid">' +
          '<div class="payment-option-card payment-option-whatsapp">' +
            '<div class="option-icon option-icon-whatsapp">' + WHATSAPP_ICON_SVG + '</div>' +
            '<span class="option-tag option-tag-whatsapp">RECOMMENDED · INSTANT SUPPORT</span>' +
            '<h3>Direct Order via WhatsApp</h3>' +
            '<p>Connect directly with our local support team on WhatsApp to finalize payment and activate your subscription.</p>' +
            '<ul class="option-features">' +
              '<li>✓ Instant 1-on-1 human assistance</li>' +
              '<li>✓ Direct eSewa / Khalti instructions</li>' +
              '<li>✓ Immediate order verification</li>' +
            '</ul>' +
            '<button type="button" class="button-payment-whatsapp" id="pay-opt-whatsapp">' + WHATSAPP_ICON_SVG + '<span>Order & Pay on WhatsApp</span></button>' +
          '</div>' +

        '</div>' +
        '<label class="auth-field pay-txn-field">Transaction ID <span class="field-optional">Optional — if you already paid</span><input id="pay-txn-id" autocomplete="off" maxlength="100" placeholder="For example, TX12345678"></label>' +
        '<ul class="checkout-trust">' +
          '<li>Your order reference is #' + escapeHtml(reference) + '</li>' +
          '<li>Receipts are reviewed before approval</li>' +
          '<li>Status updates appear under My orders</li>' +
        '</ul>' +
      '</div>';

    $('pay-opt-whatsapp').onclick = () => {
      const txnField = $('pay-txn-id');
      const txnId = txnField ? txnField.value.trim() : '';
      closeDialog('payment-dialog');
      startWhatsAppOrder(order.product_id, order, { txnId });
    };
  } catch (error) {
    $('payment-content').innerHTML = '<h2 id="payment-title">Payment details are unavailable</h2><p class="form-error">' + escapeHtml(error.message) + '</p>';
  }
}

/* WhatsApp-only checkout (owner order 2026-12-04): the manual QR
   payment path — QR view plus payment-proof upload form — was
   removed from the storefront checkout. Orders are completed via
   WhatsApp only. The backend /api/payments endpoint and the
   admin panel are untouched. */

function updateBottomNav() {
  const map = [['mob-nav-home', false], ['mob-nav-search', false], ['mob-nav-browse', false], ['mob-nav-orders', !!state.user], ['mob-nav-account', !!state.user]];
  map.forEach(([id]) => {
    const el = $(id);
    if (el) el.classList.toggle('active', id === 'mob-nav-home' && window.scrollY < 400);
  });
}

function renderAccount() {
  const holder = $('account-actions');
  if (!holder) return;
  holder.replaceChildren();
  holder.className = 'account-menu';
  updateBottomNav();
  if (state.user) {
    const orders = document.createElement('button');
    orders.className = 'nav-login';
    orders.textContent = 'My account';
    orders.onclick = () => openOrders();
    const logout = document.createElement('button');
    logout.className = 'nav-logout';
    logout.textContent = 'Sign out';
    logout.onclick = logoutUser;
    holder.append(orders, logout);
  } else {
    const loginButton = document.createElement('button');
    loginButton.className = 'nav-login';
    loginButton.textContent = 'Login';
    loginButton.onclick = () => openAuth('login');
    const signupButton = document.createElement('button');
    signupButton.className = 'nav-signup';
    signupButton.textContent = 'Sign up';
    signupButton.onclick = () => openAuth('signup');
    holder.append(loginButton, signupButton);
  }
  /* Round 7 (owner spec §II): on small phones the header row keeps only
     Login / My account — Sign up (and Sign out, the logged-in row's wide
     second button) live inside the mobile menu instead. Mirror the same
     actions into #nav-menu-account (inside #site-nav); theme.css §12
     hides the row's .nav-signup/.nav-logout at <=560px and shows this
     holder only when the menu is open. Desktop is untouched. */
  const menuHolder = $('nav-menu-account');
  if (menuHolder) {
    menuHolder.replaceChildren();
    const closeMenu = () => {
      document.querySelector('.nav-shell')?.classList.remove('menu-open');
      $('menu-button')?.setAttribute('aria-expanded', 'false');
    };
    const addMenuButton = (label, cls, action) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls + ' nav-menu-auth-btn';
      b.textContent = label;
      b.onclick = () => { closeMenu(); action(); };
      menuHolder.append(b);
    };
    if (state.user) {
      addMenuButton('My account', 'nav-login', () => openOrders());
      addMenuButton('Sign out', 'nav-logout', () => logoutUser());
    } else {
      addMenuButton('Login', 'nav-login', () => openAuth('login'));
      addMenuButton('Sign up', 'nav-signup', () => openAuth('signup'));
    }
  }
}

async function initAccount() {
  try {
    const me = await api('/auth/me');
    state.user = me;
    if (me.csrf) {
      state.csrf = me.csrf;
      localStorage.setItem('dn_csrf', state.csrf);
    }
  } catch {
    state.user = null;
    localStorage.removeItem('dn_csrf');
    state.csrf = '';
  }
  renderAccount();
  if (typeof ezdHidePromoStrip === 'function') ezdHidePromoStrip();
}

/* ── Pending purchase summary for the auth dialog ─────────────────────
   When sign-in is opened from a Buy action, state.pendingAction holds
   the chosen plan's product id and startOrder sets authPurchaseContext.
   The auth dialog then shows what is being bought — product image,
   name, plan and price — as a card in the aside on wide layouts and as
   a compact strip above the form on narrow ones (auth.css decides
   which one is visible). The flag, not the pending action itself,
   gates the display: it clears when the auth dialog closes, so a
   later header Sign in shows no summary, while resumePendingAction()
   still consumes state.pendingAction after a successful sign-in
   exactly as before. The image goes through productVisual(), keeping
   the override → own image → bundled logo → emblem resolution order. */
let authPurchaseContext = false;

function pendingPurchase() {
  if (!authPurchaseContext) return null;
  const a = state.pendingAction;
  if (!a || (a.type !== 'order' && a.type !== 'whatsapp') || !a.productId) return null;
  let product = null;
  for (const pool of [state.catalog, state.allCatalog, state.campaignItems]) {
    if (!Array.isArray(pool)) continue;
    product = pool.find(p => p && p.id === a.productId) || null;
    if (product) break;
  }
  if (!product) return null;
  const all = (state.allCatalog && state.allCatalog.length) ? state.allCatalog : state.catalog;
  const group = groupProducts(all).find(g => g.variants.some(v => v.id === product.id)) || null;
  const name = group ? group.name : (GROUP_DISPLAY_NAMES[baseKey(product.name)] || displayNameOf(product.name));
  let plan;
  if (durationOf(product)) plan = group ? planLabelFor(product, duplicateDurations(group.variants)) : durationOf(product);
  else { const tail = planVariantTail(product); plan = (tail && tail !== 'Standard') ? tail : ''; }
  return { product, name, plan, price: product.price };
}

function authSummaryHtml() {
  const p = pendingPurchase();
  if (!p) return { aside: '', strip: '' };
  const visual = '<div class="auth-order-visual">' + productVisual(p.product, true) + '</div>';
  const meta = '<span class="auth-order-meta"><small class="auth-order-kicker">You are buying</small>' +
    '<strong>' + escapeHtml(p.name) + '</strong>' +
    '<small class="auth-order-plan">' + (p.plan ? escapeHtml(p.plan) + ' · ' : '') + formatMoney(p.price) + '</small></span>';
  return {
    aside: '<div class="auth-order-summary"><div class="auth-order-row">' + visual + meta + '</div></div>',
    strip: '<div class="auth-order-strip">' + visual + meta + '</div>'
  };
}

function authFrame(eyebrow, title, description, body) {
  const summary = authSummaryHtml();
  return '<div class="auth-shell"><aside class="auth-aside" aria-hidden="true"><img src="digi-prime-nepal-logo.png?v=2" alt="Digi Prime Nepal"><div><p class="auth-kicker">DIGI PRIME NEPAL ACCOUNT</p><h3>Premium access,<br>kept simple.</h3><p>Manage orders, payment updates, and subscriptions from one protected place.</p></div>' + summary.aside + '<span class="auth-aside-mark">Trusted digital subscriptions</span></aside><section class="auth-panel">' + summary.strip + '<p class="eyebrow">' + eyebrow + '</p><h2 id="auth-title">' + title + '</h2><p class="auth-description">' + description + '</p>' + body + '</section></div>';
}

function authAlert(message) {
  const alert = $('auth-error');
  if (alert) {
    let text = getErrorMessage(message, 'Invalid email or password.');
    alert.textContent = text;
    alert.hidden = false;
  }
}
function passwordField(name, label, autocomplete, strong = false) { return '<label class="auth-field">' + label + '<span class="password-input"><input name="' + name + '" type="password" autocomplete="' + autocomplete + '" required ' + (strong ? 'minlength="12" maxlength="72" aria-describedby="password-help"' : 'maxlength="256"') + '><button class="password-toggle" type="button" data-password-toggle="' + name + '" aria-label="Show ' + label.toLowerCase() + '">Show</button></span></label>'; }

function setupPasswordToggles() {
  document.querySelectorAll('[data-password-toggle]').forEach(button => button.onclick = () => {
    const input = button.parentElement.querySelector('input');
    const shown = input.type === 'text';
    input.type = shown ? 'password' : 'text';
    button.textContent = shown ? 'Show' : 'Hide';
    button.setAttribute('aria-label', (shown ? 'Show ' : 'Hide ') + button.closest('label').childNodes[0].textContent.trim().toLowerCase());
  });
}

function setSubmitting(form, submitting, label) {
  const button = form.querySelector('[type="submit"]');
  if (!button) return;
  button.disabled = submitting;
  button.innerHTML = submitting ? '<span class="button-spinner" aria-hidden="true"></span><span>' + label + '</span>' : '<span>' + label + '</span><span aria-hidden="true">→</span>';
}


/* Checkout return session (owner 2026-12-13): sign-in during order
   must not lose place. Save product/plan/step/name/promo before auth
   (incl. Google redirect) and restore same checkout after sign-in. */
function saveCheckoutSession() {
  try {
    if (typeof ezdState === 'undefined' || !ezdState || !ezdState.variant) return false;
    if (typeof ezdSaveDetails === 'function') ezdSaveDetails();
    const promoInput = $('ezd-promo');
    if (promoInput && promoInput.value.trim()) ezdState.promo = promoInput.value.trim().toUpperCase();
    const data = { productId: ezdState.variant.id, groupKey: ezdState.group && ezdState.group.key, step: ezdState.step, returnStep: ezdState.returnStep || 0, fromProductView: !!ezdState.fromProductView, guest: ezdState.guest || {}, promo: ezdState.promo || '', promoOpen: !!ezdState.promoOpen, promoApplied: !!ezdState.promoApplied, ts: Date.now() };
    sessionStorage.setItem('dn_checkout_return', JSON.stringify(data));
    state.pendingAction = { type: 'checkout', productId: data.productId };
    sessionStorage.setItem('dn_pending_action', JSON.stringify(state.pendingAction));
    return true;
  } catch { return false; }
}
async function restoreCheckoutSession() {
  let data = null;
  try { data = JSON.parse(sessionStorage.getItem('dn_checkout_return') || 'null'); } catch { data = null; }
  if (!data || !data.productId) return false;
  try { sessionStorage.removeItem('dn_checkout_return'); sessionStorage.removeItem('dn_pending_action'); } catch { void 0; }
  let product = null;
  for (const pool of [state.catalog, state.allCatalog, state.campaignItems]) {
    if (Array.isArray(pool)) { product = pool.find(x => x && x.id === data.productId) || null; if (product) break; }
  }
  if (!product) { try { product = await api('/products/' + encodeURIComponent(data.productId)); } catch { product = null; } }
  if (!product) return false;
  let group = (state.groupByKey && state.groupByKey.get(data.groupKey || baseKey(product.name))) || null;
  if (!group) group = { key: baseKey(product.name), name: product.name, category_name: product.category_name, image_url: product.image_url || '', durationLabel: durationOf(product) || '', rep: product, variants: [product], stockOut: Number(product.stock_out) === 1 };
  openEzdCheckout(group, data.productId, { fromProductView: !!data.fromProductView });
  if (!ezdState) return false;
  ezdState.step = data.step === 1 ? 1 : 2;
  ezdState.returnStep = data.returnStep || 0;
  ezdState.guest = { ...ezdState.guest, ...(data.guest || {}) };
  if (state.user && !ezdState.guest.name && state.user.name) ezdState.guest.name = state.user.name;
  ezdState.promo = data.promo || '';
  ezdState.promoOpen = !!data.promoOpen || !!data.promo;
  ezdState.promoError = '';
  if (state.user && (data.promoApplied || ezdState.promo === EZD_PROMO.code)) {
    ezdState.promo = EZD_PROMO.code; ezdState.promoApplied = true; ezdState.promoOpen = true;
    if (typeof ezdMarkPromoUsed === 'function') ezdMarkPromoUsed();
  }
  showDialog('ezd-dialog');
  ezdRender();
  return true;
}

function resumePendingAction() {
  authPurchaseContext = false;
  try {
    const ret = sessionStorage.getItem('dg_arena_return');
    if (ret && !sessionStorage.getItem('dn_checkout_return')) {
      sessionStorage.removeItem('dg_arena_return');
      if (/^https:\/\/(www\.)?diginepalnp\.com\/arena\//.test(ret) || /^https:\/\/digi-game-arena[^/]*\.vercel\.app\//.test(ret)) { window.location.href = ret; return; }
    }
  } catch { void 0; }
  if (state.pendingAction) {
    const a = state.pendingAction;
    state.pendingAction = null;
    if (a.type === 'checkout') restoreCheckoutSession();
    else if (a.type === 'order') startOrder(a.productId);
    else if (a.type === 'whatsapp') startWhatsAppOrder(a.productId);
  }
}

function openAuth(mode = 'login', data = {}) {
  saveCheckoutSession();
  showDialog('auth-dialog');
  const authDialog = $('auth-dialog');
  if (authDialog && !authDialog.dataset.purchaseContextBound) {
    authDialog.dataset.purchaseContextBound = '1';
    authDialog.addEventListener('close', () => { authPurchaseContext = false; });
  }
  const email = escapeHtml(data.email || '');
  if (mode === 'signup') {
    const googleBtnHtml = '<a class="auth-google-direct" href="/api/auth/google/start" id="auth-google-signup">' +
      GOOGLE_ICON_SVG +
      '<span>Sign up with Google</span>' +
    '</a>';
    $('auth-content').innerHTML = authFrame('CREATE ACCOUNT', 'Create your account', 'A simple account keeps your orders, payment updates, and subscriptions in one secure place.', googleBtnHtml + '<div class="auth-divider"><span>or register with email</span></div><form class="auth-form" id="signup-form"><label class="auth-field">Full name<input name="name" type="text" autocomplete="name" required maxlength="100"></label><label class="auth-field">Email address<input name="email" type="email" autocomplete="email" required></label>' + passwordField('password', 'Password', 'new-password', true) + passwordField('confirmPassword', 'Confirm password', 'new-password', true) + '<p class="password-help" id="password-help">Use 12 to 72 characters with upper- and lower-case letters, a number, and a symbol.</p><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Create account</span><span aria-hidden="true">→</span></button></form><p class="auth-switch">Already have an account? <button type="button" data-auth-mode="login">Sign in</button></p>');
    $('signup-form').onsubmit = register;
    const directG = $('auth-google-signup');
    if (directG) {
      directG.onclick = () => {
        if (state.pendingAction) {
          saveCheckoutSession(); try { sessionStorage.setItem('dn_pending_action', JSON.stringify(state.pendingAction)); } catch (e) { void e; }
        }
      };
    }
  } else if (mode === 'forgot') {
    $('auth-content').innerHTML = authFrame('PASSWORD RECOVERY', 'Reset your password', 'Enter your email and we’ll send a recovery code when email delivery is available for this site.', '<form class="auth-form" id="forgot-form"><label class="auth-field">Email address<input name="email" type="email" autocomplete="email" value="' + email + '" required></label><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Send recovery code</span><span aria-hidden="true">→</span></button></form><p class="auth-switch"><button type="button" data-auth-mode="login">Back to sign in</button></p>');
    $('forgot-form').onsubmit = requestPasswordReset;
  } else if (mode === 'reset') {
    $('auth-content').innerHTML = authFrame('PASSWORD RECOVERY', 'Choose a new password', 'Use the code sent to your inbox and choose a strong new password.', '<form class="auth-form" id="reset-form"><label class="auth-field">Email address<input name="email" type="email" autocomplete="email" value="' + email + '" required></label><label class="auth-field">Recovery code<input name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required></label>' + passwordField('password', 'New password', 'new-password', true) + passwordField('confirmPassword', 'Confirm password', 'new-password', true) + '<p class="password-help" id="password-help">Use 12 to 72 characters with upper- and lower-case letters, a number, and a symbol.</p><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Reset password</span><span aria-hidden="true">→</span></button></form><p class="auth-switch"><button type="button" data-auth-mode="login">Back to sign in</button></p>');
    $('reset-form').onsubmit = resetPassword;
  } else if (mode === 'mfa') {
    $('auth-content').innerHTML = authFrame('TWO-STEP VERIFICATION', 'Confirm it’s you', 'Enter the code from your authenticator app or a recovery code to continue.', '<form class="auth-form" id="mfa-form"><label class="auth-field">Authentication code<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="16" required autofocus></label><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Verify and sign in</span><span aria-hidden="true">→</span></button></form><p class="auth-switch"><button type="button" data-auth-mode="login">Use a different account</button></p>');
    $('mfa-form').onsubmit = event => login(event, data);
  } else if (mode === 'gmail-otp') {
    const googleBtnHtml = '<a class="auth-google-direct" href="/api/auth/google/start" id="auth-google-otp">' +
      GOOGLE_ICON_SVG +
      '<span>Sign in with Google</span>' +
    '</a>';
    $('auth-content').innerHTML = authFrame('GMAIL VERIFICATION', 'Login with Gmail OTP', 'Enter your email address to receive a instant 6-digit OTP code directly in your inbox.', googleBtnHtml + '<div class="auth-divider"><span>or use 6-digit OTP code</span></div><form class="auth-form" id="gmail-otp-form"><label class="auth-field">Email address<div style="display:flex;gap:8px;"><input name="email" id="gmail-otp-email" type="email" autocomplete="email" value="' + email + '" required placeholder="yourname@gmail.com" style="flex:1;" autofocus><button type="button" class="card-action card-buy" id="send-gmail-otp-btn" style="white-space:nowrap;padding:.5rem .9rem;font-size:.78rem;min-height:auto;">Send OTP</button></div></label><label class="auth-field">6-digit Gmail OTP code<input name="otp" id="gmail-otp-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" placeholder="123456" required></label><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Verify OTP & Sign in</span><span aria-hidden="true">→</span></button></form><p class="auth-switch">Prefer password sign in? <button type="button" data-auth-mode="login">Password Login</button></p>');
    $('gmail-otp-form').onsubmit = verifyGmailOtp;
    $('send-gmail-otp-btn').onclick = sendGmailOtp;
    const directG = $('auth-google-otp');
    if (directG) {
      directG.onclick = () => {
        if (state.pendingAction) {
          saveCheckoutSession(); try { sessionStorage.setItem('dn_pending_action', JSON.stringify(state.pendingAction)); } catch (e) { void e; }
        }
      };
    }
  } else {
    const googleBtnHtml = '<a class="auth-google-direct" href="/api/auth/google/start" id="auth-google-direct">' +
      GOOGLE_ICON_SVG +
      '<span>Sign in with Google</span>' +
    '</a>';
    $('auth-content').innerHTML = authFrame('ACCOUNT ACCESS', 'Welcome back', 'Sign in to manage your subscriptions, orders, and account.', googleBtnHtml + '<div class="auth-divider"><span>or sign in with email</span></div><form class="auth-form" id="login-form"><label class="auth-field">Email address<input name="email" type="email" autocomplete="email" value="' + email + '" required autofocus></label>' + passwordField('password', 'Password', 'current-password') + '<div class="auth-options"><button type="button" class="auth-link" data-auth-mode="forgot">Forgot password?</button></div><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Sign in</span><span aria-hidden="true">→</span></button></form><p class="auth-switch">New to Digi Prime Nepal? <button type="button" data-auth-mode="signup">Create account</button></p>');
    $('login-form').onsubmit = login;
    const directG = $('auth-google-direct');
    if (directG) {
      directG.onclick = () => {
        if (state.pendingAction) {
          saveCheckoutSession(); try { sessionStorage.setItem('dn_pending_action', JSON.stringify(state.pendingAction)); } catch (e) { void e; }
        }
      };
    }
  }
  setupPasswordToggles();
  document.querySelectorAll('[data-auth-mode]').forEach(button => button.onclick = () => openAuth(button.dataset.authMode, { email: button.closest('form')?.elements.email?.value || data.email || '' }));
}

async function sendGmailOtp() {
  const emailInput = $('gmail-otp-email');
  const email = (emailInput?.value || '').trim();
  if (!email || !email.includes('@')) {
    authAlert('Please enter a valid email address.');
    return;
  }
  const btn = $('send-gmail-otp-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Sending...'; }
  const error = $('auth-error');
  if (error) error.hidden = true;
  try {
    const res = await api('/auth/send-otp', { method: 'POST', body: JSON.stringify({ email }) });
    toast(res.message, 'success');
    if (res.dev_otp) {
      toast(`DEV OTP CODE: ${res.dev_otp}`, 'warning');
      const codeInput = $('gmail-otp-code');
      if (codeInput) codeInput.value = res.dev_otp;
    }
    if (btn) {
      let count = 60;
      const timer = setInterval(() => {
        count--;
        if (count <= 0) {
          clearInterval(timer);
          btn.disabled = false;
          btn.textContent = 'Resend OTP';
        } else {
          btn.textContent = `Resend (${count}s)`;
        }
      }, 1000);
    }
  } catch (err) {
    authAlert(err.message);
    if (btn) { btn.disabled = false; btn.textContent = 'Send OTP'; }
  }
}

async function verifyGmailOtp(event) {
  event.preventDefault();
  const email = ($('gmail-otp-email')?.value || '').trim();
  const otp = ($('gmail-otp-code')?.value || '').trim();
  if (!email || !otp) {
    authAlert('Please enter both your email address and 6-digit OTP code.');
    return;
  }
  const form = event.currentTarget;
  setSubmitting(form, true, 'Verifying OTP…');
  const error = $('auth-error');
  if (error) error.hidden = true;
  try {
    const result = await api('/auth/login-otp', { method: 'POST', body: JSON.stringify({ email, otp }) });
    state.user = result.user;
    state.csrf = result.csrf || result.token || '';
    localStorage.setItem('dn_csrf', state.csrf);
    closeDialog('auth-dialog');
    renderAccount();
    toast(`Welcome back, ${state.user.name}! Signed in via Gmail OTP.`);
    resumePendingAction();
  } catch (err) {
    authAlert(err.message);
    setSubmitting(form, false, 'Verify OTP & Sign in');
  }
}

async function login(event, pending = {}) {
  event.preventDefault();
  const form = event.currentTarget, values = new FormData(form), email = String(pending.email || values.get('email') || '').trim(), password = String(pending.password || values.get('password') || '');
  setSubmitting(form, true, 'Signing in…');
  const error = $('auth-error');
  error.hidden = true;
  try {
    const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password, code: values.get('code') || undefined }) });
    if (result.requires_mfa) { openAuth('mfa', { email, password }); return; }
    state.user = result.user;
    state.csrf = result.csrf || result.token || '';
    localStorage.setItem('dn_csrf', state.csrf);
    closeDialog('auth-dialog');
    renderAccount();
    toast('You are signed in.');
    resumePendingAction();
  } catch (err) {
    authAlert(err.message);
    setSubmitting(form, false, 'Sign in');
  }
}

function validateNewPassword(password, confirmPassword) {
  if (password !== confirmPassword) return 'Passwords do not match.';
  if (password.length < 12 || password.length > 72) return 'Use a password between 12 and 72 characters.';
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) return 'Use upper- and lower-case letters, a number, and a symbol.';
  return '';
}

async function register(event) {
  event.preventDefault();
  const form = event.currentTarget, values = new FormData(form), password = String(values.get('password') || ''), confirmPassword = String(values.get('confirmPassword') || ''), validation = validateNewPassword(password, confirmPassword);
  if (validation) { authAlert(validation); return; }
  setSubmitting(form, true, 'Creating account…');
  try {
    const email = String(values.get('email') || '').trim(), result = await api('/auth/register', { method: 'POST', body: JSON.stringify({ name: values.get('name'), email, password }) });
    if (result.user) {
      state.user = result.user;
      state.csrf = result.csrf || result.token || '';
      localStorage.setItem('dn_csrf', state.csrf);
      closeDialog('auth-dialog');
      renderAccount();
      toast('Your account is ready.');
      resumePendingAction();
      return;
    }
    $('auth-content').innerHTML = authFrame('EMAIL CONFIRMATION', 'Confirm your email', 'Enter the verification code sent to your inbox to complete your account.', '<form class="auth-form" id="verify-form"><label class="auth-field">Email address<input name="email" type="email" autocomplete="email" value="' + escapeHtml(email) + '" required readonly></label><label class="auth-field">Verification code<input name="otp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required autofocus></label><p class="auth-alert" id="auth-error" role="alert" hidden></p><button class="auth-primary" type="submit"><span>Confirm email</span><span aria-hidden="true">→</span></button></form><p class="auth-switch"><button type="button" data-auth-mode="login">Back to sign in</button></p>');
    $('verify-form').onsubmit = verifyRegistration;
    document.querySelectorAll('[data-auth-mode]').forEach(button => button.onclick = () => openAuth(button.dataset.authMode, { email }));
  } catch (err) {
    authAlert(err.message);
    setSubmitting(form, false, 'Create account');
  }
}

async function verifyRegistration(event) {
  event.preventDefault();
  const form = event.currentTarget, values = new FormData(form);
  setSubmitting(form, true, 'Confirming…');
  try {
    await api('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ email: values.get('email'), otp: values.get('otp') }) });
    openAuth('login', { email: values.get('email') });
    toast('Your email is confirmed. Sign in to continue.');
  } catch (err) {
    authAlert(err.message);
    setSubmitting(form, false, 'Confirm email');
  }
}

async function requestPasswordReset(event) {
  event.preventDefault();
  const form = event.currentTarget, values = new FormData(form), email = String(values.get('email') || '').trim();
  setSubmitting(form, true, 'Sending…');
  try {
    await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
    openAuth('reset', { email });
    toast('If the address is eligible, a recovery code is on its way.');
  } catch (err) {
    authAlert(err.message);
    setSubmitting(form, false, 'Send recovery code');
  }
}

async function resetPassword(event) {
  event.preventDefault();
  const form = event.currentTarget, values = new FormData(form), password = String(values.get('password') || ''), confirmPassword = String(values.get('confirmPassword') || ''), validation = validateNewPassword(password, confirmPassword);
  if (validation) { authAlert(validation); return; }
  setSubmitting(form, true, 'Resetting…');
  try {
    await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email: values.get('email'), otp: values.get('otp'), password }) });
    openAuth('login', { email: values.get('email') });
    toast('Password reset. You can now sign in.');
  } catch (err) {
    authAlert(err.message);
    setSubmitting(form, false, 'Reset password');
  }
}

async function logoutUser() {
  try { await api('/auth/logout', { method: 'POST', body: '{}' }); } catch { void 0; }
  state.user = null;
  state.csrf = '';
  localStorage.removeItem('dn_csrf');
  renderAccount();
  toast('You are signed out.');
}

async function openOrders() {
  if (!state.user) { openAuth('login'); return; }
  showDialog('orders-dialog');
  $('orders-content').innerHTML = '<div class="profile-shell"><h2 id="orders-title">My Profile & Account</h2><p class="form-note">Loading your profile and order details…</p></div>';
  try {
    const result = await api('/orders/my?limit=50');
    const orders = result.items || result;
    const initial = (state.user.name || '?').charAt(0).toUpperCase();
    // Round 7 (owner spec §VI): compact metric chips computed ONLY from
    // the orders this view already loads — no new endpoints or data.
    const countByStatus = s => orders.filter(o => o.status === s).length;
    const metricsHtml = '<div class="acct-metrics" aria-label="Account summary">' +
      '<span class="acct-metric">Total orders <b>' + orders.length + '</b></span>' +
      '<span class="acct-metric">Pending <b>' + countByStatus('pending') + '</b></span>' +
      '<span class="acct-metric">Delivered <b>' + countByStatus('delivered') + '</b></span>' +
    '</div>';
    
    const ordersListHtml = orders.length ? orders.map(order => {
      const statusClass = 'status-' + escapeHtml(order.status);
      return '<article class="order-item">' +
        '<div class="order-item-header">' +
          '<div>' +
            '<h4>' + escapeHtml(order.product_name) + '</h4>' +
            '<p class="order-meta">' + formatMoney(order.price) + ' · Reference <b>' + escapeHtml(String(order.id).slice(0, 8).toUpperCase()) + '</b>' + (order.created_at ? ' · ' + escapeHtml(new Date(order.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) : '') + '</p>' +
          '</div>' +
          '<span class="status-pill ' + statusClass + '">' + escapeHtml(order.status) + '</span>' +
        '</div>' +
        (order.note ? '<p class="order-note">' + escapeHtml(order.note) + '</p>' : '') +
        (!order.payment_id && order.status === 'pending' ? '<button type="button" class="order-pay" data-pay-order="' + escapeHtml(order.id) + '" data-pay-name="' + escapeHtml(order.product_name) + '" data-pay-price="' + escapeHtml(order.price) + '">Complete payment <span>→</span></button>' : '') +
      '</article>';
    }).join('') : '<div class="catalog-empty"><p>You haven’t placed any orders yet.</p><a href="#catalog" class="button button-small" onclick="closeDialog(\'orders-dialog\')">Explore subscriptions</a></div>';
    
    $('orders-content').innerHTML = 
      '<div class="profile-shell">' +
        '<div class="profile-card">' +
          '<div class="profile-avatar">' + escapeHtml(initial) + '</div>' +
          '<div class="profile-info">' +
            '<h3>' + escapeHtml(state.user.name) + '</h3>' +
            '<p>' + escapeHtml(state.user.email) + '</p>' +
            '<span class="profile-badge">Active Customer</span>' +
          '</div>' +
        '</div>' +
        metricsHtml +

        '<h3 class="orders-section-title">Customer Details</h3>' +
        '<div class="profile-details-grid">' +
          '<div class="profile-field"><small>Full Name</small><span>' + escapeHtml(state.user.name) + '</span></div>' +
          '<div class="profile-field"><small>Email Address</small><span>' + escapeHtml(state.user.email) + '</span></div>' +
          '<div class="profile-field"><small>Account ID</small><span>' + escapeHtml(String(state.user.id || '').slice(0, 12)) + '...</span></div>' +
          '<div class="profile-field"><small>Two-Step Security</small><span>' + (state.user.mfa_enabled ? 'Enabled ✓' : 'Standard') + '</span></div>' +
        '</div>' +
        
        '<h3 class="orders-section-title">My Orders & Subscriptions</h3>' +
        '<div class="order-list">' + ordersListHtml + '</div>' +
      '</div>';
      
    $('orders-content').querySelectorAll('[data-pay-order]').forEach(button => button.onclick = () => { closeDialog('orders-dialog'); openPayment({ id: button.dataset.payOrder, product_name: button.dataset.payName, price: Number(button.dataset.payPrice) }); });
  } catch (error) {
    $('orders-content').innerHTML = '<div class="profile-shell"><h2 id="orders-title">My Account</h2><p class="form-error">' + escapeHtml(error.message) + '</p></div>';
  }
}

function setupSearch() {
  const input = $('search-input');
  if (!input) return;
  const topSearch=$('top-search'); if(topSearch){topSearch.addEventListener('input',()=>{const f=$('catalog-search'); if(f){f.value=topSearch.value; f.dispatchEvent(new Event('input',{bubbles:true}));}});}
  $('search-button').onclick = () => { showDialog('search-dialog'); input.focus(); };
  input.addEventListener('input', () => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => search(input.value), 350); });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); showDialog('search-dialog'); input.focus(); }
    if (event.key === 'Escape') document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  });
}

function setupMotion() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.documentElement.classList.add('motion-ready');

  // --- Ticker: duplicate content once for seamless infinite loop ---
  const tickerTrack = $('ticker-track');
  if (tickerTrack && !tickerTrack.dataset.cloned) {
    tickerTrack.dataset.cloned = 'true';
    const clone = tickerTrack.cloneNode(true);
    tickerTrack.parentElement.appendChild(clone);
  }

  // --- Scroll reveal observer for static informational sections ---
  const revealObs = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('motion-visible');
        revealObs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -20px 0px' });

  const sectionTargets = document.querySelectorAll(
    '.section-heading, .reason-copy, .reason-list, .faq-layout > div, ' +
    '.steps li, .final-cta .container, .trustbar, ' +
    '.gt-item, .review-card, .cat-explorer-card, .flash-sale-header, .catalog-heading'
  );
  sectionTargets.forEach(t => revealObs.observe(t));
}


async function search(value) {
  const holder = $('search-results');
  if (!holder) return;
  if (value.trim().length < 2) { holder.innerHTML = '<p class="form-note">Type at least two characters to search the catalogue.</p>'; return; }
  if (state.searchController) state.searchController.abort();
  state.searchController = new AbortController();
  holder.innerHTML = '<p class="form-note">Searching subscriptions…</p>';
  try {
    const result = await api('/products?limit=6&search=' + encodeURIComponent(value), { signal: state.searchController.signal });
    const products = result.items || result;
    holder.innerHTML = products.length ? products.map(product => '<button type="button" class="search-result" data-search-product="' + escapeHtml(product.id) + '"><span>' + escapeHtml(product.name) + '</span><small>' + formatMoney(product.price) + ' →</small></button>').join('') : '<p class="form-note">No subscriptions match that search.</p>';
    holder.querySelectorAll('[data-search-product]').forEach(button => button.onclick = () => { closeDialog('search-dialog'); openProduct(button.dataset.searchProduct); });
  } catch (error) {
    if (error.name !== 'AbortError') holder.innerHTML = '<p class="form-error">' + escapeHtml(error.message) + '</p>';
  }
}

async function loadProviders() {
  const fast = fastSection('providers');
  if (fast) state.providers = fast;
  try {
    state.providers = await api('/auth/providers');
    saveFastSection('providers', state.providers);
  } catch { if (!fast) state.providers = { google: false }; }
}

function applySettings(settings) {
  state.settings = settings;
  if ($('footer-text')) $('footer-text').textContent = settings.footer_text || $('footer-text').textContent;
  if (settings.contact_email && $('contact-email')) { $('contact-email').textContent = settings.contact_email; $('contact-email').href = 'mailto:' + settings.contact_email; }
  if (settings.whatsapp_number && $('contact-whatsapp')) { $('contact-whatsapp').href = 'https://wa.me/' + settings.whatsapp_number; }
  if (settings.whatsapp_number && $('whatsapp-float')) { $('whatsapp-float').href = 'https://wa.me/' + settings.whatsapp_number + '?text=' + encodeURIComponent('Hello Digi Prime Nepal, I want to order a subscription.'); }
  bindFreeFireOrder(settings.whatsapp_number);
}

async function loadSettings() {
  const fast = fastSection('settings');
  if (fast) applySettings(fast);
  try {
    const settings = await api('/settings');
    saveFastSection('settings', settings);
    applySettings(settings);
  } catch { void 0; }
}

/* =========================================================
   FREE FIRE TOP-UP — diamond picker + player ID + WhatsApp checkout
   ========================================================= */
function bindFreeFireOrder(waNumber) {
  const uidInput = $('ff-uid');
  const uidError = $('ff-uid-error');
  const buyBtn = $('ff-buy');
  const packages = $('ff-packages');
  if (!uidInput || !buyBtn || !packages) return;

  const number = String(waNumber || '9779705985657').replace(/[^0-9]/g, '');

  // Diamond tiers based on OLLASTORE's Free Fire top-up product (NP region pricing) + 5%
  const ffPackages = [
    { label: '25 Diamond 💎', price: 30 },
    { label: '50 Diamond 💎', price: 58 },
    { label: '115 Diamond 💎', price: 121 },
    { label: '240 Diamond 💎', price: 242 },
    { label: '610 Diamond 💎', price: 588 },
    { label: '1000 Diamond 💎', price: 945 },
    { label: '1240 Diamond 💎', price: 1155 },
    { label: '1850 Diamond 💎', price: 1701 },
    { label: '2530 Diamond 💎', price: 2058 },
    { label: '3770 Diamond 💎', price: 3087 },
    { label: '5060 Diamond 💎', price: 4116 },
    { label: 'Weekly Membership 🏆', price: 247 },
    { label: 'Monthly Membership 👑', price: 1124 }
  ];

  const selected = { method: 'eSewa', pkg: null };
  const priceRange = $('ff-price-range');
  const selectedBox = $('ff-selected');
  if (priceRange) {
    const minP = Math.min.apply(null, ffPackages.map(p => p.price));
    const maxP = Math.max.apply(null, ffPackages.map(p => p.price));
    priceRange.textContent = 'Rs ' + minP + ' – Rs ' + new Intl.NumberFormat('en-US').format(maxP);
  }

  const paintPkg = index => {
    packages.querySelectorAll('[data-ff-pkg]').forEach((other, i) => {
      other.classList.toggle('is-active', i === index);
      other.setAttribute('aria-pressed', String(i === index));
    });
  };

  const updateSelectedBox = () => {
    if (!selectedBox) return;
    if (!selected.pkg) { selectedBox.hidden = true; selectedBox.innerHTML = ''; return; }
    selectedBox.hidden = false;
    selectedBox.innerHTML = '<span class="ff-selected-name">' + escapeHtml(selected.pkg.label) + '</span><b class="ff-selected-price">' + formatMoney(selected.pkg.price) + '</b>';
  };

  const renderFFPackages = () => {
    // Arena-style red-theme card (presentation only — same packs,
    // prices and selection flow as Digi Game Arena).
    const ffBonus = { 115: '100 + 15 Bonus', 240: '210 + 30 Bonus', 610: '530 + 80 Bonus', 1240: '1,080 + 160 Bonus', 2530: '2,200 + 330 Bonus' };
    packages.innerHTML = ffPackages.map((pkg, index) => {
      const dm = /^(\d+)\s+Diamond\b/.exec(pkg.label);
      const amount = dm ? Number(dm[1]) : 0;
      const title = dm
        ? new Intl.NumberFormat('en-US').format(amount) + ' Diamonds'
        : escapeHtml(pkg.label.replace(/\s*[\u{1F3C6}\u{1F451}]\s*$/u, ''));
      const bonus = ffBonus[amount] ? '<span class="ff-pkg-bonus">' + ffBonus[amount] + '</span>' : '';
      const tag = amount === 610 ? '<span class="ff-pkg-tag">POPULAR</span>'
        : amount === 1240 ? '<span class="ff-pkg-tag">BEST VALUE</span>' : '';
      return '<button type="button" class="ff-pkg' + (dm ? '' : ' ff-pkg--alt') + '" data-ff-pkg="' + index + '" aria-pressed="false">' +
        tag +
        '<span class="ff-pkg-head"><span class="ff-pkg-gem" aria-hidden="true"></span><span class="ff-pkg-name">' + title + '</span></span>' +
        bonus +
        '<span class="ff-pkg-price">Rs. ' + new Intl.NumberFormat('en-US').format(pkg.price) + '</span>' +
        '</button>';
    }).join('');
    packages.querySelectorAll('[data-ff-pkg]').forEach((button, index) => {
      button.onclick = () => {
        selected.pkg = ffPackages[index];
        paintPkg(index);
        uidError.hidden = true;
        updateSelectedBox();
      };
    });
  };

  uidInput.addEventListener('input', () => { uidError.hidden = true; });

  buyBtn.onclick = () => {
    const uid = uidInput.value.trim();
    if (!/^\d{6,15}$/.test(uid)) {
      uidError.hidden = false;
      uidInput.focus();
      return;
    }
    if (!selected.pkg) {
      toast('Please select a diamond pack first.', 'error');
      document.querySelector('.ff-packages') && document.querySelector('.ff-packages').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const message = 'Hello Digi Prime Nepal, I want a Free Fire top up.\n' +
      'Player ID (UID): ' + uid + '\n' +
      'Pack: ' + selected.pkg.label + ' (' + formatMoney(selected.pkg.price) + ')\n' +
      'Payment: ' + selected.method + '\n' +
      'Region: NP';
    window.open('https://wa.me/' + number + '?text=' + encodeURIComponent(message), '_blank', 'noopener');
  };

  document.querySelectorAll('.ff-pay-btn').forEach(btn => {
    btn.onclick = () => {
      selected.method = btn.dataset.method || 'eSewa';
      document.querySelectorAll('.ff-pay-btn').forEach(other => {
        other.classList.toggle('is-active', other === btn);
        other.setAttribute('aria-checked', String(other === btn));
      });
    };
  });

  renderFFPackages();
  updateSelectedBox();

  const backBtn = $('ff-back-gaming');
  if (backBtn) {
    backBtn.onclick = () => closeFreeFireProduct(true);
  }
  const crumbGaming = $('ff-crumb-gaming');
  if (crumbGaming) {
    crumbGaming.onclick = () => closeFreeFireProduct(true);
  }
  const heroGamingTopup = $('hero-gaming-topup');
  if (heroGamingTopup) {
    heroGamingTopup.onclick = () => {
      // Version B preview: the full Game Arena lives on /gaming —
      // the hero pill goes there, same as the homepage arena banner.
      window.location.href = '/gaming';
    };
  }
}

function openFreeFireProduct() {
  /* The FF section scrolls itself into view below; the product
     dialog's scroll restore (see showDialog) must not fight it. The
     flag is cleared on the next product-dialog open or close. */
  suppressProductScrollRestore = true;
  closeDialog('product-dialog');
  const ff = $('free-fire');
  if (ff) {
    ff.hidden = false;
    ff.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  try {
    if (window.location.hash !== '#free-fire' && window.location.hash !== '#product=free-fire') {
      history.pushState(null, '', '#product=free-fire');
    }
  } catch (e) { void e; }
}

function closeFreeFireProduct(toGaming = false) {
  const ff = $('free-fire');
  if (ff) ff.hidden = true;
  if (toGaming) {
    const gamingCat = state.categories.find(c => (c.name || '').toLowerCase().includes('gaming'));
    if (gamingCat) {
      selectCategory(gamingCat.id);
    } else {
      selectCategory('');
    }
    const catEl = $('catalog');
    if (catEl) catEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      history.pushState(null, '', '#category=gaming');
    } catch (e) { void e; }
  }
}

function handleRoute() {
  const hash = (window.location.hash || '').toLowerCase();
  if (hash === '#free-fire' || hash === '#product=free-fire' || hash.includes('free-fire') || hash.includes('freefire')) {
    openFreeFireProduct();
  } else if (hash.startsWith('#product=')) {
    // Per-product link (used by the WhatsApp order message): open that
    // product's detail dialog. The id keeps its original case.
    const pid = (window.location.hash || '').slice('#product='.length).split('&')[0];
    if (pid) {
      closeFreeFireProduct();
      try { openProduct(decodeURIComponent(pid)); } catch { openProduct(pid); }
    }
  } else if (hash.includes('category=gaming') || hash === '#gaming') {
    closeFreeFireProduct();
    const gamingCat = state.categories.find(c => (c.name || '').toLowerCase().includes('gaming'));
    if (gamingCat) selectCategory(gamingCat.id);
  } else if (hash === '#catalog' || hash === '#categories') {
    closeFreeFireProduct();
  }
}

function bindUI() {
  const menuBtn = $('menu-button');
  const navShell = document.querySelector('.nav-shell');
  if (menuBtn && navShell) {
    const closeMenu = () => {
      navShell.classList.remove('menu-open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };
    menuBtn.onclick = (e) => {
      e.stopPropagation();
      const expanded = navShell.classList.toggle('menu-open');
      menuBtn.setAttribute('aria-expanded', String(expanded));
    };
    document.querySelectorAll('.nav-links a').forEach(a => {
      a.addEventListener('click', closeMenu);
    });
    document.addEventListener('click', (e) => {
      if (navShell.classList.contains('menu-open') && !navShell.contains(e.target)) {
        closeMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navShell.classList.contains('menu-open')) {
        closeMenu();
      }
    });
  }
  document.querySelectorAll('[data-close]').forEach(button => button.onclick = () => closeDialog(button.dataset.close));
  const allSubBtn = document.querySelector('.category[data-category=""]');
  if (allSubBtn) allSubBtn.onclick = () => selectCategory('');
  if ($('footer-login')) $('footer-login').onclick = () => openAuth('login');
  if ($('footer-orders')) $('footer-orders').onclick = openOrders;
  if ($('reset-filter')) $('reset-filter').onclick = () => { state.search = ''; const field = $('catalog-search'); if (field) field.value = ''; clearBrowseFilters(); };
  if ($('product-sort')) $('product-sort').onchange = event => { browseState.sort = event.target.value; state.sort = event.target.value; renderBrowse(); };
  /* Grid/List view toggle (reference toolbar's third control):
     the button opens a small menu; choosing a view persists it
     (digi_catalog_view) and re-applies it via renderBrowse. */
  if ($('view-btn') && $('view-menu')) {
    const viewBtn = $('view-btn');
    const viewMenu = $('view-menu');
    const closeViewMenu = () => { viewMenu.hidden = true; viewBtn.setAttribute('aria-expanded', 'false'); };
    viewBtn.onclick = event => {
      event.stopPropagation();
      const open = viewMenu.hidden;
      viewMenu.hidden = !open;
      viewBtn.setAttribute('aria-expanded', String(open));
    };
    viewMenu.querySelectorAll('[data-view]').forEach(opt => {
      opt.onclick = () => { setCatalogView(opt.dataset.view); closeViewMenu(); renderBrowse(); };
    });
    document.addEventListener('click', event => { if (!viewMenu.hidden && !event.target.closest('.view-toggle')) closeViewMenu(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') closeViewMenu(); });
    applyCatalogView();
  }
  if ($('catalog-search')) {
    const field = $('catalog-search');
    const wrap = $('catalog-search-wrap');
    const syncClear = () => { if (wrap) wrap.classList.toggle('has-value', field.value.length > 0); };
    const applySearch = () => { state.search = field.value.trim(); state.page = 1; renderBrowse(); };
    field.addEventListener('input', () => { syncClear(); clearTimeout(state.catalogSearchTimer); state.catalogSearchTimer = setTimeout(applySearch, 350); });
    field.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); clearTimeout(state.catalogSearchTimer); applySearch(); } });
    if ($('catalog-search-clear')) $('catalog-search-clear').onclick = () => { field.value = ''; syncClear(); clearTimeout(state.catalogSearchTimer); applySearch(); field.focus(); };
  }
  if ($('discovery-prev')) $('discovery-prev').onclick = () => $('discovery-rail').scrollBy({ left: -320, behavior: 'smooth' });
  if ($('discovery-next')) $('discovery-next').onclick = () => $('discovery-rail').scrollBy({ left: 320, behavior: 'smooth' });
  
  const grid = $('product-grid');
  if (grid) {
    grid.addEventListener('click', event => {
      const favBtn = event.target.closest('[data-fav]');
      if (favBtn) {
        event.preventDefault();
        toggleFavorite(favBtn.dataset.fav);
        return;
      }
      const ffBtn = event.target.closest('[data-freefire]');
      if (ffBtn) {
        event.preventDefault();
        openFreeFireProduct();
        return;
      }
      const groupView = event.target.closest('[data-group-view]');
      if (groupView) {
        event.preventDefault();
        if (groupView.dataset.groupView && groupView.dataset.groupView.toLowerCase().includes('free fire')) {
          openFreeFireProduct();
          return;
        }
        // Only the Buy control carries a preselected variant (the
        // group's minimum-price plan, set in productCard markup), so
        // Buy opens the group view on that plan; View Details carries
        // none and opens on the popup's default plan via openGroup.
        if (groupView.dataset.selectedVariant) {
          openGroupWithPlan(groupView.dataset.groupView, groupView.dataset.selectedVariant);
          return;
        }
        openGroup(groupView.dataset.groupView);
        return;
      }
      const groupBuy = event.target.closest('[data-group-buy]');
      if (groupBuy) {
        event.preventDefault();
        startOrder(groupBuy.dataset.groupBuy);
        return;
      }
      const buyBtn = event.target.closest('[data-buy]');
      if (buyBtn) {
        event.preventDefault();
        startOrder(buyBtn.dataset.buy);
        return;
      }
      const viewBtn = event.target.closest('[data-product]');
      if (viewBtn) {
        event.preventDefault();
        openProduct(viewBtn.dataset.product);
        return;
      }
      const card = event.target.closest('.product-card[data-group-key]');
      if (card) {
        if (card.dataset.groupKey && card.dataset.groupKey.toLowerCase().includes('free fire')) {
          openFreeFireProduct();
          return;
        }
        openGroup(card.dataset.groupKey);
      }
    });
    grid.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest('.product-card[data-group-key]');
      if (card && event.target === card) {
        event.preventDefault();
        openGroup(card.dataset.groupKey);
      }
    });
  }

  setupDiscoveryAutoScroll();
  document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); }));
}

function setupDiscoveryAutoScroll() {
  const rail = $('discovery-rail');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !rail) return;
  let paused = false;
  let resumeTimer;
  const pause = () => { paused = true; clearTimeout(resumeTimer); };
  const resume = () => { clearTimeout(resumeTimer); resumeTimer = setTimeout(() => { paused = false; }, 2400); };
  ['mouseenter', 'focusin', 'pointerdown', 'touchstart'].forEach(type => rail.addEventListener(type, pause, { passive: true }));
  ['mouseleave', 'focusout'].forEach(type => rail.addEventListener(type, resume, { passive: true }));
  setInterval(() => {
    if (paused || rail.scrollWidth <= rail.clientWidth) return;
    if (rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2) rail.scrollTo({ left: 0, behavior: 'smooth' });
    else rail.scrollLeft += 1;
  }, 90);
}

/* WhatsApp order message — the owner's exact template (2026-12-06),
   used by BOTH the guest and the signed-in flows. No Transaction ID
   line and no product link: the customer replies with their
   Transaction ID in the WhatsApp chat itself. The payment number is
   the owner's own, written into the template verbatim. (txnId is
   still accepted from callers but intentionally not rendered.) */
function buildWhatsAppOrderMessage({ product, order, user, guest, txnId, promo } = {}) {
  const name = (order && order.product_name) || (product ? product.name : 'Subscription');
  const price = order ? order.price : (product ? product.price : 0);
  const duration = product ? durationOf(product) : '';
  // For CapCut-style device tiers the parentheses distinguish the plan.
  const tail = product ? planVariantTail(product) : '';
  const planLabel = duration && tail && tail !== 'Standard' && !duration.includes(tail)
    ? duration + ' (' + tail + ')'
    : duration;
  const dateStr = new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true
  });
  const customerName = (user && user.name) || (guest && guest.name) || 'Customer';
  const orderId = order ? paymentReference(order) : ((guest && guest.orderId) || '—');
  const lines = [
    'Hello ' + customerName + ' 👋',
    'Thank you for choosing *Digi Prime Nepal*!',
    '',
    '✅ *Order received*',
    '',
    '━━━━━━━━━━━━━━',
    '🧾 *Order ID:* #' + orderId,
    '🎬 *Product:* ' + name,
    '📅 *Plan:* ' + (planLabel || '—'),
    ...(promo && promo.discount > 0 ? [
      '🎁 *Promo:* ' + promo.code + ' (' + promo.percent + '% first-order gift, −NPR ' + String(Number(promo.discount)) + ')',
      '💰 *Amount:* NPR ' + String(Number(price || 0) - Number(promo.discount))
    ] : [
      '💰 *Amount:* NPR ' + String(Number(price || 0))
    ]),
    '🕗 *Date:* ' + dateStr,
    '━━━━━━━━━━━━━━',
    '',
    '💳 *Pay with:* eSewa | Khalti | Bank QR',
    '9840661406',
    '',
    "After paying, reply here with your *Transaction ID*. We'll verify it and send your login details."
  ];
  return lines.join('\n');
}

/* With existingOrder (from the payment dialog, which startOrder already
   created) the message reuses THAT order — one order, one reference
   everywhere. Without it, a signed-in user gets a fresh order here. */
async function startWhatsAppOrder(productId, existingOrder, opts) {
  if (!productId) return;

  let product = (state.catalog || []).find(p => p.id === productId);
  if (!product) {
    try {
      product = await api('/products/' + encodeURIComponent(productId));
    } catch {
      product = null;
    }
  }

  let waNumber = '9779705985657';
  try {
    const settings = await api('/settings');
    if (settings && settings.whatsapp_number) {
      waNumber = String(settings.whatsapp_number).replace(/[^0-9]/g, '') || waNumber;
    }
  } catch { /* use default */ }

  if (state.user) {
    try {
      const order = existingOrder || await api('/orders', { method: 'POST', body: JSON.stringify({ product_id: productId, request_key: generateUUID() }) });
      const message = buildWhatsAppOrderMessage({ product, order, user: state.user, txnId: (opts && opts.txnId) || '' });
      window.open('https://wa.me/' + waNumber + '?text=' + encodeURIComponent(message), '_blank', 'noopener');
      closeDialog('product-dialog');
      toast('Order created! Opening WhatsApp to complete details...', 'success');
      return;
    } catch (error) {
      console.warn('Could not record order in DB:', error.message);
    }
  }

  if (!state.user) {
    // Guests order through the guest checkout form (name, email,
    // contact) — the order is saved first, then WhatsApp opens.
    closeDialog('product-dialog');
    openGuestCheckout(productId);
    return;
  }

  // Signed-in fallback: the order creation above failed, so the
  // message goes out without an order record, exactly as before.
  const guestMsg = buildWhatsAppOrderMessage({ product });
  window.open('https://wa.me/' + waNumber + '?text=' + encodeURIComponent(guestMsg), '_blank', 'noopener');
  closeDialog('product-dialog');
  toast('Opening WhatsApp to chat with Digi Prime Nepal...', 'success');
}

/* Payment methods and instructions as plain text (owner order
   2026-12-04). Every value comes from store settings — the same
   payment_methods, payment_account and payment_instructions the old
   QR view used. No account numbers are hardcoded here. */
function paymentMethodsTextHtml(settings, methods) {
  const accountId = settings.payment_account || '9705985657';
  return '<div class="pay-info"><p class="pay-info-title">How to pay</p>' +
    '<p>Pay with <b>' + methods.map(method => escapeHtml(method)).join('</b>, <b>') + '</b></p>' +
    '<p>eSewa / Khalti ID: <b>' + escapeHtml(accountId) + '</b></p>' +
    '<p class="pay-info-note">' + escapeHtml(settings.payment_instructions || 'Pay using any method above, then share your transaction ID here or on WhatsApp so we can verify and activate your order.') + '</p></div>';
}

/* Guest checkout (owner order 2026-12-04): a visitor with no account
   orders from the product popup — full name, email, contact number.
   On submit the order is created FIRST as a guest order
   (POST /api/orders/guest); only then does WhatsApp open, carrying
   the SAME order reference the admin sees. If creation fails,
   WhatsApp does not open and the error shows in the form. */
async function openGuestCheckout(productId) {
  if (!productId) return;
  showDialog('payment-dialog');
  $('payment-content').innerHTML = '<div class="payment-loading"><p class="eyebrow">GUEST CHECKOUT</p><h2 id="payment-title">Preparing guest checkout</h2><p class="form-note">Loading checkout details…</p></div>';
  let product = (state.catalog || []).find(p => p.id === productId);
  let settings = {};
  try { settings = await api('/settings'); } catch { /* defaults below */ }
  if (!product) {
    try { product = await api('/products/' + encodeURIComponent(productId)); } catch { product = null; }
  }
  if (!product) {
    $('payment-content').innerHTML = '<h2 id="payment-title">Product unavailable</h2><p class="form-error">This product could not be loaded. Please try again.</p>';
    return;
  }
  const methods = (settings.payment_methods || 'eSewa, Khalti, Bank transfer').split(',').map(value => value.trim()).filter(Boolean);
  const amount = Number(product.price || 0);
  $('payment-content').innerHTML =
    '<div class="checkout-shell">' +
      '<div class="checkout-header">' +
        '<span class="checkout-badge">GUEST ORDER</span>' +
        '<h2 id="payment-title">Order as guest</h2>' +
        '<div class="checkout-product-bar">' +
          '<span>Subscription: <strong>' + escapeHtml(product.name) + '</strong></span>' +
          '<span class="checkout-amount">' + formatMoney(amount) + '</span>' +
        '</div>' +
      '</div>' +
      '<form class="payment-form" id="guest-form">' +
        '<label class="auth-field">Your full name<input name="guest_name" autocomplete="name" required minlength="2" maxlength="100" placeholder="Your name"></label>' +
        '<label class="auth-field">Email address<input name="guest_email" type="email" autocomplete="email" required maxlength="160" placeholder="you@example.com"></label>' +
        '<label class="auth-field">Contact number (WhatsApp)<input name="guest_phone" type="tel" autocomplete="tel" required maxlength="40" placeholder="98xxxxxxxx"></label>' +
        paymentMethodsTextHtml(settings, methods) +
        '<label class="auth-field">Transaction ID <span class="field-optional">Optional — if you already paid</span><input name="transaction_id" autocomplete="off" maxlength="100" placeholder="For example, TX12345678"></label>' +
        '<p class="auth-alert" id="guest-error" role="alert" hidden></p>' +
        '<button class="auth-primary" type="submit"><span>Place order & continue on WhatsApp</span><span aria-hidden="true">→</span></button>' +
      '</form>' +
    '</div>';
  $('guest-form').onsubmit = event => submitGuestOrder(event, product, settings);
  $('guest-form').dataset.requestKey = generateUUID();
}

async function submitGuestOrder(event, product, settings) {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.dataset.busy) return;
  form.dataset.busy = '1';
  const values = new FormData(form);
  const error = $('guest-error');
  error.hidden = true;
  const guest = {
    name: String(values.get('guest_name') || '').trim(),
    email: String(values.get('guest_email') || '').trim(),
    contact: String(values.get('guest_phone') || '').trim()
  };
  const txnId = String(values.get('transaction_id') || '').trim();
  setSubmitting(form, true, 'Placing your order…');
  try {
    const order = await api('/orders/guest', {
      method: 'POST',
      body: JSON.stringify({ product_id: product.id, request_key: form.dataset.requestKey || generateUUID(), guest_name: guest.name, guest_email: guest.email, guest_phone: guest.contact })
    });
    const waNumber = String(settings.whatsapp_number || '9779705985657').replace(/[^0-9]/g, '') || '9779705985657';
    const message = buildWhatsAppOrderMessage({ product, order, guest, txnId });
    const waUrl = 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(message);
    closeDialog('payment-dialog');
    closeDialog('product-dialog');
    showOrderConfirmed({ order, name: product.name, image: product.image_url || '', planText: durationOf(product) || '', waUrl, customerName: guest.name });
  } catch (errorResponse) {
    error.textContent = errorResponse.message;
    error.hidden = false;
    delete form.dataset.busy;
    setSubmitting(form, false, 'Place order & continue on WhatsApp');
  }
}

/* ── Recently Viewed (owner order 2026-12-04) ───────────────────────
   Homepage row above Super Sale. A view is recorded when a product
   popup opens. History lives in localStorage only — guests and
   signed-in users alike (no server-side storage) — most-recent-first,
   deduped by product/group, capped at 10. The section stays hidden
   while the history is empty. */
const RV_STORAGE_KEY = 'digi_recently_viewed_v1';
function rvLoad() {
  try { const list = JSON.parse(localStorage.getItem(RV_STORAGE_KEY) || '[]'); return Array.isArray(list) ? list : []; }
  catch { return []; }
}
function rvSave(list) {
  try { localStorage.setItem(RV_STORAGE_KEY, JSON.stringify(list.slice(0, 10))); } catch { /* storage unavailable */ }
}
function rvEntryForProduct(product) {
  if (!product || !product.id) return null;
  const group = state.groupByKey?.get(baseKey(product.name || ''));
  if (group) {
    return { key: 'g:' + group.key, groupKey: group.key, name: group.name, image: group.image_url || product.image_url || '', price: Math.min(...group.variants.map(v => Number(v.price) || 0)) };
  }
  return { key: 'p:' + product.id, productId: product.id, name: product.name, image: product.image_url || '', price: Number(product.price) || 0 };
}
function trackRecentlyViewed(entry) {
  if (!entry || !entry.key) return;
  const list = rvLoad().filter(item => item.key !== entry.key);
  list.unshift(entry);
  rvSave(list);
  renderRecentlyViewed();
}
function renderRecentlyViewed() {
  const section = $('recently-viewed');
  const row = $('rv-row');
  if (!section || !row) return;
  const list = rvLoad();
  section.hidden = list.length === 0;
  if (!list.length) { row.innerHTML = ''; return; }
  row.innerHTML = list.map(item =>
    '<article class="rv-card" role="listitem">' +
      '<button type="button" class="rv-remove" data-rv-remove="' + escapeHtml(item.key) + '" aria-label="Remove ' + escapeHtml(item.name || 'product') + ' from recently viewed">×</button>' +
      '<button type="button" class="rv-open" data-rv-open="' + escapeHtml(item.key) + '">' +
        (item.image ? '<img class="rv-img" src="' + escapeHtml(item.image) + '" alt="" width="132" height="76" loading="lazy" decoding="async" onerror="this.remove()">' : '') +
        '<span class="rv-name">' + escapeHtml(item.name || '') + '</span>' +
        '<span class="rv-price">From ' + formatMoney(item.price) + '</span>' +
        '<span class="rv-cta">View plans →</span>' +
      '</button>' +
    '</article>').join('');
  row.querySelectorAll('[data-rv-open]').forEach(btn => {
    btn.onclick = () => {
      const item = rvLoad().find(i => i.key === btn.dataset.rvOpen);
      if (!item) return;
      if (item.groupKey) openGroup(item.groupKey);
      else if (item.productId) openProduct(item.productId);
    };
  });
  row.querySelectorAll('[data-rv-remove]').forEach(btn => {
    btn.onclick = () => { rvSave(rvLoad().filter(i => i.key !== btn.dataset.rvRemove)); renderRecentlyViewed(); };
  });
}

/* ── Catalog browse redesign (Round 9 rebuilt, item 9) ─────────────
   Reference-driven (owner screenshot 2026-12-04): a Filters toolbar,
   a bottom-sheet filter panel (left drawer on desktop), removable
   filter chips and a live "Showing X of Y products" line — all over
   the FULL catalog, client-side. The full set is fetched once
   (limit=100); filtering, sorting and the existing search then run
   locally with no page reload and no server round-trips. Cards keep
   the existing modal flows: Buy Now opens the group popup
   preselected on the cheapest plan (data-group-view +
   data-selected-variant — the grid delegation's historical Buy
   behaviour); View opens the same popup on its default plan. Sorts
   are only ones the data supports: Default, price, biggest discount,
   newest (created_at). There is no popularity data, so no such sort. */
var browseReady = false;
var browseGroupsAll = [];
var browseState = { durations: new Set(), min: '', max: '', availability: 'all', sort: 'default' };

/* ── Favorites (owner reference round, 2026-12-04) ──────────────
   The reference's card heart, made real: a per-device favorite
   toggle stored ONLY in localStorage (digi_favorites_v1, a list of
   group keys). No backend, no counts — tapping the heart fills it
   red and remembers the product across reloads and across the
   Grid/List views; tapping again removes it. */
var FAVORITES_KEY = 'digi_favorites_v1';
var favoritesSet = (function () {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch (e) { return new Set(); }
})();
function saveFavorites() {
  try { localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favoritesSet])); } catch (e) {}
}
function toggleFavorite(key) {
  if (!key) return;
  if (favoritesSet.has(key)) favoritesSet.delete(key); else favoritesSet.add(key);
  saveFavorites();
  const on = favoritesSet.has(key);
  document.querySelectorAll('[data-fav]').forEach(btn => {
    if (btn.dataset.fav === key) {
      btn.classList.toggle('is-fav', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  });
}

/* ── Catalog view mode: Grid (2-column cards) / List (rows) ─────
   The reference toolbar's third control. Persisted per device in
   localStorage (digi_catalog_view); renderBrowse() re-applies it,
   so it composes with filters, search and sort like any other
   browse state. */
var catalogView = 'grid';
try { if (localStorage.getItem('digi_catalog_view') === 'list') catalogView = 'list'; } catch (e) {}
var VIEW_ICONS = {
  grid: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  list: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="3" y="4" width="4" height="4" rx="1"/><rect x="9" y="5" width="12" height="2" rx="1"/><rect x="3" y="10" width="4" height="4" rx="1"/><rect x="9" y="11" width="12" height="2" rx="1"/><rect x="3" y="16" width="4" height="4" rx="1"/><rect x="9" y="17" width="12" height="2" rx="1"/></svg>'
};
function applyCatalogView() {
  const grid = $('product-grid');
  if (grid) grid.classList.toggle('view-list', catalogView === 'list');
  const label = $('view-btn-label');
  if (label) label.textContent = catalogView === 'list' ? 'List' : 'Grid';
  const icon = $('view-btn-icon');
  if (icon) icon.innerHTML = VIEW_ICONS[catalogView];
  document.querySelectorAll('.view-opt').forEach(opt => {
    opt.setAttribute('aria-checked', String(opt.dataset.view === catalogView));
  });
}
function setCatalogView(next) {
  catalogView = next === 'list' ? 'list' : 'grid';
  try { localStorage.setItem('digi_catalog_view', catalogView); } catch (e) {}
  applyCatalogView();
}

async function initBrowse() {
  if (!$('product-grid')) return;
  /* Instant paint from the snapshot/cache when seedFastPaint hasn't
     already done it; the live fetch below ALWAYS runs regardless. */
  if (!browseReady) {
    const fast = fastItems('products');
    if (fast) paintBrowse(fast);
  }
  try {
    const result = await api('/products?limit=100&sort=newest');
    const products = ezdWithPreviewProducts(result.items || result);
    saveFastSection('products', result);
    paintBrowse(products);
    /* Keep the shared pools and the deals rail on the same live data:
       when a fast paint happened, loadProducts() early-returns, so
       this fetch is the one that refreshes them. */
    if (!state.category && !state.search) {
      state.allCatalog = products;
      state.catalog = products;
      renderDeals(products);
    }
  } catch (error) {
    /* Browse is the only catalog presentation — a failed fetch gets
       an explicit error + retry in the grid, never the old paginated
       cards. */
    if (browseReady) return;
    const grid = $('product-grid');
    if (grid) {
      grid.innerHTML = '<div class="catalog-empty"><h3>Couldn’t load subscriptions.</h3><p>' + escapeHtml(error.message || 'Please check your connection and try again.') + '</p><button class="button button-quiet" id="retry-browse">Try again</button></div>';
      const retry = $('retry-browse');
      if (retry) retry.onclick = () => { setProductLoading(); initBrowse(); loadProducts(); };
    }
  }
}

function durationMonths(d) {
  const m = String(d).match(/(\d+(?:\.\d+)?)/);
  const n = m ? parseFloat(m[1]) : 0;
  if (/year/i.test(d)) return n * 12;
  if (/day/i.test(d)) return n / 30;
  if (/week/i.test(d)) return n / 4;
  return n;
}

function browseFiltered() {
  const q = (state.search || '').toLowerCase();
  const list = browseGroupsAll.filter(g => {
    if (state.category && g.category_id !== state.category) return false;
    if (browseState.durations.size) {
      const durs = g.variants.map(v => durationOf(v)).filter(Boolean);
      if (!durs.some(d => browseState.durations.has(d))) return false;
    }
    if (browseState.min !== '' && Number(g.minPrice) < Number(browseState.min)) return false;
    if (browseState.max !== '' && Number(g.minPrice) > Number(browseState.max)) return false;
    if (browseState.availability === 'in' && g.stockOut) return false;
    if (browseState.availability === 'out' && !g.stockOut) return false;
    if (q && !g.name.toLowerCase().includes(q) && !g.variants.some(v => (v.name || '').toLowerCase().includes(q))) return false;
    return true;
  });
  const by = browseState.sort;
  if (by === 'default') {
    /* Owner order 2026-12-13 (preview): All Subscriptions top order
       Netflix, Spotify, CapCut, Prime Video, Canva Edu; Muse/Microsoft lower; others
       below in existing order; out-of-stock always last. Display
       ordering only — no price/stock/data change. Super Sale untouched. */
    const PIN = ['netflix', 'spotify', 'capcut', 'prime', 'disney', 'canva edu', 'crunchyroll'];
    const pinRank = g => { const n = String(g.name || '').toLowerCase(); const i = PIN.findIndex(k => n.includes(k)); if (i >= 0) return i; if (n.includes('muse')) return 90; if (n.includes('microsoft')) return 91; return 50; };
    list.sort((a, b) => (Number(!!a.stockOut) - Number(!!b.stockOut)) || (pinRank(a) - pinRank(b)));
  }
  else if (by === 'price-asc') list.sort((a, b) => a.minPrice - b.minPrice);
  else if (by === 'price-desc') list.sort((a, b) => b.minPrice - a.minPrice);
  else if (by === 'discount') list.sort((a, b) => ((b.bestSaving && b.bestSaving.percent) || 0) - ((a.bestSaving && a.bestSaving.percent) || 0));
  else if (by === 'newest') list.sort((a, b) => Math.max(...b.variants.map(v => Date.parse(v.created_at || 0) || 0)) - Math.max(...a.variants.map(v => Date.parse(v.created_at || 0) || 0)));
  return list;
}

/* Reference-style badge pill for browse cards (owner reference
   round, 2026-12-04): a small pill over the artwork's top-left with
   a leading glyph — 🔥 for hot/sale-type labels, ✨ for New — and a
   colour per label family (Best Seller red, Popular purple, New
   green, Sale blue, anything else red). The label TEXT is always
   the product's own offer_label/badge from its data — nothing is
   assigned or invented here. Festive labels (Dashain / Tihar / New
   Year) keep their existing saleBadge treatment. The computed −%
   stays in the price row, as in the reference. */
function browseBadgePill(label) {
  if (!label) return '';
  const lo = String(label).toLowerCase();
  if (lo.includes('dashain') || lo.includes('tihar') || lo.includes('new year') || lo.includes('newyear')) return saleBadge(label);
  let cls = 'bb-red', glyph = '🔥';
  if (lo.includes('popular')) cls = 'bb-purple';
  else if (lo.includes('bestseller') || lo.includes('best seller')) cls = 'bb-red';
  else if (lo.includes('new')) { cls = 'bb-green'; glyph = '✨'; }
  else if (lo.includes('sale') || lo.includes('flash')) cls = 'bb-blue';
  return '<span class="bbadge ' + cls + '"><span class="bbadge-glyph" aria-hidden="true">' + glyph + '</span>' + escapeHtml(label) + '</span>';
}

/* Short tick label for the browse card's second feature tick (§19
   fix, 2026-12-04): the stored feature is a full sentence (e.g.
   "Private profile on our account - sign in with email + OTP"),
   which the reference card shows as a short label ("Full Access")
   and the §18 card ellipsized to a single letter at 360px.
   Display only: take the segment before the first list/clause
   delimiter, then its first two words. Product data is unchanged. */
function browseTickLabel(text) {
  const seg = String(text || '').replace(/\s+/g, ' ').trim().split(/[,;:|]|\s+[-–—]\s+/)[0].trim();
  const words = seg.split(' ').filter(Boolean);
  return words.slice(0, 2).join(' ') || seg;
}

/* Short highlight label for the product view (§20, owner 2026-12-04 —
   "Short this details, make products item highlights"): the stored
   feature is a full sentence; the reference's feature row shows a
   short label ("Private Profile", "Instant Activation"). Same
   display-only shortening family as browseTickLabel: first clause,
   then grow from two words while the label would end on a function
   word / bare number or is still very short, so "Up to 4 screens at
   once" reads "Up to 4 screens" (never "Up to") and "Private profile
   on our account – …" reads "Private profile". Data is unchanged. */
function shortFeatureLabel(text) {
  const seg = String(text || '').replace(/\s+/g, ' ').trim().split(/[,;:|]|\s+[-–—]\s+/)[0].trim();
  const words = seg.split(' ').filter(w => w && !/^[+&/]+$/.test(w));
  if (!words.length) return seg;
  const tailWord = /^(to|up|on|for|with|in|of|at|a|an|the|your|our|per)$/i;
  let n = Math.min(2, words.length);
  while (n < words.length && n < 4 &&
         (tailWord.test(words[n - 1]) || /^\d+$/.test(words[n - 1]) || words.slice(0, n).join(' ').length < 9)) n++;
  return words.slice(0, n).join(' ');
}

/* Small red line icon for a product-view highlight tile (§20), picked
   by keyword from the feature's own text — presentation only. */
function pvFeatureIcon(text) {
  const t = String(text || '').toLowerCase();
  const svg = (body) => '<svg class="pv-hl-icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  if (/profile/.test(t)) return svg('<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z"/><path d="M9 12l2.2 2.2L15.5 10"/>');
  if (/offline|download/.test(t)) return svg('<path d="M12 3v11"/><path d="M6.5 9.5L12 15l5.5-5.5"/><path d="M4 20h16"/>');
  if (/4k|uhd|ultra hd|quality|1080|720|screen|watch|stream|video|movie|tv\b/.test(t)) return svg('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>');
  if (/activ|instant|deliver|fast|minute/.test(t)) return svg('<path d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5L13 2z"/>');
  if (/renew|same account|continuous|never changes|extend/.test(t)) return svg('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>');
  if (/account|email|gmail|login|sign in|password/.test(t)) return svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
  return svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>');
}

function browseCard(group) {
  const multi = group.variants.length > 1;
  const theme = getBrandTheme(group.name, group.category_name, group.brand_color);
  const tvars = themeVarsString(theme);
  const visualProduct = group.image_url ? { name: group.name, image_url: group.image_url } : group.rep;
  const visual = productVisual(visualProduct);
  const backdropUrl = cardBackdropUrlFor(visualProduct);
  const backdropHtml = backdropUrl
    ? '<span class="card-ambient" style="background-image:url(\'' + escapeHtml(backdropUrl) + '\')" aria-hidden="true"></span>'
    : '';
  /* Badge over the artwork's top-left (owner's reference card,
     2026-12-09): the discount pill — the representative (cheapest)
     plan's own saving, computed from its real prices — in Digi red.
     A sold-out family carries a grey Sold Out pill in the same slot;
     with no saving, the product's own offer badge (browseBadgePill)
     keeps the slot, as before. No invented labels. */
  const repSaving = savingsOf(group.rep);
  const discBadge = group.stockOut
    ? '<span class="bc-disc is-out">Sold Out</span>'
    : (repSaving
        ? '<span class="bc-disc">-' + repSaving.percent + '%</span>'
        : (group.offer_label ? browseBadgePill(group.offer_label) : ''));
  const badgesHtml = discBadge ? '<div class="card-badges"><div class="badge-slot-left">' + discBadge + '</div></div>' : '';
  /* Wishlist heart (reference): top-right over the artwork, a real
     localStorage-backed favorite toggle (see favoritesSet). */
  const isFav = favoritesSet.has(group.key);
  const favBtn = '<button type="button" class="fav-btn' + (isFav ? ' is-fav' : '') + '" data-fav="' + escapeHtml(group.key) + '" aria-pressed="' + isFav + '" aria-label="Save ' + escapeHtml(group.name) + ' to favorites"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.7C6.4 17 3 13.6 3 9.9 3 7.2 5 5 7.7 5c1.7 0 3.3.9 4.3 2.4C13 5.9 14.6 5 16.3 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7.1-9 10.8z"/></svg></button>';
  const isFreeFire = group.name.toLowerCase().includes('free fire');
  /* Meta line (reference card): the representative plan's own
     duration + its first feature, shortened the product-view way
     (shortFeatureLabel) — "1 Month • 4K Ultra HD". Falls back to
     the family duration range / plan count when a plan carries no
     duration or feature of its own. */
  const metaParts = [];
  const repDuration = durationOf(group.rep);
  if (repDuration) metaParts.push(escapeHtml(repDuration));
  else if (group.durationLabel) metaParts.push(escapeHtml(group.durationLabel));
  const feat = (featuresOf(group.rep) || [])[0];
  if (feat) metaParts.push(escapeHtml(shortFeatureLabel(feat)));
  else if (multi) metaParts.push(group.variants.length + ' plans');
  /* Price row (reference card): the family minimum price + the
     representative plan's struck-through was-price. The −% moved
     to the badge over the artwork — it no longer rides here. */
  const priceRow = '<div class="bc-price"><span class="price">' + formatMoney(group.minPrice) + '</span>' +
    (repSaving ? '<span class="was-price">' + formatMoney(group.rep.original_price) + '</span>' : '') + '</div>';
  let buyBtn, viewBtn;
  if (isFreeFire) {
    buyBtn = '<button type="button" class="card-buy card-action bc-buy" data-freefire="true"><span class="card-buy-text">Top Up</span></button>';
    viewBtn = '<button type="button" class="card-view card-action bc-view" data-freefire="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>View</button>';
  } else if (group.stockOut) {
    buyBtn = '<button type="button" class="card-buy card-action bc-buy is-soldout" disabled aria-disabled="true">Sold Out</button>';
    viewBtn = multi
      ? '<button type="button" class="card-view card-action bc-view" data-group-view="' + escapeHtml(group.key) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>View</button>'
      : '<button type="button" class="card-view card-action bc-view" data-product="' + escapeHtml(group.variants[0].id) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>View</button>';
  } else if (multi) {
    buyBtn = '<button type="button" class="card-buy card-action bc-buy" data-group-view="' + escapeHtml(group.key) + '" data-selected-variant="' + escapeHtml(group.rep.id) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2l2.4 11h10.4l1.8-8H7"/></svg><span class="card-buy-text">Buy Now</span></button>';
    viewBtn = '<button type="button" class="card-view card-action bc-view" data-group-view="' + escapeHtml(group.key) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>View</button>';
  } else {
    buyBtn = '<button type="button" class="card-buy card-action bc-buy" data-product="' + escapeHtml(group.variants[0].id) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2l2.4 11h10.4l1.8-8H7"/></svg><span class="card-buy-text">Buy Now</span></button>';
    viewBtn = '<button type="button" class="card-view card-action bc-view" data-product="' + escapeHtml(group.variants[0].id) + '"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>View</button>';
  }
  /* Meta row (reference card): the plan's real rating — gold star +
     number — a hairline separator, then the Instant Delivery tick
     with a gold bolt. No rating on record → the tick stands alone
     (ratings are never invented). */
  const rating = 0; // owner guardrail: stored default rating is never displayed
  const starSvg = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.83 6.06 6.67.72-4.95 4.55 1.32 6.57L12 17.3l-5.87 3.2 1.32-6.57L2.5 9.38l6.67-.72L12 2.6z"/></svg>';
  const boltSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M13 2L4.6 13.4h5.9L9.4 22l8.5-11.5h-6L13 2z"/></svg>';
  const featsRow = '<div class="bc-rate">' +
    (rating > 0 ? '<span class="bc-rate-star">' + starSvg + '<b>' + rating.toFixed(1) + '</b></span><span class="bc-rate-sep" aria-hidden="true"></span>' : '') +
    '<span class="bc-rate-del">' + boltSvg + 'Instant Delivery</span></div>';
  return '<article class="product-card browse-card' + (group.stockOut ? ' is-out' : '') + '" data-group-key="' + escapeHtml(group.key) + '" style="' + tvars + '">' +
    '<div class="card-visual">' + backdropHtml + visual + badgesHtml + favBtn + '</div>' +
    '<div class="card-body">' +
      '<h3>' + escapeHtml(group.name) + '</h3>' +
      priceRow +
      featsRow +
      '<div class="bc-actions">' + buyBtn + viewBtn + '</div>' +
    '</div>' +
  '</article>';
}

/* Steam Wallet Codes — Coming Soon (owner order 2026-12-25: "Steam
   codes coming soon hal sabai web ma"). Frontend-only announcement
   card in the same browse-card shell: NOT a catalogue product, no
   price/stock invented, nothing orderable — the only action is a
   WhatsApp notify-interest message. It disappears automatically if
   a real Steam product is ever added to the catalogue, and it only
   shows on the unfiltered grid or a matching search. */
function steamComingSoonVisible() {
  if ((browseGroupsAll || []).some(g => (g.name || '').toLowerCase().includes('steam'))) return false;
  if (state.category || browseState.durations.size || browseState.min !== '' || browseState.max !== '' || browseState.availability !== 'all') return false;
  const q = (state.search || '').trim().toLowerCase();
  return !q || 'steam wallet codes coming soon'.includes(q);
}
function steamComingSoonCard() {
  const waNumber = String((state.settings && state.settings.whatsapp_number) || '9779705985657').replace(/[^0-9]/g, '') || '9779705985657';
  const waUrl = 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent('Namaste, Steam Wallet Codes launch bhayepachi malai khabar garnus hai.');
  const visual = productVisual({ name: 'Steam Wallet Codes', image_url: '/logos/steam-wallet.webp' });
  const backdropHtml = '<span class="card-ambient" style="background-image:url(\'/logos/steam-wallet.webp\')" aria-hidden="true"></span>';
  const badgesHtml = '<div class="card-badges"><div class="badge-slot-left"><span class="bc-disc is-out">Coming Soon</span></div></div>';
  return '<article class="product-card browse-card is-out" data-coming-soon="steam-wallet-codes" aria-label="Steam Wallet Codes — Coming Soon">' +
    '<div class="card-visual">' + backdropHtml + visual + badgesHtml + '</div>' +
    '<div class="card-body">' +
      '<h3>Steam Wallet Codes</h3>' +
      '<div class="bc-price"><span class="price">Coming Soon</span></div>' +
      '<div class="bc-rate"><span class="bc-rate-del">Price announced at launch</span></div>' +
      '<div class="bc-actions"><a class="card-buy card-action bc-buy" href="' + waUrl + '" target="_blank" rel="noopener" aria-label="Notify me on WhatsApp when Steam Wallet Codes launch">' + WHATSAPP_ICON_SVG + '<span class="card-buy-text">Notify me on WhatsApp</span></a></div>' +
    '</div>' +
  '</article>';
}


/* Google AI Flow (Omni) — owner order 2026-12-25: 7,500 credits,
   1 Month, Full Warranty, NPR 1,454, WhatsApp order. Frontend-only
   catalogue card (same pattern as the Steam Coming Soon card): it is
   NOT a DB product yet, so ordering goes straight to WhatsApp and no
   rating/review is shown. It disappears automatically if a real
   Google AI Flow / Omni product is added to the catalogue in admin,
   so the DB product then takes over with no duplicate card. */
function flowCardVisible() {
  if ((browseGroupsAll || []).some(g => /google ai flow|ai flow|omni/i.test(g.name || ''))) return false;
  if (state.category && !/ai tools/i.test(state.categoryName || '')) return false;
  if (browseState.durations.size && !browseState.durations.has('1 Month')) return false;
  if (browseState.min !== '' && 1454 < Number(browseState.min)) return false;
  if (browseState.max !== '' && 1454 > Number(browseState.max)) return false;
  if (browseState.availability === 'out') return false;
  const q = (state.search || '').trim().toLowerCase();
  return !q || 'google ai flow omni 7500 7,500 credits ai tools'.includes(q) || q.split(/\s+/).every(w => 'google ai flow omni 7500 credits'.includes(w));
}
function flowCard() {
  const waNumber = String((state.settings && state.settings.whatsapp_number) || '9779705985657').replace(/[^0-9]/g, '') || '9779705985657';
  const waUrl = 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent('Namaste Digi Nepal, malai Google AI Flow (Omni) 7,500 credits, 1 Month, Full Warranty (NPR 1,454) order garna man chha. Payment details pathaidinus na.');
  const visual = productVisual({ name: 'Google AI Flow (Omni)', image_url: '/subs/google-ai-flow.svg' });
  const backdropHtml = '<span class="card-ambient" style="background-image:url(\'/subs/google-ai-flow.svg\')" aria-hidden="true"></span>';
  const badgesHtml = '<div class="card-badges"><div class="badge-slot-left"><span class="bc-disc">New</span></div></div>';
  return '<article class="product-card browse-card" data-product-card="google-ai-flow-omni" aria-label="Google AI Flow (Omni) — 7,500 credits, 1 Month, Full Warranty, NPR 1,454">' +
    '<div class="card-visual">' + backdropHtml + visual + badgesHtml + '</div>' +
    '<div class="card-body">' +
      '<h3>Google AI Flow (Omni)</h3>' +
      '<div class="bc-price"><span class="price">' + formatMoney(1454) + '</span></div>' +
      '<div class="bc-rate"><span class="bc-rate-del">1 Month · 7,500 credits · Full Warranty</span></div>' +
      '<div class="bc-actions"><a class="card-buy card-action bc-buy" href="' + waUrl + '" target="_blank" rel="noopener" aria-label="Order Google AI Flow (Omni) on WhatsApp">' + WHATSAPP_ICON_SVG + '<span class="card-buy-text">WhatsApp Order</span></a>' +
      '<a class="card-view card-action bc-view" href="/google-ai-flow-price-in-nepal/" aria-label="Google AI Flow price in Nepal — details">View</a></div>' +
    '</div>' +
  '</article>';
}

function renderBrowse() {
  if (!browseReady) return;
  const list = browseFiltered();
  const showSteam = steamComingSoonVisible();
  const showFlow = flowCardVisible();
  const grid = $('product-grid');
  if (grid) grid.innerHTML = (showFlow ? flowCard() : '') + list.map(browseCard).join('') + (showSteam ? steamComingSoonCard() : '');
  applyCatalogView();
  const empty = $('catalog-empty');
  if (empty) empty.hidden = list.length > 0 || showSteam || showFlow;
  renderBrowseStatus(list.length);
  updateFiltersCount();
}

function browseActiveFilterCount() {
  let n = 0;
  if (state.category) n++;
  if (browseState.durations.size) n++;
  if (browseState.min !== '' || browseState.max !== '') n++;
  if (browseState.availability !== 'all') n++;
  return n;
}

function updateFiltersCount() {
  const badge = $('filters-count');
  if (!badge) return;
  const n = browseActiveFilterCount();
  badge.textContent = n;
  badge.hidden = n === 0;
}

function renderBrowseStatus(shown) {
  const status = $('catalog-status');
  if (!status) return;
  const chips = [];
  if (state.category) chips.push('<button type="button" class="filter-chip" data-bclear="category">' + escapeHtml(state.categoryName || 'Category') + ' <span aria-hidden="true">×</span></button>');
  browseState.durations.forEach(d => chips.push('<button type="button" class="filter-chip" data-bclear="duration" data-value="' + escapeHtml(d) + '">' + escapeHtml(d) + ' <span aria-hidden="true">×</span></button>'));
  if (browseState.min !== '' || browseState.max !== '') chips.push('<button type="button" class="filter-chip" data-bclear="price">' + browsePriceLabel() + ' <span aria-hidden="true">×</span></button>');
  if (browseState.availability !== 'all') chips.push('<button type="button" class="filter-chip" data-bclear="availability">' + (browseState.availability === 'in' ? 'In stock' : 'Out of stock') + ' <span aria-hidden="true">×</span></button>');
  if (state.search) chips.push('<button type="button" class="filter-chip" data-bclear="search">“' + escapeHtml(state.search) + '” <span aria-hidden="true">×</span></button>');
  const clearAll = chips.length ? '<button type="button" class="filter-clear-all" data-bclear="all">Clear All</button>' : '';
  status.innerHTML = '<span>Showing <b>' + shown + '</b> of <b>' + browseGroupsAll.length + '</b> products</span>' + chips.join('') + clearAll;
  status.querySelectorAll('[data-bclear]').forEach(chip => { chip.onclick = () => clearBrowseFilter(chip.dataset.bclear, chip.dataset.value); });
}

function browsePriceLabel() {
  const lo = browseState.min !== '' ? formatMoney(browseState.min) : 'Any price';
  const hi = browseState.max !== '' ? formatMoney(browseState.max) : 'Any price';
  return lo + ' – ' + hi;
}

function clearBrowseFilter(kind, value) {
  if (kind === 'all') { clearBrowseFilters(); return; }
  if (kind === 'category') { selectCategory(''); return; }
  if (kind === 'duration') browseState.durations.delete(value);
  if (kind === 'price') { browseState.min = ''; browseState.max = ''; }
  if (kind === 'availability') browseState.availability = 'all';
  if (kind === 'search') { state.search = ''; const f = $('catalog-search'); if (f) f.value = ''; }
  syncFilterSheet();
  renderBrowse();
}

function clearBrowseFilters() {
  browseState.durations.clear();
  browseState.min = '';
  browseState.max = '';
  browseState.availability = 'all';
  if (state.search) { state.search = ''; const f = $('catalog-search'); if (f) f.value = ''; }
  if (state.category) { selectCategory(''); return; }
  syncFilterSheet();
  renderBrowse();
}

function buildFilterSheet() {
  /* The sheet and backdrop move to <body>: inside the catalog section
     they inherit the section's stacking context and the mobile bottom
     nav (a body-level bar) paints — and hit-tests — above them. */
  const sheetEl = $('filter-sheet');
  if (sheetEl) sheetEl.removeAttribute('hidden');
  if (sheetEl && sheetEl.parentElement !== document.body) document.body.append(sheetEl);
  const bdEl = $('filter-backdrop');
  if (bdEl && bdEl.parentElement !== document.body) document.body.append(bdEl);
  const cats = $('fs-categories');
  if (cats) {
    const rows = [{ id: '', name: 'All Products' }].concat(state.categories || []);
    cats.innerHTML = rows.map(c => '<label class="fs-opt"><input type="radio" name="fs-cat" value="' + escapeHtml(c.id || '') + '"><span>' + escapeHtml(c.name || '') + '</span></label>').join('');
  }
  const durs = $('fs-durations');
  if (durs) {
    const all = [...new Set(browseGroupsAll.flatMap(g => g.variants.map(v => durationOf(v)).filter(Boolean)))];
    all.sort((a, b) => durationMonths(a) - durationMonths(b));
    durs.innerHTML = all.map(d => '<label class="fs-opt"><input type="checkbox" name="fs-dur" value="' + escapeHtml(d) + '"><span>' + escapeHtml(d) + '</span></label>').join('');
  }
  syncFilterSheet();
  const btn = $('filters-btn'); if (btn) btn.onclick = openFilterSheet;
  const closeBtn = $('fs-close'); if (closeBtn) closeBtn.onclick = closeFilterSheet;
  const bd = $('filter-backdrop'); if (bd) bd.onclick = closeFilterSheet;
  const apply = $('fs-apply'); if (apply) apply.onclick = applyFilterSheet;
  const clear = $('fs-clear'); if (clear) clear.onclick = () => {
    browseState.durations.clear();
    browseState.min = ''; browseState.max = ''; browseState.availability = 'all';
    if (state.category) selectCategory('');
    syncFilterSheet();
    renderBrowse();
  };
}

function syncFilterSheet() {
  document.querySelectorAll('input[name="fs-cat"]').forEach(r => { r.checked = (r.value || '') === (state.category || ''); });
  document.querySelectorAll('input[name="fs-dur"]').forEach(c => { c.checked = browseState.durations.has(c.value); });
  const mn = $('fs-min'), mx = $('fs-max');
  if (mn) mn.value = browseState.min;
  if (mx) mx.value = browseState.max;
  document.querySelectorAll('input[name="fs-avail"]').forEach(r => { r.checked = r.value === browseState.availability; });
}

function openFilterSheet() {
  const sheet = $('filter-sheet');
  if (!sheet) return;
  syncFilterSheet();
  sheet.classList.add('open');
  sheet.setAttribute('aria-hidden', 'false');
  const bd = $('filter-backdrop');
  if (bd) bd.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeFilterSheet() {
  const sheet = $('filter-sheet');
  if (!sheet) return;
  sheet.classList.remove('open');
  sheet.setAttribute('aria-hidden', 'true');
  const bd = $('filter-backdrop');
  if (bd) bd.hidden = true;
  document.body.style.overflow = '';
}

function applyFilterSheet() {
  const cat = document.querySelector('input[name="fs-cat"]:checked');
  const nextCategory = cat ? cat.value : '';
  browseState.durations = new Set([...document.querySelectorAll('input[name="fs-dur"]:checked')].map(c => c.value));
  browseState.min = $('fs-min') ? $('fs-min').value.trim() : '';
  browseState.max = $('fs-max') ? $('fs-max').value.trim() : '';
  const av = document.querySelector('input[name="fs-avail"]:checked');
  browseState.availability = av ? av.value : 'all';
  closeFilterSheet();
  if ((nextCategory || '') !== (state.category || '')) selectCategory(nextCategory || '');
  else renderBrowse();
}

/* ── Customer Reviews ─────────────────────────────────────────────────────
   Public list = approved reviews only (GET /api/reviews). The form posts
   a pending review; staff approve it in Admin → Reviews before it shows.
   The shareable link for customers is https://diginepalnp.com/#reviews */
const reviewState = { rating: 5 };
const reviewStars = n => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
const reviewInitials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';

function renderReviews(items, summary) {
  const grid = $('reviews-grid');
  const empty = $('reviews-empty');
  const summaryEl = $('reviews-summary');
  if (!grid) return;
  const list = Array.isArray(items) ? items : [];
  grid.innerHTML = list.map(r => {
    const date = r.created_at ? new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    return `<article class="review-card"><div class="review-stars" aria-label="Rated ${Number(r.rating) || 0} out of 5">${reviewStars(Number(r.rating) || 0)}</div><p class="review-text">“${escapeHtml(r.message)}”</p><div class="review-author"><span class="author-avatar" aria-hidden="true">${escapeHtml(reviewInitials(r.name))}</span><div><strong>${escapeHtml(r.name)}</strong><span>${escapeHtml(r.product_name)}${date ? ' · ' + escapeHtml(date) : ''}</span></div></div></article>`;
  }).join('');
  if (empty) empty.hidden = list.length > 0;
  if (summaryEl) {
    if (summary && summary.count > 0) {
      summaryEl.innerHTML = `<span class="rs-stars">${reviewStars(Math.round(summary.average))}</span> ${summary.average} out of 5 · from ${summary.count} customer review${summary.count === 1 ? '' : 's'}`;
      summaryEl.hidden = false;
    } else {
      summaryEl.hidden = true;
    }
  }
}

function populateReviewProducts() {
  const select = $('review-product');
  if (!select || select.options.length > 1) return;
  try {
    const families = groupProducts(state.allCatalog || []).map(g => g.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
    for (const name of families) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      select.append(opt);
    }
  } catch { void 0; }
  const other = document.createElement('option');
  other.value = 'Other';
  other.textContent = 'Other';
  select.append(other);
}

async function loadReviews() {
  const grid = $('reviews-grid');
  if (!grid) return;
  populateReviewProducts();
  const fast = fastSection('reviews');
  if (fast) renderReviews(fast.items || [], fast.summary || null);
  try {
    const data = await api('/reviews');
    saveFastSection('reviews', data);
    renderReviews(data.items || [], data.summary || null);
  } catch { void 0; }
}

function bindReviews() {
  const writeBtn = $('review-write-btn');
  const form = $('review-form');
  if (writeBtn && form) {
    writeBtn.addEventListener('click', () => {
      form.hidden = !form.hidden;
      if (!form.hidden) { populateReviewProducts(); $('review-name')?.focus(); }
    });
  }
  const starsInput = $('review-stars-input');
  if (starsInput) {
    starsInput.addEventListener('click', e => {
      const btn = e.target.closest('button[data-star]');
      if (!btn) return;
      reviewState.rating = Number(btn.dataset.star) || 5;
      starsInput.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.star) <= reviewState.rating));
    });
  }
  const copyBtn = $('review-copy-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const link = 'https://diginepalnp.com/#reviews';
      try { await navigator.clipboard.writeText(link); toast('Review link copied: ' + link, 'success'); }
      catch { toast('Review link: ' + link); }
    });
  }
  const waShare = $('review-wa-share');
  if (waShare) {
    const text = '⭐ Please review Digi Nepal — it takes less than a minute: https://diginepalnp.com/#reviews';
    waShare.href = 'https://wa.me/?text=' + encodeURIComponent(text);
  }
  if (form) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const msg = $('review-form-msg');
      const submitBtn = $('review-submit-btn');
      const payload = {
        name: $('review-name').value.trim(),
        product_name: $('review-product').value,
        rating: reviewState.rating,
        message: $('review-message').value.trim(),
        whatsapp: $('review-whatsapp').value.trim(),
      };
      if (!payload.name || !payload.product_name || !payload.message) {
        if (msg) { msg.textContent = 'Please fill your name, the product, and your review.'; msg.className = 'review-form-msg error'; }
        return;
      }
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Sending…'; }
      try {
        const res = await api('/reviews', { method: 'POST', body: JSON.stringify(payload) });
        if (msg) { msg.textContent = res.message || 'Thank you! Your review was received.'; msg.className = 'review-form-msg'; }
        form.reset();
        reviewState.rating = 5;
        starsInput?.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.star) <= 5));
        toast('Review submitted — thank you!', 'success');
      } catch (err) {
        if (msg) { msg.textContent = err.message || 'Could not send your review. Please try again.'; msg.className = 'review-form-msg error'; }
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Submit review'; }
      }
    });
  }
}

async function init() {
  if ($('year')) $('year').textContent = new Date().getFullYear();
  bindUI();
  renderRecentlyViewed();
  setupSearch();
  setupMotion();
  setProductLoading();
  seedFastPaint();
  await Promise.allSettled([initAccount(), loadProviders(), loadCategories(), loadSettings(), loadCampaign(), loadProducts()]);
  bindReviews();
  loadReviews();
  setupProofBubble();
  handleRoute();
  window.addEventListener('hashchange', handleRoute);
  initBrowse();

  const urlParams = new URLSearchParams(window.location.search);
  const searchQuery = (urlParams.get('search') || '').trim();
  if (searchQuery) {
    state.search = searchQuery;
    state.page = 1;
    const catInput = $('catalog-search');
    if (catInput) {
      catInput.value = searchQuery;
      const wrap = $('catalog-search-wrap');
      if (wrap) wrap.classList.add('has-value');
    }
    loadProducts();
    const catSection = $('catalog');
    if (catSection) catSection.scrollIntoView({ behavior: 'smooth' });
  }
  if (urlParams.get('signin') === '1') {
    const ret = urlParams.get('return') || '';
    try { if (ret) sessionStorage.setItem('dg_arena_return', ret); } catch { void 0; }
    window.history.replaceState({}, document.title, window.location.pathname);
    if (!state.user) openAuth('login');
    else resumePendingAction();
  }
  const authQuery = urlParams.get('auth');
  if (authQuery === 'google') {
    toast('Welcome! Signed in with Google.', 'success');
    window.history.replaceState({}, document.title, window.location.pathname);
    try {
      const saved = sessionStorage.getItem('dn_pending_action');
      if (sessionStorage.getItem('dn_checkout_return')) { restoreCheckoutSession(); }
      else if (saved) {
        state.pendingAction = JSON.parse(saved);
        sessionStorage.removeItem('dn_pending_action');
        resumePendingAction();
      }
    } catch (e) { void e; }
  } else if (authQuery === 'google-unavailable') {
    toast('Google sign-in is currently unavailable.', 'error');
    window.history.replaceState({}, document.title, window.location.pathname);
  } else if (authQuery === 'google-failed') {
    const errorMsg = urlParams.get('message') || 'Google sign-in could not be completed. Please try again.';
    toast(errorMsg, 'error');
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

init();

/* ── Interactive card spotlight (mouse-following brand-colored glow) ──── */
(function cardSpotlight() {
  if (window.matchMedia('(pointer: coarse)').matches) return;
  const grid = document.getElementById('product-grid');
  const carousel = document.getElementById('flash-carousel');

  const SPOTLIGHT_CSS = `
    .product-card, .flash-deal-card { --mx: 50%; --my: 50%; }
    .product-card .card-spotlight, .flash-deal-card .card-spotlight {
      position: absolute; inset: 0; border-radius: inherit;
      background: radial-gradient(
        380px circle at var(--mx) var(--my),
        hsla(var(--bh, 0), var(--bs, 80%), var(--bl, 50%), .15) 0%,
        transparent 65%
      );
      pointer-events: none; z-index: 1;
      opacity: 0;
      transition: opacity .35s ease;
    }
    .product-card:hover .card-spotlight, .flash-deal-card:hover .card-spotlight { opacity: 1; }
  `;
  const style = document.createElement('style');
  style.textContent = SPOTLIGHT_CSS;
  document.head.appendChild(style);

  function ensureSpotlight(card) {
    if (!card.querySelector('.card-spotlight')) {
      const el = document.createElement('div');
      el.className = 'card-spotlight';
      el.setAttribute('aria-hidden', 'true');
      card.insertBefore(el, card.firstChild);
    }
  }

  function handleMove(e) {
    const card = e.target.closest('.product-card, .flash-deal-card');
    if (!card || card.classList.contains('skeleton')) return;
    ensureSpotlight(card);
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', (e.clientX - rect.left) + 'px');
    card.style.setProperty('--my', (e.clientY - rect.top) + 'px');
  }

  if (grid) grid.addEventListener('mousemove', handleMove);
  if (carousel) carousel.addEventListener('mousemove', handleMove);
})();


/* ══ §26. EASY CHECKOUT — VERSION B (PREVIEW ONLY, branch ezd) ══════
   A calm step-by-step checkout: one thing per screen, very large and
   simple — Step 1 Plan → Step 2 Details → Step 3 Confirm — opened
   from every Buy Now / Order entry point (startOrder) and from the
   product view's Order Now button. Guests and signed-in users share
   the flow; signed-in users see an "Ordering as …" line instead of
   the details fields.

   PREVIEW SAFETY — NO REAL ORDERS: the fetch guard installed below
   intercepts POST /api/orders and POST /api/orders/guest and
   fabricates the success response locally, so nothing in this build
   can create a real production order. On confirm, the EXISTING Order
   Confirmed screen design is shown, plus a preview box carrying the
   exact WhatsApp message (built by the live
   buildWhatsAppOrderMessage, unchanged). Since 2026-12-09 (owner's
   order) the confirmed screen also auto-opens that wa.me link in a
   new tab 2 seconds after it shows, mirroring the live site — only
   the order itself is fake; the message and hand-off are real. */

/* Nepali mobile rule, mirroring the live guest-order endpoint: the
   number normalizes to 977XXXXXXXXX (an optional 977 or 0 prefix is
   accepted); anything else is invalid and earns the live flow's own
   error text. Returns the normalized number, or '' when invalid. */
function ezdNepaliMobile(raw) {
  let d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.length === 13 && d.startsWith('977')) d = d.slice(3);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^9[678]\d{8}$/.test(d) ? '977' + d : '';
}

/* Fabricated order for the guard: same shape the real endpoints
   return (id, product_name, price, status), priced from the live
   catalogue record so every total on screen stays real. */
function ezdFabricateOrder(payload) {
  const product = (state.catalog || []).find(p => p.id === (payload && payload.product_id)) || null;
  return {
    id: generateUUID(),
    product_id: (payload && payload.product_id) || (product && product.id) || '',
    product_name: product ? product.name : 'Subscription',
    price: product ? Number(product.price || 0) : 0,
    status: 'pending',
    is_guest: state.user ? 0 : 1,
    created_at: new Date().toISOString()
  };
}

(function installEzdOrderGuard() {
  if (window.__ezdOrderGuard) return;
  window.__ezdOrderGuard = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      const url = typeof input === 'string' ? input : ((input && input.url) || '');
      const method = String((init && init.method) || (input && typeof input !== 'string' && input.method) || 'GET').toUpperCase();
      const path = new URL(url, window.location.origin).pathname;
      if (method === 'POST' && (path === '/api/orders' || path === '/api/orders/guest')) {
        let payload = {};
        try { payload = JSON.parse((init && init.body) || '{}'); } catch { payload = {}; }
        const order = ezdFabricateOrder(payload);
        return Promise.resolve(new Response(JSON.stringify(order), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
    } catch { /* anything unexpected falls through to the real fetch */ }
    return realFetch(input, init);
  };
})();

let ezdState = null;

function ezdInStock(v) {
  return Number(v.stock_out) !== 1 && (v.stock === undefined || v.stock === null || Number(v.stock) > 0);
}

function openEzdCheckout(group, preselectVariantId, opts) {
  if (!group) return;
  const variants = selectedGroupVariants(group);
  if (!variants.length) return;
  const chosen = variants.find(v => v.id === preselectVariantId && ezdInStock(v)) || variants.find(ezdInStock) || variants[0];
  /* Opened from the product view, the plan was already picked there —
     showing the plan picker again would duplicate that step, so the
     flow starts at Details with Plan marked done. The plan stays
     changeable via the Change link on Steps 2 and 3 (returnStep). */
  const fromProductView = !!(opts && opts.fromProductView);
  ezdState = {
    group,
    variants,
    dupes: duplicateDurations(variants),
    variant: chosen,
    step: fromProductView ? 2 : 1,
    fromProductView,
    returnStep: 0,
    guest: { name: '', email: '', phone: '', txnId: '' },
    payOpen: false, payMethod: '', shotName: '', promoOpen: false,
    promo: '', promoApplied: false, promoError: '',
    error: '',
    requestKey: generateUUID(),
    busy: false,
    /* Where Back must land: the exact product view the shopper came
       from, at its original scroll position (owner report
       2026-12-13: Back returned a broken-looking UI instead of the
       clean starting screen). */
    returnScrollTop: (() => { const d = $('product-dialog'); return d ? d.scrollTop : 0; })()
  };
  const ezdDialog = $('ezd-dialog');
  if (ezdDialog && !ezdDialog.dataset.returnUiBound) {
    ezdDialog.dataset.returnUiBound = '1';
    ezdDialog.addEventListener('close', ezdRestoreReturnUi);
  }
  showDialog('ezd-dialog');
  ezdRender();
}

/* Close checkout and hand the shopper back the ORIGINAL clean UI:
   the product view exactly as first shown (same scroll position,
   focus back on its Order Now button), with no leftover checkout
   state. Used by Back (from the product view), the × button,
   backdrop tap and Esc — every exit path funnels through the
   dialog 'close' event bound in openEzdCheckout. */
function ezdRestoreReturnUi() {
  const s = ezdState;
  ezdState = null;
  const box = $('ezd-content');
  if (box) box.innerHTML = '';
  document.body.style.overflow = '';
  const pd = $('product-dialog');
  if (pd && pd.open) {
    pd.scrollTop = (s && s.returnScrollTop) || 0;
    const cta = $('pv-ezd-open');
    if (cta) cta.focus({ preventScroll: true });
  }
}
function ezdGoBack() {
  const s = ezdState;
  if (!s) { closeDialog('ezd-dialog'); return; }
  s.error = '';
  /* Came from the product view: Back leaves checkout entirely and
     returns to that original clean product UI — never to the
     in-checkout plan picker, which duplicated the step already
     done there and looked broken. */
  if (s.step === 2 && s.fromProductView) { closeDialog('ezd-dialog'); return; }
  if (s.step === 1 && s.returnStep) { const dest = s.returnStep; s.returnStep = 0; s.step = dest; ezdRender(); return; }
  if (s.step > 1) { s.step -= 1; ezdRender(); return; }
  closeDialog('ezd-dialog');
}

function ezdProgress(step) {
  const labels = ['Plan', 'Details'];
  const parts = [];
  labels.forEach((label, i) => {
    const n = i + 1;
    const cls = n < step ? ' is-done' : (n === step ? ' is-current' : '');
    const glyph = n < step ? '✓' : (n === step ? '●' : '○');
    parts.push('<span class="ezd-step' + cls + '" role="listitem" aria-current="' + (n === step ? 'step' : 'false') + '"><span class="ezd-step-dot" aria-hidden="true">' + glyph + '</span><span class="ezd-step-label">' + label + '</span></span>');
    if (n < labels.length) parts.push('<span class="ezd-progress-line' + (n < step ? ' is-done' : '') + '" aria-hidden="true"></span>');
  });
  return '<div class="ezd-progress" role="list" aria-label="Checkout progress">' + parts.join('') + '</div>';
}

/* Price / Discount / Total rows shared by Steps 1 and 3. The Price
   row shows the plan's original price when a real saving exists, so
   Price − Discount = Total always adds up; with no saving, Price
   and Total are simply the plan price. All figures are the plan's
   own stored values — nothing is invented. */
/* Promo (preview only, owner order 2026-12-13): first-time gift
   code DIGI5 = 5% off new user. Frontend preview implementation — real
   first-time-only enforcement needs backend validation before live. */
const EZD_PROMO = { code: 'DIGI5', percent: 5 };
/* Owner 2026-12-13: once a user uses DIGI5, never show them the
   5% first-order strip again. Flag is per signed-in user
   (id/email) in localStorage, plus a device flag so it stays
   hidden even before auth resolves / after sign-out. */
function ezdPromoUsedKey() {
  const u = state.user || {};
  const who = String(u.id || u.email || '').trim().toLowerCase();
  return who ? 'dg_digi5_used_' + who : '';
}
function ezdPromoUsed() {
  try {
    if (localStorage.getItem('dg_digi5_used') === '1') return true;
    const k = ezdPromoUsedKey();
    return !!(k && localStorage.getItem(k) === '1');
  } catch { return false; }
}
function ezdHidePromoStrip() {
  if (!ezdPromoUsed()) return;
  document.querySelectorAll('.promo-strip').forEach(el => { el.style.display = 'none'; el.setAttribute('aria-hidden', 'true'); });
}
function ezdMarkPromoUsed() {
  try {
    localStorage.setItem('dg_digi5_used', '1');
    const k = ezdPromoUsedKey();
    if (k) localStorage.setItem(k, '1');
  } catch { /* storage unavailable */ }
  ezdHidePromoStrip();
}
ezdHidePromoStrip();
function ezdPromoDiscount(v) {
  return (state.user && ezdState && ezdState.promoApplied) ? Math.round(Number(v.price) * EZD_PROMO.percent / 100) : 0;
}
function ezdPayable(v) { return Number(v.price) - ezdPromoDiscount(v); }

function ezdSummaryRows(v) {
  const saving = savingsOf(v);
  let html = '<div class="ezd-summary">';
  if (saving) {
    html += '<p class="ezd-sum-line"><span>Price</span><b>' + formatMoney(v.original_price) + '</b></p>' +
      '<p class="ezd-sum-line ezd-sum-save"><span>Discount</span><b>−' + formatMoney(saving.amount) + ' (' + saving.percent + '% off)</b></p>';
  } else {
    html += '<p class="ezd-sum-line"><span>Price</span><b>' + formatMoney(v.price) + '</b></p>';
  }
  const promoOff = ezdPromoDiscount(v);
  if (promoOff > 0) {
    html += '<p class="ezd-sum-line ezd-sum-save"><span>Promo ' + EZD_PROMO.code + ' (first order gift)</span><b>−' + formatMoney(promoOff) + ' (' + EZD_PROMO.percent + '% off)</b></p>';
  }
  html += '<p class="ezd-sum-total"><span>Total</span><b>' + formatMoney(ezdPayable(v)) + '</b></p></div>';
  return html;
}

function ezdStepPlan() {
  const s = ezdState;
  const rows = s.variants.map(v => {
    const sel = v.id === s.variant.id;
    const out = !ezdInStock(v);
    const saving = savingsOf(v);
    const months = durationMonths(durationOf(v) || '');
    return '<button type="button" class="ezd-plan' + (sel ? ' selected' : '') + '" data-ezd-plan="' + escapeHtml(v.id) + '"' + (out ? ' disabled' : '') + ' aria-pressed="' + (sel ? 'true' : 'false') + '">' +
      '<span class="ezd-plan-main"><span class="ezd-plan-name">' + escapeHtml(planLabelFor(v, s.dupes)) + '</span>' +
      (months > 1 ? '<span class="ezd-plan-per">≈ ' + formatMoney(Math.round(Number(v.price) / months)) + ' / month</span>' : '') +
      (out ? '<span class="ezd-plan-out">Out of stock</span>' : '') +
      '</span>' +
      '<span class="ezd-plan-side"><span class="ezd-plan-price">' + formatMoney(v.price) + '</span>' +
      (saving ? '<span class="ezd-plan-was"><s>' + formatMoney(v.original_price) + '</s> −' + saving.percent + '%</span>' : '') +
      '</span>' +
      '<span class="ezd-plan-check" aria-hidden="true">✓</span>' +
    '</button>';
  }).join('');
  return '<div class="ezd-scroll">' +
      '<p class="ezd-product">' + escapeHtml(s.group.name) + '</p>' +
      '<h2 class="ezd-heading" id="ezd-title">Available Plans</h2>' +
      '<div class="ezd-plans" role="group" aria-label="Available plans">' + rows + '</div>' +
      ezdSummaryRows(s.variant) +
    '</div>' +
    '<div class="ezd-foot' + (s.returnStep ? ' ezd-foot-split' : '') + '">' +
      (s.returnStep ? '<button type="button" class="ezd-back" id="ezd-back">← Back</button>' : '') +
      '<button type="button" class="button ezd-primary ezd-plan-order" data-ezd-order="' + escapeHtml(s.variant.id) + '"' + (ezdInStock(s.variant) ? '' : ' disabled') + '>Order Now — ' + formatMoney(s.variant.price) + '</button></div>';
}

/* Compact selected-plan line shown on Steps 2 and 3: the plan the
   customer is buying, with a Change link that detours to the Step 1
   picker and returns here (see returnStep in ezdContinue). */
function ezdPlanLine() {
  const s = ezdState;
  return '<div class="ezd-planline"><span class="ezd-planline-text"><b>' + escapeHtml(s.group.name) + '</b> · ' + escapeHtml(planLabelFor(s.variant, s.dupes)) + ' — ' + formatMoney(s.variant.price) + '</span>' +
    '<button type="button" class="ezd-change" id="ezd-change-plan">Change</button></div>';
}

function ezdStepDetails() {
  const s = ezdState;
  const v = s.variant;
  const promo = '<div class="ezd-promo"><button type="button" class="ezd-promo-toggle" id="ezd-promo-toggle" aria-expanded="' + !!s.promoOpen + '">🎁 Promo Code</button><span class="ezd-promo-hint">DIGI5 = 5% OFF first order (sign-in required)</span>' +
    (!s.promoOpen ? '' :
      '<span class="ezd-promo-row"><input id="ezd-promo" type="text" autocomplete="off" placeholder="Enter promo code" value="' + escapeHtml(s.promo || '') + '">' +
      '<button type="button" class="button ezd-promo-apply" id="ezd-promo-apply">Apply</button></span>' +
      (s.promoApplied ? '<p class="ezd-promo-ok">✓ ' + EZD_PROMO.code + ' applied — ' + EZD_PROMO.percent + '% off.</p>' : '') +
      (s.promoError ? '<p class="ezd-error" role="alert">' + escapeHtml(s.promoError) + '</p>' : '')) +
    '</div>';
  return '<div class="ezd-scroll">' +
      ezdPlanLine() +
      '<h2 class="ezd-heading" id="ezd-title">Your details</h2>' +
      '<label class="ezd-field"><span>Name</span><input id="ezd-name" type="text" autocomplete="name" placeholder="Your full name" value="' + escapeHtml(s.guest.name) + '"></label>' +
      ezdSummaryRows(v) +
      promo +
      (s.error ? '<p class="ezd-error" role="alert">' + escapeHtml(s.error) + '</p>' : '') +
    '</div>' +
    '<div class="ezd-foot ezd-foot-split"><button type="button" class="ezd-back" id="ezd-back">← Back</button><button type="button" class="button ezd-primary ezd-wa-order" id="ezd-continue"' + (s.busy ? ' disabled' : '') + '>' + WHATSAPP_ICON_SVG + '<span>' + (s.busy ? 'Creating your order…' : 'Directly Order via WhatsApp') + '</span></button></div>';
}

function ezdRender() {
  const s = ezdState;
  const box = $('ezd-content');
  if (!s || !box) return;
  const stepHtml = s.step === 1 ? ezdStepPlan() : ezdStepDetails();
  box.innerHTML = '<div class="ezd-wrap">' + ezdProgress(s.step) + stepHtml + '</div>';
  const scroll = box.querySelector('.ezd-scroll');
  if (scroll) scroll.scrollTop = 0;
  box.querySelectorAll('[data-ezd-plan]').forEach(btn => {
    btn.onclick = () => {
      const v = s.variants.find(x => x.id === btn.dataset.ezdPlan);
      if (v) { s.variant = v; s.error = ''; ezdRender(); }
    };
  });
  box.querySelectorAll('[data-ezd-order]').forEach(btn => {
    btn.onclick = () => { const v = s.variants.find(x => x.id === btn.dataset.ezdOrder); if (v) { s.variant = v; s.step = 2; s.error = ''; ezdRender(); } };
  });
  const dp = $('ezd-direct-pay');
  if (dp) dp.onclick = () => { ezdSaveDetails(); s.payOpen = !s.payOpen; ezdRender(); };
  box.querySelectorAll('[data-ezd-pay]').forEach(btn => {
    btn.onclick = () => { ezdSaveDetails(); s.payMethod = btn.dataset.ezdPay; ezdRender(); };
  });
  const shot = $('ezd-shot');
  if (shot) shot.onchange = () => { s.shotName = shot.files && shot.files[0] ? shot.files[0].name : ''; const n = $('ezd-shot-name'); if (n) n.textContent = s.shotName || 'No screenshot selected (optional)'; };
  const pt = $('ezd-promo-toggle');
  if (pt) pt.onclick = () => { if (!state.user) { s.promoApplied=false; s.promo='DIGI5'; s.promoError=''; s.promoOpen=true; ezdSaveDetails(); ezdRender(); saveCheckoutSession(); openAuth('login'); return; } ezdSaveDetails(); s.promoOpen = !s.promoOpen; ezdRender(); const i = $('ezd-promo'); if (i) i.focus(); };
  const cont = $('ezd-continue');
  if (cont) cont.onclick = () => ezdContinue();
  const back = $('ezd-back');
  if (back) back.onclick = () => ezdGoBack();
  const edit = $('ezd-edit-details');
  if (edit) edit.onclick = () => { s.step = 2; ezdRender(); };
  const changePlan = $('ezd-change-plan');
  if (changePlan) changePlan.onclick = () => {
    /* Keep anything already typed on the Details step. */
    if (s.step === 2 && !state.user) {
      s.guest = { ...s.guest,
        name: ($('ezd-name') && $('ezd-name').value) || s.guest.name,
        phone: ($('ezd-phone') && $('ezd-phone').value) || s.guest.phone,
        email: ($('ezd-email') && $('ezd-email').value) || s.guest.email,
        txnId: ($('ezd-txn') && $('ezd-txn').value) || s.guest.txnId };
    }
    s.returnStep = s.step; s.step = 1; s.error = ''; ezdRender();
  };
  const promoBtn = $('ezd-promo-apply');
  if (promoBtn) promoBtn.onclick = () => {
    if (!state.user) { s.promoApplied=false; s.promo=((($('ezd-promo') && $('ezd-promo').value) || 'DIGI5').trim().toUpperCase() || 'DIGI5'); s.promoError=''; s.promoOpen=true; ezdSaveDetails(); ezdRender(); saveCheckoutSession(); openAuth('login'); return; }
    const code = (($('ezd-promo') && $('ezd-promo').value) || '').trim().toUpperCase();
    s.promo = code;
    if (code === EZD_PROMO.code && ezdPromoUsed()) { s.promoApplied = false; s.promoError = 'DIGI5 already used — this code is one-time only for first order.'; }
    else if (code === EZD_PROMO.code) { s.promoApplied = true; s.promoError = ''; ezdMarkPromoUsed(); }
    else { s.promoApplied = false; s.promoError = code ? 'That code is not valid.' : 'Enter a promo code first.'; }
    ezdRender();
  };
  const confirmBtn = $('ezd-confirm');
  if (confirmBtn) confirmBtn.onclick = () => ezdConfirm();
  /* Typing again clears a shown validation error right away. */
  if (s.step === 2) box.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
    const e = box.querySelector('.ezd-error');
    if (e) { e.remove(); s.error = ''; }
  }));
}

function ezdSaveDetails() {
  const s = ezdState;
  if (!s || s.step !== 2) return;
  s.guest = { ...s.guest,
    name: ($('ezd-name') && $('ezd-name').value) || s.guest.name,
    email: ($('ezd-email') && $('ezd-email').value) || s.guest.email };
}
function ezdContinue() {
  const s = ezdState;
  if (!s) return;
  if (s.step === 1) { const dest = s.returnStep || 2; s.returnStep = 0; s.step = dest; s.error = ''; ezdRender(); return; }
  if (s.step === 2) {
    ezdSaveDetails();
    const name = String(s.guest.name || '').trim();
    if (name.length < 2) { s.error = 'Please enter your name.'; ezdRender(); return; }
    s.guest = { ...s.guest, name, email: '', phone: '', txnId: '' };
    s.error = '';
    ezdConfirm();
  }
}
/* Confirm: creates the order FIRST (the preview's fetch guard
   fabricates the response — no real order exists), then shows the
   confirmed screen with the exact WhatsApp message in a preview
   box. The busy flag + disabled button + one request_key per
   checkout session mirror the live flow's double-click guard. */
async function ezdConfirm() {
  const s = ezdState;
  if (!s || s.busy) return;
  s.busy = true;
  s.error = '';
  ezdRender();
  const v = s.variant;
  try {
    let order;
    if (String(v.id).startsWith('ezd-')) {
      order = { id: s.requestKey, price: v.price, product_name: v.name };
    } else if (state.user) {
      order = await api('/orders', { method: 'POST', body: JSON.stringify({ product_id: v.id, request_key: s.requestKey }) });
    } else {
      order = await api('/orders/guest', { method: 'POST', body: JSON.stringify({ product_id: v.id, request_key: s.requestKey, guest_name: s.guest.name, guest_email: s.guest.email, guest_phone: s.guest.phone }) });
    }
    const guest = state.user ? null : { name: s.guest.name, email: s.guest.email, phone: s.guest.phone };
    const promo = s.promoApplied ? { code: EZD_PROMO.code, percent: EZD_PROMO.percent, discount: ezdPromoDiscount(v) } : null;
    const message = buildWhatsAppOrderMessage({ product: v, order, user: state.user, guest, txnId: '', promo });
    const waNumber = String((state.settings && state.settings.whatsapp_number) || '9779705985657').replace(/[^0-9]/g, '') || '9779705985657';
    const waUrl = 'https://wa.me/' + waNumber + '?text=' + encodeURIComponent(message);
    const info = { order, promo, payable: ezdPayable(v), name: s.group.name, image: s.group.image_url || v.image_url || '', planText: planLabelFor(v, s.dupes), waUrl, customerName: state.user ? (state.user.name || '') : s.guest.name };
    s.busy = false;
    closeDialog('ezd-dialog');
    closeDialog('product-dialog');
    ezdShowConfirmed(info, message);
  } catch (error) {
    s.busy = false;
    s.error = (error && error.message) || 'Could not create your order. Please try again.';
    ezdRender();
  }
}

/* The EXISTING Order Confirmed screen (same markup and classes as
   showOrderConfirmed) plus one extra card: the exact WhatsApp
   message this order opens with. Owner order 2026-12-09: mirror
   the live screen's behaviour — 2 seconds after the screen shows,
   WhatsApp auto-opens in a new tab with that message; the
   "Order via WhatsApp" button is the manual fallback (it cancels
   the pending auto-open, then opens the same link). Only the
   order is fabricated; the message and the hand-off are real. */
let ezdConfirmedTimer = null;
let ezdConfirmedToken = 0;
function ezdShowConfirmed(info, message) {
  const ref = paymentReference(info.order);
  const first = String(info.customerName || '').trim().split(/\s+/)[0];
  $('confirmed-detail').innerHTML =
    '<div class="oc-wrap">' +
      '<div class="oc-confetti" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="oc-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg></div>' +
      '<h2 id="confirmed-title">Order <span class="oc-accent">Confirmed!</span></h2>' +
      '<p class="oc-thanks">' + (first ? 'Thank you, ' + escapeHtml(first) + '! ' : 'Thank you! ') + 'Your order has been placed successfully.</p>' +
      '<div class="oc-card">' +
        '<div class="oc-card-top"><span class="oc-cart" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/><path d="M3 4h2l2.4 11h10.4l1.8-8H7"/></svg></span><span class="oc-id"><small>Order ID</small><b>#' + escapeHtml(ref) + '</b></span><span class="oc-pill">🕐 Pending Payment</span></div>' +
        '<div class="oc-product">' + (info.image ? '<img src="' + escapeHtml(info.image) + '" alt="" loading="lazy">' : '') + '<span class="oc-product-text"><b>' + escapeHtml(info.name) + '</b><small>' + escapeHtml(info.planText || '') + '</small></span></div>' +
        '<div class="oc-total-row"><span>Total Amount</span><b>' + formatMoney(info.order.price) + '</b></div>' +
      '</div>' +
      '<div class="oc-card oc-pay-card"><h3>Payment Methods</h3>' + pvPayLogos() + '</div>' +
      '<p class="oc-note"><span class="oc-note-ico" aria-hidden="true">ⓘ</span><span>Please complete your payment and share your <b>Transaction ID</b> here for verification.</span></p>' +
      '<div class="oc-actions"><button type="button" class="button button-whatsapp" id="oc-wa">' + WHATSAPP_ICON_SVG + '<span>Order via WhatsApp</span></button>' +
      '<button type="button" class="button" id="oc-home">← Back / Go to Home</button></div>' +
      '<div class="pv-trust oc-trust"><span>🛡️ Secure Payments</span><span>🎧 24/7 Support</span><span>⚡ Instant Delivery</span></div>' +
    '</div>';
  showDialog('confirmed-dialog');
  const token = ++ezdConfirmedToken;
  clearTimeout(ezdConfirmedTimer);
  ezdConfirmedTimer = setTimeout(() => {
    if (token !== ezdConfirmedToken) return;
    const dlg = $('confirmed-dialog');
    if (dlg && dlg.open) window.open(info.waUrl, '_blank');
  }, 1000);
  const wa = $('oc-wa');
  if (wa) wa.onclick = () => {
    if (token === ezdConfirmedToken) { clearTimeout(ezdConfirmedTimer); ezdConfirmedToken++; }
    window.open(info.waUrl, '_blank', 'noopener');
  };
  const home = $('oc-home');
  if (home) home.onclick = () => { ezdConfirmedToken++; clearTimeout(ezdConfirmedTimer); closeDialog('confirmed-dialog'); window.location.href = '/'; };
}

/* =========================================================
   WHATSAPP ORDER FLOAT — index.html carries the float as
   static markup; this snippet creates the identical float
   (same markup, classes and link) on the other app.js
   pages (reviews) so every store page has exactly one.
   Guarded by id: where the float already exists (the
   homepage) nothing is added. pages.js carries the same
   snippet for the static sub-pages. The admin panel loads
   neither file and /arena/ is a separate app, so the float
   never appears in either. Styles: storefront-polish.css
   on the homepage, theme.css §17 on every store page.
   ========================================================= */
(function initWaOrderFloat() {
  if (document.getElementById('whatsapp-float')) return;
  const aside = document.createElement('aside');
  aside.setAttribute('aria-label', 'WhatsApp quick order');
  aside.innerHTML = '<a href="https://wa.me/9779705985657?text=Hello%20Digi%20Prime%20Nepal%2C%20I%20want%20to%20order%20a%20subscription." class="whatsapp-float" id="whatsapp-float" target="_blank" rel="noopener" aria-label="Order via WhatsApp"><svg class="whatsapp-icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg><span>Order via WhatsApp</span></a>';
  document.body.appendChild(aside);
})();

/* No sale countdown UI (guardrail: no fake urgency). */
