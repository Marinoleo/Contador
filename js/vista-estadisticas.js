import { h, svg, duracionTexto, segundosTexto, decimal, fechaTexto, plural, FORMAS } from './util.js';
import { almacen, nombres, segmentos, campo, confirmar, alSincronizar, nav } from './ui.js';
import * as E from './estadisticas.js';

const SECCIONES = [['resumen', 'Resumen'], ['jugadores', 'Jugadores'], ['mazos', 'Mazos'], ['ritmo', 'Tiempo y daño'], ['cruces', 'Cruces'], ['partidas', 'Partidas']];
const pct = (x) => `${Math.round(x * 100)}%`;

// Se conservan al cambiar de pestaña.
const filtros = { desde: '', hasta: '', jugadorId: '', cantidad: '' };
let seccion = 'resumen';
let mazoElegido = '';
let partidaElegida = '';
const TOP = 5;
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

// Fila de una medida (tiempo o daño): la barra es relativa al valor más alto de la lista.
const filaMedida = (titulo, valor, max, texto, detalle, chica) => h('li', { class: chica ? 'chica' : '' },
  h('div', { class: 'linea' }, h('span', { class: 'titulo' }, titulo), h('strong', {}, texto)), barra(max ? valor / max : 0),
  h('div', { class: 'detalle' }, h('span', {}, detalle), chica && h('em', {}, 'Muestra chica')));

const filaSinDatos = (titulo) => h('li', { class: 'sin-datos' }, h('div', { class: 'linea' }, h('span', { class: 'titulo' }, titulo), h('span', {}, 'sin datos')));

const maximo = (l, k) => Math.max(0, ...l.map((g) => g[k] ?? 0));

const filasTiempo = (l, titulo) => {
  const max = maximo(l, 'segPorTurno');
  return [...l].sort(E.porTiempo).map((g) => (g.segPorTurno == null ? filaSinDatos(titulo(g.clave))
    : filaMedida(titulo(g.clave), g.segPorTurno, max, `${segundosTexto(g.segPorTurno)} por turno`,
      `Total ${segundosTexto(g.seg)} en ${plural(g.turnos, 'turno', 'turnos')} · ${plural(g.partidas, 'partida', 'partidas')}`, g.muestraChica)));
};

const filasDano = (l, titulo) => {
  const max = maximo(l, 'danoPorPartida');
  return [...l].sort(E.porDano).map((g) => filaMedida(titulo(g.clave), g.danoPorPartida, max, `${decimal(g.danoPorPartida)} por partida`,
    `${g.danoPorTurno == null ? 'Sin turnos propios' : `${decimal(g.danoPorTurno)} por turno propio`} · ${decimal(g.comandante / g.partidas)} de comandante · se quitó ${decimal(g.propiaPorPartida)} · ${plural(g.partidas, 'partida', 'partidas')}`, g.muestraChica));
};

function columnas(datos) {
  const max = Math.max(...datos.map((d) => d.partidas));
  return h('div', { class: 'desliza', tabindex: 0 }, h('ol', { class: 'columnas', 'aria-label': 'Partidas según cantidad de turnos' }, datos.map((d) =>
    h('li', { 'aria-label': `${plural(d.turnos, 'turno', 'turnos')}: ${plural(d.partidas, 'partida', 'partidas')}` },
      h('span', {}, d.partidas || ''), h('i', { estilo: { height: `${(d.partidas / max) * 110}px` } }), h('b', {}, d.turnos)))));
}

