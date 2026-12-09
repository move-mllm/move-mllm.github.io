'use strict';
(() => {
  const tabs = [...document.querySelectorAll('.result-index [role="tab"]')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
  function select(index, focus = false) {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[i].hidden = !active;
    });
    if (focus) tabs[index].focus({ preventScroll: true });
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(index));
    tab.addEventListener('keydown', event => {
      const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (next !== undefined) { event.preventDefault(); select(next, true); }
    });
  });
  // Preserve existing links to individual result tables.
  function fromHash() {
    const index = panels.findIndex(panel => `#${panel.id}` === window.location.hash);
    if (index >= 0) select(index);
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
