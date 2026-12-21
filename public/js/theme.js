/**
 * Dark / Light Theme Controller
 * Persists preference in localStorage ('wf_theme') and updates <html data-theme="...">.
 */
(function () {
  const STORAGE_KEY = 'wf_theme';

  function getPreferredTheme() {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    return 'light';
  }

  function updateToggleUI(theme) {
    const isDark = theme === 'dark';
    const sunIcons = document.querySelectorAll('.theme-icon-sun');
    const moonIcons = document.querySelectorAll('.theme-icon-moon');
    const labels = document.querySelectorAll('.theme-toggle-label');
    const btns = document.querySelectorAll('.theme-toggle-btn');

    sunIcons.forEach((el) => (el.style.display = isDark ? 'block' : 'none'));
    moonIcons.forEach((el) => (el.style.display = isDark ? 'none' : 'block'));
    labels.forEach((el) => (el.textContent = isDark ? 'Light' : 'Dark'));
    btns.forEach((btn) => {
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      btn.title = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';
    });
  }

  window.applyTheme = function (theme) {
    const normalized = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    updateToggleUI(normalized);
  };

  window.toggleTheme = function () {
    const current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
    const next = current === 'dark' ? 'light' : 'dark';
    localStorage.setItem(STORAGE_KEY, next);
    window.applyTheme(next);
  };

  // Apply immediately
  window.applyTheme(getPreferredTheme());

  document.addEventListener('DOMContentLoaded', () => {
    updateToggleUI(getPreferredTheme());
  });
})();
