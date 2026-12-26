// Lógica pura de la partida en curso (sin DOM ni almacenamiento).
// La partida es una lista de eventos; el estado se calcula reproduciéndolos.
// Deshacer = sacar el último evento.
import { nuevoId } from './util.js';

export const DANO_LETAL = 21;
export const VENENO_LETAL = 10;
const VENTANA_AGRUPAR = 2000; // ms: toques seguidos cuentan como un solo cambio

// asientos: [{ jugadorId, mazoId, partner }] en sentido horario.
export function crearPartida(asientos, vidaInicial = 40, ahora = Date.now()) {
  return {
    id: nuevoId('g'),
    inicio: ahora,
    vidaInicial,
    asientos: asientos.map((a) => ({ jugadorId: a.jugadorId || '', mazoId: a.mazoId || '', partner: !!a.partner })),
    eventos: [],
  };
}

export function reiniciar(partida, ahora = Date.now()) {
  return crearPartida(partida.asientos, partida.vidaInicial, ahora);
}

export function estadoInicial(partida) {
  const n = partida.asientos.length;
  return {
    turno: 1,
    empieza: 0,
    sorteado: false,
    activo: 0,
    eliminaciones: 0,
    jugadores: partida.asientos.map(() => ({
      vida: partida.vidaInicial,
      veneno: 0,
      impuesto: [0, 0],
      dano: Array.from({ length: n }, () => [0, 0]),
      ultimoDano: null,
      eliminado: null,
      ignoradas: [],
    })),
  };
}

function siguiente(e) {
  const n = e.jugadores.length;
  let i = e.activo;
  let turno = e.turno;
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (i === e.empieza) turno++;
    if (!e.jugadores[i].eliminado) return { activo: i, turno };
  }
  return { activo: e.activo, turno: e.turno + 1 };
}

function aplicar(e, ev) {
  const j = e.jugadores[ev.j];
  switch (ev.tipo) {
    case 'vida': j.vida += ev.d; break;
    case 'dano':
      j.dano[ev.de][ev.c] += ev.d;
      j.vida -= ev.d;
      if (ev.d > 0) j.ultimoDano = ev.de;
      break;
    case 'veneno': j.veneno += ev.d; break;
    case 'impuesto': j.impuesto[ev.c] += ev.d; break;
    case 'turno': Object.assign(e, siguiente(e)); break;
    case 'ajusteTurno': e.turno = Math.max(1, e.turno + ev.d); break;
    case 'empieza':
      e.empieza = ev.j;
      e.sorteado = true;
      if (e.turno === 1) e.activo = ev.j;
      break;
    case 'eliminar':
      j.eliminado = { orden: ++e.eliminaciones, turno: e.turno, por: ev.por, motivo: ev.motivo };
      break;
    case 'revivir':
      j.eliminado = null;
      j.ignoradas = causas(j);
      break;
    case 'seguir': j.ignoradas = causas(j); break;
  }
  // Una causa ignorada vuelve a avisar si dejó de cumplirse y se cumple de nuevo.
  if (j && j.ignoradas.length) {
    const vigentes = causas(j);
    j.ignoradas = j.ignoradas.filter((c) => vigentes.includes(c));
  }
}

export function calcularEstado(partida) {
  const e = estadoInicial(partida);
  for (const ev of partida.eventos) aplicar(e, ev);
  return e;
}

// Motivos por los que un jugador debería estar eliminado: 'comandante:<asiento>:<0|1>', 'veneno', 'vida'.
export function causas(j) {
  const r = [];
  j.dano.forEach((par, de) => par.forEach((d, c) => { if (d >= DANO_LETAL) r.push(`comandante:${de}:${c}`); }));
  if (j.veneno >= VENENO_LETAL) r.push('veneno');
  if (j.vida <= 0) r.push('vida');
  return r;
}

// Sugerencia de eliminación, o null. `por` es solo una propuesta que la mesa confirma o cambia.
export function sugerencia(estado, i) {
  const j = estado.jugadores[i];
  if (j.eliminado) return null;
  const nuevas = causas(j).filter((c) => !j.ignoradas.includes(c));
  if (!nuevas.length) return null;
  const [motivo, de] = nuevas[0].split(':');
  let por = de !== undefined ? Number(de) : null;
  if (por === null && estado.activo !== i) por = estado.activo;
  return { motivo, por };
}

// Devuelve una partida nueva con el evento agregado (o agrupado con el anterior).
export function registrar(partida, evento, ahora = Date.now()) {
  const ev = { ...evento, t: ahora };
  if ('d' in ev && ev.tipo !== 'vida' && ev.tipo !== 'ajusteTurno') {
    const j = calcularEstado(partida).jugadores[ev.j];
    const actual = ev.tipo === 'dano' ? j.dano[ev.de][ev.c] : ev.tipo === 'veneno' ? j.veneno : j.impuesto[ev.c];
    ev.d = Math.max(-actual, ev.d); // estos contadores no bajan de cero
  }
  if (ev.d === 0) return partida;
  const eventos = partida.eventos.slice();
  const ult = eventos[eventos.length - 1];
  if (ult && ['vida', 'dano', 'veneno', 'impuesto'].includes(ev.tipo) && ult.tipo === ev.tipo && ult.j === ev.j &&
      ult.de === ev.de && ult.c === ev.c && ahora - ult.t < VENTANA_AGRUPAR) {
    eventos.pop();
    if (ult.d + ev.d !== 0) eventos.push({ ...ult, d: ult.d + ev.d, t: ahora });
  } else {
    eventos.push(ev);
  }
  return { ...partida, eventos };
}

