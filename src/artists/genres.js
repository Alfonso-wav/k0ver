// Árbol de estilos para la cascada. Cada canción está en un solo sitio, así que las de
// una rama suman siempre lo mismo que la rama.
//
// Cada línea es una rama, y la sangría indica de cuál sale:
//   Nombre [época] = estilos de MusicBrainz, separados por comas
// El jazz y la clásica van por orden de época. Lo demás, por tamaño.
// [!época] sirve además para elegir: es cuando se grabó. En la clásica no puede ser,
// porque las grabaciones son muy posteriores a las obras.
const OUTLINE = `
Pop = popular music
  Rock = rock, punk blues, electronic rock, piano rock, comedy rock, christian rock, instrumental rock, acoustic rock, world fusion rock, dance-rock
    Rock and roll = rock and roll, rockabilly, neo-rockabilly, psychobilly, surf, surf rock, vocal surf, instrumental surf, eleki, rautalanka
    Garage y beat = garage rock, garage punk, garage rock revival, proto-punk, mod, mod revival, merseybeat, freakbeat, beat music, beat rock, frat rock, pub rock, british rhythm & blues, nederbeat, group sounds
    Rock clásico = classic rock, aor, arena rock, soft rock, heartland rock, roots rock, mainstream rock, boogie rock, yacht rock, jam band, rock opera
      Southern y raíces = southern rock, swamp rock, country rock
      Folk rock = folk rock, british folk rock, celtic rock
    Blues rock = blues rock
    Psicodélico = psychedelic rock, acid rock, neo-psychedelia, heavy psych, garage psych, space rock, space rock revival, raga rock, psychedelic, anatolian rock, paisley underground, zamrock
    Progresivo = progressive rock, neo-progressive rock, crossover prog, progressive
      Sinfónico = symphonic prog, symphonic rock
      Canterbury = canterbury scene
      Krautrock y zeuhl = krautrock, zeuhl
      Avant-prog = avant-prog, brutal prog
      Rock andaluz = rock andaluz
    Art rock = art rock, art punk
    Rock experimental = experimental rock, post-rock, math rock, noise rock, no wave, pigfuck
    Hard rock = hard rock, occult rock, sleaze rock
      Stoner y desert = stoner rock, desert rock
    Glam = glam, glam rock, glam punk
    Funk rock = funk rock
    Rap rock = rap rock, rapcore
    Punk = punk, punk rock, alternative punk, folk punk, gypsy punk, celtic punk, cowpunk, horror punk, street punk, oi, uk82, anarcho-punk, queercore, riot grrrl, dance-punk, electropunk, surf punk, deathrock
      Post-punk y new wave = post-punk, post-punk revival, new wave, dark wave, coldwave, gothic, gothic rock, minimal wave, neue deutsche welle, new romantic, ethereal wave
      Hardcore = hardcore punk, beatdown hardcore, melodic hardcore, crust punk, d-beat, powerviolence, thrashcore, tough guy hardcore, skacore, digital hardcore
      Post-hardcore y screamo = post-hardcore, progressive post-hardcore, screamo, emoviolence, swancore, sasscore
      Emo = emo, emocore, midwest emo, emo pop
      Pop punk y skate = pop punk, neon pop punk, skate punk, easycore, ska punk
    Alternativo = alternative rock, slacker rock, geek rock
      Grunge = grunge
      Post-grunge = post-grunge
      Britpop y madchester = britpop, post-britpop, madchester
      Shoegaze = shoegaze, doomgaze, shitgaze, dreampunk
      Slowcore = slowcore
      Lo-fi = lo-fi
    Indie = indie rock, jangle pop, c86, noise pop, indie surf, dunedin sound
    Industrial = industrial rock, industrial, post-industrial, death industrial, martial industrial
    Rock latino y en español = latin rock, rock urbano, rock urbano mexicano, rock andino, rock rural
    Metal = metal
      Heavy metal = heavy metal, nwobhm, traditional doom metal, pop metal, celtic metal, pagan black metal, southern metal
      Glam metal = glam metal
      Speed y power = speed metal, power metal, us power metal, neoclassical metal, symphonic metal, gothic metal, folk metal, viking metal, medieval metal
      Thrash = thrash metal, crossover thrash, technical thrash metal
      Groove metal = groove metal, rap metal groove
      Death metal = death metal, melodic death metal, brutal death metal, technical death metal, old school death metal, death 'n' roll, slam death metal
      Black metal = black metal, atmospheric black metal, symphonic black metal, depressive black metal, blackgaze, war metal
      Doom, sludge y stoner = doom metal, sludge metal, stoner metal, drone metal, funeral doom metal, epic doom metal, death-doom metal, atmospheric sludge metal
      Metal progresivo = progressive metal, avant-garde metal, post-metal, djent, thall, mathcore
      Metal alternativo = alternative metal
      Nu metal y rap metal = nu metal, rap metal
      Funk metal = funk metal
      Metal industrial = industrial metal, cyber metal, neue deutsche härte
      Metalcore = metalcore, melodic metalcore, progressive metalcore, electronicore, crunkcore
      Deathcore y grindcore = deathcore, downtempo deathcore, grindcore, deathgrind, goregrind, pornogrind, cybergrind
  Pop comercial = pop, ballad, europop, eurobeat, pop soul pop, operatic pop, adult contemporary
    Pop de los grandes cantantes = traditional pop, easy listening, lounge, cabaret, dark cabaret, vaudeville, music hall, tin pan alley, close harmony, barbershop, brill building, exotica, space age pop, musical
    Pop de los 60 = sunshine pop, baroque pop, chamber pop, psychedelic pop, progressive pop, toytown pop, yé-yé, doo-wop, beach music
    Pop rock y power pop = pop rock, power pop, jovem guarda
    Synth-pop = synth-pop, electropop, bitpop, futurepop, sophisti-pop
    Dance pop = dance-pop, eurodance, euro-disco, italo dance, bubblegum dance, hands up
    Pop juvenil = teen pop, bubblegum pop
    Art pop = art pop, avant-garde pop, glitch pop, hypnagogic pop, neo-acoustic, shibuya-kei
    Dream pop = dream pop, ambient pop
    Pop alternativo e indie = alternative pop, indie pop, bedroom pop, twee pop, indietronica, folk pop
    Hyperpop = hyperpop, bubblegum bass, digicore, dariacore
    Pop asiático = k-pop, j-pop, c-pop, cantopop, mandopop, v-pop, t-pop, city pop, neo-city pop, kayōkyoku, korean ballad, enka, visual kei, j-rock
    Pop latino = latin pop, latin ballad, tropipop, canción melódica, flamenco pop, pop rap latino
    Chanson y canzone = chanson française, chanson réaliste, chanson à texte, chanson québécoise, canzone d'autore, canzone napoletana, schlager
  Electrónica = electronic, electronica, progressive electronic, experimental electronic, livetronica, electroclash, electro swing, dance, club, electroacoustic pop, leftfield, synth funk, moogsploitation, folktronica, funktronica
    Ambient = ambient, dark ambient, space ambient, tribal ambient, ritual ambient, ambient americana, new age, drone, berlin school, isolationism, psybient
    Downtempo y trip hop = downtempo, trip hop, chillout, chillwave, illbient, balearic beat, chillstep, chillsynth
    Synthwave y vaporwave = synthwave, darksynth, outrun, vaporwave, future funk, mallsoft, dungeon synth, sovietwave, witch house, spacesynth, chiptune
    IDM y glitch = idm, glitch, glitch hop, microsound, breakcore, drill and bass, wonky, deconstructed club
    House = house, deep house, acid house, chicago house, french house, tech house, progressive house, tropical house, garage house, hip house, funky house, melodic house, vocal house, latin house, bass house, afro house, ambient house, lo-fi house, minimal house, microhouse, amapiano, gqom, slap house, jazz house
      House de festival (EDM) = edm, electro house, big room house, future house, complextro, fidget house, dutch house, future rave, future bounce, melbourne bounce, festival progressive house
    Techno = techno, acid techno, detroit techno, minimal techno, dub techno, ambient techno, hard techno, industrial techno, melodic techno, peak time techno, deep techno, schranz
    Trance = trance, acid trance, psytrance, goa trance, progressive trance, tech trance, vocal trance, euro-trance, hard trance, dream trance, full-on
    Breakbeat y big beat = breakbeat, big beat, breaks, nu skool breaks, funky breaks, florida breaks, rave, acid breaks, alternative dance, new rave, trip breaks
    Drum and bass y jungle = drum and bass, jungle, liquid funk, neurofunk, techstep, jump up, darkstep, drumfunk, ragga jungle, atmospheric drum and bass, halftime
    Dubstep y bass = dubstep, brostep, post-dubstep, future garage, uk garage, 2-step, speed garage, future bass, riddim dubstep, melodic dubstep, trap edm, grime, bassline, uk funky, uk bass, footwork, juke, jersey club, baltimore club, glitch hop edm, moombahton, weightless
    Hardcore y hardstyle = hardcore techno, gabber, hardstyle, happy hardcore, hardcore breaks, uk hardcore, frenchcore, makina, speedcore, rawstyle, breakbeat hardcore
    Electro y EBM = electro, ebm, electro-industrial, dark electro, aggrotech, new beat, electro-funk, power noise, freestyle, miami bass
    Disco electrónico = electro-disco, italo-disco, nu disco, hi-nrg, space disco, dark disco
  Hip hop = hip hop, christian hip hop, comedy hip hop, nerdcore, chicano rap, britcore, hip hop soul rap, country rap, battle rap, ragga hip-hop, hyphy
    Old school = old school hip hop, electro hop
    Turntablism = turntablism, battle record
    Boom bap y East Coast = east coast hip hop, boom bap, mafioso rap
    Hardcore hip hop = hardcore hip hop, horrorcore, memphis rap, industrial hip hop
    Gangsta y West Coast = gangsta rap, west coast hip hop, mobb music
      G-funk = g-funk
    Conciencia y política = conscious hip hop, political hip hop
    Jazz rap = jazz rap
    Underground y abstracto = underground hip hop, abstract hip hop, alternative hip hop, experimental hip hop, drumless hip hop
    Instrumental y lo-fi = instrumental hip hop, lo-fi hip hop, chillhop
    Sur = southern hip hop, dirty south, crunk, bounce, chopped and screwed, snap, houston sound
    Trap y drill = trap, drill, uk drill, chicago drill, new york drill, jersey drill, plugg, pluggnb, phonk, drift phonk, rage, hard trap, trap metal, ratchet music
    Cloud y emo rap = cloud rap, emo rap
    Pop rap = pop rap
  Soul, funk y R&B = soul, r&b, smooth soul, blue-eyed soul
    Motown y soul clásico = motown, southern soul, northern soul, chicago soul, deep soul, pop soul, new orleans r&b, swamp pop
    Soul psicodélico y Filadelfia = psychedelic soul, progressive soul, philly soul
    Gospel = gospel, traditional black gospel, contemporary gospel, urban contemporary gospel, spirituals, praise & worship, contemporary christian, southern gospel
    Funk = funk, p-funk, deep funk, minneapolis sound, go-go, brit funk, boogie, porn groove
    Disco = disco, latin disco
    R&B contemporáneo = contemporary r&b, new jack swing, quiet storm, hip hop soul
    R&B alternativo y neo soul = alternative r&b, neo soul, trap soul, uk street soul
  Latina y urbana = latin, latin soul, latin funk, boogaloo, electro latino
    Trap latino = trap latino, latin trap, latin rap
    Reggaeton = reggaeton, neoperreo, dembow, reggae panameño, cubatón, bachatón, cumbiatón, rkt, urbano latino
    Salsa y son = salsa, salsa dura, salsa romántica, son cubano, son montuno, rumba, rumba cubana, guaracha, timba, mambo, chachachá, danzón, bolero son, guaguancó
    Cumbia, merengue y bachata = cumbia, cumbia villera, cumbia colombiana, digital cumbia, cumbia argentina, cumbia peruana, chicha, merengue, bachata, vallenato, champeta, tecnocumbia, porro
    Bolero y tango = bolero, bolero español, filin, tango, nuevo tango, electrotango, milonga
    Flamenco, rumba y copla = flamenco, nuevo flamenco, flamenco nuevo, rumba flamenca, rumba catalana, copla, sevillanas, bulería, saeta, pasodoble, cuplé, flamenco jazz pop
    Brasil = mpb, bossa nova, samba, samba-canção, pagode, tropicália, forró, sertanejo, baile funk, funk carioca, funk brasileiro, samba-rock, choro, axé, baião, brega funk, samba soul
    México = regional mexicano, ranchera, corrido, corrido tumbado, norteño, mariachi, banda sinaloense, narcocorrido, tejano, son jarocho, sierreño, huapango
    Canción de autor latina = nueva canción, nueva canción chilena, nueva canción española, nueva trova, trova, nueva cançó, nuevo cancionero
  Blues = blues, soul blues, punk blues roots, modern blues, classic blues, jazz blues roots
    Delta y acústico = delta blues, country blues, acoustic blues, piedmont blues, hill country blues, talking blues, vaudeville blues, jug band, louisiana blues, swamp blues
    Chicago y eléctrico = electric blues, chicago blues, acoustic chicago blues, piano blues, boogie-woogie, new orleans blues
    Texas = texas blues, electric texas blues, acoustic texas blues
    Jump blues = jump blues
    Blues británico = british blues
    Blues africano = desert blues, african blues
  Folk y country = folk, acoustic, skiffle, celtic, irish folk, sea shanty, polka, klezmer, euskal kantagintza berria, spanish folk music, americana
    Cantautor = singer-songwriter, contemporary folk, anti-folk, bard rock folk
    Indie y alt-folk = indie folk, alternative folk, chamber folk, stomp and holler
    Folk psicodélico y progresivo = psychedelic folk, progressive folk, freak folk, avant-folk, dark folk, neofolk, american primitive guitar, free folk
    Country = country, outlaw country, alternative country, honky tonk, nashville sound, contemporary country, country pop, traditional country, western swing, country folk, cosmic country, texas country, red dirt, bro-country, countrypolitan
    Bluegrass = bluegrass, progressive bluegrass, traditional bluegrass, old-time, jamgrass, appalachian folk
  Reggae y Jamaica = reggae, reggae rock, reggae-pop, pacific reggae
    Ska y rocksteady = ska, jamaican ska, rocksteady, 2 tone, third wave ska, skinhead reggae, mento
    Roots y dub = roots reggae, dub, dub poetry, lovers rock
    Dancehall = dancehall, ragga, deejay, trap dancehall, soca, calypso
  Músicas del mundo = world fusion, worldbeat, tropical rock, zouk, kizomba, fado, rebetiko, turbo-folk, chalga, qawwali, filmi, bhangra, gamelan, hawaiian, cajun, zydeco
    África = afrobeat, afrobeats, highlife, soukous, mbalax, mbaqanga, kuduro, afropiano, griot, afro-funk, benga, chimurenga, kwaito, marabi, juju, gnawa
    Norte de África y Oriente = raï, arabesk, dabke, shaabi, turkish folk, turkish pop, mahraganat
  Experimental = experimental, avant-garde, field recording, sound collage, plunderphonics, sampledelia, sound art, reductionism, hauntology, improvisation
    Noise = noise, harsh noise, harsh noise wall, power electronics, ambient noise wall, cut-up noise
    Voz y poesía = sound poetry, spoken word, poetry, text-sound composition, beatboxing
Jazz = jazz, instrumental jazz, christmas jazz
  Ragtime y dixieland [!1900-1929] = ragtime, classic ragtime, dixieland, classic jazz, stride, novelty piano, sweet jazz, new orleans jazz
  Swing y big band [!1930-1945] = swing, big band, orchestral jazz, swing revival
  Jazz manouche [!1934-1953] = gypsy jazz
  Bebop [!1940-1955] = bebop
  Jazz afrocubano y latino [!1947-1965] = afro-cuban jazz, latin jazz, descarga, samba-jazz, flamenco jazz
  Cool jazz [!1949-1962] = cool jazz, chamber jazz, west coast jazz
  Hard bop [!1954-1966] = hard bop
  Third stream [!1957-1970] = third stream
  Modal [!1958-1966] = modal jazz
  Free jazz y vanguardia [!1959-1980] = free jazz, avant-garde jazz, free improvisation, conducted improvisation, experimental big band, european free jazz
  Soul jazz [!1957-1970] = soul jazz, jazz blues
  Post-bop [!1963-1975] = post-bop
  Jazz espiritual [!1965-1980] = spiritual jazz
  Fusión [!1968-1990] = jazz fusion, jazz rock, indo jazz, ethio-jazz, afro-jazz, cape jazz
    Jazz-funk = jazz-funk
  Jazz vocal y pop [desde 1930] = vocal jazz, jazz pop, vocalese, jazz poetry
  Smooth jazz [!1975-2005] = smooth jazz, crossover jazz
  Neo-bop [!1980-2005] = neo-bop
  Acid jazz y nu jazz [!1987-] = acid jazz, nu jazz, new jazz
  Contemporáneo [!1990-] = contemporary jazz, modern creative, dark jazz, crime jazz
Clásica = classical, western classical, orchestral, instrumental classical, art music, ballet, choral symphony, concerto, sonata, symphony, string quartet, prelude, fugue, march, waltz, mass, requiem, motet, cantata, church music
  Gregoriano y medieval [hasta 1400] = gregorian chant, plainchant, medieval, ars antiqua, ars nova, ars subtilior, byzantine chant, mozarabic chant, ambrosian chant, old roman chant, troubadour song, minnesang, celtic chant, beneventan chant, gallican chant, sarum chant
  Renacimiento [1400-1600] = renaissance, madrigal, contenance angloise, lute song, ricercar, canzona, anglican chant, villancico
  Barroco [1600-1750] = baroque, baroque suite, concerto grosso, oratorio, opera seria, tragédie en musique, passion setting, ballet de cour, toccata, zarzuela barroca, opera-ballet
  Clasicismo [1750-1820] = classical period, opera buffa, singspiel, divertissement, sinfonia concertante, serenade, opera semiseria
  Romanticismo [1800-1910] = romantic classical, lied, nocturne, étude, impromptu, character piece, symphonic poem, romantische oper, grand opera, verismo, mélodie, orchestral song, mazurka, polonaise, art song, bagatelle, csárdás, opéra comique
  Ópera y zarzuela = opera, operetta, zarzuela, género chico, género grande, zeitoper, ballad opera, light opera
  Impresionismo [1890-1930] = impressionism, english pastoral school
  Modernismo y vanguardias [1900-1950] = modern classical, expressionism, neoclassicism, serialism, futurism, concerto for orchestra
  Música concreta y electroacústica [desde 1948] = musique concrète, electroacoustic, acousmatic, tape music, musique concrète instrumentale
  Segunda vanguardia [1950-1980] = integral serialism, indeterminacy, stochastic music, spectralism, sonorism, microtonal classical, new complexity, process music
  Minimalismo [desde 1960] = minimalism, post-minimalism, holy minimalism, totalism
  Contemporánea [desde 1975] = contemporary classical, post-classical, neoromanticism, neoclassical new age, choral contemporary, classical crossover
  Cine y bandas sonoras [desde 1930] = cinematic classical, film score, soundtrack, score, production music, epic music
  Clásica de otras culturas = indian classical, hindustani classical, carnatic classical, andalusian classical, persian classical, chinese classical, japanese classical, korean classical, turkish classical, burmese classical, thai classical, chinese opera, beijing opera, gagaku, gamelan classical, dhrupad, khyal
`;

