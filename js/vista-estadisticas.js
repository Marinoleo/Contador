import { h, duracionTexto, fechaTexto, plural, FORMAS } from './util.js';
import { almacen, nombres, segmentos, campo, confirmar, alSincronizar, nav } from './ui.js';
import * as E from './estadisticas.js';

const SECCIONES = [['resumen', 'Resumen'], ['jugadores', 'Jugadores'], ['mazos', 'Mazos'], ['cruces', 'Cruces'], ['partidas', 'Partidas']];
const pct = (x) => `${Math.round(x * 100)}%`;

// Se conservan al cambiar de pestaña.
const filtros = { desde: '', hasta: '', jugadorId: '', cantidad: '' };
let seccion = 'resumen';
let mazoElegido = '';
let cuantas = 30;

function barra(valor, esperado) {
  return h('div', { class: 'medidor', 'aria-hidden': 'true' },
    h('i', { estilo: { width: `${valor * 100}%` } }),
    esperado != null && h('b', { estilo: { left: `${esperado * 100}%` } }));
}

function filaWinrate(g, titulo, extra) {
  const dif = Math.round(g.winrate * 100) - Math.round(g.esperado * 100);
  return h('li', { class: g.muestraChica ? 'chica' : '' },
    h('div', { class: 'linea' }, h('span', { class: 'titulo' }, titulo), h('strong', {}, pct(g.winrate))),
    barra(g.winrate, g.esperado),
    h('div', { class: 'detalle' },
      h('span', {}, `Ganó ${g.victorias} de ${plural(g.partidas, 'partida', 'partidas')} · esperado ${pct(g.esperado)} (${dif > 0 ? '+' : dif < 0 ? '−' : ''}${Math.abs(dif)} pts)`
        + (g.empates ? ` · ${plural(g.empates, 'empate', 'empates')}` : '') + (extra ? ` · ${extra}` : '')),
      g.muestraChica && h('em', {}, 'Muestra chica')));
}

const filaCantidad = (titulo, proporcion, texto) => h('li', {},
  h('div', { class: 'linea' }, h('span', { class: 'titulo' }, titulo), h('strong', {}, texto)), barra(proporcion));

const bloque = (titulo, ayuda, ...x) => h('section', { class: 'bloque' }, h('h2', {}, titulo), ayuda && h('p', { class: 'nota' }, ayuda), x);
const lista = (items) => (items.length ? h('ul', { class: 'barras' }, items) : h('p', { class: 'nota' }, 'Sin datos con estos filtros.'));

const REFERENCIA = 'La marca vertical es lo esperado si todos ganaran por igual (1 ÷ jugadores de cada mesa).';

