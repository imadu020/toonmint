/* ToonMint — marketing motion only.
   Gentle scroll-reveals for the hero panel, proof stats, fleet directory,
   sister cards and the closing band. NEVER inside #studio: nothing in the
   tool itself animates or hides. Elements are visible by default — this
   script adds the hidden-start class (.reveal-init) only when an
   IntersectionObserver is available to reveal them again, and it does
   nothing at all under prefers-reduced-motion, so no-JS, reduced-motion
   and failed-load visitors always see the full page. Transform/opacity
   only, on the shared --ease token from style.css. */
(function () {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) return;

  var SELECTOR = '.hero-panel, .proof .stat, .fleet-dir h2, .fleet-group, .sisters h2, .sister-card, .closing-in';
  var targets = Array.prototype.slice.call(document.querySelectorAll(SELECTOR))
    .filter(function (el) { return !el.closest('#studio'); });
  if (!targets.length) return;

  /* Small stagger for siblings revealed together (cards, stats). */
  var seen = new Map();
  targets.forEach(function (el) {
    var parent = el.parentElement;
    var n = seen.get(parent) || 0;
    seen.set(parent, n + 1);
    el.style.transitionDelay = Math.min(n * 70, 350) + 'ms';
    el.classList.add('reveal-init');
  });

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('reveal-in');
      entry.target.classList.remove('reveal-init');
      io.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

  targets.forEach(function (el) { io.observe(el); });
})();
