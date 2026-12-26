import { h, plural } from './util.js';
import { almacen, sync, nav, alSincronizar } from './ui.js';
import { vistaPartida } from './vista-partida.js';
import { vistaJugar, vistaTerminar } from './vista-jugar.js';
import { vistaEstadisticas } from './vista-estadisticas.js';
import { vistaJugadores, vistaAjustes } from './vista-datos.js';

const VISTAS = { jugar: vistaJugar, partida: vistaPartida, terminar: vistaTerminar, jugadores: vistaJugadores, estadisticas: vistaEstadisticas, ajustes: vistaAjustes };
const PESTANAS = [['jugar', 'Jugar'], ['jugadores', 'Jugadores'], ['estadisticas', 'Estadísticas'], ['ajustes', 'Ajustes']];

const app = document.getElementById('app');
const raiz = h('div', { id: 'vista' });
const franja = h('button', { class: 'franja', onclick: () => nav.ir('ajustes') });
const pie = h('nav', { class: 'pestanas', 'aria-label': 'Secciones' });
app.replaceChildren(franja, raiz, pie);

let limpiar = null;

function pintarFranja() {
  const c = almacen.config();
  const p = almacen.partidasPendientes();
  const total = almacen.pendientes();
  const e = sync.estado;
  franja.textContent = !c.url ? 'Modo local'
    : (total ? (p ? `${plural(p, 'partida pendiente', 'partidas pendientes')} de subir` : `${plural(total, 'cambio pendiente', 'cambios pendientes')} de subir`) : 'Todo sincronizado')
      + (e.sincronizando ? ' · subiendo…' : e.error ? ' · con problemas' : '');
  franja.classList.toggle('pendiente', !!c.url && (total > 0 || !!e.error));
}

nav.ir = (vista) => {
  const enCurso = almacen.partida();
  if ((vista === 'partida' || vista === 'terminar') && !enCurso) vista = 'jugar';
  if (vista === 'jugar' && enCurso) vista = 'partida';
  limpiar?.();
  const enMesa = vista === 'partida' || vista === 'terminar';
  franja.hidden = pie.hidden = enMesa;
  pie.replaceChildren(...PESTANAS.map(([v, t]) => h('button', { 'aria-current': v === vista && 'page', onclick: () => nav.ir(v) }, t)));
  limpiar = VISTAS[vista](raiz) || null;
  pintarFranja();
  scrollTo(0, 0);
};

alSincronizar(pintarFranja);
nav.ir('jugar');

const intentar = () => { if (almacen.config().url && navigator.onLine !== false) sync.sincronizar(); };
addEventListener('online', intentar);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') intentar(); });
setInterval(() => { if (almacen.pendientes() && document.visibilityState === 'visible') intentar(); }, 60000);
intentar();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
