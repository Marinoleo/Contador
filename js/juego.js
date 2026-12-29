// Lógica pura de la partida en curso (sin DOM ni almacenamiento).
// La partida es una lista de eventos; el estado se calcula reproduciéndolos.
// Deshacer = sacar el último evento.
import { nuevoId } from './util.js';

export const DANO_LETAL = 21;
export const VENENO_LETAL = 10;
export const VENTANA_AGRUPAR = 3000; // ms: toques seguidos cuentan como un solo cambio
export const AUSENCIA_MAXIMA = 10 * 60000; // más que esto con la app cerrada o el teléfono bloqueado es una pausa

// asientos: [{ jugadorId, mazoId, partner }] en sentido horario.
export function crearPartida(asientos, vidaInicial = 40, ahora = Date.now()) {
  return {
    id: nuevoId('g'),
    inicio: ahora,
    vidaInicial,
    asientos: asientos.map((a) => ({ jugadorId: a.jugadorId || '', mazoId: a.mazoId || '', partner: !!a.partner })),
    eventos: [],
    pausas: [], // [{ desde, hasta }]; hasta = null mientras está en pausa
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
  let por = de !== undefined && Number(de) !== i ? Number(de) : null; // con su propio comandante, nadie en particular
  if (por === null && estado.activo !== i) por = estado.activo;
  return { motivo, por };
}

const CONTADORES = ['vida', 'dano', 'veneno', 'impuesto'];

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
  // Se agrupa con el último cambio del mismo contador, aunque en el medio se haya tocado otro panel.
  // Así una corrección inmediata corrige también el daño. Nunca cruza un cambio de turno ni una eliminación.
  if (CONTADORES.includes(ev.tipo)) {
    for (let k = eventos.length - 1; k >= 0; k--) {
      const x = eventos[k];
      if (!CONTADORES.includes(x.tipo) || ahora - x.t >= VENTANA_AGRUPAR) break;
      if (x.tipo !== ev.tipo || x.j !== ev.j || x.de !== ev.de || x.c !== ev.c) continue;
      eventos.splice(k, 1);
      if (x.d + ev.d !== 0) eventos.push({ ...x, d: x.d + ev.d, t: ahora });
      return { ...partida, eventos };
    }
  }
  eventos.push(ev);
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
      dano: () => `${q}: ${signo(ev.d)} de daño de ${ev.de === ev.j ? 'su propio comandante' : 'comandante de ' + cmd(ev.de, ev.c)} → ${j.dano[ev.de][ev.c]} (vida ${j.vida})`,
      veneno: () => `${q}: ${signo(ev.d)} de veneno → ${j.veneno}`,
      impuesto: () => `${q}: C. Tax → +${j.impuesto[ev.c] * 2}`,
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

// ---------- Tiempo ----------
// El tiempo se deduce de la hora de los eventos: deshacer un «pasar turno» devuelve también el tiempo.
// Las pausas van aparte de los eventos, para que deshacer no las toque.

export const enPausa = (partida) => !!partida.pausas?.length && partida.pausas[partida.pausas.length - 1].hasta == null;

export function pausar(partida, ahora = Date.now()) {
  return enPausa(partida) ? partida : { ...partida, pausas: [...(partida.pausas || []), { desde: ahora, hasta: null }] };
}

export function reanudar(partida, ahora = Date.now()) {
  if (!enPausa(partida)) return partida;
  const pausas = partida.pausas.slice();
  pausas.push({ ...pausas.pop(), hasta: ahora });
  return { ...partida, pausas };
}

// `visto`: última vez que la app estuvo a la vista. Una ausencia larga se descuenta como pausa.
export function descontarAusencia(partida, visto, ahora = Date.now()) {
  const desde = Math.max(visto || 0, partida.inicio, ...partida.eventos.map((e) => e.t));
  if (enPausa(partida) || ahora - desde <= AUSENCIA_MAXIMA) return partida;
  return { ...partida, pausas: [...(partida.pausas || []), { desde, hasta: ahora }] };
}

// Milisegundos jugados entre dos momentos, sin las pausas.
export function transcurrido(partida, desde, hasta) {
  let ms = hasta - desde;
  for (const p of partida.pausas || []) ms -= Math.max(0, Math.min(hasta, p.hasta ?? hasta) - Math.max(desde, p.desde));
  return Math.max(0, ms);
}

// ---------- Turnos: duración y daño ----------
/**
 * Lista de turnos jugados: [{ turno, quien, desde, hasta, propia, golpes: [{ de, a, dano, cmd }] }] (asientos).
 * - La vida que pierden los demás en el turno de X es daño de X.
 * - La que pierde X en su turno va a `propia`.
 * - El daño de comandante es del dueño de ese comandante, sea el turno de quien sea. Ya incluye la vida
 *   que resta, así que no se suma otra vez. `dano` es el total y `cmd` la parte de comandante.
 * - Con el propio comandante queda un golpe con de === a: no es daño a otros.
 * - Ganar vida no resta daño.
 */
export function detallarTurnos(partida, fin = Date.now()) {
  const e = estadoInicial(partida);
  const nuevo = (desde) => ({ turno: e.turno, quien: e.activo, desde, hasta: fin, perdidas: {}, comandante: {} });
  const lista = [nuevo(partida.inicio)];
  for (const ev of partida.eventos) {
    let s = lista[lista.length - 1];
    aplicar(e, ev);
    if (ev.tipo === 'vida' && ev.d < 0) s.perdidas[ev.j] = (s.perdidas[ev.j] || 0) - ev.d;
    else if (ev.tipo === 'dano') {
      const k = `${ev.de}>${ev.j}`;
      if (ev.d > 0) s.comandante[k] = (s.comandante[k] || 0) + ev.d;
      // Bajar el contador siempre es una corrección: se descuenta del turno más reciente que lo tenga.
      for (let i = lista.length - 1, falta = -ev.d; falta > 0 && i >= 0; i--) {
        const saca = Math.min(falta, lista[i].comandante[k] || 0);
        if (saca) { lista[i].comandante[k] -= saca; falta -= saca; }
      }
    } else if (ev.tipo === 'ajusteTurno') s.turno = e.turno;
    else if (ev.tipo === 'empieza' && lista.length === 1) { s.quien = e.activo; s.desde = ev.t; }
    else if (ev.tipo === 'turno' || (ev.tipo === 'empieza' && e.activo !== s.quien)) {
      s.hasta = ev.t;
      s = nuevo(ev.t);
      lista.push(s);
    }
  }
  return lista.map(({ perdidas, comandante, ...s }) => {
    const golpes = new Map();
    let propia = 0;
    const sumar = (de, a, dano, cmd) => {
      const g = golpes.get(`${de}>${a}`) || { de, a, dano: 0, cmd: 0 };
      g.dano += dano;
      g.cmd += cmd;
      golpes.set(`${de}>${a}`, g);
    };
    for (const [j, d] of Object.entries(perdidas)) {
      if (Number(j) === s.quien) propia += d; else sumar(s.quien, Number(j), d, 0);
    }
    for (const [k, d] of Object.entries(comandante)) {
      if (!d) continue;
      const [de, a] = k.split('>').map(Number);
      sumar(de, a, d, d);
      if (de === a && a === s.quien) propia += d;
    }
    return { ...s, propia, golpes: [...golpes.values()] };
  });
}

/**
 * Detalle para guardar, compacto porque hay unas 40 filas por partida:
 * { id, ids: [jugadorId], t: [[turno, quién, segundos, vida propia perdida, [[de, a, daño, de comandante]]]] }
 * «quién», «de» y «a» son posiciones en `ids`.
 */
export function construirDetalle(partida, fin = Date.now()) {
  return {
    id: partida.id,
    ids: partida.asientos.map((a) => a.jugadorId),
    t: detallarTurnos(partida, fin).map((s) => [s.turno, s.quien, Math.round(transcurrido(partida, s.desde, s.hasta) / 1000), s.propia,
      s.golpes.map((g) => [g.de, g.a, g.dano, g.cmd])]),
  };
}

// Si casi no se pasó el turno, atribuir tiempo y daño sería inventar.
export function turnosConfiables(partida) {
  return partida.eventos.filter((e) => e.tipo === 'turno').length >= partida.asientos.length;
}
