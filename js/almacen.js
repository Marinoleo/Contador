// Datos locales (localStorage) y cola de pendientes.
// Se lee y escribe siempre contra el almacenamiento, sin copia en memoria,
// para que dos pestañas abiertas no se pisen.
import { nuevoId, FORMAS } from './util.js';

const CLAVES = {
  datos: 'contador.datos',
  cola: 'contador.cola',
  partida: 'contador.partida',
  config: 'contador.config',
  mesa: 'contador.mesa',
};

const texto = (x, max = 100) => (x == null ? '' : String(x)).slice(0, max);
const numero = (x, def = 0) => (x === '' || x == null || !Number.isFinite(Number(x)) ? def : Number(x));

// Normaliza lo que llega de afuera (planilla editada a mano, archivo importado).
export function normalizarDatos(d) {
  const lista = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object' && y.id) : []);
  return {
    jugadores: lista(d?.jugadores).map((j) => ({
      id: texto(j.id), nombre: texto(j.nombre) || 'Sin nombre', archivado: j.archivado === true, actualizado: numero(j.actualizado),
    })),
    mazos: lista(d?.mazos).map((m) => ({
      id: texto(m.id), nombre: texto(m.nombre) || 'Sin nombre', comandante: texto(m.comandante), comandante2: texto(m.comandante2),
      duenoId: texto(m.duenoId), colores: texto(m.colores).toUpperCase().replace(/[^WUBRGC]/g, ''),
      archivado: m.archivado === true, actualizado: numero(m.actualizado),
    })),
    partidas: lista(d?.partidas).filter((p) => Array.isArray(p.participantes) && p.participantes.length).map((p) => ({
      id: texto(p.id), version: numero(p.version, 1), fecha: texto(p.fecha), duracionSeg: numero(p.duracionSeg), turnos: numero(p.turnos),
      vidaInicial: numero(p.vidaInicial, 40), resultado: p.resultado === 'empate' ? 'empate' : 'victoria', ganadorId: texto(p.ganadorId),
      forma: p.resultado === 'empate' ? '' : FORMAS[p.forma] ? p.forma : 'otro', nota: texto(p.nota, 500),
      participantes: p.participantes.map((x) => ({
        jugadorId: texto(x?.jugadorId), mazoId: texto(x?.mazoId), orden: numero(x?.orden), puesto: numero(x?.puesto),
        vidaFinal: numero(x?.vidaFinal), turnoEliminacion: numero(x?.turnoEliminacion, null),
        eliminadoPor: texto(x?.eliminadoPor), motivoEliminacion: texto(x?.motivoEliminacion),
      })),
    })),
  };
}