// Curva de daño acumulado. series: [{ nombre, clase, puntos: [y por turno] }]
function curva(series, detalle) {
  const [W, H, izq, der, arr, aba] = [340, 210, 34, 12, 12, 26];
  const n = Math.max(...series.map((s) => s.puntos.length));
  const bruto = Math.max(1, ...series.flatMap((s) => s.puntos));
  const paso = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].find((p) => bruto / p <= 5) || Math.ceil(bruto / 5);
  const tope = Math.ceil(bruto / paso) * paso;
  const x = (i) => izq + (n === 1 ? (W - izq - der) / 2 : (i * (W - izq - der)) / (n - 1));
  const y = (v) => H - aba - (v / tope) * (H - arr - aba);
  const cada = Math.ceil(n / 9);
  const guia = svg('line', { y1: arr, y2: H - aba, class: 'guia', visibility: 'hidden' });
  const lectura = h('p', { class: 'lectura', role: 'status' }, 'Tocá la curva para ver cada turno.');
  const mostrar = (e) => {
    const r = grafico.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.min(n - 1, Math.max(0, Math.round(((px - izq) / (W - izq - der)) * (n - 1)) || 0));
    guia.setAttribute('x1', x(i)); guia.setAttribute('x2', x(i)); guia.setAttribute('visibility', 'visible');
    lectura.textContent = `Turno ${i + 1}: ${series.filter((s) => i < s.puntos.length).map((s) => `${s.nombre.toLowerCase()} ${decimal(s.puntos[i])}`).join(' · ')}`;
  };
  const grafico = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'curva', role: 'img', 'aria-label': 'Daño acumulado por número de turno', onpointermove: mostrar, onpointerdown: mostrar },
    Array.from({ length: Math.round(tope / paso) + 1 }, (_, k) => k * paso).flatMap((v) => [
      svg('line', { x1: izq, x2: W - der, y1: y(v), y2: y(v), class: 'eje' }), svg('text', { x: izq - 6, y: y(v) + 4, 'text-anchor': 'end' }, v)]),
    Array.from({ length: n }, (_, i) => i).filter((i) => i % cada === 0).map((i) => svg('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }, i + 1)),
    guia,
    series.map((s) => svg('g', { class: s.clase }, svg('polyline', { points: s.puntos.map((v, i) => `${x(i)},${y(v)}`).join(' ') }),
      svg('circle', { cx: x(s.puntos.length - 1), cy: y(s.puntos[s.puntos.length - 1]), r: 4.5 }))));
  return [
    series.length > 1 && h('ul', { class: 'leyenda' }, series.map((s) => h('li', {}, h('i', { class: s.clase }), s.nombre))),
    grafico, lectura,
    h('details', { class: 'tabla' }, h('summary', {}, 'Ver en tabla'), h('table', {},
      h('thead', {}, h('tr', {}, ['Turno', ...series.map((s) => s.nombre), 'Partidas'].map((t) => h('th', {}, t)))),
      h('tbody', {}, Array.from({ length: n }, (_, i) => h('tr', {}, h('td', {}, i + 1), series.map((s) => h('td', {}, i < s.puntos.length ? decimal(s.puntos[i]) : '—')), h('td', {}, detalle[i]?.partidas ?? '—')))))),
  ];
}

const REFERENCIA = 'La marca vertical es lo esperado si todos ganaran por igual (1 ÷ jugadores de cada mesa).';

