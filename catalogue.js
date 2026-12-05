(() => {
  const root = document.documentElement;
  const preference = 'pedling-catalogue-english';
  function applyPreferences() {
    try {
      root.classList.toggle('hide-english', localStorage.getItem(preference) === 'off');
      root.dataset.theme = JSON.parse(localStorage.getItem('pedling-reader-settings'))?.isDark ? 'dark' : 'light';
    } catch {}
    const toggle = document.getElementById('showEnglish');
    if (toggle) toggle.checked = !root.classList.contains('hide-english');
  }
  applyPreferences();
  window.addEventListener('pageshow', applyPreferences);
  window.addEventListener('storage', applyPreferences);

  document.addEventListener('DOMContentLoaded', () => {
    const picker = document.getElementById('volumePicker');
    const toggle = document.getElementById('showEnglish');
    toggle.checked = !root.classList.contains('hide-english');
    toggle.addEventListener('change', () => {
      root.classList.toggle('hide-english', !toggle.checked);
      try { localStorage.setItem(preference, toggle.checked ? 'on' : 'off'); } catch {}
    });
    root.classList.add('has-controls');

    function openVolume(id) {
      const volume = document.getElementById(id);
      if (!volume?.matches('details.volume')) return;
      volume.open = true;
      picker.value = id;
      volume.scrollIntoView({block:'start'});
    }
    picker.addEventListener('change', () => {
      if (!picker.value) return;
      if (location.hash === '#' + picker.value) openVolume(picker.value);
      else location.hash = picker.value;
      document.getElementById(picker.value).querySelector('summary').focus({preventScroll:true});
    });
    window.addEventListener('hashchange', () => openVolume(location.hash.slice(1)));
    document.getElementById('volumes').addEventListener('toggle', event => {
      if (!event.target.open && picker.value === event.target.id) picker.value = '';
    }, true);

    // Save the originating entry in this history item so Back also works when
    // the browser has evicted the catalogue from its back/forward cache.
    document.getElementById('volumes').addEventListener('click', event => {
      const link = event.target.closest('.text-link');
      if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      history.replaceState({returnTitle:link.hash}, '', '#' + link.closest('details').id);
    });
    const id = location.hash.slice(1);
    openVolume(id);
    if (history.state?.returnTitle && id) {
      const origin = Array.from(document.getElementById(id)?.querySelectorAll('.text-link') || [])
        .find(link => link.hash === history.state.returnTitle);
      if (origin) {
        origin.focus({preventScroll:true});
        origin.scrollIntoView({block:'center'});
      }
    }
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  });
})();
