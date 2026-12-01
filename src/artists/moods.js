// Sentimientos de una canción, de 0 a 1. Se combinan su letra (en español o en inglés),
// las etiquetas de su disco y, menos fiables, el resto de sus letras y el estilo.
// Es una aproximación: cuenta palabras y no entiende la ironía ni las metáforas.
const { normalize } = require('../visualizer/lyrics');

// "*" al final: cualquier terminación. Sin tildes ni eñes, como las deja normalize().
// rate: proporción de palabras con la que el sentimiento llega al máximo.
const LEXICON = {
  joy: {
    rate: 0.014,
    words: `happy happiness happier smile* smiling sunshine joy joyful laugh* celebrat* shine shining
      wonderful glad feliz felices felicidad alegr* sonri* risa risas reir celebr* disfrut* ilusion`
  },
  party: {
    rate: 0.024,
    words: `party parties partying danc* club dancefloor booty bounce drunk shots dj
      fiesta* bail* perre* discoteca* disco rumba* tequila ron trago* botella* parranda* beber
      bebiendo gozar gozando menea* janguea* bellaque*`
  },
  love: {
    rate: 0.035,
    words: `love loved lover loving loves kiss* darling honey heart hearts adore*
      amor amores amar amarte amo amas amaba amado enamor* beso besos besar* besame corazon
      carino abraz* adoro quererte querernos`
  },
  sad: {
    rate: 0.022,
    words: `sad sadness sadder cry crying cries cried tear tears lonely loneliness alone goodbye hurt
      hurts hurting pain painful broken sorrow empty lost regret* grave grief missing
      triste* llor* lagrima* soledad dolor* duele* pena penas olvid* adios perdi perdido perdida
      roto rota rotos vacio vacia extran* ausencia herida* sufr* melancol* nostalgia`
  },
  anger: {
    rate: 0.018,
    words: `hate hated hates hatred kill* fight* war wars blood bloody rage angry anger destroy* enemy
      enemies scream* violence violent revenge bullet* gun guns
      odio odias odiar rabia guerra* sangre matar mata matan mato lucha luchar pelea* grito gritos gritar
      veneno furia infierno destru* golpe golpes mierda maldit* venganza bala balas pistola*`
  },
  calm: {
    rate: 0.022,
    max: 0.3, // hablar de calma no hace tranquila una canción: lo decide lo demás
    words: `calm* peace peaceful quiet* dream dreams dreaming slow slowly breeze gentle gently soft softly
      sleep sleeping breathe ocean sea moon moonlight stars
      calma paz tranquil* sueno suenos silencio suave* despacio brisa mar luna estrella estrellas
      respir* dormir cielo lento`
  }
};

const TAGS = {
  joy: ['happy', 'uplifting', 'joyful', 'playful', 'cheerful', 'optimistic', 'feel good', 'fun',
    'humorous', 'quirky', 'triumphant', 'warm'],
  party: ['party', 'energetic', 'danceable', 'club', 'summer', 'rhythmic', 'upbeat', 'hedonistic'],
  love: ['love', 'romantic', 'sensual', 'passionate', 'love songs', 'sexy', 'sexual', 'romance'],
  sad: ['melancholic', 'melancholy', 'sad', 'depressive', 'bittersweet', 'lonely', 'somber',
    'sombre', 'heartbreak', 'longing', 'breakup', 'death', 'alienation', 'introspective',
    'nostalgic', 'sentimental', 'anxious', 'pessimistic', 'existential'],
  anger: ['angry', 'aggressive', 'rebellious', 'anti-authoritarian', 'apocalyptic', 'violent',
    'protest', 'hateful', 'chaotic', 'misanthropic', 'political'],
  calm: ['calm', 'mellow', 'peaceful', 'relaxing', 'atmospheric', 'ethereal', 'soothing', 'soft',
    'chill', 'dreamy', 'meditative', 'pastoral', 'hypnotic', 'serene']
};

