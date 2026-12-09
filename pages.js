/* pages.js — shared logic for the static sub-pages (about, contact, privacy, terms, refund).
   Kept in an external file so the server's strict Content-Security-Policy
   (script-src 'self') allows it; inline scripts on those pages are blocked. */
(function () {
  'use strict';

  function $(id) {
    return document.getElementById(id);
  }

  /* ── Footer year (static fallback already in markup; refresh to current) ── */
  var yearEl = $('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ── Contact page: load contact email + WhatsApp from site settings ── */
  if ($('contact-email-link')) {
    fetch('/api/settings')
      .then(function (r) { return r.json(); })
      .then(function (s) {
        if (!s) return;
        if (s.contact_email) {
          var el = $('contact-email-link');
          el.textContent = s.contact_email;
          el.setAttribute('href', 'mailto:' + s.contact_email);
        }
        if (s.whatsapp_number) {
          var wa = document.querySelector('a[href*="wa.me"]');
          if (wa) wa.setAttribute('href', 'https://wa.me/' + s.whatsapp_number);
        }
      })
      .catch(function () { /* offline / API down — static defaults remain */ });
  }

  /* ── Contact form submit ── */
  var form = $('contact-form');
  if (!form) return;

  var wrapper = form.closest('.contact-form-wrapper');
  var successBox = $('contact-success');

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = form.querySelector('.contact-submit');
    var oldHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-spinner"></span><span>Sending...</span>';

    var data = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      subject: form.elements.subject.value,
      message: form.elements.message.value.trim()
    };

    fetch('/api/auth/csrf', { credentials: 'same-origin' })
      .then(function (csrfRes) {
        var token = '';
        if (csrfRes.ok) return csrfRes.json().then(function (d) { token = d.csrf || ''; });
        return token;
      })
      .catch(function () { return ''; })
      .then(function (csrf) {
        return fetch('/api/contact', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'x-csrf-token': csrf
          },
          credentials: 'same-origin',
          body: JSON.stringify(data)
        });
      })
      .then(function (res) {
        return res.json().then(function (result) {
          if (!res.ok) {
            var msg = result && result.error ? result.error : 'Something went wrong. Please try again.';
            throw new Error(msg);
          }
          // Success: hide form + its heading, reveal the success panel
          var header = wrapper ? wrapper.querySelector('h2') : null;
          var intro = wrapper ? wrapper.querySelector(':scope > p') : null;
          if (header) header.hidden = true;
          if (intro) intro.hidden = true;
          form.hidden = true;
          if (successBox) successBox.hidden = false;
        });
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.innerHTML = oldHtml;
        var errorDiv = document.createElement('p');
        errorDiv.className = 'contact-error';
        errorDiv.setAttribute('role', 'alert');
        errorDiv.textContent = err && err.message ? err.message : 'Could not send your message. Please try again or reach us on WhatsApp.';
        errorDiv.style.cssText = 'color:#f87171;font-size:.85rem;margin-top:.5rem;padding:.65rem .8rem;border:1px solid rgba(248,113,113,.2);border-radius:.5rem;background:rgba(248,113,113,.08);';
        var existing = form.querySelector('.contact-error');
        if (existing) existing.remove();
        btn.insertAdjacentElement('afterend', errorDiv);
      });
  });
})();

/* ── WhatsApp order float (all static sub-pages) ──
   The homepage carries this float as static markup in
   index.html; this snippet creates the identical float
   (same markup, classes and link) here so every store
   page has exactly one. Guarded by id: reviews.html loads
   both app.js and pages.js and must not end up with two.
   The admin panel loads neither file, so it never appears
   there. Kept in its own IIFE after the main one so the
   contact form's early return above can never skip it.
   Styles live in theme.css §17. */
(function () {
  'use strict';
  if (document.getElementById('whatsapp-float')) return;
  var aside = document.createElement('aside');
  aside.setAttribute('aria-label', 'WhatsApp quick order');
  aside.innerHTML = '<a href="https://wa.me/9779705985657?text=Hello%20Digi%20Prime%20Nepal%2C%20I%20want%20to%20order%20a%20subscription." class="whatsapp-float" id="whatsapp-float" target="_blank" rel="noopener" aria-label="Order via WhatsApp"><svg class="whatsapp-icon" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg><span>Order via WhatsApp</span></a>';
  document.body.appendChild(aside);
})();
