/* super-sale.js — the /super-sale page. Renders the live sale campaign from
   /api/campaigns/active — the exact same data source as the homepage
   flash-sale section — as a grid of the homepage's flash-deal cards.
   Card/Buy actions deep-link to /#product=<id>, the store's product route
   (the same link the generated product pages use for Buy), which opens the
   product on the homepage with the full order flow. Prices and stock come
   from the live API response; nothing is hardcoded. */
(function () {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var formatMoney = function (amount) {
    return new Intl.NumberFormat('en-NP', { style: 'currency', currency: 'NPR', maximumFractionDigits: 0 }).format(Number(amount || 0));
  };

  /* Same pricing helper as app.js savingsOf(). */
  function savingsOf(product) {
    var price = Number(product.price || 0);
    var was = Number(product.original_price || 0);
    if (!was || was <= price) return null;
    return { amount: was - price, percent: Math.round(((was - price) / was) * 100) };
  }

  function stripDurationSuffix(name) {
    return String(name || '').trim().replace(/[\s\-\u2013\u2014]*\b\d+\s*(months?|years?|days?|weeks?)\s*$/i, '').trim();
  }

  function baseKey(name) {
    var k = String(name || '').trim().toLowerCase();
    k = stripDurationSuffix(k) || k;
    k = k.replace(/\s*\([^)]*\)\s*$/, '').trim();
    k = stripDurationSuffix(k) || k;
    return k;
  }

  /* ── Brand theming (ported from app.js so the cards match the homepage) ── */
  function hexToHSL(hex) {
    hex = hex.replace('#', '');
    var r = parseInt(hex.substr(0, 2), 16) / 255, g = parseInt(hex.substr(2, 2), 16) / 255, b = parseInt(hex.substr(4, 2), 16) / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
  }

  var BRAND_COLORS = {
    netflix: ['#E50914', '#FF6B6B'], spotify: ['#1DB954', '#1ED760'], youtube: ['#FF0000', '#FF4444'],
    chatgpt: ['#10A37F', '#1ED4A8'], openai: ['#10A37F', '#1ED4A8'], gpt: ['#10A37F', '#1ED4A8'],
    gemini: ['#4B9BE8', '#E44FA0'], capcut: ['#E44FA0', '#fff'],
    claude: ['#E8843C', '#F5A05A'], anthropic: ['#E8843C', '#F5A05A'],
    canva: ['#00C4CC', '#7D2AE8'], figma: ['#A259FF', '#0ACF83'], adobe: ['#FA0F00', '#FF6B6B'],
    microsoft: ['#00A4EF', '#FFB900'], office: ['#00A4EF', '#FFB900'], '365': ['#00A4EF', '#FFB900'],
    google: ['#4285F4', '#34A853'], github: ['#8B949E', '#F0F6FC'], copilot: ['#8B949E', '#F0F6FC'],
    duolingo: ['#58CC02', '#1CB0F6'], coursera: ['#0056D2', '#38BDF8'],
    linkedin: ['#0077B5', '#00A0DC'], notion: ['#787774', '#F7F6F3'],
    disney: ['#113CCF', '#29B6F6'], hotstar: ['#113CCF', '#29B6F6'],
    expressvpn: ['#DA3940', '#F87171'], nordvpn: ['#4687FF', '#6366F1'], nord: ['#4687FF', '#6366F1'],
    surfshark: ['#29B6F6', '#14B8A6'], vpn: ['#14B8A6', '#6366F1'],
    prime: ['#00A8E1', '#1ED760'], amazon: ['#FF9900', '#FFD700'],
    midjourney: ['#B8C4D4', '#FFFFFF'], apple: ['#A2AAAD', '#FFFFFF'],
    grammarly: ['#15C39A', '#0BA770'], zoom: ['#2D8CFF', '#0B5CFF'],
    dropbox: ['#0061FF', '#60A5FA'], slack: ['#4A154B', '#E01E5A'],
    twitch: ['#9146FF', '#BF94FF'], telegram: ['#0088CC', '#34AADC'],
    whatsapp: ['#25D366', '#128C7E']
  };

  var CATEGORY_PALETTES = {
    'ai tools': ['#8B5CF6', '#06B6D4'], 'ai': ['#8B5CF6', '#06B6D4'],
    'entertainment': ['#E11D48', '#FB7185'], 'streaming': ['#E11D48', '#FB7185'],
    'design & media': ['#D946EF', '#F59E0B'], 'design': ['#D946EF', '#F59E0B'], 'media': ['#D946EF', '#F59E0B'],
    'cloud & office': ['#2563EB', '#38BDF8'], 'cloud': ['#2563EB', '#38BDF8'], 'productivity': ['#2563EB', '#38BDF8'],
    'education': ['#10B981', '#84CC16'], 'learning': ['#10B981', '#84CC16'],
    'security & vpn': ['#14B8A6', '#6366F1'], 'security': ['#14B8A6', '#6366F1'],
    'gaming': ['#EF4444', '#F97316'], 'games': ['#EF4444', '#F97316'], 'game': ['#EF4444', '#F97316']
  };

  var DEFAULT_THEME = { primary: hexToHSL('#EF4444'), secondary: hexToHSL('#F97316') };

  function getBrandTheme(name, category, explicitHex) {
    if (explicitHex && typeof explicitHex === 'string' && /^#[0-9a-f]{3,8}$/i.test(explicitHex.trim())) {
      var primary = hexToHSL(explicitHex.trim());
      var secondary = [(primary[0] + 25) % 360, Math.min(100, primary[1] + 5), Math.min(85, primary[2] + 10)];
      return { primary: primary, secondary: secondary };
    }
    var n = (name || '').toLowerCase();
    for (var brand in BRAND_COLORS) {
      if (Object.prototype.hasOwnProperty.call(BRAND_COLORS, brand) && n.includes(brand)) {
        return { primary: hexToHSL(BRAND_COLORS[brand][0]), secondary: hexToHSL(BRAND_COLORS[brand][1]) };
      }
    }
    var cat = (category || '').toLowerCase();
    for (var key in CATEGORY_PALETTES) {
      if (Object.prototype.hasOwnProperty.call(CATEGORY_PALETTES, key) && cat.includes(key)) {
        return { primary: hexToHSL(CATEGORY_PALETTES[key][0]), secondary: hexToHSL(CATEGORY_PALETTES[key][1]) };
      }
    }
    return DEFAULT_THEME;
  }

  function themeVarsString(theme) {
    return '--bh:' + theme.primary[0] + ';--bs:' + theme.primary[1] + '%;--bl:' + theme.primary[2] +
      '%;--bh2:' + theme.secondary[0] + ';--bs2:' + theme.secondary[1] + '%;--bl2:' + theme.secondary[2] + '%';
  }

  var BRAND_LOGOS = {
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

  var BRAND_LOGO_OVERRIDE = { 'chatgpt plus': true, 'capcut pro': true, 'prime video': true };
  function brandLogoOverrideFor(name) {
    var key = baseKey(name || '');
    return BRAND_LOGO_OVERRIDE[key] ? (BRAND_LOGOS[key] || '') : '';
  }

  /* Same resolution order as app.js dealImageUrl(). */
  function dealImageUrl(product) {
    var override = brandLogoOverrideFor(product.name);
    if (override) return override;
    if (product.image_url) return product.image_url;
    return brandLogoFor(product.name) || '';
  }

  /* Same out-of-stock rule as the catalogue cards: the admin stock_out flag,
     or a tracked stock count at zero. */
  function isOut(product) {
    return Number(product.stock_out) === 1 ||
      (product.stock !== undefined && product.stock !== null && Number(product.stock) <= 0);
  }

  /* Same daily countdown as the homepage flash section (ends midnight NPT). */
  function startCountdown() {
    var el = $('flash-countdown');
    if (!el) return;
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var tick = function () {
      var npt = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' }));
      var end = new Date(npt);
      end.setHours(24, 0, 0, 0);
      var s = Math.max(0, Math.floor((end - npt) / 1000));
      el.textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
    };
    tick();
    setInterval(tick, 1000);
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
      return '<span class="brand-badge brand-netflix" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><path d="M13 6V34M27 6V34" stroke="#B81D24" stroke-width="5" stroke-linecap="round"/><path d="M13 6L27 34" stroke="#E50914" stroke-width="5.2" stroke-linecap="round"/></svg></span>';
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
      return '<span class="brand-badge brand-capcut" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M27 7H16a9 9 0 0 0-9 9v8a9 9 0 0 0 9 9h11"/><path d="M13 33h11a9 9 0 0 0 9-9v-8a9 9 0 0 0-9-9H13"/></svg></span>';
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
      return '<span class="brand-badge brand-spotify" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><circle cx="20" cy="20" r="16" fill="#1ED760"/><path d="M12 15.5C17 14 23.5 14.6 28 16.8" stroke="#121212" stroke-width="2.6" stroke-linecap="round"/><path d="M13 20.2C17.2 19 22.2 19.5 26.5 21.4" stroke="#121212" stroke-width="2.2" stroke-linecap="round"/><path d="M14.2 24.6C17.6 23.7 21.4 24.1 24.8 25.6" stroke="#121212" stroke-width="1.9" stroke-linecap="round"/></svg></span>';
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
      return '<span class="brand-badge brand-prime" aria-hidden="true"><svg viewBox="0 0 40 40" width="48" height="48" fill="none"><path d="M3 13C10 26 30 26 37 11" stroke="#00A8E1" stroke-width="3.4" stroke-linecap="round"/><path d="M32 7.5L37.5 10.5L34 16" stroke="#00A8E1" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
    }
    const initials = (name || '?').trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
    return '<span class="product-monogram brand-monogram" aria-hidden="true">' + escapeHtml(initials || '?') + '</span>';
  }

  function cardHtml(product) {
    var out = isOut(product);
    /* Reference card: flat centered logo, name, larger price, Add to cart. */
    return '<div class="flash-deal-card fdc-rich fdc-v4' + (out ? ' is-out' : '') + '" role="listitem" data-ss-id="' + escapeHtml(product.id) + '"' + (out ? '' : ' tabindex="0"') + '>' +
      '<div class="fdc-tile fdc-tile-flat">' + (function(){ var logo = brandLogoFor(product.name) || product.image_url || ''; return logo ? '<div class="product-image card-logo card-full-logo"><img src="' + escapeHtml(logo) + '" alt="' + escapeHtml(product.name || '') + '" loading="lazy" decoding="async" onerror="this.style.display=\'none\';if(this.nextElementSibling)this.nextElementSibling.style.display=\'flex\';"><span class="brand-fallback-wrap" style="display:none">' + getBrandEmblem(product.name) + '</span></div>' : getBrandEmblem(product.name); })() + '</div>' +
      '<h3 class="fdc-name">' + escapeHtml(product.name) + '</h3>' +
      '<div class="fdc-price-row"><span class="fdc-price">' + formatMoney(product.price) + '</span></div>' +
      '<div class="fdc-buy-row"><button class="fdc-btn-buy" type="button"' + (out ? ' disabled' : '') + ' aria-label="Add to cart ' + escapeHtml(product.name) + '">' + (out ? 'Sold out' : 'Add to cart') + '</button></div>' +
    '</div>';
  }

  function showStatus(text) {
    var grid = $('ss-grid');
    if (grid) grid.innerHTML = '';
    var status = $('ss-status');
    if (status) { status.textContent = text; status.hidden = false; }
  }

  function render(campaign, items) {
    if (campaign) {
      document.body.classList.remove('campaign-default', 'campaign-festive-red', 'campaign-gold-red', 'campaign-dark-premium', 'campaign-neon-offer');
      document.body.classList.add('campaign-' + (campaign.theme_variant || 'default'));
      var root = document.documentElement;
      if (campaign.accent_color) root.style.setProperty('--campaign-accent', campaign.accent_color);
      if (campaign.bg_color) root.style.setProperty('--campaign-bg', campaign.bg_color);
      var badge = document.querySelector('.flash-badge-text');
      if (badge) badge.textContent = campaign.short_label || 'ON SALE';
      var title = document.querySelector('.flash-title');
      if (title && campaign.name) title.textContent = campaign.name;
      var sub = document.querySelector('.flash-subtitle');
      if (sub && campaign.subtitle) sub.textContent = campaign.subtitle;
      if (campaign.name) document.title = campaign.name + ' — Digi Prime Nepal';
    }

    if (!items.length) {
      showStatus('No sale products right now — browse all subscriptions below.');
      return;
    }
    var limit = campaign && campaign.max_products ? campaign.max_products : items.length;
    var grid = $('ss-grid');
    grid.innerHTML = items.slice(0, limit).map(cardHtml).join('');
    grid.querySelectorAll('[data-ss-id]').forEach(function (card) {
      var product = items.find(function (p) { return String(p.id) === card.dataset.ssId; });
      if (!product || isOut(product)) return;
      var go = function () { window.location.href = '/#product=' + encodeURIComponent(product.id); };
      var buyBtn = card.querySelector('.fdc-btn-buy');
      if (buyBtn) buyBtn.addEventListener('click', function (e) { e.stopPropagation(); go(); });
      card.addEventListener('click', go);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
  }

  startCountdown();

  fetch('/api/campaigns/active', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (result) {
      if (!result || !result.campaign) {
        showStatus('The sale is not live right now — browse all subscriptions below.');
        return;
      }
      render(result.campaign, Array.isArray(result.items) ? result.items : []);
    })
    .catch(function () {
      showStatus('Could not load the sale right now — browse all subscriptions below.');
    });
})();
