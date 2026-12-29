// Catálogo de comandantes: nombres, colores y consulta a Scryfall.
// Los mazos siguen guardando el NOMBRE del comandante (así las versiones anteriores de la
// página y del script no pierden nada); el catálogo se vincula por ese nombre, sin
// distinguir mayúsculas ni tildes.

export const claveNombre = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[‘’`´]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

// Id derivado del nombre: dos teléfonos que cargan el mismo comandante generan el mismo id.
export function idComandante(nombre, usados = new Set()) {
  for (let intento = 0; ; intento++) {
    const s = claveNombre(nombre) + (intento ? `#${intento}` : '');
    let a = 0xdeadbeef;
    let b = 0x41c6ce57;
    for (const c of s) {
      a = Math.imul(a ^ c.codePointAt(0), 2654435761);
      b = Math.imul(b ^ c.codePointAt(0), 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    const id = 'c_' + (b >>> 0).toString(36).padStart(7, '0') + (a >>> 0).toString(36).padStart(7, '0');
    if (!usados.has(id)) return id;
  }
}

export const ordenarColores = (cs) => {
  const r = [...'WUBRG'].filter((c) => cs.includes(c)).join('');
  return r || (cs.includes('C') ? 'C' : '');
};

// Identidad de un mazo con uno o dos comandantes. '' si falta el dato de alguno.
export function unirColores(lista) {
  if (!lista.length || lista.some((c) => !c)) return '';
  return ordenarColores(lista.join(''));
}

// Lista pegada, uno por línea. Tolera la cantidad adelante («1 » o «1x »).
export function leerLista(texto) {
  const vistos = new Set();
  return texto.split(/\r?\n/).map((l) => l.replace(/^\s*\d+x?\s+/i, '').replace(/\s+/g, ' ').trim().slice(0, 100)).filter((n) => {
    const k = claveNombre(n);
    if (!k || vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

// Scryfall permite hasta 2 búsquedas por nombre por segundo y pide no insistir ante un 429.
export const PAUSA_SCRYFALL = 600;
const CASTIGO = 60000;

export function crearBuscador({ fetch: pedir, esperar = (ms) => new Promise((r) => setTimeout(r, ms)), ahora = Date.now }) {
  let turno = Promise.resolve();
  let ultimo = -Infinity;
  let bloqueadoHasta = 0;

  async function consultar(modo, nombre) {
    if (ahora() < bloqueadoHasta) throw new Error('limite');
    const falta = ultimo + PAUSA_SCRYFALL - ahora();
    if (falta > 0) await esperar(falta);
    ultimo = ahora();
    let r;
    // Solo viaja el nombre de la carta. Es un GET simple: sin cookies y sin datos del grupo.
    try {
      r = await pedir(`https://api.scryfall.com/cards/named?${modo}=${encodeURIComponent(nombre)}`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch { throw new Error('red'); }
    if (r.status === 429) { bloqueadoHasta = ahora() + CASTIGO; throw new Error('limite'); }
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('red');
    let carta;
    try { carta = await r.json(); } catch { throw new Error('red'); }
    if (!carta?.name || !Array.isArray(carta.color_identity)) return null;
    return { nombre: String(carta.name), colores: ordenarColores(carta.color_identity.join('') || 'C') };
  }

  // { nombre, colores }, null si no existe, o error 'red' / 'limite'. De a una por vez.
  return function buscar(nombre) {
    const r = turno.then(async () => (await consultar('exact', nombre)) || consultar('fuzzy', nombre));
    turno = r.catch(() => {});
    return r;
  };
}
