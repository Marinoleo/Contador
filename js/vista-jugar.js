// Preparar la mesa y cerrar la partida.
import { h, FORMAS } from './util.js';
import { almacen, sync, nav, nombres, campo, segmentos, selectorJugador, selectorMazo, editarJugador, editarMazo, avisar, COLOR_ASIENTO } from './ui.js';
import { crearPartida, calcularEstado, construirRegistro, construirDetalle, transcurrido, turnosConfiables, vivos } from './juego.js';
import { DISPOSICION } from './vista-partida.js';

const conDosComandantes = (mazoId) => !!almacen.datos().mazos.find((m) => m.id === mazoId)?.comandante2;

// Fila de un asiento: jugador y mazo, con alta rápida. `cambio()` vuelve a dibujar.
function filaAsiento(asientos, i, cambio) {
  const a = asientos[i];
  const otros = (k) => asientos.filter((_, x) => x !== i).map((x) => x[k]).filter(Boolean);
  const ponerMazo = (id) => { a.mazoId = id; if (id) a.partner = conDosComandantes(id); cambio(); };
  return h('div', { class: 'asiento', 'data-fila': i, estilo: { '--asiento': COLOR_ASIENTO[i] } },
    h('b', { class: 'numero' }, i + 1),
    h('div', { class: 'elecciones' },
      h('div', { class: 'con-alta' }, selectorJugador(a.jugadorId, otros('jugadorId'), (v) => { a.jugadorId = v; cambio(); }),
        h('button', { 'aria-label': 'Nuevo jugador', onclick: () => editarJugador(null, (j) => { a.jugadorId = j.id; cambio(); }) }, '+')),
      h('div', { class: 'con-alta' }, selectorMazo(a.mazoId, a.jugadorId, otros('mazoId'), ponerMazo),
        h('button', { 'aria-label': 'Nuevo mazo', onclick: () => editarMazo({ duenoId: a.jugadorId }, (m) => ponerMazo(m.id)) }, '+')),
      !a.mazoId && h('label', { class: 'casilla' }, h('input', { type: 'checkbox', checked: a.partner, onchange: (e) => { a.partner = e.target.checked; } }), 'Dos comandantes')));
}

