# k0ver

Cliente de escritorio para Windows de **tu cuenta de YouTube Music**, con visualizador,
biblioteca de artistas y una identidad propia: negro, amarillo y morado.

Por dentro carga `music.youtube.com` en una ventana de Electron y le inyecta un tema CSS
(`src/theme/theme.css`). Así todo funciona como en la web oficial: tu biblioteca, playlists,
recomendaciones, YouTube Premium (sin anuncios / segundo plano), letras, etc.

## Uso

```powershell
npm install      # solo la primera vez
npm start        # abrir la app
npm run dist     # crear instalador en dist\ (k0ver Setup x.x.x.exe)
npm run icons    # volver a crear los iconos (solo si cambias tools\icons)
```

La primera vez inicia sesión con tu cuenta de Google; la sesión se guarda.

## Inicio

k0ver se abre con tres botones. Ninguno recarga YouTube Music ni corta la música al buscar o abrir tus artistas.

- **Aleatorio**: pone una de tus recomendaciones, seguida de canciones parecidas, o una lista al azar de
  cualquier género o estado de ánimo. Sustituye lo que esté sonando.
- **Artistas**: abre tu biblioteca de artistas favoritos (más abajo).
- **Buscar**: abre el buscador. También puedes empezar a escribir directamente.

Vuelve al inicio con el logotipo de k0ver o `Ctrl+Shift+H`. El icono del visualizador
está siempre arriba a la izquierda: en YouTube Music, junto al logotipo, y también en el
inicio. El inicio ocupa toda la ventana; en tus artistas y listas, la barra de reproducción aparece cuando empieza a sonar algo. `Esc` cierra el inicio y muestra YouTube Music.

## Artistas

Una biblioteca con tus artistas favoritos, propia de k0ver: **no cambia nada en tu cuenta** de YouTube
Music. La primera vez te pide que los elijas. Puedes buscarlos o partir de los de tu biblioteca de YouTube
Music, los más escuchados y los parecidos a los que vas eligiendo. Cada artista se añade con toda su
discografía: álbumes, EP y sencillos.

- **Listas**: se crean solas con la música de tu biblioteca, por sentimiento, estilo, época y mezclas
  («Rock alternativo de los 90», «Melancolía en clave de art rock»). Necesitan al menos 10 canciones y tienen
  50 como máximo, repartidas entre los artistas. Cambian cada día y cada vez que añades o quitas algo. Los directos y las
  remezclas no entran, y las canciones repetidas solo cuentan una vez.
  **Ver como burbujas** las muestra como nodos: el área de cada burbuja indica cuántas canciones de tu
  biblioteca encajan en la lista (todas, no solo las 50 elegidas), y las líneas unen cada mezcla con las
  listas de las que sale. Son esferas en 3D, del estilo de los iconos. Pasa el ratón para ver los detalles,
  pulsa para reproducirla en aleatorio sin salir del mapa, usa el botón derecho (o la tecla de menú) para
  ver sus canciones o arrástrala para moverla: empuja a las demás y, al soltarla, vuelve a su sitio. Si pulsas varias seguidas, suena la última.
  Acércate con la rueda del ratón, pellizcando en el panel táctil o con los botones **−** y **+** (hasta el
  500 %): las burbujas pequeñas muestran su nombre cuando cabe. Para moverte, arrastra el fondo, o cualquier
  parte con la rueda pulsada. El botón del porcentaje vuelve a mostrarlo todo.
  k0ver recuerda la vista elegida, pero no el zoom. Si el ordenador va justo, baja la resolución, y sin tarjeta gráfica se ven planas.
- **Géneros**: tus estilos como una cascada de neón (un diagrama de Sankey que cae). Arriba, tres esferas, **Pop**
  (toda la música popular), **Jazz** y **Clásica**, con un área según cuánta música tienes, salvo un tamaño mínimo. Al pulsar una,
  cae en sus estilos, y cada estilo, en los suyos: Pop → Rock → Metal → Nu metal. El jazz y la clásica van por época.
  El ancho de cada caudal es su número de canciones, y cada nivel tiene su escala. Un estilo sin más ramas se
  reproduce al pulsarlo; los demás, con su **▶**. El botón derecho muestra las canciones.
  Cada canción está en un solo sitio: cuentan los estilos de su disco y, si no concretan, los habituales de
  su artista. Si tampoco, queda en **Sin concretar**. Las canciones sin ningún estilo conocido no salen, y la página
  dice cuántas son. El árbol está en `src/artists/genres.js`: es una lista con sangrías, fácil de cambiar.