function tablaRitmo(p, detalles, n) {
  const filas = E.medir([p], detalles);
  if (!filas.length) return h('p', { class: 'nota' }, 'Tiempo y daño: sin datos.');
  return h('div', { class: 'desliza', tabindex: 0 }, h('table', { class: 'ritmo' },
    h('thead', {}, h('tr', {}, ['', 'Por turno', 'Total', 'Daño'].map((t) => h('th', {}, t)))),
    h('tbody', {}, filas.map((f) => h('tr', {}, h('th', { scope: 'row' }, n.jugador(f.x.jugadorId)),
      h('td', {}, f.turnos ? segundosTexto(f.seg / f.turnos) : '—'), h('td', {}, segundosTexto(f.seg)), h('td', {}, f.dano))))));
}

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
      bloque('Cuántos turnos duran las partidas', r.turnos ? `Promedio: ${decimal(r.turnos)} turnos. Cada columna es la cantidad de partidas que terminaron en ese turno.` : 'Sin datos con estos filtros.',
        r.turnos && columnas(E.distribucionTurnos(ps))),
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

  mazos(ps, n, redibujar, detalles) {
    const dano = E.agruparMedidas(E.medir(ps, detalles), (x) => x.mazoId).sort(E.porDano).slice(0, TOP);
    const max = maximo(dano, 'danoPorPartida');
    return [
      bloque(`Top ${TOP} por winrate`, 'Primero los mazos con muestra suficiente. ' + REFERENCIA, h('div', { class: 'top' }, lista(E.porMazo(ps).slice(0, TOP).map((g, i) => filaWinrate(g, `${i + 1}. ${n.mazo(g.clave)}`))))),
      bloque(`Top ${TOP} por daño`, 'Daño promedio que hace a los demás en cada partida. Solo partidas con daño registrado.', dano.length
        ? h('div', { class: 'top' }, lista(dano.map((g, i) => filaMedida(`${i + 1}. ${n.mazo(g.clave)}`, g.danoPorPartida, max, `${decimal(g.danoPorPartida)} por partida`,
          `${g.danoPorTurno == null ? '' : `${decimal(g.danoPorTurno)} por turno propio · `}${plural(g.partidas, 'partida', 'partidas')}`, g.muestraChica))))
        : h('p', { class: 'nota' }, 'Sin datos: todavía no hay partidas con daño registrado.')),
      bloque('Winrate por mazo', 'Sin importar quién lo jugó. ' + REFERENCIA, lista(E.porMazo(ps).map((g) => filaWinrate(g, n.mazo(g.clave))))),
      bloque('Uso de mazos', 'En qué proporción de las partidas apareció cada uno.', lista(E.usoMazos(ps).map((g) => filaCantidad(n.mazo(g.clave), g.uso, `${g.partidas} (${pct(g.uso)})`)))),
    ];
  },

  ritmo(ps, n, redibujar, detalles) {
    const con = E.conDetalle(ps, detalles);
    const filas = E.medir(ps, detalles);
    const js = E.agruparMedidas(filas, (x) => x.jugadorId);
    const ms = E.agruparMedidas(filas, (x) => x.mazoId);
    const pares = E.agruparMedidas(filas, (x) => x.jugadorId && x.mazoId && `${x.jugadorId}|${x.mazoId}`);
    const nombrePar = (k) => { const [j, m] = k.split('|'); return `${n.jugador(j)} con ${n.mazo(m)}`; };
    // Quien jugó pero solo en partidas sin detalle aparece como «sin datos», nunca como cero.
    const faltan = (todos, l, nombre) => todos.filter((g) => !l.some((x) => x.clave === g.clave)).map((g) => filaSinDatos(nombre(g.clave)));
    const sinJ = () => faltan(E.porJugador(ps), js, n.jugador);
    const sinM = () => faltan(E.porMazo(ps), ms, n.mazo);
    const cobertura = h('p', { class: 'nota', id: 'cobertura' }, `${con.length} de ${plural(ps.length, 'partida tiene', 'partidas tienen')} estos datos. Las demás figuran como «sin datos» y no entran en estos promedios.`);
    if (!con.length) return [cobertura];
    const media = E.curvaPromedio(ps, detalles);
    const recientes = [...con].sort((a, b) => new Date(b.p.fecha) - new Date(a.p.fecha));
    const elegida = con.find(({ p }) => p.id === partidaElegida);
    const titulo = (p) => `${fechaTexto(p.fecha)} · ${p.ganadorId ? `ganó ${n.jugador(p.ganadorId)}` : 'empate'}`;
    return [
      cobertura,
      bloque('Daño acumulado por turno', 'Daño de toda la mesa sumado hasta cada turno. El promedio usa, en cada turno, las partidas que llegaron hasta ahí.',
        campo('Comparar con una partida', h('select', { id: 'partida-curva', value: elegida ? partidaElegida : '', onchange: (e) => { partidaElegida = e.target.value; redibujar(); } },
          h('option', { value: '' }, 'Ninguna'), recientes.map(({ p }) => h('option', { value: p.id }, titulo(p))))),
        curva([{ nombre: 'Promedio', clase: 'serie-1', puntos: media.map((m) => m.acumulado) },
          ...(elegida ? [{ nombre: 'Esa partida', clase: 'serie-2', puntos: E.curvaPartida(elegida.d) }] : [])], media)),
      bloque('Tiempo por turno, por jugador', 'De más lento a más rápido.', lista([...filasTiempo(js, n.jugador), ...sinJ()])),
      bloque('Tiempo por turno, por mazo', null, lista([...filasTiempo(ms, n.mazo), ...sinM()])),
      bloque('Tiempo por turno, jugador con cada mazo', null, lista(filasTiempo(pares, nombrePar))),
      bloque('Daño por jugador', 'Vida que hace perder a los demás en su turno, más el daño de su comandante. «Se quitó» es la vida que perdió por su cuenta en su propio turno: no suma como daño.', lista([...filasDano(js, n.jugador), ...sinJ()])),
      bloque('Daño por mazo', null, lista([...filasDano(ms, n.mazo), ...sinM()])),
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

  partidas(ps, n, redibujar, detalles) {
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
          tablaRitmo(p, detalles, n),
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
        ps.length ? vistas[seccion](ps, n, redibujar, datos.detalles) : h('p', { class: 'vacio' }, 'Ninguna partida cumple con estos filtros.'),
        ps.length > 0 && seccion !== 'partidas' && h('p', { class: 'nota' }, `Un empate cuenta como partida jugada y no como victoria para nadie. «Muestra chica»: menos de ${E.MUESTRA_MINIMA} partidas; esas filas van al final.`),
      ]));
  }
  redibujar();
  // Al llegar datos nuevos se actualiza, salvo que se esté usando un control.
  return alSincronizar((e) => { if (!e.sincronizando && !['SELECT', 'INPUT'].includes(document.activeElement?.tagName)) redibujar(); });
}
