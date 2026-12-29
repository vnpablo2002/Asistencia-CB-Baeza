import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Resvg } from '@resvg/resvg-js';
import { validarSpec, parsearArgumentos, renderizarSvg } from '../scripts/pizarras/generar.mjs';

function ficha() {
  return {
    slug: 'pizarra-prueba', titulo: 'Pase <y> tiro & rebote', pista: 'media',
    paneles: [{ titulo: '1. Ejemplo', elementos: [
      { tipo: 'linea', estilo: 'bote', puntos: [[10, 20], [50, 30]] },
      { tipo: 'linea', estilo: 'tiro', puntos: [[50, 30], [50, 10]] },
      { tipo: 'linea', estilo: 'limite', puntos: [[0, 100], [100, 100]] },
      { tipo: 'ataque', x: 10, y: 20, numero: '1' },
      { tipo: 'defensa', x: 40, y: 30 }, { tipo: 'entrenador', x: 90, y: 50 },
      { tipo: 'cono', x: 5, y: 5 }, { tipo: 'balon', x: 15, y: 20 },
      { tipo: 'texto', x: 50, y: 90, texto: '¡Pase & tiro!' }
    ] }]
  };
}

test('valida contrato, coordenadas, tipos, trayectorias y nombre del archivo', () => {
  const spec = ficha();
  assert.equal(validarSpec(spec, 'pizarra-prueba'), spec);
  assert.throws(() => validarSpec(spec, 'otro'), /no coincide/);
  assert.throws(() => validarSpec({ ...spec, slug: '../fuera' }), /slug/);
  assert.throws(() => validarSpec({ ...spec, pista: 'otra' }), /pista/);
  assert.throws(() => validarSpec({ ...spec, paneles: [] }), /paneles/);
  assert.throws(() => validarSpec({ ...spec, paneles: [{ titulo: '1', elementos: [{ tipo: 'defensa', x: 101, y: 0 }] }] }), /entre 0 y 100/);
  assert.throws(() => validarSpec({ ...spec, paneles: [{ titulo: '1', elementos: [{ tipo: 'linea', estilo: 'pase', puntos: [[1, 2]] }] }] }), /al menos dos puntos/);
  assert.throws(() => validarSpec({ ...spec, paneles: [{ titulo: '1', elementos: [{ tipo: 'linea', estilo: 'otro', puntos: [[0, 0], [1, 1]] }] }] }), /línea desconocido/);
  assert.throws(() => validarSpec({ ...spec, titulo: 'Texto\u0000inválido' }), /XML/);
});

test('la leyenda identifica el movimiento elegido sin alterar su símbolo', () => {
  const spec = { ...ficha(), leyendaMovimiento: 'Giro & cambio' };
  const { svg } = renderizarSvg(spec);
  assert.match(svg, /marker-end="url\(#flecha-movimiento-leyenda\)"\/><text[^>]*>Giro &amp; cambio<\/text>/);
  assert.throws(() => validarSpec({ ...spec, leyendaMovimiento: '' }), /leyendaMovimiento/);
  assert.throws(() => validarSpec({ ...spec, leyendaMovimiento: 'Demasiado largo para la leyenda' }), /leyendaMovimiento/);
  assert.throws(() => validarSpec({ ...spec, leyendaMovimiento: 'Giro\nCambio' }), /leyendaMovimiento/);
});

