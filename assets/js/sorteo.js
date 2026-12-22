/* =========================================================
   COTTON STORE — Sorteo navideño
   Apertura del modal, cierre (X, fondo, Esc) y foco accesible
   ========================================================= */
(() => {
  "use strict";

  const modal = document.getElementById("sorteoModal");
  const trigger = document.getElementById("sorteoOpen");

  // El sorteo termina el 23 de diciembre de 2026 a las 9:00 p. m. (hora de Venezuela, UTC-4).
  const DEADLINE = Date.parse("2026-12-24T01:00:00Z");
  if (Date.now() >= DEADLINE) {
    if (modal) modal.remove();
    if (trigger) trigger.remove();
    return;
  }

  if (!modal) return;
  const closeBtn = document.getElementById("sorteoClose");
  const panel = modal.querySelector(".sorteo-panel");
  const scroller = modal.querySelector(".sorteo-scroll");

  let isOpen = false;
  let lastFocus = null;

  const focusables = () =>
    Array.from(panel.querySelectorAll("a[href], button:not([disabled])")).filter(
      (el) => el.offsetParent !== null
    );

  function open() {
    if (isOpen) return;
    isOpen = true;
    lastFocus = document.activeElement;
    modal.hidden = false;
    if (scroller) scroller.scrollTop = 0;
    document.body.classList.add("is-locked");
    if (trigger) trigger.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => {
      modal.classList.add("is-open");
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    modal.classList.remove("is-open");
    document.body.classList.remove("is-locked");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
    window.setTimeout(() => {
      if (isOpen) return;
      modal.hidden = true;
      if (lastFocus && typeof lastFocus.focus === "function") {
        lastFocus.focus({ preventScroll: true });
      }
    }, 340);
  }

  if (trigger) trigger.addEventListener("click", open);
  if (closeBtn) closeBtn.addEventListener("click", close);

  modal.querySelectorAll("[data-sorteo-close]").forEach((el) => {
    el.addEventListener("click", close);
  });

  const catalogLink = modal.querySelector(".sorteo-catalog");
  if (catalogLink) catalogLink.addEventListener("click", close);

  document.addEventListener("keydown", (event) => {
    if (!isOpen) return;

    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }

    if (event.key !== "Tab") return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
})();
