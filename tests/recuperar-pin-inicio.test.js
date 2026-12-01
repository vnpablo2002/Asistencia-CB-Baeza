const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

function servidor() {
  const rows = {
    Jugadores: [
      { ID: 'j1', Nombre: 'Ana', Apellidos: 'Pérez', Usuario: 'ana', PIN: '1234', CodigoPadres: 'ABC123', EmailPadre1: ' Familia@Example.test ', NotificarAusenciasPadre1: false },
      { ID: 'j2', Nombre: 'Luis', Apellidos: 'Pérez', Usuario: 'luis', PIN: '5678', CodigoPadres: 'DEF456', EmailPadre1: 'otro@example.test', EmailPadre2: 'FAMILIA@example.test', NotificarAusenciasPadre2: 'FALSE' },
      { ID: 'j3', Nombre: 'Otro', Usuario: 'otro', PIN: '4321', Email: 'familia@example.test', EmailPadre1: 'otra@example.test' },
    ],
    Entrenadores: [
      { ID: 'e1', Email: 'Coach@Example.test', PIN: '1111' },
      { ID: 'e2', Email: 'admin@example.test', PIN: '2222', EsAdmin: true },
    ],
    Administradores: [
      { ID: 'a1', Email: 'ADMIN@example.test', PIN: '9999', Activo: true },
      { ID: 'a2', Email: 'solo@example.test', PIN: '3333', Activo: 'TRUE' },
      { ID: 'a3', Email: 'baja@example.test', PIN: '4444', Activo: false },
    ],
  };
  const cache = new Map(), mails = [], logs = [];
  let ahora = 0, bloqueado = false, falloCorreo = false, falloDatos = false;
  class Reloj extends Date { static now() { return ahora; } }
  function entorno(env) {
    const context = vm.createContext({
      Date: Reloj,
      Logger: { log: (...args) => logs.push(args) },
      console: { log: (...args) => logs.push(args), error: (...args) => logs.push(args) },
      Utilities: {
        getUuid: () => crypto.randomUUID(),
        DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
        computeDigest: (alg, value) => crypto.createHash(alg).update(value).digest(),
        base64Encode: value => Buffer.from(value).toString('base64'),
      },
      LockService: { getScriptLock: () => {
        let propio = false;
        return {
          waitLock() { if (bloqueado) throw new Error('bloqueo'); propio = bloqueado = true; },
          hasLock: () => propio,
          releaseLock() { propio = bloqueado = false; },
        };
      } },
      CacheService: { getScriptCache: () => ({
        get(key) { const item = cache.get(key); return item && item.expira > ahora ? item.value : null; },
        put(key, value, ttl) { cache.set(key, { value, ttl, expira: ahora + ttl * 1000 }); },
        remove(key) { cache.delete(key); },
      }) },
      MailApp: { sendEmail(mail) { if (falloCorreo) throw new Error('error privado con PIN y código'); mails.push(mail); } },
      getSheetData(table) { if (falloDatos) throw new Error('error privado de base de datos'); return rows[table] || []; },
    });
    for (const file of ['Config.gs', 'Auth.gs', 'Notificaciones.gs', 'Code.gs']) {
      let source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
      if (file === 'Config.gs') source = source.replace("const SUPABASE_ENV = 'UNPUBLISHED';", `const SUPABASE_ENV = '${env}';`);
      vm.runInContext(source, context);
    }
    const call = (name, ...args) => context[name](...args);
    call.validar = auth => vm.runInContext('Auth.validate', context)(auth);
    return call;
  }
  return {
    rows, cache, mails, logs, dev: entorno('DEV'), pro: entorno('PRO'),
    avanzar: ms => { ahora += ms; },
    falloCorreo: valor => { falloCorreo = valor; },
    falloDatos: valor => { falloDatos = valor; },
  };
}

const solicitar = (call, tipo, email) => call('solicitarCodigoRecuperacionInicio', tipo, email);
const verificar = (call, tipo, email, codigo) => call('verificarCodigoRecuperacionInicio', tipo, email, codigo);
const codigoCorreo = s => s.mails.at(-1).body.match(/Código de verificación: (\d{6})/)[1];
const plano = value => JSON.parse(JSON.stringify(value));

test('tutor recupera todos sus hijos, también con avisos de ausencia desactivados', () => {
  const s = servidor();
  s.rows.Jugadores[0].EmailPadre2 = 'familia@example.test';
  const respuesta = solicitar(s.dev, 'jugador', ' FAMILIA@EXAMPLE.TEST ');
  assert.deepEqual(plano(respuesta), { success: true, expiraEnMin: 10 });
  assert.equal(s.mails.length, 1);
  assert.equal(s.mails[0].to, 'familia@example.test');
  const codigo = codigoCorreo(s);
  assert.doesNotMatch(s.mails[0].body.replace(codigo, ''), /1234|5678|ABC123|DEF456/);
  const resultado = verificar(s.dev, 'jugador', '  Familia@example.test ', codigo);
  assert.deepEqual(plano(resultado), { success: true, credenciales: [
    { nombre: 'Ana Pérez', usuario: 'ana', pin: '1234' },
    { nombre: 'Luis Pérez', usuario: 'luis', pin: '5678' },
  ] });
  assert.doesNotMatch(JSON.stringify(resultado), /CodigoPadres|codigoSeguridad|ABC123|DEF456/);
  assert.equal(verificar(s.dev, 'jugador', 'familia@example.test', codigo).success, false);
  assert.deepEqual(s.logs, []);
});