// Para los estilos que no están arriba. Se prueban en orden.
const FALLBACKS = [
  [/\bjazz\b|\bbop$/, 'Jazz'],
  [/\b(?:opera|classical|chant)\b/, 'Clásica'],
  [/\bdeath metal\b/, 'Death metal'],
  [/\bblack metal\b/, 'Black metal'],
  [/\bthrash\b/, 'Thrash'],
  [/\bdoom\b|\bsludge\b/, 'Doom, sludge y stoner'],
  [/metal\b/, 'Metal'],
  [/\b(?:punk|oi)\b/, 'Punk'],
  [/\b(?:hip[ -]hop|rap)\b/, 'Hip hop'],
  [/\b(?:drill|plugg|phonk)\b/, 'Trap y drill'],
  [/\bhouse\b/, 'House'],
  [/techno\b|tekk?\b/, 'Techno'],
  [/trance\b/, 'Trance'],
  [/\bdrum and bass\b|\bjungle\b/, 'Drum and bass y jungle'],
  [/step\b|\bbass\b|\bclub\b/, 'Dubstep y bass'],
  [/hardstyle|\bhardcore\b|core$/, 'Hardcore y hardstyle'],
  [/\bambient\b/, 'Ambient'],
  [/wave$|synth\b/, 'Synthwave y vaporwave'],
  [/\belectro/, 'Electrónica'],
  [/\b(?:cumbia|merengue|bachata)\b/, 'Cumbia, merengue y bachata'],
  [/\b(?:samba|forró|sertanejo|arrocha|brega|frevo)\b/, 'Brasil'],
  [/\b(?:reggaet[oó]n|perreo)\b/, 'Reggaeton'],
  [/\bsalsa\b|\bson\b/, 'Salsa y son'],
  [/\blatin/, 'Latina y urbana'],
  [/\b(?:reggae|ska|dub)\b/, 'Reggae y Jamaica'],
  [/\b(?:soul|funk|r&b|disco|gospel)\b/, 'Soul, funk y R&B'],
  [/\bblues\b/, 'Blues'],
  [/\bcountry\b/, 'Country'],
  [/\bbluegrass\b/, 'Bluegrass'],
  [/\bfolk\b/, 'Folk y country'],
  [/\bnoise\b/, 'Noise'],
  [/\brock\b/, 'Rock'],
  [/pop\b/, 'Pop comercial']
];