test('dibuja pista sin canasta, bocadillo y trayectorias con trazo y color elegidos', () => {
  const spec = ficha();
  spec.pista = 'sin-canasta';
  spec.paneles[0].elementos = [
    { tipo: 'linea', estilo: 'pase', trazo: 'continuo', color: 'secundario', puntos: [[10, 20], [50, 30]] },
    { tipo: 'linea', estilo: 'movimiento', trazo: 'discontinuo', color: 'principal', puntos: [[20, 40], [60, 50]] },
    { tipo: 'bocadillo', x: 30, y: 30, texto: '¡Nombre!' }
  ];
  const { svg } = renderizarSvg(spec);
  assert.doesNotMatch(svg, /M660 120H840/);
  assert.match(svg, /stroke="#6b298c" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" marker-end="url\(#flecha-pase-secundario\)"/);
  assert.match(svg, /stroke="#1554a5" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="8 12" marker-end="url\(#flecha-movimiento-principal\)"/);
  assert.match(svg, /¡Nombre!/);
  spec.paneles[0].elementos[0].trazo = 'punteado';
  assert.throws(() => validarSpec(spec), /trazo/);
  spec.paneles[0].elementos[0].trazo = 'continuo';
  spec.paneles[0].elementos[0].color = 'otro';
  assert.throws(() => validarSpec(spec), /color/);
});

test('distingue la diana y sus desplazamientos de la entrada roja', () => {
  const spec = ficha();
  spec.paneles[0].elementos = [
    { tipo: 'balon-diana', x: 50, y: 50 },
    { tipo: 'linea', estilo: 'movimiento', color: 'diana', puntos: [[55, 50], [70, 50]] },
    { tipo: 'linea', estilo: 'movimiento', color: 'rojo', puntos: [[70, 60], [80, 60]] }
  ];
  const { svg } = renderizarSvg(spec);
  assert.match(svg, /Balón diana verde de doble contorno/);
  assert.match(svg, /Movimiento diana<\/text>/);
  assert.match(svg, /stroke="#21834f"[^>]+marker-end="url\(#flecha-movimiento-diana\)"/);
  assert.match(svg, /stroke="#aa2626"[^>]+marker-end="url\(#flecha-movimiento-rojo\)"/);
  assert.match(svg, /id="flecha-movimiento-rojo"[^>]*><path d="M2 2L29 12L2 22"[^>]*stroke="#aa2626"/);
  spec.paneles[0].elementos[1].estilo = 'pase';
  assert.throws(() => validarSpec(spec), /color/);
});

test('pista horizontal sitúa canastas y jugadores a ambos extremos y reserva espacio para las reglas', () => {
  const spec = ficha();
  spec.pista = 'completa-horizontal';
  spec.paneles[0].elementos = [
    { tipo: 'ataque', x: 30, y: 30, numero: 'A' },
    { tipo: 'ataque', x: 70, y: 70, numero: 'B', color: 'secundario' }
  ];
  const sinReglas = renderizarSvg(spec);
  spec.paneles[0].reglas = ['Primera regla.', 'Segunda regla.'];
  const dibujo = renderizarSvg(spec);
  assert.ok(dibujo.alto > sinReglas.alto);
  const { pixels, width } = new Resvg(dibujo.svg).render();
  const pixel = (x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
  // Pista: (76, 176), 1048 × 561. Aros centrados a 157,5 cm de cada fondo.
  const marcas = (cx, cy) => {
    let n = 0;
    for (let y = cy - 15; y <= cy + 15; y++) for (let x = cx - 15; x <= cx + 15; x++) {
      const [r, g, b] = pixel(x, y);
      if (r < 160 && g < 150 && b < 140) n++;
    }
    return n;
  };
  assert.ok(marcas(135, 457) > 20);
  assert.ok(marcas(1065, 457) > 20);
  assert.deepEqual(pixel(76 + Math.round(1048 * 0.3) + 7, 176 + Math.round(561 * 0.3)), [23, 78, 140]);
  assert.deepEqual(pixel(76 + Math.round(1048 * 0.7) + 7, 176 + Math.round(561 * 0.7)), [107, 41, 140]);
  spec.paneles[0].reglas = [''];
  assert.throws(() => validarSpec(spec), /reglas/);
  spec.paneles[0].reglas = [];
  spec.paneles[0].elementos[0].color = 'otro';
  assert.throws(() => validarSpec(spec), /color/);
});

test('una canasta de ataque y trazos invertidos se reflejan en pista y leyenda', () => {
  const spec = ficha();
  spec.pista = 'completa-horizontal';
  spec.paneles[0].elementos = [
    { tipo: 'linea', estilo: 'movimiento', puntos: [[30, 25], [70, 25]] },
    { tipo: 'linea', estilo: 'pase', puntos: [[30, 75], [70, 75]] }
  ];
  const normal = new Resvg(renderizarSvg(spec).svg).render();
  spec.soloCanastaAtaque = true;
  spec.carreraDiscontinua = true;
  const { svg } = renderizarSvg(spec);
  const elegido = new Resvg(svg).render();
  const normalPixels = normal.pixels;
  const elegidoPixels = elegido.pixels;
  const diferencias = (cx, cy) => {
    let n = 0;
    for (let y = cy - 15; y <= cy + 15; y++) for (let x = cx - 15; x <= cx + 15; x++) {
      const i = (y * elegido.width + x) * 4;
      if (normalPixels[i] !== elegidoPixels[i] || normalPixels[i + 1] !== elegidoPixels[i + 1] || normalPixels[i + 2] !== elegidoPixels[i + 2]) n++;
    }
    return n;
  };
  assert.ok(diferencias(135, 457) > 20, 'desaparece la canasta propia');
  assert.equal(diferencias(1065, 457), 0, 'se conserva la canasta de ataque');
  assert.match(svg, /stroke="#1554a5" stroke-width="9"[^>]*stroke-dasharray="8 12"[^>]*flecha-movimiento/);
  assert.match(svg, /stroke="#a24a00" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" marker-end="url\(#flecha-pase\)"/);
  assert.match(svg, /stroke="#1554a5" stroke-width="3" stroke-dasharray="[^"]+" marker-end="url\(#flecha-movimiento-leyenda\)"/);
  assert.match(svg, /stroke="#a24a00" stroke-width="3" marker-end="url\(#flecha-pase-leyenda\)"/);
  assert.throws(() => validarSpec({ ...spec, pista: 'media' }), /soloCanastaAtaque/);
  assert.throws(() => validarSpec({ ...spec, carreraDiscontinua: 'sí' }), /carreraDiscontinua/);
});

test('paneles verticales dibujan chinos de dos metros y jugadores rojos sin reducir la pista', () => {
  const spec = ficha();
  spec.pista = 'completa-horizontal';
  spec.panelesVerticales = true;
  spec.paneles = [
    { titulo: '1. Ejemplo', elementos: [
      { tipo: 'circulo-chinos', x: 50, y: 50 },
      { tipo: 'ataque', x: 30, y: 30, numero: 'A', color: 'rojo' }
    ] },
    { titulo: '2. Ejemplo', elementos: [] }
  ];
  const dibujo = renderizarSvg(spec);
  const { pixels, width, height } = new Resvg(dibujo.svg).render();
  const pixel = (x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
  assert.ok(height > 1500, 'las pistas deben ocupar filas separadas a ancho completo');
  assert.deepEqual(pixel(397, 344), [165, 32, 50]);
  // Un metro equivale a 1048 / 28 píxeles, en ambos ejes.
  assert.deepEqual(pixel(637, 457), [220, 105, 22]);
  assert.deepEqual(pixel(600, 419), [220, 105, 22]);
  assert.match(dibujo.svg, /Círculo de chinos de 2 m/);
  spec.panelesVerticales = 'sí';
  assert.throws(() => validarSpec(spec), /panelesVerticales/);
});

test('bote en zigzag admite vértices explícitos y no cambia otros estilos', () => {
  const spec = ficha();
  spec.paneles[0].elementos = [{ tipo: 'linea', estilo: 'bote', zigzag: true, fino: true, puntos: [[10, 20], [20, 30], [30, 20]] }];
  const dibujo = renderizarSvg(spec);
  const { pixels, width } = new Resvg(dibujo.svg).render();
  const pixel = (x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
  assert.deepEqual(pixel(286, 469), [107, 41, 140]);
  spec.paneles[0].elementos[0].estilo = 'pase';
  assert.throws(() => validarSpec(spec), /zigzag/);
  spec.paneles[0].elementos[0].zigzag = undefined;
  spec.paneles[0].elementos[0].fino = 'sí';
  assert.throws(() => validarSpec(spec), /fino/);
});

test('filas de espera caben detrás de ambos fondos y aparecen en la leyenda', () => {
  const spec = ficha();
  spec.pista = 'completa-horizontal';
  spec.margenIzquierdo = true;
  spec.margenDerecho = true;
  spec.paneles[0].elementos = [
    { tipo: 'espera', x: -5, y: 50 },
    { tipo: 'espera', x: 105, y: 50 }
  ];
  const dibujo = renderizarSvg(spec);
  const imagen = new Resvg(dibujo.svg).render();
  const pixel = (x, y) => [...imagen.pixels.subarray((y * imagen.width + x) * 4, (y * imagen.width + x) * 4 + 3)];
  assert.deepEqual(pixel(120, 410), [119, 119, 119]);
  assert.deepEqual(pixel(1080, 410), [119, 119, 119]);
  assert.match(dibujo.svg, /En espera/);
  assert.match(dibujo.svg, /Jugador en espera/);
  spec.margenDerecho = false;
  assert.throws(() => validarSpec(spec), /entre -10 y 100/);
  spec.margenDerecho = true;
  spec.paneles[0].elementos[1].x = 111;
  assert.throws(() => validarSpec(spec), /entre -10 y 110/);
  spec.pista = 'media';
  assert.throws(() => validarSpec(spec), /margenIzquierdo/);
});
test('pista sin canasta admite personas fuera de ambas bandas y amplía la leyenda', () => {
  const spec = ficha();
  spec.pista = 'sin-canasta';
  spec.margenIzquierdo = true;
  spec.margenDerecho = true;
  spec.paneles[0].elementos = [
    { tipo: 'entrenador', x: -7, y: 50 },
    { tipo: 'ataque', x: 107, y: 50, numero: 'B', color: 'rojo' }
  ];
  const normal = renderizarSvg(spec);
  spec.leyendaExtra = ['El equipo B lleva peto rojo.'];
  const ampliado = renderizarSvg(spec);
  const imagen = new Resvg(ampliado.svg).render();
  const pixel = (x, y) => [...imagen.pixels.subarray((y * imagen.width + x) * 4, (y * imagen.width + x) * 4 + 3)];
  assert.deepEqual(pixel(165, 522), [23, 101, 83]);
  assert.deepEqual(pixel(1034, 522), [165, 32, 50]);
  assert.equal(ampliado.alto, normal.alto + 30);
  assert.match(ampliado.svg, /El equipo B lleva peto rojo\./);
  spec.leyendaExtra = [''];
  assert.throws(() => validarSpec(spec), /leyendaExtra/);
  spec.leyendaExtra = [];
  spec.margenDerecho = false;
  assert.throws(() => validarSpec(spec), /entre -10 y 100/);
});


test('margen exterior y carril tenue se representan sin invadir la pista', () => {
  const spec = ficha();
  spec.pista = 'completa-horizontal';
  spec.margenIzquierdo = true;
  spec.paneles[0].elementos = [
    { tipo: 'ataque', x: -8, y: 44, numero: 'A' },
    { tipo: 'linea', estilo: 'limite', tenue: true, puntos: [[30, 25], [70, 25]] }
  ];
  const suave = new Resvg(renderizarSvg(spec).svg).render();
  const pixel = (imagen, x, y) => [...imagen.pixels.subarray((y * imagen.width + x) * 4, (y * imagen.width + x) * 4 + 3)];
  assert.deepEqual(pixel(suave, 102, 401), [23, 78, 140]);
  spec.paneles[0].elementos[1].tenue = false;
  const oscuro = new Resvg(renderizarSvg(spec).svg).render();
  let diferencia = false;
  for (let x = 500; x < 600; x++) {
    if (pixel(suave, x, 304)[0] > pixel(oscuro, x, 304)[0] + 30) diferencia = true;
  }
  assert.ok(diferencia, 'el carril tenue debe ser más claro que un límite normal');
  spec.margenIzquierdo = false;
  assert.throws(() => validarSpec(spec), /entre 0 y 100/);
  spec.margenIzquierdo = true;
  spec.paneles[0].elementos[0].x = -11;
  assert.throws(() => validarSpec(spec), /entre -10 y 100/);
  spec.paneles[0].elementos[0].x = -8;
  spec.paneles[0].elementos[1].estilo = 'pase';
  assert.throws(() => validarSpec(spec), /tenue/);
});

test('una flecha de movimiento tenue aclara también la punta', () => {
  const spec = ficha();
  spec.pista = 'sin-canasta';
  spec.paneles[0].elementos = [
    { tipo: 'linea', estilo: 'movimiento', tenue: true, puntos: [[20, 50], [80, 50]] }
  ];
  const suave = new Resvg(renderizarSvg(spec).svg).render();
  spec.paneles[0].elementos[0].tenue = false;
  const normal = new Resvg(renderizarSvg(spec).svg).render();
  const rojo = (imagen, x, y) => imagen.pixels[(y * imagen.width + x) * 4];
  assert.ok(rojo(suave, 600, 665) > rojo(normal, 600, 665) + 30);
  assert.ok(rojo(suave, 899, 660) > rojo(normal, 899, 660) + 30);
  spec.paneles[0].elementos[0].tenue = 'sí';
  assert.throws(() => validarSpec(spec), /tenue/);
});

test('interpreta --out y slugs y rechaza rutas y opciones incorrectas', () => {
  assert.deepEqual(parsearArgumentos(['primero', '--out', 'imagenes', 'segundo']).slugs, ['primero', 'segundo']);
  assert.match(parsearArgumentos(['--out', 'imagenes']).salida, /imagenes$/);
  assert.throws(() => parsearArgumentos(['--out']), /Uso:/);
  assert.throws(() => parsearArgumentos(['../fuera']), /no válido/);
  assert.throws(() => parsearArgumentos(['a', 'a']), /repetido/);
});

test('CLI genera los archivos seleccionados y rechaza fichas inexistentes', () => {
  const salida = mkdtempSync(join(tmpdir(), 'pizarras-test-'));
  try {
    const ejecutar = (...args) => spawnSync(process.execPath, ['scripts/pizarras/generar.mjs', ...args], { encoding: 'utf8', timeout: 120000 });
    const seleccionado = ejecutar('--out', salida, 'rey-de-la-pista');
    assert.equal(seleccionado.status, 0, seleccionado.stderr);
    assert.equal(existsSync(join(salida, 'rey-de-la-pista.svg')), true);
    assert.equal(existsSync(join(salida, 'el-espejo.png')), false);
    const png = readFileSync(join(salida, 'rey-de-la-pista.png'));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 1200);
    const desconocido = ejecutar('--out', salida, 'no-existe');
    assert.notEqual(desconocido.status, 0);
    assert.match(desconocido.stderr, /no-existe\.json/);
  } finally {
    rmSync(salida, { recursive: true, force: true });
  }
});