test('entrenador y administrador usan el PIN que realmente acepta el login', () => {
  for (const [email, pin] of [['coach@example.test', '1111'], ['admin@example.test', '2222'], ['solo@example.test', '3333']]) {
    const s = servidor();
    assert.equal(solicitar(s.dev, 'entrenador', email.toUpperCase()).success, true);
    const resultado = verificar(s.dev, 'entrenador', email, codigoCorreo(s));
    assert.deepEqual(plano(resultado), { success: true, credenciales: [{ email, pin }] });
    assert.equal(s.dev.validar({ tipo: 'entrenador', email, pin }).success, true);
    assert.equal(s.dev('verificarCodigoRecuperacionInicio', 'entrenador', email, codigoCorreo(s)).success, false);
  }
});

test('solo cuenta el correo de tutor, y los administradores inactivos no obtienen código', () => {
  const s = servidor();
  s.rows.Jugadores[0].EmailPadre1 = 'diferente@example.test';
  s.rows.Jugadores[1].EmailPadre2 = 'diferente@example.test';
  const jugador = solicitar(s.dev, 'jugador', 'familia@example.test');
  assert.equal(jugador.success, false);
  assert.match(jugador.error, /^Ese correo no figura registrado\. .*entrenador/);
  const admin = solicitar(s.dev, 'entrenador', 'baja@example.test');
  assert.equal(admin.success, false);
  assert.match(admin.error, /^Ese correo no figura registrado\. Contacta con el administrador del club/);
  assert.equal(s.mails.length, 0);
  assert.equal(verificar(s.dev, 'jugador', 'familia@example.test', '123456').success, false);
});

test('una ficha de entrenador desactivada explícitamente no cae en el PIN de administrador', () => {
  const s = servidor();
  s.rows.Entrenadores[1].Activo = false;
  assert.equal(solicitar(s.dev, 'entrenador', 'admin@example.test').success, false);
  assert.equal(s.mails.length, 0);
});

test('valida tipo y correo sin consultar datos ni enviar y oculta errores internos', () => {
  const s = servidor();
  s.falloDatos(true);
  assert.match(solicitar(s.dev, 'admin', 'x@example.test').error, /Selecciona/);
  assert.match(solicitar(s.dev, 'jugador', 'mal@correo').error, /válido/);
  assert.match(verificar(s.dev, 'jugador', null, '123456').error, /válido/);
  const errorDatos = solicitar(s.dev, 'jugador', 'familia@example.test');
  assert.deepEqual(plano(errorDatos), { success: false, error: 'No se pudo solicitar el código. Inténtalo más tarde.' });
  assert.equal(s.mails.length, 0);
  s.falloDatos(false);
  s.avanzar(60000);
  s.falloCorreo(true);
  const errorCorreo = solicitar(s.dev, 'jugador', 'familia@example.test');
  assert.deepEqual(plano(errorCorreo), { success: false, error: 'No se pudo solicitar el código. Inténtalo más tarde.' });
  assert.equal(verificar(s.dev, 'jugador', 'familia@example.test', '123456').success, false);
  assert.deepEqual(s.logs, []);
});

test('un fallo de datos al verificar no revela detalles y permite reintentar', () => {
  const s = servidor();
  solicitar(s.dev, 'jugador', 'familia@example.test');
  const codigo = codigoCorreo(s);
  s.falloDatos(true);
  assert.deepEqual(plano(verificar(s.dev, 'jugador', 'familia@example.test', codigo)),
    { success: false, error: 'No se pudo verificar el código. Inténtalo más tarde.' });
  s.falloDatos(false);
  assert.equal(verificar(s.dev, 'jugador', 'familia@example.test', codigo).success, true);
  assert.deepEqual(s.logs, []);
});