const WEIGHTS = [1, 0.8, 0.65, 0.5, 0.4, 0.3]; // los estilos llegan de más a menos votados
const MIN_ALBUMS = 5;    // con menos discos con estilos, no se sabe cuál es el habitual
const MIN_USUAL = 0.15;  // en qué parte de ellos tiene que estar
const IN_ERA = 4;       // cuánto pesa que un disco sea de la época del estilo
const MAX_CHILDREN = 10; // las demás ramas se juntan en «Otros»
const MAX_ORDERED = 16;  // por época se ven todas: si no, faltarían partes de la historia
const TOP_ARTISTS = 4;

// No dicen nada del estilo. Los demás que no estén en el árbol son, casi siempre,
// músicas tradicionales de algún sitio.
const NEUTRAL = new Set(['instrumental', 'interview', 'non-music', 'comedy', 'christmas music',
  "children's music", 'purple sound', 'mantra', 'speech', 'sermon', 'lecture', 'fairy tale',
  'audio drama', 'audio documentary', 'standup comedy', 'sketch comedy', 'prank calls', 'tread',
  'nature sounds', 'sound effects', 'guided meditation', 'lullaby', 'asmr']);

const slug = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// -> { roots, aliases: estilo -> rama, names: nombre -> rama }
function parseOutline(outline) {
  const roots = [];
  const aliases = new Map();
  const names = new Map();
  const open = []; // la rama abierta de cada nivel
  for (const line of outline.split(/\r?\n/)) {
    const match = /^( *)([^=[]+?)(?: \[(!?)([^\]]+)\])? = (.+)$/.exec(line);
    if (!match) continue;
    const [, indent, name, dated, era = '', styles] = match;
    const depth = indent.length / 2;
    const parent = depth ? open[depth - 1] : null;
    const branch = {
      id: parent ? `${parent.id}/${slug(name)}` : slug(name),
      name, parent, depth, children: [],
      era: era.replace(/^(d+)-$/, 'desde $1'),
      range: dated ? [parseInt(era, 10), Number(era.split('-')[1]) || Infinity] : null,
      ordered: name === 'Jazz' || name === 'Clásica'
    };
    (parent?.children ?? roots).push(branch);
    open.length = depth;
    open.push(branch);
    names.set(name, branch);
    for (const style of styles.split(', ')) if (!aliases.has(style)) aliases.set(style, branch);
  }
  return { roots, aliases, names };
}