const vistas = {
  resumen(ps, n) {
    const r = E.resumen(ps);
    return [
      h('div', { class: 'cifras' }, [
        [r.partidas, r.partidas === 1 ? 'partida' : 'partidas'],
        [r.duracion ? duracionTexto(r.duracion) : '—', 'duración promedio'],
        [r.turnos ? r.turnos.toFixed(1).replace('.', ',') : '—', 'turnos promedio'],
        [r.empates, r.empates === 1 ? 'empate' : 'empates'],
      ].map(([v, t]) => h('div', {}, h('strong', {}, v), h('span', {}, t)))),
      bloque('Formas de victoria', null, lista(r.formas.map((f) => filaCantidad(FORMAS[f.forma] || 'Otro', f.proporcion, `${f.cantidad} (${pct(f.proporcion)})`)))),
      bloque('Winrate según orden de salida', 'Orden 1 es quien empezó. ' + REFERENCIA + (filtros.cantidad ? '' : ' Para comparar mejor, filtrá por cantidad de jugadores.'),
        lista(E.porOrden(ps).map((g) => filaWinrate(g, `${g.clave}.º en salir`)))),
      bloque('Duración según cantidad de jugadores', null, h('table', {},
        h('thead', {}, h('tr', {}, ['Jugadores', 'Partidas', 'Promedio'].map((t) => h('th', {}, t)))),
        h('tbody', {}, r.duracionPorCantidad.map((c) => h('tr', {}, h('td', {}, c.cantidad), h('td', {}, c.partidas), h('td', {}, c.duracion ? duracionTexto(c.duracion) : '—')))))),
    ];
  },

  jugadores(ps, n) {
    const rachas = E.rachas(ps);
    const racha = (id) => {
      const r = rachas.get(id);
      return `${r.actual > 0 ? plural(r.actual, 'victoria seguida', 'victorias seguidas') : `${plural(-r.actual, 'partida', 'partidas')} sin ganar`}; mejor racha: ${r.mejor}`;
    };
    return [
      bloque('Winrate por jugador', REFERENCIA, lista(E.porJugador(ps).map((g) => filaWinrate(g, n.jugador(g.clave), racha(g.clave))))),
      bloque('Jugador con cada mazo', null, lista(E.porJugadorMazo(ps).map((g) => filaWinrate(g, `${n.jugador(g.jugadorId)} con ${n.mazo(g.mazoId)}`)))),
    ];
  },

  mazos(ps, n) {
    return [
      bloque('Winrate por mazo', 'Sin importar quién lo jugó. ' + REFERENCIA, lista(E.porMazo(ps).map((g) => filaWinrate(g, n.mazo(g.clave))))),
      bloque('Uso de mazos', 'En qué proporción de las partidas apareció cada uno.', lista(E.usoMazos(ps).map((g) => filaCantidad(n.mazo(g.clave), g.uso, `${g.partidas} (${pct(g.uso)})`)))),
    ];
  },

  cruces(ps, n, redibujar) {
    const mazos = E.usoMazos(ps).map((g) => g.clave);
    const elegido = mazos.includes(mazoElegido) ? mazoElegido : mazos[0] || '';
    const el = E.eliminaciones(ps);
    const ids = el.ids.sort((a, b) => n.jugador(a).localeCompare(n.jugador(b)));
    const max = Math.max(1, ...el.pares.values());
    return [
      bloque('Mazo contra mazo', 'Partidas en las que los dos estuvieron en la mesa. En mesas de más de dos puede ganar un tercero.',
        elegido && campo('Mazo', h('select', { id: 'mazo-cruce', value: elegido, onchange: (e) => { mazoElegido = e.target.value; redibujar(); } }, mazos.map((m) => h('option', { value: m }, n.mazo(m))))),
        lista(elegido ? E.mazoContraMazo(ps, elegido).map((g) => filaWinrate(g, `contra ${n.mazo(g.clave)}`, `el rival ganó ${g.victoriasRival}`)) : [])),
      bloque('Quién elimina a quién', ids.length ? 'Cada fila elimina a la columna.' : null, ids.length ? h('div', { class: 'desliza', tabindex: 0 }, h('table', { class: 'matriz' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), ids.map((b) => h('th', { scope: 'col' }, n.jugador(b))), h('th', { scope: 'col' }, 'Total'))),
        h('tbody', {}, ids.map((a) => h('tr', {}, h('th', { scope: 'row' }, n.jugador(a)), ids.map((b) => {
          const c = el.pares.get(`${a}|${b}`) || 0;
          return a === b ? h('td', { class: 'nulo' }, '') : h('td', { estilo: { '--calor': `${Math.round((c / max) * 75)}%` } }, c);
        }), h('td', { class: 'total' }, ids.reduce((s, b) => s + (el.pares.get(`${a}|${b}`) || 0), 0))))))) : lista([])),
    ];
  },

  partidas(ps, n, redibujar) {
    const orden = [...ps].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    return [
      h('ul', { class: 'partidas' }, orden.slice(0, cuantas).map((p) => {
        const pendiente = almacen.estaPendiente('partidas', p.id);
        const ganador = p.participantes.find((x) => E.gano(p, x));
        return h('li', {}, h('details', {},
          h('summary', {}, h('strong', {}, p.resultado === 'empate' ? 'Empate' : ganador ? `Ganó ${n.jugador(ganador.jugadorId)}` : 'Ganador sin datos'),
            h('span', {}, `${fechaTexto(p.fecha)} · ${plural(p.participantes.length, 'jugador', 'jugadores')} · ${duracionTexto(p.duracionSeg)}` + (p.forma ? ` · ${FORMAS[p.forma]}` : '') + (pendiente ? ' · sin subir' : ''))),
          h('ol', {}, [...p.participantes].sort((a, b) => a.puesto - b.puesto || a.orden - b.orden).map((x) => h('li', {},
            h('b', {}, `${x.puesto}.º ${n.jugador(x.jugadorId)}`), ` · ${n.mazo(x.mazoId)}`,
            h('small', {}, `Salió ${x.orden}.º · vida final ${x.vidaFinal}` + (x.turnoEliminacion ? ` · eliminado en el turno ${x.turnoEliminacion}` : '') + (x.eliminadoPor ? ` por ${n.jugador(x.eliminadoPor)}` : ''))))),
          h('p', { class: 'nota' }, `${plural(p.turnos, 'turno', 'turnos')}.` + (p.nota ? ` ${p.nota}` : '')),
          pendiente
            ? h('button', { onclick: () => confirmar({ titulo: 'Borrar partida', texto: 'Se borra de este teléfono y deja de contar en las estadísticas.', si: 'Borrar', peligro: true }, () => { almacen.borrarPartidaPendiente(p.id); nav.ir('estadisticas'); }) }, 'Borrar')
            : h('p', { class: 'nota' }, 'Ya está en la planilla: para corregirla o borrarla, hacelo ahí.')));
      })),
      orden.length > cuantas && h('button', { onclick: () => { cuantas += 30; redibujar(); } }, 'Ver más'),
    ];
  },
};