test('el desafío guarda solo hash y caduca a los diez minutos', () => {
  const s = servidor();
  solicitar(s.dev, 'jugador', 'familia@example.test');
  const codigo = codigoCorreo(s);
  const desafio = [...s.cache.entries()].find(([key]) => key.endsWith(':jugador'));
  assert.ok(desafio);
  assert.equal(desafio[1].ttl, 600);
  const data = JSON.parse(desafio[1].value);
  assert.equal(data.hash, crypto.createHash('sha256').update(codigo + ':' + desafio[0]).digest('base64'));
  assert.deepEqual(plano(data.cuentas), [{ id: 'j1', origen: 'jugador' }, { id: 'j2', origen: 'jugador' }]);
  assert.deepEqual(Object.keys(data).sort(), ['cuentas', 'expira', 'hash', 'intentos']);
  s.avanzar(600000);
  assert.match(verificar(s.dev, 'jugador', 'familia@example.test', codigo).error, /caducado/);
});

test('cinco errores invalidan el código sin alargar la caducidad', () => {
  const s = servidor();
  solicitar(s.dev, 'jugador', 'familia@example.test');
  const codigo = codigoCorreo(s);
  const incorrecto = codigo === '999999' ? '888888' : '999999';
  s.avanzar(300000);
  for (let intento = 1; intento <= 5; intento++) {
    const resultado = verificar(s.dev, 'jugador', 'familia@example.test', incorrecto);
    assert.match(resultado.error, intento === 5 ? /Demasiados intentos/ : /Código incorrecto/);
    if (intento < 5) assert.equal([...s.cache.entries()].find(([key]) => key.endsWith(':jugador'))[1].ttl, 300);
  }
  assert.match(verificar(s.dev, 'jugador', 'familia@example.test', codigo).error, /caducado/);
});

test('límite por correo normalizado compartido entre roles y nuevo código reemplaza el anterior', () => {
  const s = servidor();
  s.rows.Entrenadores.push({ ID: 'e3', Email: 'familia@example.test', PIN: '7777' });
  assert.equal(solicitar(s.dev, 'jugador', 'familia@example.test').success, true);
  const anterior = codigoCorreo(s);
  assert.match(solicitar(s.dev, 'entrenador', ' FAMILIA@example.test ').error, /un minuto/);
  s.avanzar(60000);
  assert.equal(solicitar(s.dev, 'entrenador', 'familia@example.test').success, true);
  s.avanzar(60000);
  assert.equal(solicitar(s.dev, 'jugador', 'familia@example.test').success, true);
  const nuevo = codigoCorreo(s);
  if (anterior !== nuevo) assert.match(verificar(s.dev, 'jugador', 'familia@example.test', anterior).error, /incorrecto/);
  assert.equal(verificar(s.dev, 'jugador', 'familia@example.test', nuevo).success, true);
});

test('DEV y PRO no comparten códigos ni límites aunque compartan ScriptCache', () => {
  const s = servidor();
  assert.equal(solicitar(s.dev, 'jugador', 'familia@example.test').success, true);
  const codigoDev = codigoCorreo(s);
  assert.equal(verificar(s.pro, 'jugador', 'familia@example.test', codigoDev).success, false);
  assert.equal(solicitar(s.pro, 'jugador', 'familia@example.test').success, true);
  const codigoPro = codigoCorreo(s);
  assert.equal(verificar(s.dev, 'jugador', 'familia@example.test', codigoDev).success, true);
  assert.equal(verificar(s.pro, 'jugador', 'familia@example.test', codigoPro).success, true);
});

test('revalida cuentas y credenciales, excluyendo nuevas asociaciones tras el envío', () => {
  const s = servidor();
  solicitar(s.dev, 'jugador', 'familia@example.test');
  const codigo = codigoCorreo(s);
  s.rows.Jugadores[0].EmailPadre1 = 'cambio@example.test';
  s.rows.Jugadores[1].PIN = '8765';
  s.rows.Jugadores[1].Usuario = 'nuevo';
  s.rows.Jugadores[2].EmailPadre1 = 'familia@example.test';
  const resultado = verificar(s.dev, 'jugador', 'familia@example.test', codigo);
  assert.deepEqual(plano(resultado), { success: true, credenciales: [{ nombre: 'Luis Pérez', usuario: 'nuevo', pin: '8765' }] });
});

test('revoca si el correo o la cuenta de staff deja de ser elegible tras el envío', () => {
  for (const cambio of [
    s => { s.rows.Entrenadores[0].Email = 'nuevo@example.test'; },
    s => { s.rows.Entrenadores[0].Activo = false; },
    s => { s.rows.Entrenadores.splice(0, 1); },
  ]) {
    const s = servidor();
    solicitar(s.dev, 'entrenador', 'coach@example.test');
    const codigo = codigoCorreo(s);
    cambio(s);
    assert.match(verificar(s.dev, 'entrenador', 'coach@example.test', codigo).error, /ya no está vinculado/);
    assert.match(verificar(s.dev, 'entrenador', 'coach@example.test', codigo).error, /caducado/);
  }
  const s = servidor();
  solicitar(s.dev, 'entrenador', 'solo@example.test');
  s.rows.Administradores[1].Activo = false;
  assert.equal(verificar(s.dev, 'entrenador', 'solo@example.test', codigoCorreo(s)).success, false);
});
