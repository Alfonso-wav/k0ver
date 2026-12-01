// Subtítulos: muestran la frase que corresponde al momento de la canción.
const MAX_SECONDS = 12; // si la siguiente tarda mucho, la frase se retira
const NOTE_SECONDS = 4;
const MAX_GUESS = 0.75; // segundos que se calculan sin noticias de YouTube Music

export const SUBTITLE_DEFAULTS = {
  enabled: false,
  size: 1,
  position: 'bottom',
  next: true,
  delay: 0,
  translate: false,
  language: 'es',
  swap: false
};

// Los mismos códigos que LANGUAGES en translate.js.
export const LANGUAGES = {
  Español: 'es', Catalán: 'ca', Gallego: 'gl', Euskera: 'eu', Inglés: 'en', Francés: 'fr',
  Alemán: 'de', Italiano: 'it', Portugués: 'pt', Japonés: 'ja', Coreano: 'ko', Chino: 'zh-CN'
};

const STATUS = {
  off: 'Desactivados',
  waiting: 'Esperando canción',
  searching: 'Buscando letra…',
  found: 'Letra sincronizada',
  none: 'Sin letra sincronizada',
  instrumental: 'Canción instrumental',
  error: 'No se pudo conectar con LRCLIB'
};

const TRANSLATION_STATUS = {
  off: 'Esperando letra',
  translating: 'Traduciendo…',
  ready: 'Traducida',
  same: 'Ya está en este idioma',
  error: 'No se pudo traducir'
};

// Índice de la última frase que ya ha empezado, o -1 si no hay ninguna.
export function lineAt(lines, time) {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

export class Subtitles {
  constructor(root, settings) {
    this.root = root;
    this.now = root.querySelector('.now');
    this.next = root.querySelector('.next');
    this.note = root.querySelector('.note');
    this.settings = settings;
    this.lines = [];
    this.playback = null;
    this.status = STATUS.off; // se muestra en los ajustes
    this.translation = { status: 'off', lines: [] };
    this.shown = null;
  }

  setTranslation(translation) {
    this.translation = translation;
  }

  // Se muestra en los ajustes.
  get translationStatus() {
    if (!this.settings.translate) return 'Desactivada';
    return TRANSLATION_STATUS[this.translation.status] ?? '';
  }

  // Textos de la línea principal y de la secundaria. La traducción ocupa el sitio
  // de la siguiente frase. Si no se puede traducir, vuelve la siguiente frase.
  compose(index) {
    const original = this.lines[index].text;
    if (!original) return ['', '', false];
    const { status, lines } = this.translation;
    if (this.settings.translate && (status === 'translating' || status === 'ready')) {
      const translated = lines[index] ?? '';
      return this.settings.swap && translated
        ? [translated, original, true]
        : [original, translated, true];
    }
    return [original, this.settings.next ? this.lines[index + 1]?.text ?? '' : '', false];
  }

  setLyrics({ status, lines }) {
    this.lines = lines;
    this.setStatus(status);
  }

  setPlayback(playback) {
    this.playback = playback;
  }

  setStatus(status) {
    const text = STATUS[status] ?? '';
    if (text === this.status) return;
    this.status = text;
    const notify = ['none', 'instrumental', 'error'].includes(status);
    this.note.textContent = notify ? text : '';
    clearTimeout(this.noteTimer);
    if (notify) {
      this.noteTimer = setTimeout(() => { this.note.textContent = ''; }, NOTE_SECONDS * 1000);
    }
  }

  // k0ver lee la posición unas 4 veces por segundo; entre lecturas, se calcula. Con un
  // límite: si el vídeo se parase sin avisar, los subtítulos se adelantarían.
  time() {
    const { position, at, rate, playing } = this.playback;
    const elapsed = playing ? Math.min(Math.max(0, Date.now() - at) / 1000, MAX_GUESS) : 0;
    return position + elapsed * rate - this.settings.delay;
  }

  update() {
    const { enabled, size, position } = this.settings;
    this.root.hidden = !enabled;
    if (!enabled) return;
    this.root.dataset.position = position;
    this.root.style.setProperty('--size', size);

    const { lines } = this;
    let index = -1;
    let visible = false;
    if (lines.length && this.playback) {
      const time = this.time();
      index = lineAt(lines, time);
      visible = index >= 0 && time - lines[index].time < MAX_SECONDS;
    }
    const [first, second, translated] = visible ? this.compose(index) : ['', '', false];
    if (this.now.textContent !== first) this.now.textContent = first;
    if (this.next.textContent !== second) this.next.textContent = second;
    this.next.classList.toggle('translation', translated);

    const key = `${index}|${visible}`;
    if (this.shown === key && this.shownLines === lines) return; // es la misma frase
    this.shown = key;
    this.shownLines = lines;
    if (first) { // reinicia la entrada también si se repite la frase
      this.now.getAnimations().forEach((animation) => animation.cancel());
      this.now.animate(
        [{ opacity: 0, transform: 'translateY(0.3em)' }, { opacity: 1, transform: 'none' }],
        { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180, easing: 'ease-out' }
      );
    }
  }
}
