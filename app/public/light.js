// PMGT 2027 · SYNTHETIC DEMO · decoration only. A warm light follows the pointer across the vault, and the surface
// under the pointer catches the light and leans toward it. It writes the pointer position into CSS variables and
// never reads, stores or sends page data. Off on touch screens and under "reduce motion"; without it the pages
// look and work the same, only without the light.
(() => {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  if (!fine.matches || calm.matches) return;
  const root = document.documentElement;
  const SURFACES = '.card, .tile, .bar, .feature, .ws, .roadmap li, .orbs li, .persona-list button, .stage3d, .assay, .show-stage, .ingot, .pagehead, .table-wrap';
  const TILT = 8; // degrees, at most, each way
  let x = 0, y = 0, queued = false, lit = null;
  const paint = () => {
    queued = false;
    root.style.setProperty('--mx', x + 'px');
    root.style.setProperty('--my', y + 'px');
    if (!lit) return;
    const r = lit.getBoundingClientRect();
    const px = (x - r.left) / r.width, py = (y - r.top) / r.height;
    lit.style.setProperty('--sx', (px * 100).toFixed(1) + '%');
    lit.style.setProperty('--sy', (py * 100).toFixed(1) + '%');
    lit.style.setProperty('--ry', ((px - 0.5) * TILT).toFixed(2) + 'deg');
    lit.style.setProperty('--rx', ((0.5 - py) * TILT).toFixed(2) + 'deg');
  };
  const release = (el) => { el.classList.remove('lit'); ['--rx', '--ry'].forEach((p) => el.style.removeProperty(p)); };
  addEventListener('pointermove', (e) => {
    x = e.clientX; y = e.clientY;
    let t = e.target instanceof Element ? e.target.closest(SURFACES) : null;
    if (t && (t.matches('form') || t.querySelector('form'))) t = null; // never tilt something a person types into
    if (t !== lit) { if (lit) release(lit); lit = t; if (lit) lit.classList.add('lit'); }
    root.classList.add('spot-on');
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { root.classList.remove('spot-on'); if (lit) { release(lit); lit = null; } });
})();

// Request form: the publish button names how many suppliers are ticked (works without motion too).
(() => {
  const out = document.querySelector('[data-invite-count]');
  if (!out) return;
  const boxes = [...document.querySelectorAll('[data-invite]')];
  const paint = () => { out.textContent = String(boxes.filter((b) => b.checked).length); };
  boxes.forEach((b) => b.addEventListener('change', paint));
  paint();
})();
