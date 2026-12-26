// Jugadores y mazos, y Ajustes.
import { h, plural } from './util.js';
import { almacen, sync, nombres, campo, puntosColor, editarJugador, editarMazo, avisar, confirmar, alSincronizar } from './ui.js';
import { urlValida } from './sync.js';

let verArchivados = false;

export function vistaJugadores(raiz) {
  function dibujar() {
    const d = almacen.datos();
    const n = nombres(d);
    const visibles = (l) => l.filter((x) => verArchivados || !x.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre));
    const hayArchivados = [...d.jugadores, ...d.mazos].some((x) => x.archivado);
    raiz.replaceChildren(h('main', { class: 'pagina' },
      h('h1', {}, 'Jugadores y mazos'),
      h('div', { class: 'cabecera' }, h('h2', {}, 'Jugadores'), h('button', { onclick: () => editarJugador(null, dibujar) }, 'Agregar jugador')),
      d.jugadores.length ? h('ul', { class: 'fichero' }, visibles(d.jugadores).map((j) => h('li', {}, h('button', { onclick: () => editarJugador(j, dibujar) },
        h('strong', {}, j.nombre), h('small', {}, plural(d.mazos.filter((m) => m.duenoId === j.id && !m.archivado).length, 'mazo', 'mazos') + (j.archivado ? ' · archivado' : '')))))) : h('p', { class: 'nota' }, 'Agregá a la gente del grupo para guardar partidas.'),
      h('div', { class: 'cabecera' }, h('h2', {}, 'Mazos'), h('button', { onclick: () => editarMazo(null, dibujar) }, 'Agregar mazo')),
      d.mazos.length ? h('ul', { class: 'fichero' }, visibles(d.mazos).map((m) => h('li', {}, h('button', { onclick: () => editarMazo(m, dibujar) },
        h('strong', {}, m.nombre, ' ', puntosColor(m.colores)),
        h('small', {}, [[m.comandante, m.comandante2].filter(Boolean).join(' + '), m.duenoId && `de ${n.jugador(m.duenoId)}`, m.archivado && 'archivado'].filter(Boolean).join(' · ')))))) : h('p', { class: 'nota' }, 'Con los mazos cargados vas a ver el winrate de cada uno. Cualquiera puede usar el mazo de otro.'),
      hayArchivados && h('label', { class: 'casilla' }, h('input', { type: 'checkbox', checked: verArchivados, onchange: (e) => { verArchivados = e.target.checked; dibujar(); } }), 'Mostrar archivados')));
  }
  dibujar();
  return alSincronizar((e) => { if (!e.sincronizando) dibujar(); });
}

function descargar(nombre, contenido) {
  const archivo = new File([contenido], nombre, { type: 'application/json' });
  // En iPhone, una app instalada no siempre puede descargar: ahí se usa «Compartir».
  if (navigator.standalone && navigator.canShare?.({ files: [archivo] })) {
    navigator.share({ files: [archivo] }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(archivo);
  h('a', { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function vistaAjustes(raiz) {
  const estado = h('div', { class: 'estado-sync' });
  function pintarEstado() {
    const c = almacen.config();
    const e = sync.estado;
    const p = almacen.partidasPendientes();
    const otros = almacen.pendientes() - p;
    estado.replaceChildren(
      h('strong', {}, !c.url ? 'Modo local: todo queda en este teléfono.' : e.sincronizando ? 'Sincronizando…' : e.error ? 'No se pudo sincronizar' : e.ultima ? `Sincronizado a las ${new Date(e.ultima).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : 'Conectado a la planilla'),
      h('span', { id: 'pendientes' }, `${plural(p, 'partida', 'partidas')} sin subir` + (otros ? ` y ${plural(otros, 'cambio', 'cambios')} de jugadores o mazos` : '')),
      e.error && c.url ? h('p', { class: 'advertencia' }, e.mensaje) : '',
      ...(c.url ? e.rechazadas : []).map((r) => h('p', { class: 'advertencia' }, `La planilla rechazó un dato (${r.id}): ${r.motivo}`)));
  }

  const c = almacen.config();
  const url = h('input', { type: 'url', id: 'url', value: c.url, placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
  const clave = h('input', { type: 'password', id: 'clave', value: c.clave, autocomplete: 'off' });
  const archivo = h('input', { type: 'file', accept: '.json,application/json', class: 'oculto', 'aria-label': 'Archivo para importar', onchange: async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = almacen.importar(JSON.parse(await f.text()));
      avisar(`Importado: ${plural(r.partidas, 'partida', 'partidas')}, ${plural(r.jugadores, 'jugador', 'jugadores')} y ${plural(r.mazos, 'mazo', 'mazos')}.`);
      pintarEstado();
      sync.sincronizar();
    } catch (err) {
      avisar(err instanceof SyntaxError ? 'El archivo no se puede leer.' : err.message);
    }
  } });

  raiz.replaceChildren(h('main', { class: 'pagina' },
    h('h1', {}, 'Ajustes'),
    estado,
    h('h2', {}, 'Planilla del grupo'),
    h('p', { class: 'nota' }, 'Pedile estos dos datos a quien armó la planilla. Sin esto, la app anda igual y guarda todo acá.'),
    h('form', { onsubmit: async (e) => {
      e.preventDefault();
      const u = url.value.trim();
      if (!urlValida(u)) return avisar('La dirección tiene que ser de script.google.com y terminar en /exec.');
      if (!clave.value.trim()) return avisar('Falta la clave del grupo.');
      almacen.guardarConfig({ url: u, clave: clave.value.trim() });
      await sync.sincronizar();
      const r = await sync.sincronizar(); // por si había otra en curso con los datos viejos
      avisar(r.error ? r.mensaje : 'Conectado. Todo sincronizado.');
    } },
    campo('Dirección del script', url),
    campo('Clave del grupo', clave, 'Se guarda solo en este teléfono.'),
    h('label', { class: 'casilla' }, h('input', { type: 'checkbox', onchange: (e) => { clave.type = e.target.checked ? 'text' : 'password'; } }), 'Mostrar clave'),
    h('div', { class: 'acciones' },
      h('button', { type: 'button', onclick: () => confirmar({ titulo: 'Desconectar', texto: 'Los datos quedan en este teléfono, pero dejan de sincronizarse.', si: 'Desconectar' }, () => {
        almacen.guardarConfig({ url: '', clave: '' });
        url.value = clave.value = '';
        pintarEstado();
      }) }, 'Desconectar'),
      h('button', { class: 'principal' }, 'Guardar y probar'))),
    h('div', { class: 'acciones' },
      h('button', { onclick: () => (almacen.config().url ? sync.sincronizar() : avisar('Primero cargá la dirección y la clave.')) }, 'Sincronizar ahora'),
      h('button', { onclick: () => confirmar({ titulo: 'Volver a subir todo', texto: 'Manda a la planilla todo lo que hay en este teléfono. Lo que ya está no se duplica; lo que se haya borrado en la planilla vuelve a aparecer.', si: 'Subir todo' }, () => { almacen.encolarTodo(); pintarEstado(); sync.sincronizar(); }) }, 'Volver a subir todo')),
    h('h2', {}, 'Copia de seguridad'),
    h('p', { class: 'nota' }, 'El archivo incluye jugadores, mazos y partidas. No incluye la clave.'),
    h('div', { class: 'acciones' },
      h('button', { onclick: () => descargar(`contador-commander-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(almacen.exportar(), null, 2)) }, 'Exportar'),
      h('button', { onclick: () => archivo.click() }, 'Importar'), archivo)));
  pintarEstado();
  return alSincronizar(pintarEstado);
}
