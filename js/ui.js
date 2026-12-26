// Piezas de interfaz compartidas: contexto de la app, diálogos, avisos y listas.
import { h, COLORES } from './util.js';
import { crearAlmacen } from './almacen.js';
import { crearSync } from './sync.js';

export const almacen = crearAlmacen(localStorage);

const oyentes = new Set();
export const alSincronizar = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn); };
export const sync = crearSync({ almacen, fetch: (...a) => fetch(...a), alCambiar: (e) => oyentes.forEach((f) => f(e)) });

export const nav = { ir: () => {} }; // lo completa app.js

export const COLOR_ASIENTO = ['#97392e', '#25598f', '#26694c', '#6b4591', '#7a5510', '#46566b'];

export function avisar(texto) {
  const a = h('div', { class: 'aviso' }, texto);
  document.getElementById('avisos').replaceChildren(a);
  setTimeout(() => a.remove(), 4000);
}

// Diálogo modal. `giro` lo orienta hacia el jugador (0, 90, 180, -90).
export function dialogo({ titulo, giro = 0, clase = '', alCerrar }, armar) {
  const d = h('dialog', { class: 'dialogo ' + clase, 'aria-label': titulo });
  const cerrar = () => d.close();
  const hoja = h('div', { class: 'hoja' },
    h('header', {}, h('h2', {}, titulo), h('button', { class: 'cerrar', 'aria-label': 'Cerrar', onclick: cerrar }, '×')),
    armar(cerrar));
  d.append(h('div', { class: 'girador', 'data-giro': giro, onclick: (e) => { if (e.target === e.currentTarget) cerrar(); } }, hoja));
  d.addEventListener('close', () => { d.remove(); alCerrar?.(); });
  document.body.append(d);
  d.showModal();
  return d;
}

export function confirmar({ titulo, texto, si, giro, peligro }, alConfirmar) {
  dialogo({ titulo, giro }, (cerrar) => [
    h('p', {}, texto),
    h('div', { class: 'acciones' },
      h('button', { onclick: cerrar }, 'Cancelar'),
      h('button', { class: peligro ? 'peligro' : 'principal', onclick: () => { cerrar(); alConfirmar(); } }, si)),
  ]);
}

export function campo(etiqueta, control, ayuda) {
  return h('label', { class: 'campo' }, h('span', {}, etiqueta), control, ayuda && h('small', {}, ayuda));
}

export function segmentos(etiqueta, opciones, valor, alElegir) {
  return h('div', { class: 'segmentos', role: 'group', 'aria-label': etiqueta }, opciones.map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(v === valor), onclick: () => alElegir(v) }, t)));
}

// Nombres por id, para mostrar. Lo que falte (borrado a mano en la planilla) no rompe nada.
export function nombres(datos = almacen.datos()) {
  const j = new Map(datos.jugadores.map((x) => [x.id, x.nombre]));
  const m = new Map(datos.mazos.map((x) => [x.id, x.nombre]));
  return {
    jugador: (id) => j.get(id) || 'Jugador borrado',
    mazo: (id) => (id ? m.get(id) || 'Mazo borrado' : 'Sin mazo'),
  };
}

export function puntosColor(colores) {
  return colores && h('span', { class: 'colores', role: 'img', 'aria-label': [...colores].map((c) => COLORES[c]).join(', ') },
    [...colores].map((c) => h('i', { class: 'c-' + c })));
}

// Lista desplegable de jugadores / mazos. `ocupados`: ids ya elegidos en otros asientos.
export function selectorJugador(valor, ocupados, alCambiar, vacio = 'Elegí jugador…', etiqueta = 'Jugador') {
  const js = almacen.datos().jugadores.filter((j) => !j.archivado || j.id === valor).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return h('select', { value: valor, 'aria-label': etiqueta, onchange: (e) => alCambiar(e.target.value) },
    h('option', { value: '' }, vacio),
    js.map((j) => h('option', { value: j.id, disabled: ocupados.includes(j.id) }, j.nombre)));
}

export function selectorMazo(valor, jugadorId, ocupados, alCambiar) {
  const datos = almacen.datos();
  const n = nombres(datos);
  const ms = datos.mazos.filter((m) => !m.archivado || m.id === valor).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const op = (m, conDueno) => h('option', { value: m.id, disabled: ocupados.includes(m.id) },
    m.nombre + (conDueno && m.duenoId ? ` (de ${n.jugador(m.duenoId)})` : ''));
  const propios = ms.filter((m) => jugadorId && m.duenoId === jugadorId);
  const otros = ms.filter((m) => !propios.includes(m));
  return h('select', { value: valor, 'aria-label': 'Mazo', onchange: (e) => alCambiar(e.target.value) },
    h('option', { value: '' }, 'Sin mazo'),
    propios.length > 0 && h('optgroup', { label: 'Sus mazos' }, propios.map((m) => op(m, false))),
    otros.length > 0 && h('optgroup', { label: propios.length ? 'Mazos de otros' : 'Mazos' }, otros.map((m) => op(m, true))));
}

