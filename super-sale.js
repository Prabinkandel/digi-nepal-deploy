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

  function cardHtml(product) {
    var saving = savingsOf(product);
    var out = isOut(product);
    var rating = 0; // owner guardrail: stored default rating is never displayed
    var offBadge = (saving && saving.percent) ? '<span class="fdc-off-badge">-' + saving.percent + '%</span>' : '';
    var theme = getBrandTheme(product.name, product.category_name, product.brand_color || product.brandColor);
    var tvars = themeVarsString(theme);
    var img = dealImageUrl(product);
    var hlKey = baseKey(product.name || '');
    var isHighlight = hlKey === 'capcut pro' || hlKey === 'prime video';
    return '<div class="flash-deal-card fdc-rich fdc-v3' + (isHighlight ? ' fdc-highlight' : '') + (out ? ' is-out' : '') + '" role="listitem" data-ss-id="' + escapeHtml(product.id) + '" style="' + tvars + '"' + (out ? '' : ' tabindex="0"') + '>' +
      (isHighlight ? '<span class="fdc-hl-tag">★ HIGHLIGHT</span>' : '') +
      (img
        ? '<div class="fdc-media"><img class="fdc-bg" src="' + escapeHtml(img) + '" alt="" width="300" height="200" aria-hidden="true" loading="lazy" decoding="async" onerror="this.remove()"><img class="fdc-photo" src="' + escapeHtml(img) + '" alt="' + escapeHtml(product.name || '') + '" width="300" height="200" loading="lazy" decoding="async" onerror="this.remove()">' + offBadge + (out ? '<span class="ss-soldout-pill">SOLD OUT</span>' : '') + '</div>'
        : '<div class="fdc-media fdc-media-mono"><span class="fdc-mono">' + escapeHtml((product.name || '?').trim().charAt(0).toUpperCase()) + '</span>' + offBadge + (out ? '<span class="ss-soldout-pill">SOLD OUT</span>' : '') + '</div>') +
      '<div class="fdc-info">' +
        '<div class="fdc-info-text">' +
          '<h3 class="fdc-name">' + escapeHtml(product.name) + '</h3>' +
          '<div class="fdc-price-row">' +
            '<span class="fdc-price">' + formatMoney(product.price) + '</span>' +
            (rating > 0 ? '<span class="fdc-rating" role="img" aria-label="Rated ' + rating.toFixed(1) + ' out of 5">★ ' + rating.toFixed(1) + '</span>' : '') +
          '</div>' +
          (out ? '<p class="fdc-out-stock">Currently unavailable</p>' : '') +
        '</div>' +
        '<button class="fdc-btn-buy" type="button"' + (out ? ' disabled' : '') + ' aria-label="Buy ' + escapeHtml(product.name) + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg></button>' +
      '</div>' +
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
