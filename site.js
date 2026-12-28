/* This static site uses only the screenshots bundled alongside it. */
(() => {
  'use strict';
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const small = matchMedia('(max-width: 620px)');
  const control = document.querySelector('.switch-theme');
  const tools = document.querySelector('.gallery-tools');
  const inputs = tools ? [...tools.querySelectorAll('input')] : [];
  const figure = document.querySelector('.display');
  const modal = document.querySelector('#detail');
  const lang = root.lang.startsWith('zh') ? 'zh' : 'en';
  let manual = false;

  function show() {
    if (!figure) return;
    const radio = inputs.find(input => input.checked) || inputs[0];
    const frame = figure.querySelector('.screen');
    const src = small.matches ? radio.dataset.compact : radio.value;
    const file = lang + '-' + root.dataset.appearance + '-' + src + '.png';
    const alt = small.matches ? radio.dataset.compactAlt : radio.dataset.alt;
    frame.dataset.slide = radio.value;
    const img = frame.querySelector('img');
    img.src = 'extension/docs/gallery/' + file;
    img.alt = alt;
    figure.querySelector('figcaption').textContent = alt;
    if (modal.open) {
      modal.querySelector('img').src = img.src;
      modal.querySelector('img').alt = alt;
      modal.querySelector('#detail-title').textContent = alt;
    }
  }

  function setAppearance(isDark) {
    root.dataset.appearance = isDark ? 'dark' : 'light';
    control.setAttribute('aria-pressed',String(isDark));
    show();
  }
  control.hidden = false;
  control.addEventListener('click',() => {
    manual = true;
    setAppearance(root.dataset.appearance !== 'dark');
  });
  dark.addEventListener('change',() => { if (!manual) setAppearance(dark.matches); });
  setAppearance(dark.matches);
  if (!tools) return;
  tools.hidden = false;
  small.addEventListener('change',show);
  for (const radio of inputs) radio.addEventListener('change',show);
  tools.querySelector('.zoom').addEventListener('click',() => {
    modal.showModal();
    show();
    modal.scrollTop = 0;
  });
  modal.addEventListener('keydown',event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const step = event.key === 'ArrowRight' ? 1 : -1;
    const index = inputs.findIndex(input => input.checked);
    inputs[(index+step+inputs.length)%inputs.length].checked = true;
    show(); modal.scrollTop = 0;
  });
  modal.addEventListener('click',event => {
    if (event.target !== modal) return;
    const r = modal.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) modal.close();
  });
})();