const TREE = parseOutline(OUTLINE);

// La rama de un estilo de MusicBrainz, o null si no dice nada ("instrumental").
function branchOf(style) {
  const name = style.toLowerCase();
  if (TREE.aliases.has(name)) return TREE.aliases.get(name);
  const fallback = FALLBACKS.find(([pattern]) => pattern.test(name));
  return fallback ? TREE.names.get(fallback[1]) : null;
}

// Los estilos habituales de un artista, según sus discos. Los que da MusicBrainz para
// el artista no sirven si hay discos: pueden ser de una sola época.
function artistStyles({ genres, albums }) {
  const scores = new Map();
  let count = 0;
  for (const { info } of albums) {
    if (!info?.genres?.length) continue;
    count++;
    info.genres.forEach((style, i) => {
      scores.set(style, (scores.get(style) ?? 0) + (WEIGHTS[i] ?? WEIGHTS.at(-1)));
    });
  }
  if (count < MIN_ALBUMS) return genres ?? [];
  return [...scores].filter(([, score]) => score / count >= MIN_USUAL)
    .sort((a, b) => b[1] - a[1]).map(([style]) => style);
}

// Rama de cada nivel: [Pop, Rock, Metal, Thrash].
function pathOf(branch) {
  return branch ? [...pathOf(branch.parent), branch] : [];
}

