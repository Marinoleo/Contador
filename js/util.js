// Utilidades compartidas. Todo el texto que se muestra pasa por h(), que usa
// nodos de texto (nunca innerHTML): así lo que venga de la planilla no puede inyectar HTML.

export function h(etiqueta, props, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'estilo') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  agregar(el, hijos);
  if (props && 'value' in props && etiqueta === 'select') el.value = props.value ?? '';
  return el;
}

export function svg(etiqueta, props, ...hijos) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', etiqueta);
  for (const [k, v] of Object.entries(props || {})) if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
  agregar(el, hijos);
  return el;
}

function agregar(el, hijos) {
  for (const x of hijos) {
    if (x == null || x === false) continue;
    if (Array.isArray(x)) agregar(el, x);
    else el.append(x.nodeType ? x : document.createTextNode(String(x)));
  }
}

const ALFABETO = 'abcdefghijkmnpqrstuvwxyz23456789'; // 32 símbolos

// getRandomValues también anda sin HTTPS (randomUUID no).
export function nuevoId(prefijo) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return prefijo + '_' + Array.from(bytes, (b) => ALFABETO[b % 32]).join('');
}

export function azar(n) {
  const tope = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= tope);
  return buf[0] % n;
}

export function duracionTexto(seg) {
  const min = Math.round((seg || 0) / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

// Duración corta: «45 s», «2 min 05 s».
export function segundosTexto(seg) {
  const s = Math.round(seg || 0);
  if (s < 60) return `${s} s`;
  return s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : duracionTexto(s);
}

export const decimal = (x) => x.toLocaleString('es-AR', { maximumFractionDigits: 1 });

export function fechaTexto(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return 'Sin fecha';
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function plural(n, uno, muchos) {
  return `${n} ${n === 1 ? uno : muchos}`;
}

export const FORMAS = {
  combate: 'Combate',
  comandante: 'Daño de comandante',
  combo: 'Combo',
  veneno: 'Veneno',
  mill: 'Mill',
  efecto: 'Efecto / drenaje',
  concesion: 'Concesión',
  otro: 'Otro',
};

export const COLORES = { W: 'Blanco', U: 'Azul', B: 'Negro', R: 'Rojo', G: 'Verde', C: 'Incoloro' };