- **Aleatorio** (burbujas, géneros y el botón de cada lista): para cada canción elige primero un artista, todos
  con las mismas opciones, y después una canción suya. Así, tener más discos no hace que un artista salga más.
  Elige entre todas las canciones, no solo entre las 50 del día. No repite canciones y, si puede, tampoco pone dos
  seguidas del mismo artista ni empieza con el mismo que la última vez. **▶ Reproducir** sigue el orden de la lista.
- **Qué lista suena**: se ve en la barra de reproducción, debajo de la canción, también con el visualizador
  abierto (menos en pantalla completa). Púlsala para abrirla. En la biblioteca, además, queda marcada. También
  sale con discos y artistas, y se quita cuando suena otra cosa.
- **Artistas** y **Álbumes**: explora, filtra y reproduce. Pasa el ratón por una tarjeta para reproducirla (▶)
  o quitarla (✕). Puedes **deshacer** el último cambio. Los discos quitados siguen, en gris, en la página
  de su artista, y se recuperan con **+**. Al quitar el último, se quita también el artista.
- **+ Añadir**: busca artistas, para añadir toda su discografía, o álbumes, para añadir solo ese disco. Los
  discos de varios artistas no se pueden añadir sueltos.
- Cada semana se buscan discos nuevos de tus artistas, al abrir k0ver o al cambiar la biblioteca.
- Las canciones se añaden a la cola de YouTube Music sin crear ninguna lista. Al terminar, sigue la
  reproducción automática si está activada.

**Cómo se analiza:** en segundo plano, mientras k0ver está abierto. Si lo cierras a medias, sigue donde
estaba. Los estilos y las épocas tardan pocos minutos. Los sentimientos van más despacio, unos 2 minutos
por artista o bastante más con cientos de discos. Las listas aparecen y mejoran a medida que avanza.

**No se repite trabajo:** la letra de cada canción de un artista se busca una sola vez, aunque esté en varios
discos. Primero van los álbumes, así que un sencillo que ya venga en uno no hace ninguna búsqueda. Su
lista de canciones sí se lee, porque puede traer caras B. Los directos, las remezclas y similares no entran en las
listas, así que no se analizan.

**Artistas casi sin letras:** si tras 100 canciones distintas de al menos 10 lanzamientos han servido menos
del 5 % de las letras, k0ver deja de buscar las de ese artista. Suele pasar con la música instrumental. Sus canciones
siguen en las listas: para los sentimientos se usan las etiquetas, el estilo y las letras ya encontradas.

Debajo de las pestañas se ve el progreso, con el tiempo restante aproximado y dos gráficos pequeños: el avance
y los lanzamientos (álbumes, EP y sencillos) por minuto. **Ocultar detalles** los pliega, y k0ver lo recuerda. Al terminar, desaparece todo. Lo que añadas durante el análisis
se suma a la cola; si ya ha terminado, empieza otra desde cero, sin contar lo anterior.

Mientras el análisis avanza, k0ver evita que el ordenador se suspenda por inactividad; la pantalla sí puede
apagarse. No impide la suspensión si la eliges tú o cierras la tapa. Al terminar, si pasa 10 minutos sin
avanzar (por ejemplo, sin conexión) o al cerrar k0ver, vuelve a ser como siempre. Si el ordenador se
suspende de todos modos, el análisis sigue al volver.

