// Espacio pausa o reanuda la música en las páginas de k0ver. YouTube Music ya lo hace.
const TEXT = 'textarea, [contenteditable], ' +
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="button"])';
const CONTROLS = 'button, input, select, summary, a, [role="button"]';

// Tras hacer clic en un botón o una casilla, siguen con el foco: Espacio no debe
// pulsarlos otra vez. Si se ha llegado a ellos con Tab, sí. No sirve :focus-visible:
// Chromium lo activa al pulsar cualquier tecla, también después de un clic.
// Se captura antes que nadie: los controles de lil-gui no dejan pasar las teclas.
export function onSpace(target, action) {
  let tabbed = false;
  target.addEventListener('pointerdown', () => { tabbed = false; }, true);
  target.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') tabbed = true;
    if (e.code !== 'Space' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    if (e.isComposing || e.target.closest?.(TEXT)) return;
    if (tabbed && e.target.matches?.(CONTROLS)) return;
    e.preventDefault(); // ni pulsa el botón ni desplaza la página
    if (!e.repeat) action();
  }, true);
}
