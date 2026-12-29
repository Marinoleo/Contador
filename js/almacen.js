// Datos locales (localStorage) y cola de pendientes.
// Se lee y escribe siempre contra el almacenamiento, sin copia en memoria,
// para que dos pestañas abiertas no se pisen.
import { nuevoId, FORMAS } from './util.js';
import { claveNombre, idComandante, ordenarColores } from './comandantes.js';

const CLAVES = {
  datos: 'contador.datos',
  cola: 'contador.cola',
  // Lo agregado en la versión 2 va en claves propias: si queda abierta una pestaña con la página
  // anterior, esa versión reescribe las dos de arriba y borraría lo que no conoce.
  datos2: 'contador.datos2', // { comandantes, detalles }
  cola2: 'contador.cola2',
  visto: 'contador.visto',
  partida: 'contador.partida',
  config: 'contador.config',
  mesa: 'contador.mesa',
};

export const BASE = ['jugadores', 'mazos', 'partidas'];
export const NUEVAS = ['comandantes', 'detalles'];
const TODAS = [...BASE, ...NUEVAS];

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
    comandantes: lista(d?.comandantes).map((c) => ({
      id: texto(c.id), nombre: texto(c.nombre) || 'Sin nombre', colores: ordenarColores(texto(c.colores).toUpperCase()),
      archivado: c.archivado === true, actualizado: numero(c.actualizado),
    })),
    detalles: lista(d?.detalles).filter((x) => Array.isArray(x.ids) && Array.isArray(x.t)).map((x) => {
      const ids = x.ids.map((i) => texto(i));
      const vale = (i) => Number.isInteger(i) && i >= 0 && i < ids.length;
      const positivo = (v) => Math.max(0, Math.round(numero(v)));
      return {
        id: texto(x.id), ids,
        t: x.t.filter((f) => Array.isArray(f) && vale(f[1])).map((f) => [Math.min(999, Math.max(1, positivo(f[0]))), f[1], positivo(f[2]), positivo(f[3]),
          (Array.isArray(f[4]) ? f[4] : []).filter((g) => Array.isArray(g) && vale(g[0]) && vale(g[1])).map((g) => [g[0], g[1], positivo(g[2]), positivo(g[3])])]),
      };
    }).filter((x) => x.t.length),
  };
}

