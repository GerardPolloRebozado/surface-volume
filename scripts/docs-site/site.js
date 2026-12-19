(() => {
  const root = window.DOCS_ROOT || './';
  const stored = localStorage.getItem('sv-docs-theme');
  const theme = stored || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;

  document.querySelector('[data-theme-toggle]')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('sv-docs-theme', next);
  });

  document.querySelector('[data-menu-toggle]')?.addEventListener('click', () => {
    document.body.classList.toggle('nav-open');
  });
  document.querySelector('.sidebar-overlay')?.addEventListener('click', () => {
    document.body.classList.remove('nav-open');
  });

  document.querySelectorAll('pre').forEach((pre) => {
    const button = document.createElement('button');
    button.className = 'copy';
    button.type = 'button';
    button.textContent = 'copy';
    button.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent || '';
      try {
        await navigator.clipboard.writeText(code);
        button.textContent = 'copied';
        setTimeout(() => { button.textContent = 'copy'; }, 1200);
      } catch {
        button.textContent = 'select';
      }
    });
    pre.appendChild(button);
  });

  const input = document.querySelector('[data-search]');
  const results = document.querySelector('[data-results]');
  let index = null;
  if (input && results) {
    fetch(`${root}assets/search-index.json`)
      .then((response) => (response.ok ? response.json() : []))
      .then((data) => { index = data; })
      .catch(() => { index = []; });

    input.addEventListener('input', () => {
      const query = input.value.trim().toLowerCase();
      if (!query || !index) { results.classList.remove('open'); results.innerHTML = ''; return; }
      const terms = query.split(/\s+/);
      const hits = index
        .map((entry) => {
          const haystack = `${entry.title} ${entry.text}`.toLowerCase();
          const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
          return { entry, score };
        })
        .filter((hit) => hit.score === terms.length)
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);
      results.innerHTML = hits.length
        ? hits.map(({ entry }) => `<a href="${root}${entry.path}">${entry.title}<small>${entry.excerpt}</small></a>`).join('')
        : '<div class="empty">No matching page</div>';
      results.classList.add('open');
    });
    document.addEventListener('click', (event) => {
      if (!results.contains(event.target) && event.target !== input) results.classList.remove('open');
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') results.classList.remove('open');
    });
  }
})();
