// Piezas de interfaz compartidas: contexto de la app, diálogos, avisos y listas.
import { h, COLORES } from './util.js';
import { crearAlmacen } from './almacen.js';
import { crearSync } from './sync.js';
import { crearBuscador, claveNombre, unirColores, leerLista } from './comandantes.js';

export const almacen = crearAlmacen(localStorage);

const oyentes = new Set();
export const alSincronizar = (fn) => { oyentes.add(fn); return () => oyentes.delete(fn); };
export const sync = crearSync({ almacen, fetch: (...a) => fetch(...a), alCambiar: (e) => oyentes.forEach((f) => f(e)) });

const buscarCarta = crearBuscador({ fetch: (url, op) => fetch(url, { ...op, signal: AbortSignal.timeout(10000) }) });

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

function casillasColores(valor) {
  const cs = Object.entries(COLORES).map(([c, t]) => [c, h('input', { type: 'checkbox', checked: valor.includes(c) }), t]);
  return {
    el: h('fieldset', {}, h('legend', {}, 'Colores'), h('div', { class: 'casillas' },
      cs.map(([c, i, t]) => h('label', {}, i, h('span', { class: 'colores', 'aria-hidden': 'true' }, h('i', { class: 'c-' + c })), t)))),
    leer: () => cs.filter((c) => c[1].checked).map((c) => c[0]).join(''),
    poner: (v) => cs.forEach(([c, i]) => { i.checked = v.includes(c); }),
  };
}

const MOTIVO_BUSQUEDA = {
  red: 'No pude consultar Scryfall. Marcá los colores a mano o probá más tarde.',
  limite: 'Scryfall pidió esperar. Probá de nuevo en un minuto.',
};

export function editarComandante(comandante, listo) {
  dialogo({ titulo: comandante ? 'Editar comandante' : 'Nuevo comandante' }, (cerrar) => {
    const nombre = h('input', { value: comandante?.nombre || '', maxlength: 100, autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false' });
    const colores = casillasColores(comandante?.colores || '');
    const estado = h('p', { class: 'nota', role: 'status' }, 'Con internet, los colores se completan solos (Scryfall). El nombre va en inglés.');
    const btn = h('button', { class: 'principal' }, 'Guardar');
    let buscado = '';

    // Devuelve false si hay que dejar que la persona mire antes de guardar.
    async function buscar() {
      const escrito = nombre.value.trim();
      buscado = claveNombre(escrito);
      btn.disabled = true;
      estado.textContent = 'Buscando en Scryfall…';
      try {
        const r = await buscarCarta(escrito);
        if (!r) { estado.textContent = 'No la encontré en Scryfall. Revisá el nombre, o marcá los colores a mano y guardá.'; return false; }
        colores.poner(r.colores);
        const otro = claveNombre(r.nombre) !== claveNombre(escrito);
        nombre.value = r.nombre;
        buscado = claveNombre(r.nombre);
        estado.textContent = otro ? `Encontré «${r.nombre}». Si es ese, guardá.` : 'Colores completados.';
        return !otro;
      } catch (e) {
        estado.textContent = MOTIVO_BUSQUEDA[e.message] || MOTIVO_BUSQUEDA.red;
        return false;
      } finally { btn.disabled = false; }
    }

    return h('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (!nombre.value.trim()) return avisar('Poné el nombre del comandante.');
      if (!colores.leer() && buscado !== claveNombre(nombre.value) && !(await buscar())) return;
      if (!btn.isConnected) return; // cerraron mientras buscaba
      try {
        const c = almacen.guardarComandante({ ...comandante, nombre: nombre.value.trim(), colores: colores.leer() });
        cerrar();
        sync.sincronizar();
        listo(c);
      } catch (err) { avisar(err.message); }
    } },
    campo('Nombre', nombre), colores.el, estado,
    h('div', { class: 'acciones' },
      h('button', { type: 'button', onclick: () => (nombre.value.trim() ? buscar() : avisar('Poné el nombre del comandante.')) }, 'Buscar colores'),
      comandante && h('button', { type: 'button', onclick: () => { const c = almacen.guardarComandante({ ...comandante, archivado: !comandante.archivado }); cerrar(); sync.sincronizar(); listo(c); } }, comandante.archivado ? 'Desarchivar' : 'Archivar'),
      btn));
  });
}

let completando = false;

// Busca los colores que falten, de a uno para respetar el límite de Scryfall.
// `renombrar`: ids recién cargados, que toman el nombre oficial de la carta.
export async function completarColores(alAvanzar, renombrar = []) {
  if (completando) return avisar('Ya se están buscando colores.');
  completando = true;
  const faltan = almacen.datos().comandantes.filter((c) => !c.colores && !c.archivado);
  const sin = [];
  let hechos = 0;
  try {
    for (const c of faltan) {
      alAvanzar(`Buscando colores: ${hechos + 1} de ${faltan.length}…`);
      const r = await buscarCarta(c.nombre);
      const actual = almacen.datos().comandantes.find((x) => x.id === c.id);
      if (!r) sin.push(c.nombre);
      else if (actual && !actual.colores) {
        const nuevo = { ...actual, colores: r.colores };
        try { almacen.guardarComandante(renombrar.includes(c.id) ? { ...nuevo, nombre: r.nombre } : nuevo); } catch { almacen.guardarComandante(nuevo); }
      }
      hechos++;
    }
    alAvanzar(sin.length ? `No encontré en Scryfall: ${sin.join(', ')}. Tocá cada uno para corregir el nombre o marcar los colores.` : faltan.length ? 'Colores completados.' : '');
  } catch (e) {
    alAvanzar(`${MOTIVO_BUSQUEDA[e.message] || MOTIVO_BUSQUEDA.red} Faltan ${faltan.length - hechos}.`);
  } finally { completando = false; }
  sync.sincronizar();
}