export function vistaEstadisticas(raiz) {
  const cuerpo = h('div', {});
  function redibujar() {
    const datos = almacen.datos();
    const n = nombres(datos);
    const filtro = (k) => (e) => { filtros[k] = e.target.value; redibujar(); };
    const ps = E.filtrar(datos.partidas, filtros);
    const hayFiltro = Object.values(filtros).some(Boolean);
    raiz.replaceChildren(h('main', { class: 'pagina' },
      h('h1', {}, 'Estadísticas'),
      datos.partidas.length === 0 ? h('div', { class: 'vacio' }, h('p', {}, 'Todavía no hay partidas guardadas. Cuando terminen la primera, acá aparecen los winrates, los cruces y las rachas.'),
        h('button', { class: 'principal', onclick: () => nav.ir('jugar') }, 'Nueva partida')) : [
        h('div', { class: 'filtros' },
          campo('Desde', h('input', { type: 'date', value: filtros.desde, onchange: filtro('desde') })),
          campo('Hasta', h('input', { type: 'date', value: filtros.hasta, onchange: filtro('hasta') })),
          campo('Partidas donde jugó', h('select', { id: 'f-jugador', value: filtros.jugadorId, onchange: filtro('jugadorId') }, h('option', { value: '' }, 'Cualquiera'),
            [...datos.jugadores].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((j) => h('option', { value: j.id }, j.nombre)))),
          campo('Mesa de', h('select', { id: 'f-cantidad', value: filtros.cantidad, onchange: filtro('cantidad') }, h('option', { value: '' }, 'Todas'), [2, 3, 4, 5, 6].map((c) => h('option', { value: String(c) }, `${c} jugadores`))))),
        hayFiltro && h('button', { class: 'enlace', onclick: () => { for (const k in filtros) filtros[k] = ''; redibujar(); } }, 'Quitar filtros'),
        h('div', { class: 'secciones' }, segmentos('Sección', SECCIONES, seccion, (s) => { seccion = s; redibujar(); })),
        ps.length > 0 && ps.length < E.MUESTRA_MINIMA && h('p', { class: 'advertencia' }, `Hay solo ${plural(ps.length, 'partida', 'partidas')}: con menos de ${E.MUESTRA_MINIMA}, los porcentajes cambian mucho por azar.`),
        ps.length ? vistas[seccion](ps, n, redibujar) : h('p', { class: 'vacio' }, 'Ninguna partida cumple con estos filtros.'),
        ps.length > 0 && seccion !== 'partidas' && h('p', { class: 'nota' }, `Un empate cuenta como partida jugada y no como victoria para nadie. «Muestra chica»: menos de ${E.MUESTRA_MINIMA} partidas; esas filas van al final.`),
      ]));
  }
  redibujar();
  // Al llegar datos nuevos se actualiza, salvo que se esté usando un control.
  return alSincronizar((e) => { if (!e.sincronizando && !['SELECT', 'INPUT'].includes(document.activeElement?.tagName)) redibujar(); });
}
