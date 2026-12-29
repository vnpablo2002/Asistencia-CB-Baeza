# Generador de pizarras

Genera una pizarra SVG autónoma y su PNG a partir de cada especificación de `specs/<slug>.json`. Los dibujos son esquemáticos y la distribución de jugadores y trayectorias se define en cada JSON; no se copian imágenes de otras fuentes.

## Requisitos y ejecución

- Node.js 22 o posterior y dependencias instaladas con `npm ci`; `@resvg/resvg-js` genera los PNG sin navegador.

Desde la raíz del proyecto:

```sh
# Todas las especificaciones, en scripts/pizarras/salida/
node scripts/pizarras/generar.mjs

# Solo las indicadas, en el directorio elegido
node scripts/pizarras/generar.mjs --out /tmp/pizarras rey-de-la-pista el-espejo
```

La salida por defecto se resuelve respecto al generador; `--out` se resuelve respecto al directorio actual. Se crean `<slug>.svg` y `<slug>.png` y se reemplazan si ya existen. El SVG y el PNG tienen exactamente 1200 píxeles de ancho y la misma altura, determinada por el número de paneles y la pista; el programa comprueba las dimensiones del PNG. Si la rasterización falla, devuelve un error y un código de salida distinto de cero. El lote se valida antes de generar archivos, pero un fallo en una ficha posterior no elimina las ya generadas.

El SVG tiene fondo opaco, título y descripción accesible que enumera posiciones y trayectorias, además de leyenda visual. El PNG es una imagen rasterizada y no conserva la descripción accesible del SVG: al publicarlo debe acompañarse de texto alternativo apropiado. Los textos usan las fuentes sans-serif instaladas en el sistema, por lo que su apariencia puede variar ligeramente entre máquinas.

## Especificación

```json
{
  "slug": "ejemplo",
  "titulo": "Ejercicio de ejemplo",
  "pista": "media",
  "paneles": [
    {
      "titulo": "1. Pase y desplazamiento",
      "elementos": [
        { "tipo": "linea", "estilo": "pase", "puntos": [[30, 70], [60, 50]] },
        { "tipo": "ataque", "x": 30, "y": 70, "numero": "1" },
        { "tipo": "defensa", "x": 50, "y": 55 },
        { "tipo": "entrenador", "x": 80, "y": 80 },
        { "tipo": "cono", "x": 70, "y": 70 },
        { "tipo": "balon", "x": 34, "y": 70 },
        { "tipo": "texto", "x": 50, "y": 90, "texto": "Pase al compañero" }
      ]
    }
  ]
}
```