- **Estilo y época**: de [MusicBrainz](https://musicbrainz.org), una base de datos abierta, que da la fecha
  original y no la de las reediciones. Si un disco no está, se usan los estilos de su artista y el año de
  YouTube Music. Los recopilatorios no cuentan para la época. Se suele saturar; k0ver lo reintenta solo.
- **Sentimientos** (alegría, fiesta, amor, melancolía, rabia y calma): de las palabras de las letras, en español o
  en inglés, de [LRCLIB](https://lrclib.net), y de las etiquetas y el estilo del disco. Es una
  **aproximación**: no entiende la ironía ni las metáforas, y no analiza el sonido. Las canciones sin
  pistas claras no entran en estas listas. Las palabras están en `src/artists/moods.js`.
- Las letras se piden como mucho una vez por segundo, porque los subtítulos usan el mismo servicio y un
  exceso podría dejarlos sin letra. Si el servicio pide esperar, k0ver baja el ritmo.

k0ver envía a MusicBrainz el canal de YouTube y, si hace falta, el nombre de cada artista, y a LRCLIB los
nombres de artistas, discos y algunas canciones. Los dos ven también tu IP, pero no reciben cookies ni
datos de tu cuenta. Las letras no se guardan, solo el resultado. La biblioteca está en
`%APPDATA%\k0ver\artists.json`: cópiala si quieres una copia de seguridad.

## Atajos

| Atajo | Acción |
|---|---|
| Teclas multimedia del teclado | Play/pausa, siguiente, anterior (funciona en segundo plano) |
| `Espacio` | Pausar o reanudar la música (salvo al escribir o con un control elegido con `Tab`) |
| `Ctrl+Shift+H` | Abrir o cerrar el inicio de k0ver |
| `Ctrl+Shift+M` | Abrir o cerrar el visualizador |
| `Ctrl+Shift+T` | Recargar el tema |
| `Ctrl+Shift+Y` | Quitar el tema (ver YTM original) |
| `Alt+←` / `Alt+→` | Atrás / adelante |
| `Ctrl+R` | Recargar |
| `Ctrl+Shift+I` | DevTools (para inspeccionar y ajustar el CSS) |
| `Ctrl` `+` / `-` / `0` | Zoom |

## Visualizador

Ábrelo con `Ctrl+Shift+M` o con su icono, arriba a la izquierda. Sus barras se
mueven mientras suena la música. Con el visualizador enfocado:
`F` pantalla completa, `H` mostrar/ocultar ajustes, `N` aleatorio, `C` siguiente paleta, `L` subtítulos, `T` traducción, `D` Sync y espectrograma, y `Esc` salir.

Se abre siempre con la vista despejada: los ajustes, ocultos (clic en **Ajustes** o `H` para
mostrarlos u ocultarlos), y la ventana Sync y espectrograma, cerrada hasta que la abras.

En pantalla completa se ocultan los botones, los ajustes y los avisos, aunque muevas el ratón. Sal con
`Esc` o `F`: todo vuelve a estar como antes. `N`, `C`, `L`, `T` y `D` siguen funcionando.
Los subtítulos se siguen viendo si están activados.

- **MilkDrop** ([Butterchurn](https://github.com/jberg/butterchurn), MIT): 395 presets con buscador,
  cambio automático y ajustes de reacción, zoom, giro y deformación.
- **12 shaders** ([Paper Shaders](https://github.com/paper-design/shaders), Apache-2.0): forma,
  colores, velocidad y 3 conexiones por shader para elegir qué sonido mueve qué parámetro.
- **Paletas**: 40 paletas en siete grupos (cyberpunk, gaming, fantasía, potentes, clásicas, modernas e innovadoras)
  para todos los efectos. No cambian tus colores: con **Original** vuelven. Si cambias un color con una
  paleta puesta, sus colores pasan a ser los de ese efecto. **Sorpréndeme** la mantiene, y la evolución
  no le cambia el tono. MilkDrop no deja elegir colores: cada tono pasa al de la paleta con una luz
  parecida. Están en `src/visualizer/palettes.js`.
- **Velocidad** y **Sensibilidad**, debajo de los botones, se desvanecen con ellos. Doble clic: valor normal.
  La velocidad vale para todos los efectos. En MilkDrop, los movimientos que algunos presets calculan para cada
  punto no cambian, y la sensibilidad es su **Reacción al audio**.
- **Ventana Sync y espectrograma**: se muestra y se cierra con el botón **Espectrograma**, amarillo mientras está abierta, o con `D`. Es una
  ventana de Windows independiente: puedes moverla a otro monitor, cambiar su tamaño o minimizarla.
  Recuerda su posición y tamaño. Contiene Sync, los elementos musicales y el espectrograma; cerrarla
  no desactiva Sync. Se cierra con el visualizador y no se abre sola.
- **Sync** (desactivado al principio): mueve los shaders y MilkDrop con un análisis más
  preciso. Normaliza cada zona del sonido por separado y detecta bombo, caja y charles, que también
  se pueden elegir en las conexiones de los shaders. Son aproximados: una caja también puede contar
  como charles, y un bajo como bombo.
- **Evolución** (activada al principio): varía los parámetros durante la canción. Es un aleatorio
  guiado por la música, no modifica tus ajustes y funciona con o sin Sync.
  - Bombo, caja y charles mueven cada uno sus propios parámetros.
  - Un cambio de acorde renueva aproximadamente un tercio de los parámetros. Un cambio de sección los
    renueva todos y, si está activo el cambio automático de MilkDrop, también cambia el preset.
  - La textura (brillo, ruido y densidad) y la tensión armónica desplazan los parámetros. La armonía
    mueve además el tono y la saturación. Entre cambios hay una deriva según la intensidad.
  - En silencio se detiene. No reconoce instrumentos concretos. Las secciones se detectan después de
    que empiecen y con al menos 10 segundos entre ellas.
- **Elementos musicales**: desactiva bombo, caja, charles, acordes, secciones, textura o armonía, tanto
  en Sync como en la evolución. Sin Sync, `Golpe de ritmo` usa el análisis original y no cambia.
- **Espectrograma**: muestra el sonido, los umbrales, los golpes, las notas, los acordes y las
  secciones detectados, con o sin Sync. Se detiene en las pausas y mientras carga la canción.
  Las barras son los valores que usan los shaders. Si el golpe no aparece, falla la detección; si
  aparece pero el efecto no responde bien, hay que ajustar sus conexiones.
- **Subtítulos** (desactivados al principio; botón **Subtítulos** o `L`): muestran la letra frase a
  frase, al ritmo de la canción, y siguen las pausas y los saltos. En los ajustes puedes cambiar el
  tamaño, la posición y el retraso, y ver si hay letra. Las letras son de
  [LRCLIB](https://lrclib.net), un catálogo abierto: no todas las canciones tienen letra
  sincronizada. Solo se usan versiones cuya duración difiera como máximo en 3 segundos. Si hay varias,
  se elige la que más coincide con las demás, porque algunas van desfasadas. La posición y la duración son
  las del reproductor de YouTube Music, no las del vídeo, que puede contener varias canciones seguidas. Si aun así no coinciden, ajusta **Retraso**: un valor negativo las adelanta.
- **Traducción de los subtítulos** (desactivada al principio; botón **Traducción** o `T`, que
  también activa los subtítulos; el idioma se elige en los ajustes de **Subtítulos**): aparece
  donde estaba la siguiente frase. **Intercambiar con el original** la pone en la línea principal.
  Detecta el idioma de la letra y traduce a 12 idiomas. Si la letra ya está en ese idioma o la
  traducción falla, vuelve la siguiente frase. Usa la dirección pública de Google Traductor, que
  **no es una API oficial**: puede dejar de funcionar o limitar su uso. Está en
  `src/visualizer/translate.js` por si quieres usar otro servicio.
- Los ajustes se guardan solos, por separado para cada efecto. Panel: [lil-gui](https://github.com/georgealways/lil-gui) (MIT).

Solo analiza el audio de la página de YouTube Music, en el propio equipo, sin grabarlo ni enviarlo.
Con los subtítulos activados, k0ver envía a LRCLIB el título, el artista, el álbum y la duración de cada
canción que suena (y, como en cualquier conexión, tu IP), sin cookies ni datos de tu cuenta. Las
letras solo se guardan en memoria. Si también activas la traducción, k0ver envía la letra y el idioma
elegido a Google (que también ve tu IP), sin cookies ni datos de tu cuenta. Con los subtítulos desactivados no se envía nada.
Al cerrar el visualizador se detiene la captura. Si YouTube Music está silenciado, no hay señal a la que reaccionar.

Para añadir otro shader de Paper, crea una entrada en `SCENES` (`src/visualizer/scenes.js`):
el panel se genera solo.

## Identidad

- `src/brand/brand.css`: colores y tipografía de las ventanas de k0ver. El tema de YouTube Music repite
  los colores en `src/theme/theme.css`: si cambias unos, cambia también los otros.
- `src/brand/bar.css`: el botón del visualizador, en YouTube Music y en el inicio.
- `src/brand/host.css`: el logotipo que k0ver añade a YouTube Music y el hueco para su botón. Se aplica al cargar
  la página (`Ctrl+R`) después de reiniciar k0ver.
- `tools/icons`: los iconos son modelos 3D hechos con un shader (`icons.frag`). `npm run icons` los
  renderiza y guarda en `src/brand/icons`.
- Tipografía: [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch) (SIL OFL 1.1), incluida en k0ver.

## Personalizar el tema

Edita `src/theme/theme.css`. Con `npm start` el CSS se recarga solo al guardar.
Usa `Ctrl+Shift+I` para inspeccionar elementos de YouTube Music y encontrar sus selectores.

Si YouTube Music cambia su web, algún selector puede dejar de aplicar: la app sigue
funcionando, solo pierde ese detalle de estilo.