export function vistaJugar(raiz) {
  const datos = almacen.datos();
  const previa = almacen.mesa();
  const activo = (id, k) => (datos[k].some((x) => x.id === id && !x.archivado) ? id : '');
  // Los primeros de cada lista (el mismo orden que se ve en Jugadores), salteando los ya elegidos.
  const enLista = (k) => datos[k].filter((x) => !x.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((x) => x.id);
  const listas = { jugadorId: enLista('jugadores'), mazoId: enLista('mazos') };
  function agregarAsiento(lista) {
    const libre = (k) => listas[k].find((id) => !lista.some((a) => a[k] === id)) || '';
    const mazoId = libre('mazoId');
    lista.push({ jugadorId: libre('jugadorId'), mazoId, partner: !!mazoId && conDosComandantes(mazoId) });
  }
  const asientosPara = (n, base = []) => {
    const lista = base.slice(0, n);
    while (lista.length < n) agregarAsiento(lista);
    return lista;
  };
  let vida = previa?.vida || 40;
  let asientos = asientosPara(4);

  function dibujar() {
    const n = nombres();
    const disp = DISPOSICION[asientos.length];
    raiz.replaceChildren(h('main', { class: 'pagina' },
      h('h1', {}, 'Nueva partida'),
      h('h2', {}, 'Jugadores'),
      segmentos('Cantidad de jugadores', [2, 3, 4, 5, 6].map((x) => [x, String(x)]), asientos.length, (x) => {
        asientos = asientosPara(x, asientos);
        dibujar();
      }),
      previa?.asientos.some((a) => a.jugadorId) && h('button', { onclick: () => {
        asientos = previa.asientos.map((a) => ({ jugadorId: activo(a.jugadorId, 'jugadores'), mazoId: activo(a.mazoId, 'mazos'), partner: a.partner }));
        dibujar();
      } }, 'Usar la mesa de la última partida'),
      h('div', { class: 'croquis' },
        h('div', { class: 'telefono', 'aria-hidden': 'true', estilo: { 'grid-template-rows': disp.filas.replace('52px', '6px') } }, asientos.map((_, i) =>
          h('i', { estilo: { 'grid-row': disp.asientos[i][0], 'grid-column': disp.asientos[i][1], background: COLOR_ASIENTO[i] } }, i + 1))),
        h('p', {}, 'Teléfono en el centro de la mesa. Los asientos van en sentido horario, igual que los turnos.')),
      asientos.map((_, i) => filaAsiento(asientos, i, dibujar)),
      campo('Vida inicial', h('input', { type: 'number', inputmode: 'numeric', min: 1, max: 999, value: vida, onchange: (e) => { vida = Math.min(999, Math.max(1, Math.round(Number(e.target.value)) || 40)); e.target.value = vida; } })),
      h('button', { class: 'principal grande', onclick: () => {
        almacen.guardarMesa({ vida, asientos });
        almacen.guardarPartidaActual(crearPartida(asientos, vida));
        navigator.storage?.persist?.().catch(() => {});
        nav.ir('partida');
      } }, 'Empezar'),
      asientos.some((a) => !a.jugadorId) && h('p', { class: 'nota' }, 'Podés empezar sin elegir a todos. Para guardar la partida al final sí hace falta indicar quién jugó en cada lugar.')));
  }
  dibujar();
}

export function vistaTerminar(raiz) {
  const partida = almacen.partida();
  const e = calcularEstado(partida);
  const quedan = vivos(e);
  const fin = Date.now(); // el último turno termina al abrir esta pantalla
  const confiable = turnosConfiables(partida);
  const f = {
    ganador: quedan.length === 1 ? quedan[0] : undefined, // undefined: sin elegir; null: empate
    forma: '', nota: '', turnos: e.turno, minutos: Math.max(1, Math.round(transcurrido(partida, partida.inicio, fin) / 60000)), detalle: confiable,
    empieza: e.sorteado ? e.empieza : undefined, resto: null,
  };
  // Con una sola causa para todas las eliminaciones, proponerla.
  const motivos = new Set(e.jugadores.filter((j) => j.eliminado).map((j) => j.eliminado.motivo));
  if (motivos.size === 1) f.forma = { vida: 'combate' }[[...motivos][0]] || [...motivos][0];

  function dibujar() {
    const n = nombres();
    const nombre = (i) => (partida.asientos[i].jugadorId ? n.jugador(partida.asientos[i].jugadorId) : `Jugador ${i + 1}`);
    const opciones = partida.asientos.map((_, i) => h('option', { value: String(i) }, nombre(i)));
    const resto = f.ganador != null && quedan.some((i) => i !== f.ganador);
    const restoDefecto = !['concesion', 'otro'].includes(f.forma);
    const num = (k, max) => h('input', { type: 'number', inputmode: 'numeric', min: 1, max, value: f[k], onchange: (ev) => { f[k] = Math.min(max, Math.max(1, Math.round(Number(ev.target.value)) || 1)); ev.target.value = f[k]; } });

    raiz.replaceChildren(h('main', { class: 'pagina' },
      h('h1', {}, 'Terminar partida'),
      campo('¿Quién ganó?', h('select', { id: 'ganador', value: f.ganador === undefined ? '' : f.ganador === null ? 'empate' : String(f.ganador), onchange: (ev) => {
        const v = ev.target.value;
        f.ganador = v === '' ? undefined : v === 'empate' ? null : Number(v);
        dibujar();
      } }, h('option', { value: '' }, 'Elegí…'), opciones, h('option', { value: 'empate' }, 'Empate'))),
      f.ganador !== null && campo('Forma de victoria', h('select', { id: 'forma', value: f.forma, onchange: (ev) => { f.forma = ev.target.value; dibujar(); } },
        h('option', { value: '' }, 'Elegí…'), Object.entries(FORMAS).map(([k, t]) => h('option', { value: k }, t)))),
      resto && h('label', { class: 'casilla' }, h('input', { type: 'checkbox', checked: f.resto ?? restoDefecto, onchange: (ev) => { f.resto = ev.target.checked; } }),
        `Contar que ${nombre(f.ganador)} eliminó a los que quedaban`),
      h('div', { class: 'par' }, campo('Turnos', num('turnos', 500)), campo('Duración (minutos)', num('minutos', 6000))),
      campo('¿Quién empezó?', h('select', { id: 'empezo', value: f.empieza === undefined ? '' : String(f.empieza), onchange: (ev) => { f.empieza = ev.target.value === '' ? undefined : Number(ev.target.value); } },
        h('option', { value: '' }, 'Elegí…'), partida.asientos.map((_, i) => h('option', { value: String(i) }, nombre(i))))),
      h('label', { class: 'casilla' }, h('input', { type: 'checkbox', id: 'detalle', checked: f.detalle, onchange: (ev) => { f.detalle = ev.target.checked; } }), 'Guardar tiempos y daño por turno'),
      !confiable && h('p', { class: 'nota' }, 'Viene sin marcar porque casi no se pasaron turnos en la app: no se puede saber de quién fue cada turno ni el daño. La partida cuenta igual para lo demás.'),
      campo('Nota (opcional)', h('textarea', { rows: 2, maxlength: 500, value: f.nota, oninput: (ev) => { f.nota = ev.target.value; } })),
      h('h2', {}, 'Quién jugó en cada lugar'),
      partida.asientos.map((_, i) => filaAsiento(partida.asientos, i, () => { almacen.guardarPartidaActual(partida); dibujar(); })),
      h('div', { class: 'acciones' },
        h('button', { onclick: () => nav.ir('partida') }, 'Volver a la mesa'),
        h('button', { class: 'principal', onclick: guardar }, 'Guardar partida'))));
  }

  function guardar() {
    if (f.ganador === undefined) return avisar('Falta elegir quién ganó (o «Empate»).');
    if (f.ganador !== null && !f.forma) return avisar('Falta la forma de victoria.');
    if (f.empieza === undefined) return avisar('Falta indicar quién empezó.');
    if (partida.asientos.some((a) => !a.jugadorId)) return avisar('Falta elegir el jugador de algún lugar.');
    try {
      almacen.guardarPartida(construirRegistro(partida, {
        ganador: f.ganador, forma: f.forma, nota: f.nota, turnos: f.turnos, duracionSeg: f.minutos * 60, empieza: f.empieza,
        restoPorGanador: f.resto ?? !['concesion', 'otro'].includes(f.forma),
      }), f.detalle ? construirDetalle(partida, fin) : null);
    } catch {
      return avisar('No se pudo guardar: el teléfono no tiene espacio. La partida sigue abierta.');
    }
    almacen.guardarMesa({ vida: partida.vidaInicial, asientos: partida.asientos });
    almacen.guardarPartidaActual(null);
    avisar('Partida guardada.');
    nav.ir('estadisticas');
    sync.sincronizar();
  }
  dibujar();
}