// Baja por el árbol eligiendo en cada nivel la rama con más votos. Los estilos del
// disco mandan; los del artista solo deciden donde el disco no dice nada: con un disco
// de "jazz" de un músico de bebop, por ejemplo. Ahí cuenta también el año del disco.
function classify({ album = [], artist = [] }, year = null) {
  const read = (styles) => styles.map((style, i) =>
    ({ path: pathOf(branchOf(style)), weight: WEIGHTS[i] ?? WEIGHTS.at(-1) })).filter(({ path }) => path.length);
  const sources = [read(album), read(artist)];
  if (!sources.some((votes) => votes.length)) {
    return [...album, ...artist].some((style) => !NEUTRAL.has(style.toLowerCase()))
      ? TREE.names.get('Músicas del mundo') : null;
  }
  let branch = null;
  for (;;) {
    const depth = branch ? branch.depth + 1 : 0;
    let best = null;
    for (const [i, votes] of sources.entries()) {
      const scores = new Map();
      for (const { path, weight } of votes) {
        const child = path[depth];
        if (!child || (branch && path[depth - 1] !== branch)) continue;
        scores.set(child, (scores.get(child) ?? 0) + weight);
      }
      for (const [child, score] of scores) {
        const fits = i === 1 && year && child.range && year >= child.range[0] && year <= child.range[1];
        const total = fits ? score * IN_ERA : score;
        if (!best || total > best.total) best = { child, total };
      }
      if (best) break;
    }
    if (!best) return branch;
    branch = best.child;
  }
}

