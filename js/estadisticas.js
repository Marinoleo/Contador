// Estadísticas (funciones puras).
//
// Reglas:
// - Winrate = victorias / partidas jugadas. Un empate cuenta como partida jugada y NO
//   como victoria para nadie: queda en el denominador y se informa aparte.
// - Referencia esperada = promedio de 1/cantidad de jugadores de esas mismas partidas.
// - Muestra chica = menos de MUESTRA_MINIMA partidas.
// - Una racha de victorias se corta al perder o empatar.

export const MUESTRA_MINIMA = 10;

const diaLocal = (iso) => {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// filtros: { desde, hasta: 'AAAA-MM-DD' inclusive, jugadorId, cantidad }
export function filtrar(partidas, f = {}) {
  return partidas.filter((p) => {
    const dia = diaLocal(p.fecha);
    if (f.desde && !(dia >= f.desde)) return false;
    if (f.hasta && !(dia && dia <= f.hasta)) return false;
    if (f.cantidad && p.participantes.length !== Number(f.cantidad)) return false;
    if (f.jugadorId && !p.participantes.some((x) => x.jugadorId === f.jugadorId)) return false;
    return true;
  });
}

export const gano = (p, x) => p.resultado === 'victoria' && !!p.ganadorId && x.jugadorId === p.ganadorId;

const vacio = (clave) => ({ clave, partidas: 0, victorias: 0, empates: 0, sumaEsperada: 0 });

function sumar(g, p, x) {
  g.partidas++;
  if (gano(p, x)) g.victorias++;
  if (p.resultado === 'empate') g.empates++;
  g.sumaEsperada += 1 / p.participantes.length;
}

function cerrar({ sumaEsperada, ...g }) {
  return {
    ...g,
    winrate: g.partidas ? g.victorias / g.partidas : 0,
    esperado: g.partidas ? sumaEsperada / g.partidas : 0,
    muestraChica: g.partidas < MUESTRA_MINIMA,
  };
}

// Primero las muestras suficientes; dentro de cada grupo, por winrate.
export function ordenarWinrate(a, b) {
  return a.muestraChica - b.muestraChica || b.winrate - a.winrate || b.partidas - a.partidas;
}

export function agrupar(partidas, clave) {
  const m = new Map();
  for (const p of partidas) for (const x of p.participantes) {
    const k = clave(x, p);
    if (!k) continue;
    if (!m.has(k)) m.set(k, vacio(k));
    sumar(m.get(k), p, x);
  }
  return [...m.values()].map(cerrar);
}

export const porJugador = (ps) => agrupar(ps, (x) => x.jugadorId).sort(ordenarWinrate);

export const porMazo = (ps) => agrupar(ps, (x) => x.mazoId).sort(ordenarWinrate);

export const porJugadorMazo = (ps) =>
  agrupar(ps, (x) => x.jugadorId && x.mazoId && `${x.jugadorId}|${x.mazoId}`)
    .map((g) => ({ ...g, jugadorId: g.clave.split('|')[0], mazoId: g.clave.split('|')[1] }))
    .sort(ordenarWinrate);

export const porOrden = (ps) =>
  agrupar(ps, (x) => x.orden).sort((a, b) => a.clave - b.clave);

// Uso: en qué proporción de las partidas apareció cada mazo.
export function usoMazos(ps) {
  return agrupar(ps, (x) => x.mazoId)
    .map((g) => ({ clave: g.clave, partidas: g.partidas, uso: g.partidas / ps.length }))
    .sort((a, b) => b.partidas - a.partidas);
}

// Mazo contra mazo: partidas en las que los dos estuvieron en la mesa.
export function mazoContraMazo(ps, mazoId) {
  const m = new Map();
  for (const p of ps) {
    const propio = p.participantes.find((x) => x.mazoId === mazoId);
    if (!propio) continue;
    for (const rival of p.participantes) {
      if (rival === propio || !rival.mazoId || rival.mazoId === mazoId) continue;
      if (!m.has(rival.mazoId)) m.set(rival.mazoId, { ...vacio(rival.mazoId), victoriasRival: 0 });
      const g = m.get(rival.mazoId);
      sumar(g, p, propio);
      if (gano(p, rival)) g.victoriasRival++;
    }
  }
  return [...m.values()].map(cerrar).sort((a, b) => b.partidas - a.partidas || b.winrate - a.winrate);
}

// { total, pares: Map 'quien|aQuien' -> cantidad, ids: jugadores involucrados }
export function eliminaciones(ps) {
  const pares = new Map();
  const ids = new Set();
  let total = 0;
  for (const p of ps) for (const x of p.participantes) {
    if (!x.eliminadoPor || !x.jugadorId || x.eliminadoPor === x.jugadorId) continue;
    const k = `${x.eliminadoPor}|${x.jugadorId}`;
    pares.set(k, (pares.get(k) || 0) + 1);
    ids.add(x.eliminadoPor).add(x.jugadorId);
    total++;
  }
  return { total, pares, ids: [...ids] };
}

// Racha actual (positiva: victorias seguidas; negativa: partidas seguidas sin ganar) y mejor racha.
export function rachas(ps) {
  const m = new Map();
  const enOrden = [...ps].sort((a, b) => (new Date(a.fecha) - new Date(b.fecha)) || 0);
  for (const p of enOrden) for (const x of p.participantes) {
    if (!x.jugadorId) continue;
    const r = m.get(x.jugadorId) || { actual: 0, mejor: 0 };
    if (gano(p, x)) r.actual = Math.max(0, r.actual) + 1;
    else r.actual = Math.min(0, r.actual) - 1;
    r.mejor = Math.max(r.mejor, r.actual);
    m.set(x.jugadorId, r);
  }
  return m;
}

const promedio = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function resumen(ps) {
  // Una duración o turnos en 0/vacío (editados a mano) no entra en el promedio.
  const dur = (l) => promedio(l.map((p) => p.duracionSeg).filter((x) => x > 0));
  const formas = new Map();
  for (const p of ps) if (p.resultado === 'victoria') {
    const f = p.forma || 'otro';
    formas.set(f, (formas.get(f) || 0) + 1);
  }
  const victorias = ps.filter((p) => p.resultado === 'victoria').length;
  const cantidades = [...new Set(ps.map((p) => p.participantes.length))].sort((a, b) => a - b);
  return {
    partidas: ps.length,
    victorias,
    empates: ps.length - victorias,
    duracion: dur(ps),
    turnos: promedio(ps.map((p) => p.turnos).filter((x) => x > 0)),
    duracionPorCantidad: cantidades.map((c) => {
      const l = ps.filter((p) => p.participantes.length === c);
      return { cantidad: c, partidas: l.length, duracion: dur(l) };
    }),
    formas: [...formas].map(([forma, cantidad]) => ({ forma, cantidad, proporcion: cantidad / victorias }))
      .sort((a, b) => b.cantidad - a.cantidad),
  };
}