export function crearAlmacen(ls) {
  const leer = (k, def) => {
    try { return JSON.parse(ls.getItem(CLAVES[k])) ?? def; } catch { return def; }
  };
  const escribir = (k, v) => (v == null ? ls.removeItem(CLAVES[k]) : ls.setItem(CLAVES[k], JSON.stringify(v)));

  const datos = () => leer('datos', { jugadores: [], mazos: [], partidas: [] });
  const cola = () => leer('cola', {}); // { 'partidas:<id>': marca }

  function encolar(coleccion, ids) {
    const c = cola();
    for (const id of ids) c[`${coleccion}:${id}`] = nuevoId('q');
    escribir('cola', c);
  }

  function guardar(coleccion, item) {
    const d = datos();
    const i = d[coleccion].findIndex((x) => x.id === item.id);
    if (i >= 0) d[coleccion][i] = item; else d[coleccion].push(item);
    // Primero la cola: si se corta en el medio, a lo sumo sobra un pendiente, no se pierde.
    encolar(coleccion, [item.id]);
    escribir('datos', d);
    return item;
  }

  return {
    datos,
    cola,
    pendientes: () => Object.keys(cola()).length,
    partidasPendientes: () => Object.keys(cola()).filter((k) => k.startsWith('partidas:')).length,
    estaPendiente: (coleccion, id) => `${coleccion}:${id}` in cola(),

    guardarJugador: (j, ahora = Date.now()) =>
      guardar('jugadores', { archivado: false, ...j, id: j.id || nuevoId('j'), actualizado: ahora }),
    guardarMazo: (m, ahora = Date.now()) =>
      guardar('mazos', { archivado: false, comandante: '', comandante2: '', colores: '', duenoId: '', ...m, id: m.id || nuevoId('m'), actualizado: ahora }),
    guardarPartida: (p) => guardar('partidas', p),

    // Solo para partidas que todavía no subieron.
    borrarPartidaPendiente(id) {
      const c = cola();
      if (!(`partidas:${id}` in c)) return false;
      delete c[`partidas:${id}`];
      const d = datos();
      d.partidas = d.partidas.filter((p) => p.id !== id);
      escribir('datos', d);
      escribir('cola', c);
      return true;
    },

    // Pendientes sin dato (se cortó justo al guardar): no hay nada para subir.
    limpiarCola() {
      const c = cola();
      const d = datos();
      for (const k of Object.keys(c)) {
        const [coleccion, id] = k.split(':');
        if (!d[coleccion]?.some((x) => x.id === id)) delete c[k];
      }
      escribir('cola', c);
    },

    encolarTodo() {
      const d = datos();
      for (const k of ['jugadores', 'mazos', 'partidas']) encolar(k, d[k].map((x) => x.id));
    },

    // Saca de la cola solo lo que no cambió desde que se mandó.
    confirmar(enviados) {
      const c = cola();
      for (const [k, marca] of Object.entries(enviados)) if (c[k] === marca) delete c[k];
      escribir('cola', c);
    },

    // La planilla manda, salvo en lo que sigue pendiente acá. Lo borrado en la planilla se borra acá.
    // Si vuelve sin ninguna partida pero acá había ya subidas, no se toca nada (devuelve false).
    aplicarServidor(remoto) {
      const r = normalizarDatos(remoto);
      const local = datos();
      const c = cola();
      const subidas = local.partidas.filter((p) => !(`partidas:${p.id}` in c)).length;
      const subidosJug = local.jugadores.filter((p) => !(`jugadores:${p.id}` in c)).length;
      if ((subidas && !r.partidas.length) || (subidosJug && !r.jugadores.length)) return false;
      const mezcla = {};
      for (const k of ['jugadores', 'mazos', 'partidas']) {
        const pend = local[k].filter((x) => `${k}:${x.id}` in c);
        const ids = new Set(pend.map((x) => x.id));
        mezcla[k] = [...r[k].filter((x) => !ids.has(x.id)), ...pend];
      }
      escribir('datos', mezcla);
      return true;
    },

    exportar: () => ({ formato: 'contador-commander', version: 1, exportado: new Date().toISOString(), ...datos() }),

    // Suma lo que falte; de jugadores y mazos repetidos queda el más nuevo.
    importar(obj) {
      if (obj?.formato !== 'contador-commander') throw new Error('El archivo no es una copia del Contador Commander.');
      if (obj.version !== 1) throw new Error('El archivo es de una versión más nueva de la app. Actualizá la página y probá de nuevo.');
      const n = normalizarDatos(obj);
      const d = datos();
      const cuenta = {};
      const tocados = {};
      for (const k of ['jugadores', 'mazos', 'partidas']) {
        tocados[k] = [];
        const porId = new Map(d[k].map((x) => [x.id, x]));
        for (const x of n[k]) {
          const v = porId.get(x.id);
          if (v && (k === 'partidas' || v.actualizado >= x.actualizado)) continue;
          porId.set(x.id, x);
          tocados[k].push(x.id);
        }
        d[k] = [...porId.values()];
        cuenta[k] = tocados[k].length;
      }
      for (const k in tocados) encolar(k, tocados[k]);
      escribir('datos', d);
      return cuenta;
    },

    config: () => leer('config', { url: '', clave: '' }),
    guardarConfig(nueva) {
      const previa = leer('config', { url: '', clave: '' });
      escribir('config', { ...previa, ...nueva });
      // Otra planilla: hay que subirle todo lo que tenemos.
      if (nueva.url && previa.ultimaUrl && nueva.url !== previa.ultimaUrl) this.encolarTodo();
      if (nueva.url) escribir('config', { ...leer('config'), ultimaUrl: nueva.url });
    },

    partida: () => leer('partida', null),
    guardarPartidaActual: (p) => escribir('partida', p),
    mesa: () => leer('mesa', null),
    guardarMesa: (m) => escribir('mesa', m),
  };
}
