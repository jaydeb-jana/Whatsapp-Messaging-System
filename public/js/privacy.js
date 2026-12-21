/**
 * Workspace Privacy Hide Mode (Sensitive Data Masking)
 * Masks phone numbers, account names, and message contents on screen.
 */
(function () {
  const STORAGE_KEY = 'wf_privacy_mode';

  function maskPhone(raw) {
    const str = (raw || '').trim();
    if (!str || str === 'Disconnected' || str === 'Connecting...' || str === 'Not Connected') {
      return str;
    }
    const clean = str.replace(/\s+/g, '');
    if (clean.length <= 6) return '••••••';
    const prefix = clean.slice(0, 3);
    const suffix = clean.slice(-4);
    return `${prefix} ••••••${suffix}`;
  }

  function maskName(raw) {
    const str = (raw || '').trim();
    if (!str || str.startsWith('Account ')) return str;
    return 'Protected Account';
  }

  function maskMessage(raw) {
    const str = (raw || '').trim();
    if (!str) return str;
    return '•••••••• (Hidden in Privacy Mode)';
  }

  function maskJid(raw) {
    const str = (raw || '').trim();
    if (!str || str === '—') return str;
    if (str.includes('@')) {
      const parts = str.split('@');
      return `••••••@${parts[1]}`;
    }
    return '••••••••••••';
  }

  window.isPrivacyModeEnabled = function () {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === null ? true : stored === 'true';
  };

  window.setSensitiveValue = function (el, rawValue) {
    if (!el) return;
    el.dataset.raw = rawValue || '';
    window.applyPrivacyMasking();
  };

  window.applyPrivacyMasking = function () {
    const isHidden = window.isPrivacyModeEnabled();
    document.body.classList.toggle('privacy-mode-active', isHidden);

    const elements = document.querySelectorAll('[data-sensitive]');
    elements.forEach((el) => {
      if (typeof el.dataset.raw === 'undefined') {
        el.dataset.raw = el.textContent.trim();
      }
      const raw = el.dataset.raw;
      const kind = el.getAttribute('data-sensitive');

      if (!isHidden) {
        el.textContent = raw;
        el.classList.remove('privacy-masked-text');
        return;
      }

      el.classList.add('privacy-masked-text');
      if (kind === 'phone') {
        el.textContent = maskPhone(raw);
      } else if (kind === 'name') {
        el.textContent = maskName(raw);
      } else if (kind === 'message') {
        el.textContent = maskMessage(raw);
      } else if (kind === 'jid') {
        el.textContent = maskJid(raw);
      } else {
        el.textContent = '••••••••';
      }
    });

    const toggleBtn = document.getElementById('privacy-toggle-btn');
    const toggleLabel = document.getElementById('privacy-toggle-label');
    const eyeOpen = document.getElementById('privacy-icon-open');
    const eyeClosed = document.getElementById('privacy-icon-closed');

    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
      toggleBtn.title = isHidden ? 'Hide Mode ON (Click to reveal data)' : 'Hide Mode OFF (Click to mask data)';
      if (isHidden) {
        toggleBtn.style.background = '#ecfdf5';
        toggleBtn.style.borderColor = '#a7f3d0';
        toggleBtn.style.color = '#047857';
      } else {
        toggleBtn.style.background = '#ffffff';
        toggleBtn.style.borderColor = '#cbd5e1';
        toggleBtn.style.color = '#475569';
      }
    }

    if (toggleLabel) {
      toggleLabel.textContent = isHidden ? 'Hide: ON' : 'Hide: OFF';
    }
    if (eyeClosed) eyeClosed.style.display = isHidden ? 'block' : 'none';
    if (eyeOpen) eyeOpen.style.display = isHidden ? 'none' : 'block';
  };

  window.togglePrivacyMode = function () {
    const next = !window.isPrivacyModeEnabled();
    localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
    window.applyPrivacyMasking();
    if (typeof window.showToast === 'function') {
      window.showToast(
        next ? 'Privacy Hide Mode enabled — sensitive numbers & messages masked.' : 'Privacy Hide Mode disabled — data visible.',
        'info'
      );
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    window.applyPrivacyMasking();
  });
})();
