// Sincronización con el Apps Script.
// - POST con cuerpo text/plain: es una "petición simple", el navegador no manda el
//   preflight OPTIONS (que Apps Script no sabe contestar).
// - La clave viaja en el cuerpo, nunca en la URL.
// - Reintentar es seguro: el servidor ignora los ids de partida que ya tiene.

export const LOTE = 40;
export const ESQUEMA = 2; // versión del script que entiende comandantes y detalle por turno
const NUEVAS = ['comandantes', 'detalles'];

export const MENSAJES = {
  red: 'No pude conectarme. Si tenés internet, revisá que la dirección termine en /exec y que la implementación permita el acceso a «Cualquier persona».',
  clave: 'La clave del grupo no es correcta.',
  sin_clave: 'El script todavía no tiene la clave: falta la propiedad CLAVE_GRUPO (mínimo 8 caracteres).',
  viejo: 'El script de la planilla es de una versión anterior: no puede guardar el tiempo y el daño por turno ni el catálogo de comandantes. Las partidas se guardan igual, y lo demás queda en este teléfono hasta que se actualice el script (README, «Actualizar a una versión nueva»). No se pierde nada, pero no borres los datos de la página.',
  ocupado: 'La planilla está ocupada. Se reintenta solo.',
  respuesta: 'La dirección respondió algo inesperado. Revisá que sea la del Apps Script y que termine en /exec.',
  vacia: 'La planilla volvió sin datos que antes tenía. Por las dudas no borré nada de este teléfono. Si la vaciaste sin querer, usá «Volver a subir todo».',
};

export function urlValida(url) {
  try {
    const u = new URL(url);
    if (u.search || u.hash || u.username) return false;
    if (u.protocol === 'http:' && u.hostname === 'localhost') return true; // pruebas
    return u.protocol === 'https:' && u.hostname === 'script.google.com' && u.pathname.endsWith('/exec');
  } catch { return false; }
}

export function crearSync({ almacen, fetch: pedir, alCambiar = () => {}, espera = 45000 }) {
  let enCurso = null;
  const estado = { sincronizando: false, error: '', mensaje: '', ultima: null, rechazadas: [], scriptViejo: false };

  async function llamar(cuerpo, url) {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), espera);
    try {
      const r = await pedir(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(cuerpo),
        redirect: 'follow',
        credentials: 'omit',
        signal: corte.signal,
      });
      const crudo = await r.text();
      try { return JSON.parse(crudo); } catch { return { ok: false, error: 'respuesta' }; }
    } catch {
      return { ok: false, error: 'red' };
    } finally {
      clearTimeout(reloj);
    }
  }

  async function ciclo() {
    const rechazadas = [];
    const intentadas = new Set();
    almacen.limpiarCola();
    for (;;) {
      const { url, clave } = almacen.config();
      const cola = almacen.cola();
      const datos = almacen.datos();
      const enviados = {};
      const tomar = (k, max = Infinity, listo = () => true) => datos[k].filter((x) => {
        const id = `${k}:${x.id}`;
        if (!(id in cola) || intentadas.has(id + cola[id]) || max <= 0 || !listo(x)) return false;
        max--;
        enviados[id] = cola[id];
        intentadas.add(id + cola[id]);
        return true;
      });
      const cuerpo = { accion: 'sincronizar', version: ESQUEMA, clave, jugadores: tomar('jugadores'), mazos: tomar('mazos'), comandantes: tomar('comandantes'), partidas: tomar('partidas', LOTE) };
      // Un detalle solo viaja con su partida o después de ella.
      cuerpo.detalles = tomar('detalles', LOTE, (x) => !(`partidas:${x.id}` in cola) || `partidas:${x.id}` in enviados);
      const r = await llamar(cuerpo, url);
      // Si mientras tanto cambiaron la planilla de destino, esta respuesta ya no sirve.
      if (almacen.config().url !== url) return { error: 'red' };
      if (!r || !r.ok) return { error: MENSAJES[r?.error] ? r.error : 'respuesta', detalle: r?.mensaje };
      // El script anterior contesta «ok» pero ignora lo que no conoce: eso sigue pendiente.
      const viejo = !(r.esquema >= ESQUEMA);
      if (viejo) for (const k of Object.keys(enviados)) if (NUEVAS.includes(k.split(':')[0])) delete enviados[k];
      estado.scriptViejo = viejo;
      for (const x of r.rechazadas || []) {
        rechazadas.push(x);
        delete enviados[`${x.tipo}:${x.id}`];
      }
      almacen.confirmar(enviados);
      if (!almacen.aplicarServidor(r)) return { error: 'vacia' };
      almacen.migrarComandantes(); // mazos que llegaron de un teléfono con la página anterior
      const c = almacen.cola();
      if (!Object.keys(c).some((k) => !intentadas.has(k + c[k]) && !(viejo && NUEVAS.includes(k.split(':')[0])))) return { rechazadas };
    }
  }

  function sincronizar() {
    if (enCurso) return enCurso;
    if (!almacen.config().url) return Promise.resolve(estado);
    estado.sincronizando = true;
    alCambiar(estado);
    enCurso = ciclo().catch((e) => ({ error: 'respuesta', detalle: String(e?.message || e) })).then((r) => {
      enCurso = null;
      estado.sincronizando = false;
      estado.error = r.error || '';
      estado.mensaje = r.error ? MENSAJES[r.error] + (r.detalle ? ` (${r.detalle})` : '') : '';
      if (!r.error) { estado.ultima = Date.now(); estado.rechazadas = r.rechazadas; }
      alCambiar(estado);
      return estado;
    });
    return enCurso;
  }

  return { sincronizar, estado };
}
