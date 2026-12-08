/* Digi Game Arena — in-preview top-up experience (Version B preview only).
   Mirrors the Bolt Game Arena flow inside Digi Nepal: pick a game, pick a
   package, enter your game ID, order on WhatsApp. Front-end only — orders
   go to WhatsApp exactly like the homepage Free Fire flow; nothing is sent
   to the store backend from this page.
   Data: Free Fire packs/prices = Digi Nepal's own ffPackages list.
   Other games' packs/prices = the Digi Game Arena (Bolt) catalogue. */
(function () {
  'use strict';

  var WA_NUMBER = '9779705985657';

  var GAMES = [
    {
      slug: 'free-fire', name: 'Free Fire', publisher: 'Garena', currency: 'Diamonds',
      idLabel: 'Player UID', idMsg: 'Player ID (UID)', zoneLabel: '', delivery: '1-5 min', hot: true,
      img: 'data:image/webp;base64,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',
      packages: [
        { name: '25 Diamonds', price: 30 },
        { name: '50 Diamonds', price: 65 },
        { name: '115 Diamonds', sub: '100 + 15 Bonus', price: 120 },
        { name: '240 Diamonds', sub: '210 + 30 Bonus', price: 240 },
        { name: '355 Diamonds', price: 360 },
        { name: '480 Diamonds', price: 485 },
        { name: '610 Diamonds', sub: '530 + 80 Bonus', price: 605 },
        { name: '850 Diamonds', price: 840 },
        { name: '1090 Diamonds', price: 1085 },
        { name: '1240 Diamonds', sub: '1080 + 160 Bonus', price: 1210 },
        { name: '1850 Diamonds', price: 1810 },
        { name: '2530 Diamonds', sub: '2200 + 330 Bonus', price: 2415 },
        { name: '5060 Diamonds', price: 4830 },
        { name: 'Weekly Lite', price: 95 },
        { name: 'Weekly Membership', price: 240 },
        { name: 'Monthly Membership', price: 1210 },
        { name: 'Level Up Pass – Level 6', price: 80 },
        { name: 'Level Up Pass – Level 10', price: 125 },
        { name: 'Level Up Pass – Level 15', price: 125 },
        { name: 'Level Up Pass – Level 20', price: 125 },
        { name: 'Level Up Pass – Level 25', price: 125 },
        { name: 'Level Up Pass – Level 30', price: 185 }
      ]
    },
    {
      slug: 'pubg-mobile', name: 'PUBG Mobile', publisher: 'Tencent / Krafton', currency: 'UC',
      idLabel: 'Character ID', idMsg: 'Character ID', zoneLabel: '', delivery: '5-10 min', hot: true,
      img: 'data:image/webp;base64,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',
      packages: [
        { name: '60 UC', price: 150 },
        { name: '325 UC', sub: '300 + 25 Bonus', price: 700, orig: 780 },
        { name: '660 UC', sub: '600 + 60 Bonus', price: 1400, orig: 1550, badge: 'Popular' },
        { name: '1800 UC', sub: '1500 + 300 Bonus', price: 3500, orig: 3900, badge: 'Best Value' },
        { name: '3850 UC', sub: '3000 + 850 Bonus', price: 7000, orig: 7800 },
        { name: '8100 UC', sub: '6000 + 2100 Bonus', price: 14000, orig: 15600 }
      ]
    },
    {
      slug: 'mobile-legends', name: 'Mobile Legends', publisher: 'Moonton', currency: 'Diamonds',
      idLabel: 'User ID', idMsg: 'User ID', zoneLabel: 'Zone ID', delivery: '1-5 min', hot: false,
      img: 'data:image/webp;base64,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',
      packages: [
        { name: '86 Diamonds', sub: '78 + 8 Bonus', price: 230 },
        { name: '172 Diamonds', sub: '156 + 16 Bonus', price: 450 },
        { name: '257 Diamonds', sub: '234 + 23 Bonus', price: 670, orig: 720, badge: 'Popular' },
        { name: '706 Diamonds', sub: '625 + 81 Bonus', price: 1800, orig: 1950 },
        { name: '2195 Diamonds', sub: '1860 + 335 Bonus', price: 5400, orig: 5900, badge: 'Best Value' },
        { name: 'Weekly Diamond Pass', price: 260, orig: 290 }
      ]
    },
    {
      slug: 'cod-mobile', name: 'Call of Duty Mobile', publisher: 'Activision', currency: 'CP',
      idLabel: 'Player UID', idMsg: 'Player UID', zoneLabel: '', delivery: '10-20 min', hot: false,
      img: '', mono: 'CoD',
      packages: [
        { name: '80 CP', price: 160 },
        { name: '420 CP', sub: '400 + 20 Bonus', price: 780, orig: 850, badge: 'Popular' },
        { name: '880 CP', sub: '800 + 80 Bonus', price: 1550, orig: 1700 },
        { name: '2400 CP', sub: '2000 + 400 Bonus', price: 3900, orig: 4300, badge: 'Best Value' }
      ]
    },
    {
      slug: 'genshin-impact', name: 'Genshin Impact', publisher: 'HoYoverse', currency: 'Genesis Crystals',
      idLabel: 'UID', idMsg: 'UID', zoneLabel: 'Server', delivery: '5-15 min', hot: false,
      img: '', mono: 'GI',
      packages: [
        { name: 'Welkin Moon', price: 700, orig: 780, badge: 'Popular' },
        { name: '60 Genesis Crystals', price: 140 },
        { name: '330 Genesis Crystals', sub: '300 + 30 Bonus', price: 700 },
        { name: '1090 Genesis Crystals', sub: '980 + 110 Bonus', price: 2150, orig: 2350 },
        { name: '3880 Genesis Crystals', sub: '3280 + 600 Bonus', price: 7000, orig: 7700, badge: 'Best Value' }
      ]
    },
    {
      slug: 'clash-of-clans', name: 'Clash of Clans', publisher: 'Supercell', currency: 'Gems',
      idLabel: 'Player Tag', idMsg: 'Player Tag', zoneLabel: '', delivery: '10-30 min', hot: false,
      img: '', mono: 'CoC',
      packages: [
        { name: '80 Gems', price: 150 },
        { name: '500 Gems', price: 700 },
        { name: 'Gold Pass', price: 1000, orig: 1100, badge: 'Popular' },
        { name: '1200 Gems', price: 1400, orig: 1550 },
        { name: '2500 Gems', price: 2800, orig: 3100, badge: 'Best Value' }
      ]
    },
    {
      slug: 'valorant', name: 'Valorant', publisher: 'Riot Games', currency: 'VP',
      idLabel: 'Riot ID', idMsg: 'Riot ID', zoneLabel: '', delivery: '10-30 min', hot: true,
      img: '', mono: 'V',
      packages: [
        { name: '475 VP', price: 700 },
        { name: '1000 VP', price: 1400, orig: 1500, badge: 'Popular' },
        { name: '2050 VP', price: 2800, orig: 3000 },
        { name: '3650 VP', price: 4700, orig: 5100, badge: 'Best Value' },
        { name: '5350 VP', price: 7000, orig: 7600 }
      ]
    },
    {
      slug: 'roblox', name: 'Roblox', publisher: 'Roblox Corp.', currency: 'Robux',
      idLabel: 'Username', idMsg: 'Username', zoneLabel: '', delivery: '15-30 min', hot: false,
      img: 'data:image/webp;base64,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',
      packages: [
        { name: '400 Robux', price: 720 },
        { name: '800 Robux', price: 1400, orig: 1500, badge: 'Popular' },
        { name: '1700 Robux', price: 2850, orig: 3100 },
        { name: '4500 Robux', price: 7000, orig: 7600, badge: 'Best Value' }
      ]
    },
    {
      slug: 'steam-wallet', name: 'Steam Wallet', publisher: 'Valve', currency: 'USD',
      idLabel: 'Email Address', idMsg: 'Email', zoneLabel: '', delivery: '5-15 min', hot: false,
      img: '', mono: 'S',
      packages: [
        { name: '$5 Steam Wallet', price: 780 },
        { name: '$10 Steam Wallet', price: 1520, badge: 'Popular' },
        { name: '$20 Steam Wallet', price: 3000, orig: 3150 },
        { name: '$50 Steam Wallet', price: 7400, orig: 7800, badge: 'Best Value' }
      ]
    },
    {
      slug: 'google-play', name: 'Google Play Gift Card', publisher: 'Google', currency: 'USD',
      idLabel: 'Email Address', idMsg: 'Email', zoneLabel: '', delivery: '5-15 min', hot: false,
      img: '', mono: 'GP',
      packages: [
        { name: '$5 Gift Card', price: 780 },
        { name: '$10 Gift Card', price: 1520, badge: 'Popular' },
        { name: '$25 Gift Card', price: 3750, orig: 3950, badge: 'Best Value' }
      ]
    }
  ];

  var state = { game: GAMES[0], pkg: null, method: 'eSewa' };

  function $(id) { return document.getElementById(id); }
  function money(n) { return 'Rs ' + Number(n).toLocaleString('en-US'); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pkgFullName(pkg) { return pkg.name + (pkg.sub ? ' (' + pkg.sub + ')' : ''); }

  var gamesEl = $('arena-games');
  var pkgsEl = $('arena-packages');
  var pkgNoteEl = $('arena-pkg-note');
  var idInput = $('arena-id');
  var idLabel = $('arena-id-label');
  var zoneWrap = $('arena-zone-wrap');
  var zoneInput = $('arena-zone');
  var zoneLabel = $('arena-zone-label');
  var errorEl = $('arena-error');
  var sumName = $('arena-sum-name');
  var sumPrice = $('arena-sum-price');
  var sumMeta = $('arena-sum-meta');
  var orderBtn = $('arena-order');
  if (!gamesEl || !pkgsEl || !idInput || !orderBtn) return;

  function showError(msg) {
    if (!errorEl) return;
    if (msg) { errorEl.textContent = msg; errorEl.hidden = false; }
    else { errorEl.hidden = true; errorEl.textContent = ''; }
  }

  function renderGames() {
    gamesEl.innerHTML = GAMES.map(function (g, i) {
      var media = g.img
        ? '<img class="arena-game-img" src="' + g.img + '" alt="" width="76" height="76" loading="lazy" decoding="async">'
        : '<span class="arena-game-mono" aria-hidden="true">' + esc(g.mono || g.name.slice(0, 1)) + '</span>';
      return '<button type="button" class="arena-game' + (g === state.game ? ' is-active' : '') + '" data-game="' + i + '" aria-pressed="' + (g === state.game) + '">' +
        (g.hot ? '<span class="arena-hot">HOT</span>' : '') +
        media +
        '<span class="arena-game-name">' + esc(g.name) + '</span>' +
        '<span class="arena-game-cur">' + esc(g.currency) + '</span>' +
        '</button>';
    }).join('');
    gamesEl.querySelectorAll('[data-game]').forEach(function (btn) {
      btn.onclick = function () { selectGame(GAMES[Number(btn.dataset.game)], true); };
    });
  }

  function renderPackages() {
    var g = state.game;
    if (pkgNoteEl) pkgNoteEl.textContent = g.name + ' · delivered in ' + g.delivery;
    pkgsEl.innerHTML = g.packages.map(function (pkg, i) {
      return '<button type="button" class="arena-pkg' + (pkg === state.pkg ? ' is-active' : '') + '" data-pkg="' + i + '" aria-pressed="' + (pkg === state.pkg) + '">' +
        '<span class="arena-pkg-top"><span class="arena-pkg-name">' + esc(pkg.name) +
        (pkg.sub ? ' <span class="arena-pkg-sub">(' + esc(pkg.sub) + ')</span>' : '') + '</span>' +
        (pkg.badge ? '<span class="arena-badge">' + esc(pkg.badge) + '</span>' : '') +
        '<span class="arena-pkg-check" aria-hidden="true">✓</span></span>' +
        '<span class="arena-pkg-price">' + money(pkg.price) +
        (pkg.orig ? ' <s>' + money(pkg.orig) + '</s>' : '') + '</span>' +
        '</button>';
    }).join('');
    pkgsEl.querySelectorAll('[data-pkg]').forEach(function (btn) {
      btn.onclick = function () {
        state.pkg = state.game.packages[Number(btn.dataset.pkg)];
        showError('');
        renderPackages();
        renderSummary();
      };
    });
  }

  function renderDetails() {
    var g = state.game;
    if (idLabel) idLabel.textContent = g.idLabel;
    idInput.placeholder = g.slug === 'free-fire' ? 'e.g. 512345678' : 'Enter your ' + g.idLabel;
    idInput.setAttribute('aria-label', g.idLabel);
    if (g.zoneLabel) {
      zoneWrap.hidden = false;
      if (zoneLabel) zoneLabel.textContent = g.zoneLabel;
      zoneInput.placeholder = 'Enter your ' + g.zoneLabel;
    } else {
      zoneWrap.hidden = true;
      zoneInput.value = '';
    }
  }

  function renderSummary() {
    var g = state.game;
    if (state.pkg) {
      sumName.textContent = g.name + ' — ' + pkgFullName(state.pkg);
      sumPrice.textContent = money(state.pkg.price);
    } else {
      sumName.textContent = g.name + ' — select a package';
      sumPrice.textContent = '';
    }
    if (sumMeta) sumMeta.textContent = 'Delivery ' + g.delivery + ' · Pay with ' + state.method;
  }

  function selectGame(game, scroll) {
    state.game = game;
    state.pkg = null;
    showError('');
    renderGames();
    renderPackages();
    renderDetails();
    renderSummary();
    if (scroll && pkgsEl) {
      var step = $('step-package');
      if (step) step.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function validId(game, value) {
    var v = value.trim();
    if (game.slug === 'free-fire') return /^\d{6,15}$/.test(v);
    if (game.idLabel === 'Email Address') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    return v.length >= 3;
  }

  document.querySelectorAll('.arena-pay-btn').forEach(function (btn) {
    btn.onclick = function () {
      state.method = btn.dataset.method || 'eSewa';
      document.querySelectorAll('.arena-pay-btn').forEach(function (other) {
        other.classList.toggle('is-active', other === btn);
        other.setAttribute('aria-checked', String(other === btn));
      });
      renderSummary();
    };
  });

  idInput.addEventListener('input', function () { showError(''); });
  if (zoneInput) zoneInput.addEventListener('input', function () { showError(''); });

  orderBtn.onclick = function () {
    var g = state.game;
    if (!state.pkg) {
      showError('Please select a package first.');
      var step = $('step-package');
      if (step) step.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    var id = idInput.value.trim();
    if (!validId(g, id)) {
      showError(g.idLabel === 'Email Address'
        ? 'Please enter a valid email address for delivery.'
        : 'Please enter a valid ' + g.idLabel + '.');
      idInput.focus();
      return;
    }
    var zone = g.zoneLabel ? zoneInput.value.trim() : '';
    if (g.zoneLabel && !zone) {
      showError('Please enter your ' + g.zoneLabel + '.');
      zoneInput.focus();
      return;
    }
    var lines = [
      'Hello Digi Prime Nepal, I want a game top up.',
      'Game: ' + g.name,
      'Package: ' + pkgFullName(state.pkg) + ' (' + money(state.pkg.price) + ')',
      g.idMsg + ': ' + id
    ];
    if (zone) lines.push(g.zoneLabel + ': ' + zone);
    lines.push('Payment: ' + state.method);
    lines.push('Region: NP');
    window.open('https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
  };

  renderGames();
  renderPackages();
  renderDetails();
  renderSummary();
})();