function topArtists(songs) {
  const counts = new Map();
  for (const { artist } of songs) counts.set(artist, (counts.get(artist) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, TOP_ARTISTS).map(([name]) => name);
}

// title: el nombre fuera de la cascada, donde no se ve de qué rama sale.
const node = (id, name, songs, { children = [], era = '', title = name } = {}) =>
  ({ id: `genre:${id}`, name, title, era, songs, total: songs.length, artists: topArtists(songs), children });

// songs: las de readSongs(). Devuelve { roots, unknown }. Las ramas vacías no salen,
// salvo las tres principales. Cada rama lleva sus canciones y las de las que salen de ella.
function buildGenres(songs) {
  const own = new Map(); // rama -> sus canciones
  const known = new Map(); // las canciones de un disco van siempre al mismo sitio
  let unknown = 0;
  for (const song of songs) {
    if (!known.has(song.styles)) known.set(song.styles, classify(song.styles, song.year));
    const branch = known.get(song.styles);
    if (!branch) unknown++;
    else if (own.has(branch)) own.get(branch).push(song);
    else own.set(branch, [song]);
  }

  function build(branch) {
    const direct = own.get(branch) ?? [];
    let children = branch.children.map(build).filter(({ total }) => total);
    const all = [...direct, ...children.flatMap((child) => child.songs)];
    if (!branch.ordered) children.sort((a, b) => b.total - a.total);
    const room = (branch.ordered ? MAX_ORDERED : MAX_CHILDREN) - (direct.length ? 1 : 0);
    if (children.length > room) {
      // Se juntan las más pequeñas, sin cambiar el orden de las demás.
      const small = new Set([...children].sort((a, b) => b.total - a.total).slice(room - 1));
      const rest = children.filter((child) => small.has(child));
      children = children.filter((child) => !small.has(child));
      children.push(node(`${branch.id}/otros`, 'Otros', rest.flatMap((child) => child.songs),
        { children: rest, title: `${branch.name}: otros` }));
    }
    // Lo que no se puede concretar más. Si no hay subestilos, es la propia rama.
    if (children.length && direct.length) {
      children.push(node(`${branch.id}/general`, 'Sin concretar', direct,
        { title: `${branch.name}, sin concretar` }));
    }
    return node(branch.id, branch.name, all, { children, era: branch.era });
  }

  return { roots: TREE.roots.map(build), unknown };
}

function findGenre(roots, id) {
  for (const item of roots) {
    if (item.id === id) return item;
    const found = findGenre(item.children, id);
    if (found) return found;
  }
  return null;
}

// Para la página: sin las canciones, que serían demasiadas.
const summarize = ({ songs, children, ...rest }) => ({ ...rest, children: children.map(summarize) });

module.exports = { artistStyles, buildGenres, findGenre, summarize, classify, branchOf };