const STYLES = {
  joy: /\b(?:ska|reggae|gospel|swing|motown|power pop|sunshine pop|dance-pop|rumba|funk|bubblegum)\b/,
  party: /\b(?:reggaeton|neoperreo|perreo|dance|house|techno|disco|edm|dancehall|salsa|merengue|cumbia|soca|plena|trance|eurodance|electropop|club)\b/,
  love: /\b(?:bolero|r&b|soul|ballad|balada|bachata|romantic|soft rock|quiet storm)\b/,
  sad: /\b(?:blues|emo|slowcore|sadcore|singer-songwriter|gothic|goth|doom|fado|copla|ranchera|saeta|soleá|flamenco)\b/,
  anger: /\b(?:metal|thrash|hardcore|punk|grunge|industrial|drill|noise rock|hard rock|nu metal)\b/,
  calm: /\b(?:ambient|new age|bossa nova|lo-fi|chillout|chillwave|downtempo|dream pop|folk|acoustic|classical|lounge|trip hop|shoegaze|jazz)\b/
};

const MOODS = Object.keys(LEXICON);
const NEGATIONS = new Set(['no', 'not', 'never', 'dont', 'cant', 'wont', 'aint', 'without', 'sin',
  'nunca', 'ni']);
const MIN_WORDS = 40; // con menos no se puede saber
const MIN_HITS = 3;   // otro idioma o una letra sin palabras claras
const WEIGHTS = { lyrics: 3, tags: 2, album: 1, styles: 1 };
const MIN_WEIGHT = 2.2; // con solo una pista poco fiable, el valor es menor
const MIN_AVERAGE = 3;  // con menos letras, la media no representa al disco

const PATTERNS = Object.fromEntries(MOODS.map((mood) => {
  const words = LEXICON[mood].words.trim().split(/\s+/).map((word) => word.replace('*', '\\w*'));
  return [mood, new RegExp(`^(?:${words.join('|')})$`)];
}));

const round = (value) => Number(Math.min(1, value).toFixed(3));
const build = (score) => Object.fromEntries(MOODS.map((mood) => [mood, round(score(mood))]));

// -> { joy: 0.2, ... } o null si la letra no da pistas.
function readLyrics(lyrics) {
  // Cada verso cuenta una vez: si no, mandaría el estribillo.
  const lines = new Set(lyrics.replace(/['’]/g, '').split(/\r?\n/).map(normalize));
  const words = [...lines].join(' ').split(' ').filter(Boolean);
  if (words.length < MIN_WORDS) return null;
  const hits = Object.fromEntries(MOODS.map((mood) => [mood, []]));
  words.forEach((word, i) => {
    if (NEGATIONS.has(words[i - 1]) || NEGATIONS.has(words[i - 2])) return; // "no llores"
    for (const mood of MOODS) if (PATTERNS[mood].test(word)) hits[mood].push(word);
  });
  if (Object.values(hits).flat().length < MIN_HITS) return null;
  return build((mood) => {
    const variety = Math.min(1, new Set(hits[mood]).size / 2); // una sola palabra no basta
    const { rate, max = 1 } = LEXICON[mood];
    return Math.min(max, hits[mood].length / words.length / rate) * variety;
  });
}

function readTags(tags) {
  const hits = MOODS.map((mood) => tags.filter((tag) => TAGS[mood].includes(tag)).length);
  const top = Math.max(...hits);
  return top ? build((mood) => hits[MOODS.indexOf(mood)] / Math.max(2, top)) : null;
}

function readStyles(genres) {
  const hits = MOODS.map((mood) => genres.filter((genre) => STYLES[mood].test(genre)).length);
  if (!hits.some(Boolean)) return null;
  return build((mood) => (0.8 * hits[MOODS.indexOf(mood)]) / genres.length);
}

// Media de varias letras, para las canciones del disco que no tienen.
function average(scores) {
  if (scores.length < MIN_AVERAGE) return null;
  return build((mood) => scores.reduce((sum, score) => sum + score[mood], 0) / scores.length);
}

// Combina las pistas que haya: { lyrics, tags, album, styles }.
function combine(hints) {
  const known = Object.entries(hints).filter(([, scores]) => scores);
  const total = known.reduce((sum, [name]) => sum + WEIGHTS[name], 0);
  if (!total) return null;
  return build((mood) =>
    known.reduce((sum, [name, scores]) => sum + WEIGHTS[name] * scores[mood], 0) /
      Math.max(total, MIN_WEIGHT));
}

module.exports = { MOODS, readLyrics, readTags, readStyles, average, combine };