export function crearAlmacen(ls) {
  const leer = (k, def) => {
    try { return JSON.parse(ls.getItem(CLAVES[k])) ?? def; } catch { return def; }
  };
  const escribir = (k, v) => (v == null ? ls.removeItem(CLAVES[k]) : ls.setItem(CLAVES[k], JSON.stringify(v)));

  const datos = () => ({ jugadores: [], mazos: [], partidas: [], comandantes: [], detalles: [], ...leer('datos', {}), ...leer('datos2', {}) });
  const cola = () => ({ ...leer('cola', {}), ...leer('cola2', {}) }); // { 'partidas:<id>': marca }
  const parte = (obj, claves) => Object.fromEntries(claves.map((k) => [k, obj[k]]));
  const esNueva = (k) => NUEVAS.includes(k.split(':')[0]);

  function escribirDatos(d) {
    escribir('datos2', parte(d, NUEVAS));
    escribir('datos', parte(d, BASE));
  }
  function escribirCola(c) {
    const e = Object.entries(c);
    escribir('cola2', Object.fromEntries(e.filter(([k]) => esNueva(k))));
    escribir('cola', Object.fromEntries(e.filter(([k]) => !esNueva(k))));
  }

  function encolar(coleccion, ids) {
    const c = cola();
    for (const id of ids) c[`${coleccion}:${id}`] = nuevoId('q');
    escribirCola(c);
  }

  function guardar(coleccion, item) {
    const d = datos();
    const i = d[coleccion].findIndex((x) => x.id === item.id);
    if (i >= 0) d[coleccion][i] = item; else d[coleccion].push(item);
    // Primero la cola: si se corta en el medio, a lo sumo sobra un pendiente, no se pierde.
    encolar(coleccion, [item.id]);
    escribirDatos(d);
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
    guardarPartida(p, detalle) {
      if (detalle) guardar('detalles', detalle);
      return guardar('partidas', p);
    },

    // Alta o edición. Si cambia el nombre, los mazos que lo usan lo siguen.
    guardarComandante(c, ahora = Date.now()) {
      const d = datos();
      const clave = claveNombre(c.nombre);
      const previo = d.comandantes.find((x) => x.id === c.id) || d.comandantes.find((x) => claveNombre(x.nombre) === clave);
      if (previo && c.id !== previo.id) return previo; // ya estaba
      if (previo && d.comandantes.some((x) => x.id !== previo.id && claveNombre(x.nombre) === clave)) throw new Error('Ya hay un comandante con ese nombre.');
      const nuevo = guardar('comandantes', {
        id: previo?.id || idComandante(c.nombre, new Set(d.comandantes.map((x) => x.id))),
        nombre: c.nombre, colores: ordenarColores(c.colores || ''), archivado: !!c.archivado, actualizado: ahora,
      });
      if (previo && previo.nombre !== nuevo.nombre) {
        const k = claveNombre(previo.nombre);
        for (const m of d.mazos) {
          const cambio = {};
          for (const campo of ['comandante', 'comandante2']) if (claveNombre(m[campo]) === k) cambio[campo] = nuevo.nombre;
          if (Object.keys(cambio).length) guardar('mazos', { ...m, ...cambio, actualizado: ahora });
        }
      }
      return nuevo;
    },

    // Los comandantes escritos en los mazos pasan al catálogo. Se puede repetir sin duplicar.
    // Con actualizado = 1, cualquier versión que ya exista en la planilla tiene prioridad.
    migrarComandantes() {
      const d = datos();
      const claves = new Set(d.comandantes.map((c) => claveNombre(c.nombre)));
      const ids = new Set(d.comandantes.map((c) => c.id));
      const nuevos = [];
      for (const m of d.mazos) for (const nombre of [m.comandante, m.comandante2]) {
        const k = claveNombre(nombre);
        if (!k || claves.has(k)) continue;
        claves.add(k);
        const id = idComandante(nombre, ids);
        ids.add(id);
        // Con un solo comandante, los colores del mazo son los suyos.
        nuevos.push({ id, nombre: nombre.trim(), colores: m.comandante2 ? '' : ordenarColores(m.colores), archivado: false, actualizado: 1 });
      }
      if (!nuevos.length) return 0;
      encolar('comandantes', nuevos.map((c) => c.id));
      escribirDatos({ ...d, comandantes: [...d.comandantes, ...nuevos] });
      return nuevos.length;
    },

    // Solo para partidas que todavía no subieron.
    borrarPartidaPendiente(id) {
      const c = cola();
      if (!(`partidas:${id}` in c)) return false;
      delete c[`partidas:${id}`];
      delete c[`detalles:${id}`];
      const d = datos();
      d.partidas = d.partidas.filter((p) => p.id !== id);
      d.detalles = d.detalles.filter((p) => p.id !== id);
      escribirDatos(d);
      escribirCola(c);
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
      escribirCola(c);
    },

    encolarTodo() {
      const d = datos();
      for (const k of TODAS) encolar(k, d[k].map((x) => x.id));
    },

    // Saca de la cola solo lo que no cambió desde que se mandó.
    confirmar(enviados) {
      const c = cola();
      for (const [k, marca] of Object.entries(enviados)) if (c[k] === marca) delete c[k];
      escribirCola(c);
    },

    // La planilla manda, salvo en lo que sigue pendiente acá. Lo borrado en la planilla se borra acá.
    // Si vuelve sin ninguna partida pero acá había ya subidas, no se toca nada (devuelve false).
    aplicarServidor(remoto) {
      const r = normalizarDatos(remoto);
      const local = datos();
      const c = cola();
      // Un script anterior no manda las colecciones nuevas: de esas se conserva lo de acá.
      const llegan = TODAS.filter((k) => BASE.includes(k) || Array.isArray(remoto[k]));
      const siguen = new Set(r.partidas.map((p) => p.id));
      const vaciada = (k) => !r[k].length && local[k].some((x) => !(`${k}:${x.id}` in c) && (k !== 'detalles' || siguen.has(x.id)));
      if (llegan.some((k) => k !== 'mazos' && vaciada(k))) return false;
      const mezcla = { ...local };
      for (const k of llegan) {
        const pend = local[k].filter((x) => `${k}:${x.id}` in c);
        const ids = new Set(pend.map((x) => x.id));
        mezcla[k] = [...r[k].filter((x) => !ids.has(x.id)), ...pend];
      }
      // El detalle de una partida borrada se va con ella.
      const quedan = new Set(mezcla.partidas.map((p) => p.id));
      mezcla.detalles = mezcla.detalles.filter((d) => quedan.has(d.id));
      escribirDatos(mezcla);
      this.limpiarCola();
      return true;
    },

    exportar: () => ({ formato: 'contador-commander', version: 2, exportado: new Date().toISOString(), ...datos() }),

    // Suma lo que falte; de lo repetido queda lo más nuevo. Acepta copias de la versión 1.
    // Las copias salen como versión 2 para que una página anterior las rechace en vez de perder datos.
    importar(obj) {
      if (obj?.formato !== 'contador-commander') throw new Error('El archivo no es una copia del Contador Commander.');
      if (![1, 2].includes(obj.version)) throw new Error('El archivo es de una versión más nueva de la app. Actualizá la página y probá de nuevo.');
      const n = normalizarDatos(obj);
      const d = datos();
      const cuenta = {};
      const tocados = {};
      for (const k of TODAS) {
        tocados[k] = [];
        const porId = new Map(d[k].map((x) => [x.id, x]));
        for (const x of n[k]) {
          const v = porId.get(x.id);
          if (v && (k === 'partidas' || k === 'detalles' || v.actualizado >= x.actualizado)) continue;
          porId.set(x.id, x);
          tocados[k].push(x.id);
        }
        d[k] = [...porId.values()];
        cuenta[k] = tocados[k].length;
      }
      for (const k in tocados) encolar(k, tocados[k]);
      escribirDatos(d);
      this.migrarComandantes();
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
    visto: () => leer('visto', 0),
    marcarVisto: (t = Date.now()) => escribir('visto', t),
    mesa: () => leer('mesa', null),
    guardarMesa: (m) => escribir('mesa', m),
  };
}