export function editarJugador(jugador, listo) {
  dialogo({ titulo: jugador ? 'Editar jugador' : 'Nuevo jugador' }, (cerrar) => {
    const nombre = h('input', { value: jugador?.nombre || '', maxlength: 40, required: true, autocomplete: 'off' });
    return h('form', { onsubmit: (e) => {
      e.preventDefault();
      const n = nombre.value.trim();
      if (!n) return avisar('Poné un nombre.');
      if (almacen.datos().jugadores.some((j) => j.id !== jugador?.id && j.nombre.toLowerCase() === n.toLowerCase())) return avisar('Ya hay un jugador con ese nombre.');
      const j = almacen.guardarJugador({ ...jugador, nombre: n });
      cerrar();
      sync.sincronizar();
      listo(j);
    } },
    campo('Nombre', nombre),
    h('div', { class: 'acciones' },
      jugador && h('button', { type: 'button', onclick: () => { listo(almacen.guardarJugador({ ...jugador, archivado: !jugador.archivado })); cerrar(); sync.sincronizar(); } }, jugador.archivado ? 'Desarchivar' : 'Archivar'),
      h('button', { class: 'principal' }, 'Guardar')));
  });
}

export function editarMazo(mazo, listo) {
  dialogo({ titulo: mazo?.id ? 'Editar mazo' : 'Nuevo mazo' }, (cerrar) => {
    const inp = (k) => h('input', { value: mazo?.[k] || '', maxlength: 80, autocomplete: 'off' });
    const nombre = inp('nombre');
    const comandante = inp('comandante');
    const comandante2 = inp('comandante2');
    const dueno = selectorJugador(mazo?.duenoId || '', [], () => {}, 'Sin dueño', 'Dueño');
    const colores = Object.entries(COLORES).map(([c, t]) => [c, h('input', { type: 'checkbox', checked: !!mazo?.colores?.includes(c) }), t]);
    return h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!nombre.value.trim()) return avisar('Poné un nombre para el mazo.');
      const m = almacen.guardarMazo({
        ...mazo, nombre: nombre.value.trim(), comandante: comandante.value.trim(), comandante2: comandante2.value.trim(),
        duenoId: dueno.value, colores: colores.filter((c) => c[1].checked).map((c) => c[0]).join(''),
      });
      cerrar();
      sync.sincronizar();
      listo(m);
    } },
    campo('Nombre del mazo', nombre),
    campo('Comandante', comandante),
    campo('Segundo comandante (opcional)', comandante2, 'Si usa partner, trasfondo o similar. El daño se cuenta por separado.'),
    campo('Dueño', dueno),
    h('fieldset', {}, h('legend', {}, 'Colores (opcional)'), h('div', { class: 'casillas' }, colores.map(([c, i, t]) => h('label', {}, i, h('span', { class: 'colores', 'aria-hidden': 'true' }, h('i', { class: 'c-' + c })), t)))),
    h('div', { class: 'acciones' },
      mazo?.id && h('button', { type: 'button', onclick: () => { listo(almacen.guardarMazo({ ...mazo, archivado: !mazo.archivado })); cerrar(); sync.sincronizar(); } }, mazo.archivado ? 'Desarchivar' : 'Archivar'),
      h('button', { class: 'principal' }, 'Guardar')));
  });
}

// Botón que distingue toque (1) de mantener apretado (10, y repite).
// El toque recién cuenta al soltar sin haberse deslizado, y se ignora un apoyo muy ancho (la palma).
export function presion(boton, accion) {
  let reloj = null;
  let origen = null;
  let largo = false;
  const soltar = () => { clearInterval(reloj); reloj = null; origen = null; boton.classList.remove('apretado'); };
  boton.addEventListener('pointerdown', (e) => {
    if (origen || e.button > 0 || e.width > 90 || e.height > 90) return;
    origen = { id: e.pointerId, x: e.clientX, y: e.clientY };
    largo = false;
    boton.classList.add('apretado');
    try { boton.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    reloj = setInterval(() => { largo = true; accion(10); }, 600);
  });
  boton.addEventListener('pointermove', (e) => {
    if (origen?.id === e.pointerId && Math.hypot(e.clientX - origen.x, e.clientY - origen.y) > 28) soltar();
  });
  boton.addEventListener('pointerup', (e) => {
    if (origen?.id !== e.pointerId) return;
    soltar();
    if (!largo) accion(1);
  });
  boton.addEventListener('pointercancel', soltar);
  boton.addEventListener('lostpointercapture', soltar);
  boton.addEventListener('contextmenu', (e) => e.preventDefault());
  boton.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); accion(1); } });
  return boton;
}