export function pegarComandantes(alAvanzar) {
  dialogo({ titulo: 'Pegar lista de comandantes' }, (cerrar) => {
    const lista = h('textarea', { rows: 8, placeholder: 'Uno por línea', spellcheck: 'false' });
    return h('form', { onsubmit: (e) => {
      e.preventDefault();
      const nombres = leerLista(lista.value);
      if (!nombres.length) return avisar('Pegá al menos un nombre.');
      const antes = new Set(almacen.datos().comandantes.map((c) => c.id));
      const nuevos = nombres.map((nombre) => almacen.guardarComandante({ nombre }).id).filter((id) => !antes.has(id));
      cerrar();
      avisar(`${nuevos.length} agregados` + (nombres.length > nuevos.length ? `, ${nombres.length - nuevos.length} ya estaban.` : '.'));
      completarColores(alAvanzar, nuevos);
    } },
    campo('Comandantes', lista, 'Uno por línea, con el nombre en inglés. Los repetidos no se duplican.'),
    h('div', { class: 'acciones' }, h('button', { type: 'button', onclick: cerrar }, 'Cancelar'), h('button', { class: 'principal' }, 'Agregar')));
  });
}

export function editarMazo(mazo, listo) {
  dialogo({ titulo: mazo?.id ? 'Editar mazo' : 'Nuevo mazo' }, (cerrar) => {
    const nombre = h('input', { value: mazo?.nombre || '', maxlength: 80, autocomplete: 'off' });
    const dueno = selectorJugador(mazo?.duenoId || '', [], () => {}, 'Sin dueño', 'Dueño');
    const colores = casillasColores(mazo?.colores || '');
    const elegidos = { comandante: mazo?.comandante || '', comandante2: mazo?.comandante2 || '' };
    const catalogo = () => almacen.datos().comandantes;
    const buscarEn = (n) => catalogo().find((c) => claveNombre(c.nombre) === claveNombre(n));

    // Al elegir comandante se traen sus colores (la unión, si son dos). Después se pueden corregir.
    function elegir(k, valor) {
      elegidos[k] = valor;
      const usados = [elegidos.comandante, elegidos.comandante2].filter(Boolean);
      const union = unirColores(usados.map((n) => buscarEn(n)?.colores || ''));
      if (union) colores.poner(union);
      else if (usados.length) avisar('Ese comandante no tiene colores cargados: marcalos a mano.');
    }
    function selector(k, etiqueta) {
      const caja = h('div', { class: 'con-alta' });
      const dibujar = () => {
        const actual = elegidos[k];
        const cs = catalogo().filter((c) => !c.archivado || claveNombre(c.nombre) === claveNombre(actual)).sort((a, b) => a.nombre.localeCompare(b.nombre));
        const valor = buscarEn(actual)?.nombre || actual;
        caja.replaceChildren(
          h('select', { value: valor, 'aria-label': etiqueta, onchange: (e) => elegir(k, e.target.value) },
            h('option', { value: '' }, k === 'comandante' ? 'Elegí comandante…' : 'Ninguno'),
            actual && !buscarEn(actual) && h('option', { value: actual }, actual),
            cs.map((c) => h('option', { value: c.nombre }, c.nombre))),
          h('button', { type: 'button', 'aria-label': `Nuevo: ${etiqueta}`, onclick: () => editarComandante(null, (c) => { elegir(k, c.nombre); dibujar(); }) }, '+'));
      };
      dibujar();
      return caja;
    }

    return h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!nombre.value.trim()) return avisar('Poné un nombre para el mazo.');
      if (elegidos.comandante2 && claveNombre(elegidos.comandante) === claveNombre(elegidos.comandante2)) return avisar('Los dos comandantes son el mismo.');
      const m = almacen.guardarMazo({ ...mazo, nombre: nombre.value.trim(), ...elegidos, duenoId: dueno.value, colores: colores.leer() });
      cerrar();
      sync.sincronizar();
      listo(m);
    } },
    campo('Nombre del mazo', nombre),
    h('div', { class: 'campo' }, h('span', {}, 'Comandante'), selector('comandante', 'Comandante')),
    h('div', { class: 'campo' }, h('span', {}, 'Segundo comandante (opcional)'), selector('comandante2', 'Segundo comandante'), h('small', {}, 'Si usa partner, trasfondo o similar. El daño se cuenta por separado.')),
    campo('Dueño', dueno),
    colores.el,
    h('div', { class: 'acciones' },
      mazo?.id && h('button', { type: 'button', onclick: () => { listo(almacen.guardarMazo({ ...mazo, archivado: !mazo.archivado })); cerrar(); sync.sincronizar(); } }, mazo.archivado ? 'Desarchivar' : 'Archivar'),
      h('button', { class: 'principal' }, 'Guardar')));
  });
}

// Botón que distingue toque (1) de mantener apretado (10, y repite).
// El toque recién cuenta al soltar sin haberse deslizado, y se ignora un apoyo muy ancho (la palma).
// `quieto()`: mientras devuelva true no se aceptan toques nuevos (los paneles se están moviendo).
export function presion(boton, accion, quieto = () => false) {
  let reloj = null;
  let origen = null;
  let largo = false;
  const soltar = () => { clearInterval(reloj); reloj = null; origen = null; boton.classList.remove('apretado'); };
  boton.addEventListener('pointerdown', (e) => {
    if (quieto() || origen || e.button > 0 || e.width > 90 || e.height > 90) return;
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
