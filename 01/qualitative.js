'use strict';
(() => {
  const cases = window.QUALITATIVE_CASES;
  if (!cases?.length) return;
  const $ = selector => document.querySelector(selector);
  const views = [...document.querySelectorAll('#qualitative-views figure')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0, offset = 0, elapsed = 0, timer = null, visible = false, paused = motion.matches;
  const buttons = cases.map((item, i) => {
    const button = document.createElement('button'); button.type = 'button';
    button.setAttribute('aria-pressed', String(i === 0));
    const img = document.createElement('img'); img.src = item.panels[0]; img.alt = ''; img.loading = 'lazy';
    const label = document.createElement('span'); label.textContent = item.title;
    button.append(img, label); button.addEventListener('click', () => {select(i); schedule();});
    $('#qualitative-thumbnails').append(button); return button;
  });
  function renderViews() {
    const item = cases[current];
    views.forEach((figure, i) => {
      const index = (offset + i) % item.panels.length;
      const img = figure.querySelector('img');
      img.onload = () => {
        if (!motion.matches && img.animate) img.animate([{opacity:.25},{opacity:1}],{duration:450,easing:'ease-out'});
      };
      img.src = item.panels[index];
      img.alt = `${item.title}, paper view ${index + 1}${item.task === 'Spatial reasoning' ? '' : ', annotated target boxes'}`;
      figure.querySelector('figcaption').textContent = `View ${index + 1} / ${item.panels.length}`;
    });
  }
  function select(index) {
    current = (index + cases.length) % cases.length; offset = 0; elapsed = 0;
    const item = cases[current];
    $('#qualitative-task').textContent = item.task;
    $('#qualitative-question').textContent = item.question;
    $('#qualitative-answer-wrap').hidden = !item.answer;
    $('#qualitative-answer').textContent = item.answer || '';
    $('#qualitative-note').textContent = item.boxLabel;
    $('#qualitative-count').textContent = `${current + 1} / ${cases.length}`;
    buttons.forEach((button,i) => button.setAttribute('aria-pressed', String(i === current)));
    renderViews();
  }
  function schedule() {
    clearInterval(timer); timer = null;
    $('#qualitative-pause').textContent = paused ? 'Play' : 'Pause';
    $('#qualitative-pause').setAttribute('aria-pressed',String(paused));
    if (paused || !visible || document.hidden) return;
    timer = setInterval(() => {
      elapsed++;
      if (elapsed >= cases[current].panels.length) select(current + 1);
      else { offset = (offset + 1) % cases[current].panels.length; renderViews(); }
    }, 1800);
  }
  $('#qualitative-prev').addEventListener('click',() => {select(current-1);schedule();});
  $('#qualitative-next').addEventListener('click',() => {select(current+1);schedule();});
  $('#qualitative-pause').addEventListener('click',() => {paused=!paused;schedule();});
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {visible=entries[0].isIntersecting;schedule();},{threshold:.15}).observe($('#qualitative'));
  } else visible = true;
  document.addEventListener('visibilitychange',schedule);
  motion.addEventListener('change', event => {paused=event.matches;schedule();});
  select(0);schedule();
})();
