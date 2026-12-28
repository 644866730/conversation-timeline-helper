/* This file only runs in the standalone, offline preview. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const shadow = $('gpt-timeline-next-root').shadowRoot;
  const launcher = shadow.querySelector('.directory-launcher');
  const dialog = $('tour-viewer'), shot = $('static-shot');
  const small = matchMedia('(max-width:620px)');
  const pages = [...document.querySelectorAll('.tour-select button')];
  let view = 'library';
  const dark = () => document.documentElement.dataset.theme === 'dark';
  function paint() {
    const format = small.matches && view === 'library' ? 'library-mobile' : view;
    shot.dataset.format = format;
    shot.src = window.tourGallery[(dark()?'dark-':'light-')+format];
    pages.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.page === view)));
    shot.alt = pages.find(button => button.dataset.page === view).textContent+'实机截图';
  }
  function show(page) {
    view = page;
    if (!dialog.open) dialog.showModal();
    paint();
    dialog.scrollTop = 0;
  }
  function syncTheme() {
    for (const button of document.querySelectorAll('[data-appearance]')) {
      button.setAttribute('aria-pressed',String(dark()));
      button.title = dark() ? '切换到浅色' : '切换到深色';
    }
    if (dialog.open) paint();
  }
  for (const button of document.querySelectorAll('[data-appearance]')) {
    button.addEventListener('click',() => {
      document.documentElement.dataset.theme = dark() ? 'light' : 'dark';
      syncTheme();
    });
  }
  for (const button of document.querySelectorAll('[data-page]')) button.addEventListener('click',() => show(button.dataset.page));
  dialog.addEventListener('keydown',e => {
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = pages.findIndex(page => page.dataset.page === view);
    const next = pages[(i+(e.key === 'ArrowRight' ? 1 : -1)+pages.length)%pages.length];
    show(next.dataset.page);
    next.focus({preventScroll:true});
  });
  dialog.addEventListener('click',e => {
    if (e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
  });
  small.addEventListener('change',() => { if (dialog.open) paint(); });
  $('toggle').addEventListener('click',() => launcher.click());
  const reflect = () => {
    document.documentElement.classList.toggle('tour-open',launcher.getAttribute('aria-expanded') === 'true');
    $('toggle').setAttribute('aria-expanded',launcher.getAttribute('aria-expanded'));
    $('toggle').textContent = launcher.getAttribute('aria-expanded') === 'true' ? '收起目录' : '打开目录';
  };
  new MutationObserver(reflect).observe(launcher,{attributes:true,attributeFilter:['aria-expanded']});
  reflect();
  // Open the offline gallery for the library shortcut. No privileged call
  // is available to a local HTML file, and no data is written to disk.
  chrome.runtime.sendMessage = async message => {
    if (message?.type !== 'GTN_OPEN_LIBRARY') return {ok:false};
    show('library'); return {ok:true};
  };
  syncTheme();
  const roomy = matchMedia('(min-width:941px)');
  if (roomy.matches) launcher.click();
  roomy.addEventListener('change',() => {
    if (!roomy.matches && launcher.getAttribute('aria-expanded') === 'true') launcher.click();
  });
})();