export function deshacer(partida) {
  return { ...partida, eventos: partida.eventos.slice(0, -1) };
}

export function vivos(estado) {
  return estado.jugadores.map((j, i) => i).filter((i) => !estado.jugadores[i].eliminado);
}

const signo = (d) => (d > 0 ? `+${d}` : `−${Math.abs(d)}`);

// Historial legible, del más nuevo al más viejo.
export function historial(partida, nombre) {
  const e = estadoInicial(partida);
  const lineas = partida.eventos.map((ev) => {
    aplicar(e, ev);
    const j = e.jugadores[ev.j];
    const q = ev.j !== undefined ? nombre(ev.j) : '';
    const cmd = (i, c) => nombre(i) + (partida.asientos[i].partner ? ` (comandante ${c + 1})` : '');
    const texto = {
      vida: () => `${q}: ${signo(ev.d)} de vida → ${j.vida}`,
      dano: () => `${q}: ${signo(ev.d)} de daño de comandante de ${cmd(ev.de, ev.c)} → ${j.dano[ev.de][ev.c]} (vida ${j.vida})`,
      veneno: () => `${q}: ${signo(ev.d)} de veneno → ${j.veneno}`,
      impuesto: () => `${q}: impuesto de comandante → +${j.impuesto[ev.c] * 2}`,
      turno: () => `Turno ${e.turno}: le toca a ${nombre(e.activo)}`,
      ajusteTurno: () => `Se corrigió el contador: turno ${e.turno}`,
      empieza: () => `Empieza ${q}`,
      eliminar: () => `${q} quedó eliminado${ev.por == null ? '' : ` por ${nombre(ev.por)}`}`,
      revivir: () => `${q} volvió a la partida`,
      seguir: () => `${q} sigue en juego`,
    }[ev.tipo]();
    return { t: ev.t, turno: e.turno, texto };
  });
  return lineas.reverse();
}

// Orden de salida (1 = empezó), en sentido horario desde quien empieza.
export function ordenSalida(i, empieza, n) {
  return ((i - empieza + n) % n) + 1;
}

/**
 * Arma el registro definitivo.
 * final: { ganador: asiento | null (empate), forma, nota, duracionSeg, turnos, empieza, restoPorGanador }
 * Puestos: el ganador es 1; los eliminados, según cuántos los sobrevivieron; los que
 * quedaban vivos al terminar comparten el 2. En un empate, los que empatan comparten el 1.
 */
export function construirRegistro(partida, final) {
  const e = calcularEstado(partida);
  const n = partida.asientos.length;
  const elim = e.jugadores.map((j) => j.eliminado);
  const empate = final.ganador == null;
  const punteros = new Set();
  if (!empate) punteros.add(final.ganador);
  else {
    elim.forEach((x, i) => { if (!x) punteros.add(i); });
    if (!punteros.size) { // cayeron todos: empatan los que cayeron en el último turno
      const ultimo = Math.max(...elim.map((x) => x.turno));
      elim.forEach((x, i) => { if (x.turno === ultimo) punteros.add(i); });
    }
  }
  const orden = (i) => (punteros.has(i) ? Infinity : elim[i] ? elim[i].orden : 1e9);
  const id = (i) => partida.asientos[i].jugadorId;
  return {
    id: partida.id,
    version: 1,
    fecha: new Date(partida.inicio).toISOString(),
    duracionSeg: Math.max(0, Math.round(final.duracionSeg)),
    turnos: Math.max(1, Math.round(final.turnos)),
    vidaInicial: partida.vidaInicial,
    resultado: empate ? 'empate' : 'victoria',
    ganadorId: empate ? '' : id(final.ganador),
    forma: empate ? '' : final.forma,
    nota: (final.nota || '').trim(),
    participantes: partida.asientos.map((a, i) => {
      const x = i === final.ganador ? null : elim[i];
      const cierre = !empate && !x && i !== final.ganador && final.restoPorGanador;
      return {
        jugadorId: a.jugadorId,
        mazoId: a.mazoId,
        orden: ordenSalida(i, final.empieza ?? e.empieza, n),
        puesto: 1 + partida.asientos.filter((_, k) => orden(k) > orden(i)).length,
        vidaFinal: e.jugadores[i].vida,
        turnoEliminacion: x ? x.turno : cierre ? Math.max(1, Math.round(final.turnos)) : null,
        eliminadoPor: x ? (x.por == null ? '' : id(x.por)) : cierre ? id(final.ganador) : '',
        motivoEliminacion: x ? x.motivo : cierre ? final.forma : '',
      };
    }),
  };
}
