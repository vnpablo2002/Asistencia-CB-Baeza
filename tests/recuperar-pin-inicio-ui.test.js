const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function client(tipo = 'jugador') {
  const els = {}, calls = [], responses = [], operations = [];
  const document = {
    activeElement: null,
    addEventListener() {},
    getElementById(id) { return els[id] ||= element(); },
    querySelectorAll(selector) {
      if (selector === '#recuperar-inicio-steps .justif-step') return steps;
      if (selector === '#modal-recuperar-inicio .recuperar-inicio-enviar') return buttons;
      if (selector === '#modal-recuperar-inicio button, #modal-recuperar-inicio input') return focusables;
      return [];
    },
  };
  function element() {
    const classes = new Set();
    return {
      value: '', textContent: '', innerHTML: '', hidden: false, disabled: false, style: {}, dataset: {},
      classList: { add: (...names) => names.forEach(n => classes.add(n)), remove: (...names) => names.forEach(n => classes.delete(n)), contains: name => classes.has(name) },
      focus() { document.activeElement = this; },
      closest() { return this.section && this.section.hidden ? this.section : null; },
      querySelector() { return null; },
    };
  }
  const steps = ['email', 'codigo', 'credenciales'].map(name => Object.assign(element(), { dataset: { step: name } }));
  const buttons = [element(), element()];
  buttons[0].section = steps[0]; buttons[1].section = steps[1];
  const back = document.getElementById('recuperar-inicio-atras');
  const close = element(), email = document.getElementById('recuperar-inicio-email'), code = document.getElementById('recuperar-inicio-codigo'), done = element();
  email.section = steps[0]; code.section = steps[1]; done.section = steps[2];
  const focusables = [back, close, email, buttons[0], code, buttons[1], done];
  document.getElementById('recuperar-inicio-steps').querySelector = () => element();
  document.getElementById('modal-recuperar-inicio').classList.add('hidden');
  ['login-email', 'login-usuario', 'login-pin'].forEach(id => document.getElementById(id));
  const run = {
    withSuccessHandler(fn) { this.success = fn; return this; },
    withFailureHandler(fn) { this.failure = fn; return this; },
    solicitarCodigoRecuperacionInicio(...args) { invoke('solicitarCodigoRecuperacionInicio', args); },
    verificarCodigoRecuperacionInicio(...args) { invoke('verificarCodigoRecuperacionInicio', args); },
    recuperacionAutenticada(...args) { invoke('recuperacionAutenticada', args); },
  };
  function invoke(fn, args) {
    calls.push({ fn, args });
    const response = responses.shift(), success = run.success, failure = run.failure;
    if (typeof response === 'function') response(success, failure);
    else if (response instanceof Error) failure(response);
    else success(response);
  }
  const context = vm.createContext({ document, window: { addEventListener() {} }, google: { script: { run } },
    localStorage: { getItem: () => null, setItem() {} }, navigator: { userAgent: '' } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../ui/app.html'), 'utf8').replace(/^<script[^>]*>|<\/script>\s*$/g, ''), context);
  const app = vm.runInContext('App', context), wizard = app.recuperarPinInicio;
  app.state._loginTipo = tipo;
  app.operation.begin = (key, textos) => { const token = { key }; operations.push({ event: 'begin', key, textos }); return token; };
  app.operation.afterPaint = () => Promise.resolve();
  app.operation.succeed = token => operations.push({ event: 'success', token });
  app.operation.fail = (token, error) => operations.push({ event: 'error', token, error });
  app.operation.cancelar = token => operations.push({ event: 'cancel', token });
  app.operation.ocultarResultado = () => {};
  return { app, wizard, els, steps, buttons, focusables, calls, responses, operations, document, server: vm.runInContext('server', context) };
}


test('jugador solicita sin auth, muestra todos los hijos escapados y limpia al cerrar', async () => {
  const { wizard, els, calls, responses, operations, document } = client();
  wizard.abrir();
  els['recuperar-inicio-email'].value = ' familia@example.test ';
  responses.push({ success: true, expiraEnMin: 10 });
  assert.equal(await wizard.solicitar(), true);
  assert.equal(wizard._paso, 'codigo');
  assert.deepEqual(calls[0], { fn: 'solicitarCodigoRecuperacionInicio', args: ['jugador', 'familia@example.test'] });
  els['recuperar-inicio-codigo'].value = '012345';
  responses.push({ success: true, credenciales: [
    { nombre: '<img src=x>', usuario: 'ana', pin: '1234' },
    { nombre: 'Luis', usuario: 'luis', pin: '<456>' },
  ] });
  assert.equal(await wizard.verificar(), true);
  assert.deepEqual(calls[1], { fn: 'verificarCodigoRecuperacionInicio', args: ['jugador', 'familia@example.test', '012345'] });
  assert.match(els['recuperar-inicio-credenciales'].innerHTML, /&lt;img src=x&gt;/);
  assert.match(els['recuperar-inicio-credenciales'].innerHTML, /luis/);
  assert.match(els['recuperar-inicio-credenciales'].innerHTML, /&lt;456&gt;/);
  assert.doesNotMatch(els['recuperar-inicio-credenciales'].innerHTML, /<img|CodigoPadres/);
  els['login-usuario'].value = 'anterior';
  wizard.cerrar();
  assert.equal(els['login-usuario'].value, 'anterior', 'no elige entre varios hijos');
  assert.equal(els['recuperar-inicio-credenciales'].innerHTML, '');
  assert.equal(els['recuperar-inicio-email'].value, '');
  assert.equal(els['recuperar-inicio-codigo'].value, '');
  assert.equal(document.activeElement, els['login-recovery']);
  assert.equal(operations.filter(o => o.event === 'success').length, 2);
});

test('un único hijo rellena el usuario al cerrar; el PIN nunca se rellena', async () => {
  const { wizard, els, responses } = client();
  wizard.abrir();
  els['recuperar-inicio-email'].value = 'familia@example.test';
  responses.push({ success: true }); await wizard.solicitar();
  els['recuperar-inicio-codigo'].value = '123456';
  responses.push({ success: true, credenciales: [{ nombre: 'Ana', usuario: 'ana', pin: '1234' }] });
  await wizard.verificar();
  wizard.cerrar();
  assert.equal(els['login-usuario'].value, 'ana');
  assert.equal(els['login-pin'].value, '');
  wizard.abrir();
  assert.equal(els['recuperar-inicio-credenciales'].innerHTML, '');
});

test('entrenador recupera correo y PIN sin credenciales familiares', async () => {
  const { wizard, els, calls, responses } = client('entrenador');
  els['login-email'].value = 'coach@example.test';
  wizard.abrir();
  assert.equal(els['recuperar-inicio-email'].value, 'coach@example.test');
  responses.push({ success: true }); await wizard.solicitar();
  els['recuperar-inicio-codigo'].value = '123456';
  responses.push({ success: true, credenciales: [{ email: 'coach@example.test', pin: '4321' }] });
  await wizard.verificar();
  assert.deepEqual(calls[1].args, ['entrenador', 'coach@example.test', '123456']);
  assert.match(els['recuperar-inicio-credenciales'].innerHTML, /coach@example.test/);
  assert.match(els['recuperar-inicio-credenciales'].innerHTML, /4321/);
  assert.doesNotMatch(els['recuperar-inicio-credenciales'].innerHTML, /Usuario|CodigoPadres/);
  wizard.cerrar();
  assert.equal(els['login-email'].value, 'coach@example.test');
});
test('el transporte mantiene la autenticación para las demás llamadas', async () => {
  const { app, calls, responses, server } = client();
  app.navigate = () => {};
  await assert.rejects(server('recuperacionAutenticada'), /Sesión no iniciada/);
  assert.equal(calls.length, 0);
  app.state.auth = { tipo: 'jugador', usuario: 'ana', pin: '1234' };
  responses.push({ success: true });
  await server('recuperacionAutenticada', 'dato');
  assert.equal(calls[0].args[0], app.state.auth);
  assert.equal(calls[0].args[1], 'dato');
});


test('valida campos, presenta errores y permite corregir y volver atrás', async () => {
  const { wizard, els, responses, calls, operations } = client();
  wizard.abrir();
  els['recuperar-inicio-email'].value = 'incorrecto';
  assert.equal(await wizard.solicitar(), false);
  assert.match(els['recuperar-inicio-error'].textContent, /correo electrónico válido/);
  assert.equal(calls.length, 0);
  els['recuperar-inicio-email'].value = 'familia@example.test';
  responses.push({ success: false, error: 'Espera antes de solicitar otro código.' });
  assert.equal(await wizard.solicitar(), false);
  assert.match(els['recuperar-inicio-error'].textContent, /Espera/);
  assert.equal(wizard._paso, 'email');
  responses.push({ success: true }); await wizard.solicitar();
  els['recuperar-inicio-codigo'].value = '12';
  assert.equal(await wizard.verificar(), false);
  assert.match(els['recuperar-inicio-error'].textContent, /6 dígitos/);
  els['recuperar-inicio-codigo'].value = '123456';
  responses.push({ success: false, error: 'Código incorrecto o caducado.' });
  assert.equal(await wizard.verificar(), false);
  assert.match(els['recuperar-inicio-error'].textContent, /incorrecto o caducado/);
  responses.push(new Error('Network failed'));
  assert.equal(await wizard.verificar(), false);
  assert.equal(els['recuperar-inicio-error'].textContent, 'No se pudo conectar. Inténtalo de nuevo.');
  assert.ok(operations.some(o => o.event === 'error'));
  wizard.atras();
  assert.equal(wizard._paso, 'email');
  assert.equal(els['recuperar-inicio-codigo'].value, '');
});

test('cerrar durante una petición impide mostrar su respuesta tardía', async () => {
  const { wizard, els, responses, operations } = client();
  wizard.abrir();
  els['recuperar-inicio-email'].value = 'familia@example.test';
  responses.push({ success: true }); await wizard.solicitar();
  els['recuperar-inicio-codigo'].value = '123456';
  let resolve;
  responses.push(success => { resolve = success; });
  const pending = wizard.verificar();
  await Promise.resolve();
  wizard.cerrar();
  wizard.abrir();
  resolve({ success: true, credenciales: [{ nombre: 'Ana', usuario: 'ana', pin: '1234' }] });
  assert.equal(await pending, false);
  assert.equal(wizard._paso, 'email');
  assert.equal(els['recuperar-inicio-credenciales'].innerHTML, '');
  assert.ok(operations.some(o => o.event === 'cancel'));
});

test('Escape cierra y Tab permanece en el diálogo', () => {
  const { wizard, document, focusables, els } = client();
  wizard.abrir();
  document.activeElement = focusables[1];
  let prevented = false;
  wizard.teclado({ key: 'Tab', shiftKey: true, preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(document.activeElement, focusables[3]);
  wizard.teclado({ key: 'Escape', preventDefault() {} });
  assert.equal(els['modal-recuperar-inicio'].classList.contains('hidden'), true);
});