- El nombre del archivo y `slug` deben coincidir: solo letras minúsculas sin acentos, números y guiones entre palabras.
- `pista` es `media`, `completa`, `completa-horizontal` o `sin-canasta`. La media pista tiene la canasta centrada arriba; la completa también tiene una canasta centrada abajo; `completa-horizontal` coloca las canastas a izquierda y derecha; `sin-canasta` conserva el fondo de media pista sin aro ni marcas de canasta. Las marcas representan una pista FIBA de 15 × 28 m, sin sustituir un plano reglamentario acotado.
- Cada pizarra tiene de uno a tres paneles. Cada panel tiene título y su propia pista; numere los pasos en el título. `panelesVerticales: true` apila las pistas a ancho completo para mantener legibles los detalles. Los elementos se dibujan en el orden del JSON, de atrás hacia delante. Opcionalmente `reglas` es una lista de textos que se muestra debajo de la pista.
- Las coordenadas `x`, `y` y los pares de `puntos` son números entre 0 y 100 relativos al rectángulo de la pista: `(0, 0)` es la esquina superior izquierda y `(100, 100)` la inferior derecha. En pista completa, el eje largo abarca toda la pista: vertical en `completa`, horizontal en `completa-horizontal`.
- En `completa-horizontal` y `sin-canasta`, `margenIzquierdo: true` y `margenDerecho: true` reservan espacio exterior y admiten respectivamente `x` hasta -10 y 110 para los elementos puntuales; las líneas siguen dentro de la pista.
- En `completa-horizontal`, `soloCanastaAtaque: true` conserva las marcas de ambas zonas, pero dibuja únicamente la canasta derecha.
- Los tipos puntuales son `ataque` (requiere `numero` como texto y admite `color` `principal` azul, `secundario` morado o `rojo`), `defensa`, `espera` (círculo gris, incluido en la leyenda cuando aparece), `entrenador`, `cono`, `circulo-chinos`, `balon`, `balon-diana` (verde, de doble contorno y con leyenda propia), `texto` y `bocadillo` (ambos requieren `texto`). Cada uno requiere `x` e `y`. `circulo-chinos` representa doce chinos sobre una circunferencia de 2 m de diámetro; sitúe el cono por separado en el mismo centro.
- Una `linea` requiere al menos dos puntos y un `estilo`: `movimiento` (continua), `bote` (ondulada), `pase` (discontinua), `tiro` o `limite`. Movimiento, bote y pase terminan en flecha; tiro lleva flecha doble; límite no lleva flecha. Opcionalmente `trazo` cambia la línea a `continuo` o `discontinuo`, `color` a `principal` (azul) o `secundario` (morado), incluidas las flechas, y `fino: true` reduce el grosor. En movimiento también admite `color: "diana"` (verde, con leyenda propia) o `color: "rojo"` (flecha simple). En `bote`, `zigzag: true` une los puntos rectos indicados en lugar de ondularlos. La leyenda general muestra los estilos predeterminados; cuando se cambian, la pizarra explica sus trazos y colores.
- `carreraDiscontinua: true` invierte los trazos predeterminados de movimiento y pase: carrera discontinua y pase continuo, también en la leyenda. Los `trazo` explícitos siguen prevaleciendo.
- `leyendaMovimiento` permite nombrar la flecha de movimiento en la leyenda (máximo 16 caracteres en una línea); si se omite, figura como «Movimiento».
- `leyendaExtra` añade líneas de texto bajo la leyenda general para identificar símbolos y colores adicionales; el texto se ajusta al ancho y forma parte de la descripción accesible.
- En una línea `limite` o `movimiento`, `tenue: true` reduce la opacidad para marcar guías o rotaciones sin confundirlas con las trayectorias principales.
- En `toca-el-cono-y-sal` y `finaliza-ante-el-defensor-tardio`, las flechas discontinuas del panel de rotación indican el cambio de fila o papel, no un pase. En `get-open`, el tercer panel representa la entrega de balón en mano y el 1c1 posterior.
- En `dos-balones-y-sal`, A es el ayudante; las líneas de límite dibujan sus brazos extendidos y resaltan el perímetro de la zona. La variante muestra un ejemplo de salida por el lado contrario a la llegada del defensor.
- En `carrera-en-sombra`, se representa una pareja; el segundo panel muestra el cambio de papeles y las líneas discontinuas indican la vuelta al fondo, no pases.
- En `pase-de-pecho-paso-atras`, las líneas de límite dibujan las manos de B, el aspa del globo y las posiciones para 4 y 5 m; las posiciones iniciales de A y B corresponden a 3 m.
- En `pase-en-estrella`, las líneas continuas son pases y las discontinuas carreras por fuera; el segundo panel tacha el pase vecino y el cruce por el centro.
- En `contraataque-con-pasadores-en-banda`, azul y morado distinguen las filas 1 y 2; las flechas discontinuas cortas junto a los aros indican la rotación tras el rebote.
- En `diana-en-la-pared-pase-de-pecho`, los cuadrados sobre la línea representan dianas de cinta en la pared; el triángulo discontinuo es el cono desplazado a 4 m y las flechas opuestas indican el cambio de roles. El pase al centro es continuo y el rebote, discontinuo.
- En `pases-en-carrera-por-parejas`, las carreras de ida son azules, los pases discontinuos y la vuelta por carriles contrarios morada; los puntos marcan recepciones adelantadas y la X el momento de salida de la siguiente pareja.
- En `apertura-pase-al-centro-y-carrera-por-banda`, A trabaja en azul y B en morado, simultáneamente y en espejo. Se detalla A; las flechas finas naranjas representan las rotaciones tras la entrada y el punto marca el pase adelantado.
- En `carrera-el-pase-contra-el-bote`, A es azul y B morado; las filas esperan fuera del fondo izquierdo. Los tres trazos tenues marcan carriles, los pases morados son discontinuos y el último es un ejemplo al primer jugador que llega a la zona.
- En `cuatro-esquinas-pase-adelantado-al-que-corta`, la media pista sin canasta despeja la secuencia; azul y morado distinguen a 1 y 2, pases discontinuos y carreras continuas. Los cortes van rectos por el lado izquierdo entre A y D. La flecha tenue indica el giro antihorario; las flechas discontinuas de movimiento muestran las rotaciones concretas a C y D.
- En `derriba-el-cono-juego-de-pases`, la pista completa horizontal sitúa los fondos izquierdo y derecho; tres paneles apilados separan pases, punto e intercepción. A es rojo y B azul; los chinos rodean los cuatro conos.
- En `2c1-contraataque-pasa-al-que-corta`, la pista completa horizontal muestra ambas canastas; tres paneles apilados separan la salida, las dos decisiones y el cambio. A es rojo, B azul; en las decisiones las trayectorias azules y moradas distinguen las opciones.
- En `segundo-pase-largo-al-que-corre-por-banda`, la pista completa horizontal muestra de izquierda a derecha la carrera junto a la banda y el pase adelantado hasta la única canasta de ataque, con espacio para sus reglas. El movimiento es discontinuo y el pase continuo; P recoge el rebote.
- En `pase-de-pecho-sentados`, las tres pistas sin canasta, apiladas a ancho completo, dejan espacio para dos parejas y distinguen los pases rectos de la flecha de levantarse; los pequeños trazos junto al receptor representan sus manos.
- En `corta-sal-y-gira-el-balon-pases-en-1-minuto`, tres medias pistas apiladas separan el primer corte, el giro y el corte siguiente. Las carreras son continuas y los pases discontinuos; las flechas moradas continuas llevan a la cola de la fila receptora. El orden de filas procede de la narración del vídeo y debe ajustarse si el equipo lo hace distinto.
- En `3c2-y-2c1-continuo-sube-el-balon-con-pases`, tres pistas completas horizontales separan la subida sin bote, la lectura del 3c2 y el regreso al 2c1. Los símbolos indican el papel en cada momento: atacante azul, defensor rojo y jugador en espera gris; la carrera azul continua representa también la vuelta de quien tira o pierde el balón.
- En `persecucion-en-circulo-carrera-de-pases-de-pecho`, tres pistas sin canasta separan la salida, la vuelta y el cambio final. Dos balones corresponden a los pasadores 1 y 2; las flechas azules pequeñas indican sus giros horarios y las largas, cambios de puesto. Los pases de ida y vuelta son discontinuos y separados.
- En `parada-pivote-y-pase-de-pecho`, dos pistas sin canasta separan la parada y el pivote del pase y la vuelta: dos filas paralelas, un balón por fila; los trazos indican el doble apoyo y las manos, y los arcos azules el pivote.
- En `transicion-continua-3c1-pase-adelantado`, dos pistas completas horizontales separan el 3c1 de la vuelta: O1, O2 y O3 atacan, X1 defiende y A1, A2 y A3 esperan para salir en sentido contrario. La carrera azul de O2 termina en su posición como defensor.
- En `pasa-y-corta-en-v-y-pase-de-pecho`, tres medias pistas muestran el desmarque en V y el pase de pecho, la devolución al corte y la rotación por fuera; los trazos junto a los receptores representan las manos-blanco.
- En `pase-de-pecho-en-fila-ida-y-vuelta`, tres pistas sin canasta separan la ida, la vuelta y la rotación. Los pases de ida y devolución se muestran como ejemplos separados; las marcas negras indican manos y distancia constante de 3–4 m.
- En `contraataque-zigzag-lectura-2c1`, tres pistas completas horizontales con una sola canasta muestran el saque y cruce por detrás, los dos carriles de conos y las decisiones alternativas del 2c1. El bote es morado, la carrera azul, el pase discontinuo y el tiro rojo.
- En `contraataque-continuo-europe-fast-break`, dos pistas completas horizontales sitúan la canasta sur a la izquierda y la norte a la derecha: la ida y la vuelta muestran el pase adelantado, la bandeja y el giro continuo alrededor del cono contrario. Los círculos azules repetidos son posiciones sucesivas; los grises representan a quienes esperan en las filas. El bote es morado, la carrera azul, el pase discontinuo y la bandeja roja.
- En `desmarcate-para-el-pase-de-apertura-y-pasa-adelante`, dos pistas completas horizontales con ambas canastas separan el tiro, rebote y desmarque de la apertura y el pase adelantado hacia la canasta contraria. E es el entrenador, R el reboteador, A el jugador de apertura, D el defensor y C el corredor; los círculos grises esperan detrás del fondo y los círculos repetidos de C son posiciones sucesivas. El tiro es rojo, los recorridos azules y los pases discontinuos; la rotación se indica en las reglas.
- En `juego-del-pase-de-salida-a-la-banda`, tres medias pistas sin canasta separan el inicio y punto de A, la intercepción y primer pase obligatorio de B2 a B5, y la devolución con el cambio de apoyo y ataque de B. A es azul y B rojo; los puntos negros son puestos de apoyo, las coronas de chinos marcan un paso grande alrededor de los conos y E espera fuera con un balón de repuesto. Los dos círculos B5 del último panel son posiciones sucesivas.
- En `pasa-al-cocodrilo-pases-de-pecho-a-un-balon-diana`, tres pistas sin canasta separan los pases simultáneos, la recogida y el punto con reposición. A es azul, B rojo y el balón verde de doble contorno representa al cocodrilo; sus desplazamientos son flechas verdes y los ejemplos de recogida muestran posiciones sucesivas.
- En `toca-el-fondo-y-pase-largo-al-mas-adelantado`, tres pistas completas horizontales separan el bote al fondo simultáneo a las carreras, el pivote y pase adelantado, y la rotación. C2 es el corredor más adelantado del ejemplo; el zigzag morado es el bote, el arco azul el pivote y la flecha roja simple la entrada.

El generador indica el archivo y la posición del campo si un JSON es inválido. Puede probarse con `node --test tests/pizarras.test.mjs`.
