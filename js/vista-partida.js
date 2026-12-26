// La mesa: paneles de vida orientados hacia cada jugador.
import { h, azar } from './util.js';
import { almacen, nav, nombres, dialogo, confirmar, presion, avisar, COLOR_ASIENTO } from './ui.js';
import {
  calcularEstado, registrar, deshacer, reiniciar, sugerencia, historial, vivos, DANO_LETAL, VENENO_LETAL,
} from './juego.js';

// Asientos en sentido horario desde arriba a la izquierda. [fila, columna, giro]
export const DISPOSICION = {
  2: { filas: '1fr 52px 1fr', asientos: [[1, '1/3', 180], [3, '1/3', 0]] },
  3: { filas: '1fr 52px 1fr', asientos: [[1, '1', 90], [1, '2', -90], [3, '1/3', 0]] },
  4: { filas: '1fr 52px 1fr', asientos: [[1, '1', 90], [1, '2', -90], [3, '2', -90], [3, '1', 90]] },
  5: { filas: '1fr 52px 1fr 1fr', asientos: [[1, '1', 90], [1, '2', -90], [3, '2', -90], [4, '1/3', 0], [3, '1', 90]] },
  6: { filas: '1fr 52px 1fr 1fr', asientos: [[1, '1', 90], [1, '2', -90], [3, '2', -90], [4, '2', -90], [4, '1', 90], [3, '1', 90]] },
};

const MOTIVOS = [['vida', 'Vida en 0'], ['comandante', 'Comandante'], ['veneno', 'Veneno'], ['mill', 'Mill'], ['efecto', 'Efecto'], ['concesion', 'Concedió'], ['otro', 'Otro']];
const TEXTO_CAUSA = { vida: 'vida en 0', veneno: `${VENENO_LETAL} de veneno`, comandante: `${DANO_LETAL} de comandante` };

export function vistaPartida(raiz) {
  let partida = almacen.partida();
  const n = partida.asientos.length;
  const disp = DISPOSICION[n];
  const nom = nombres();
  const nombre = (i) => (partida.asientos[i].jugadorId ? nom.jugador(partida.asientos[i].jugadorId) : `Jugador ${i + 1}`);
  const giro = (i) => disp.asientos[i][2];
  let estado;
  let relojDelta;
  let avisoFinal = false;
  let refrescarHoja = null; // hoja de contadores abierta
  let sorteando = false;

  function cambiar(nueva) {
    partida = nueva;
    try { almacen.guardarPartidaActual(partida); } catch { avisar('No se pudo guardar en el teléfono: falta espacio.'); }
    pintar();
  }
  const evento = (ev) => cambiar(registrar(partida, ev));

  // ---------- Paneles ----------
  const paneles = partida.asientos.map((a, i) => {
    const [fila, columna, g] = disp.asientos[i];
    const p = { i };
    p.vida = h('output', { class: 'vida', 'aria-label': `Vida de ${nombre(i)}` });
    p.delta = h('span', { class: 'delta', 'aria-hidden': 'true' });
    p.fichas = h('button', { class: 'fichas', onclick: () => abrirContadores(i) });
    p.menos = presion(h('button', { class: 'zona menos', 'aria-label': `Restar vida a ${nombre(i)}` }, h('span', {}, '−')), (k) => evento({ tipo: 'vida', j: i, d: -k }));
    p.mas = presion(h('button', { class: 'zona mas', 'aria-label': `Sumar vida a ${nombre(i)}` }, h('span', {}, '+')), (k) => evento({ tipo: 'vida', j: i, d: k }));
    p.turno = h('span', { class: 'le-toca' }, 'Su turno');
    p.pie = h('div', { class: 'pie' });
    p.caido = h('div', { class: 'caido' });
    p.el = h('section', { class: 'panel', 'data-asiento': i, 'aria-label': nombre(i), estilo: { 'grid-row': fila, 'grid-column': columna, '--asiento': COLOR_ASIENTO[i] } },
      h('div', { class: 'cara', 'data-giro': g },
        h('div', { class: 'cabeza' }, h('span', { class: 'nombre' }, nombre(i)), p.turno,
          a.mazoId && h('span', { class: 'mazo' }, nom.mazo(a.mazoId))),
        p.menos, p.mas, h('div', { class: 'centro' }, p.vida, p.delta), p.pie, p.caido));
    return p;
  });

  const btnTurno = h('button', { class: 'turno', onclick: () => evento({ tipo: 'turno' }) });
  const btnDeshacer = h('button', { 'aria-label': 'Deshacer', onclick: () => { avisoFinal = false; cambiar(deshacer(partida)); } }, '↶');
  const reloj = h('span', { class: 'reloj', 'aria-label': 'Duración' });
  const barra = h('div', { class: 'barra' },
    h('button', { 'aria-label': 'Menú', onclick: abrirMenu }, '☰'), btnDeshacer, btnTurno, reloj);

  raiz.replaceChildren(h('main', { class: 'mesa', estilo: { 'grid-template-rows': disp.filas } }, paneles.map((p) => p.el), barra));
  document.body.classList.add('jugando');

  function pintar() {
    estado = calcularEstado(partida);
    const ult = partida.eventos[partida.eventos.length - 1];
    paneles.forEach((p) => {
      const j = estado.jugadores[p.i];
      p.vida.textContent = j.vida;
      const reciente = ult?.tipo === 'vida' && ult.j === p.i && Date.now() - ult.t < 2000;
      p.delta.textContent = reciente ? (ult.d > 0 ? `+${ult.d}` : `−${-ult.d}`) : '';
      p.el.classList.toggle('activo', estado.activo === p.i && !j.eliminado);
      p.el.classList.toggle('eliminado', !!j.eliminado);
      p.menos.disabled = p.mas.disabled = !!j.eliminado;

      const chips = [];
      j.dano.forEach((par, de) => par.forEach((d, c) => {
        if (d) chips.push(h('b', { class: 'ficha' + (d >= DANO_LETAL ? ' letal' : ''), estilo: { '--asiento': COLOR_ASIENTO[de] }, title: `Daño de comandante de ${nombre(de)}` }, d));
      }));
      if (j.veneno) chips.push(h('b', { class: 'ficha neutra' + (j.veneno >= VENENO_LETAL ? ' letal' : '') }, `Veneno ${j.veneno}`));
      const imp = j.impuesto.filter(Boolean).map((x) => `+${x * 2}`);
      if (imp.length) chips.push(h('b', { class: 'ficha neutra' }, `Imp. ${imp.join(' ')}`));
      p.fichas.replaceChildren(...(chips.length ? chips : [document.createTextNode('Contadores')]));
      p.fichas.setAttribute('aria-label', `Contadores de ${nombre(p.i)}`);

      const s = sugerencia(estado, p.i);
      p.pie.classList.toggle('alerta', !!s);
      p.pie.replaceChildren(...(s ? [
        h('span', {}, `¿Eliminado? ${TEXTO_CAUSA[s.motivo]}`),
        h('button', { class: 'si', onclick: () => abrirEliminar(p.i, s) }, 'Sí'),
        h('button', { onclick: () => evento({ tipo: 'seguir', j: p.i }) }, 'Sigue'),
        h('button', { 'aria-label': 'Contadores', onclick: () => abrirContadores(p.i) }, '…'),
      ] : [p.fichas]));

      p.caido.replaceChildren(...(j.eliminado ? [
        h('strong', {}, 'Eliminado'),
        h('span', {}, `Turno ${j.eliminado.turno}` + (j.eliminado.por == null ? '' : ` · por ${nombre(j.eliminado.por)}`)),
        h('button', { onclick: () => { avisoFinal = false; evento({ tipo: 'revivir', j: p.i }); } }, 'Volver a la partida'),
      ] : []));
    });
    btnTurno.replaceChildren(h('b', {}, `Turno ${estado.turno}`), h('small', {}, `Juega ${nombre(estado.activo)} · pasar ▸`));
    btnTurno.setAttribute('aria-label', `Turno ${estado.turno}, juega ${nombre(estado.activo)}. Pasar turno`);
    btnDeshacer.disabled = !partida.eventos.length;
    pintarReloj();
    refrescarHoja?.();
    clearTimeout(relojDelta);
    relojDelta = setTimeout(() => paneles.forEach((p) => { p.delta.textContent = ''; }), 2000);

    const quedan = vivos(estado);
    if (quedan.length <= 1 && !avisoFinal) {
      avisoFinal = true;
      const g = quedan[0];
      dialogo({ titulo: g == null ? 'No queda nadie en pie' : `Queda ${nombre(g)}`, giro: g == null ? 0 : giro(g) }, (cerrar) => [
        h('p', {}, '¿Terminó la partida?'),
        h('div', { class: 'acciones' },
          h('button', { onclick: cerrar }, 'Todavía no'),
          h('button', { class: 'principal', onclick: () => { cerrar(); nav.ir('terminar'); } }, 'Terminar y guardar')),
      ]);
    }
  }

  function pintarReloj() {
    const min = Math.max(0, Math.floor((Date.now() - partida.inicio) / 60000));
    reloj.textContent = `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
  }

  // ---------- Hoja de contadores ----------
  function abrirContadores(i) {
    const lineas = [];
    const contador = (etiqueta, leer, ev, opc = {}) => {
      const valor = h('output', {});
      const fila = h('div', { class: 'contador', estilo: opc.color && { '--asiento': opc.color } },
        h('span', { class: 'etiqueta' }, etiqueta),
        presion(h('button', { 'aria-label': `Restar: ${etiqueta}` }, '−'), (k) => evento({ ...ev, d: -k })),
        valor,
        presion(h('button', { 'aria-label': `Sumar: ${etiqueta}` }, '+'), (k) => evento({ ...ev, d: k })));
      lineas.push(() => {
        const v = leer(estado.jugadores[i]);
        valor.textContent = opc.formato ? opc.formato(v) : v;
        fila.classList.toggle('letal', !!opc.tope && v >= opc.tope);
      });
      return fila;
    };
    const dano = [];
    for (let k = 1; k < n; k++) {
      const de = (i + k) % n;
      const dos = partida.asientos[de].partner;
      for (const c of dos ? [0, 1] : [0]) {
        dano.push(contador('Daño de ' + nombre(de) + (dos ? ` · cmd. ${c + 1}` : ''), (j) => j.dano[de][c], { tipo: 'dano', j: i, de, c }, { tope: DANO_LETAL, color: COLOR_ASIENTO[de] }));
      }
    }
    dialogo({ titulo: nombre(i), giro: giro(i), clase: 'ancho', alCerrar: () => { refrescarHoja = null; } }, (cerrar) => {
      const vida = h('strong', { class: 'vida-hoja' });
      lineas.push(() => { vida.textContent = `Vida: ${estado.jugadores[i].vida}`; });
      const cuerpo = [
        h('div', { class: 'resumen-hoja' }, vida, h('h3', {}, 'El daño de comandante también resta vida')),
        h('div', { class: 'grilla' }, dano,
          contador('Veneno', (j) => j.veneno, { tipo: 'veneno', j: i }, { tope: VENENO_LETAL }),
          (partida.asientos[i].partner ? [0, 1] : [0]).map((c) => contador('Impuesto' + (partida.asientos[i].partner ? ` · cmd. ${c + 1}` : ''),
            (j) => j.impuesto[c], { tipo: 'impuesto', j: i, c }, { formato: (v) => `+${v * 2}` }))),
        h('div', { class: 'acciones' },
          !estado.jugadores[i].eliminado && h('button', { class: 'peligro', onclick: () => { cerrar(); abrirEliminar(i, null); } }, 'Marcar eliminado…'),
          h('button', { class: 'principal', onclick: cerrar }, 'Listo')),
      ];
      refrescarHoja = () => lineas.forEach((f) => f());
      refrescarHoja();
      return cuerpo;
    });
  }

  // ---------- Eliminación ----------
  function abrirEliminar(i, s) {
    let motivo = s?.motivo || 'otro';
    dialogo({ titulo: `¿Quién eliminó a ${nombre(i)}?`, giro: giro(i), clase: 'ancho' }, (cerrar) => {
      const elegir = (por) => { cerrar(); evento({ tipo: 'eliminar', j: i, por, motivo }); };
      const motivos = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Motivo' }, MOTIVOS.map(([v, t]) =>
        h('button', { 'aria-pressed': String(v === motivo), onclick: (e) => {
          motivo = v;
          for (const b of motivos.children) b.setAttribute('aria-pressed', String(b === e.target));
        } }, t)));
      return [
        h('h3', {}, 'Motivo'), motivos,
        h('h3', {}, 'Tocá quién lo eliminó para confirmar'),
        h('div', { class: 'opciones' },
          partida.asientos.map((_, k) => k !== i && h('button', { class: 'jugador' + (s?.por === k ? ' sugerido' : ''), estilo: { '--asiento': COLOR_ASIENTO[k] }, onclick: () => elegir(k) },
            nombre(k), s?.por === k && h('small', {}, 'sugerido'))),
          h('button', { onclick: () => elegir(null) }, 'Nadie / por su cuenta')),
      ];
    });
  }

  // ---------- Sorteo ----------
  function sortear() {
    if (sorteando) return;
    const candidatos = vivos(estado);
    const elegido = candidatos[azar(candidatos.length)];
    const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let pasos = quieto ? 0 : candidatos.length * 2 + candidatos.indexOf(elegido);
    let k = 0;
    sorteando = true;
    const paso = () => {
      paneles.forEach((p) => p.el.classList.toggle('sorteo', p.i === candidatos[k % candidatos.length] && pasos >= 0));
      k++;
      if (pasos-- > 0) { setTimeout(paso, 110); return; }
      sorteando = false;
      paneles.forEach((p) => p.el.classList.remove('sorteo'));
      if (!paneles[0].el.isConnected) return;
      evento({ tipo: 'empieza', j: elegido });
    };
    paso();
  }

  function abrirEmpieza() {
    dialogo({ titulo: '¿Quién empieza?' }, (cerrar) => [
      h('button', { class: 'principal grande', onclick: () => { cerrar(); sortear(); } }, 'Sortear'),
      h('h3', {}, 'O elegilo'),
      h('div', { class: 'opciones' }, partida.asientos.map((_, k) =>
        h('button', { class: 'jugador', estilo: { '--asiento': COLOR_ASIENTO[k] }, onclick: () => { cerrar(); evento({ tipo: 'empieza', j: k }); } }, nombre(k)))),
    ]);
  }

  // ---------- Menú ----------
  function abrirMenu() {
    dialogo({ titulo: 'Partida en curso' }, (cerrar) => {
      const y = (fn) => () => { cerrar(); fn(); };
      const turno = h('output', {}, estado.turno);
      const ajustar = (d) => { evento({ tipo: 'ajusteTurno', d }); turno.textContent = estado.turno; };
      return h('div', { class: 'menu' },
        h('button', { class: 'principal', onclick: y(() => nav.ir('terminar')) }, 'Terminar y guardar'),
        h('button', { onclick: y(abrirHistorial) }, 'Historial'),
        h('button', { onclick: y(abrirEmpieza) }, 'Quién empieza'),
        h('div', { class: 'contador' }, h('span', { class: 'etiqueta' }, 'Corregir turno'),
          h('button', { 'aria-label': 'Un turno menos', onclick: () => estado.turno > 1 && ajustar(-1) }, '−'), turno,
          h('button', { 'aria-label': 'Un turno más', onclick: () => ajustar(1) }, '+')),
        h('button', { onclick: y(() => confirmar({ titulo: 'Reiniciar partida', texto: 'Se vuelve a empezar con los mismos jugadores. Lo anotado hasta ahora se pierde.', si: 'Reiniciar', peligro: true }, () => {
          avisoFinal = false;
          cambiar(reiniciar(partida));
          abrirEmpieza();
        })) }, 'Reiniciar'),
        h('button', { onclick: y(() => confirmar({ titulo: 'Salir sin guardar', texto: 'La partida se descarta y no cuenta para las estadísticas.', si: 'Descartar', peligro: true }, () => {
          almacen.guardarPartidaActual(null);
          nav.ir('jugar');
        })) }, 'Salir sin guardar'),
        h('small', {}, textoPantalla()));
    });
  }

  function abrirHistorial() {
    const l = historial(partida, nombre);
    dialogo({ titulo: 'Historial' }, () => (l.length
      ? h('ol', { class: 'historial' }, l.map((x) => h('li', {}, h('time', {}, new Date(x.t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })), h('span', {}, x.texto))))
      : h('p', {}, 'Todavía no pasó nada.')));
  }

  // ---------- Pantalla encendida ----------
  let traba = null;
  let pantalla = 'wakeLock' in navigator ? 'pidiendo' : 'no';
  const textoPantalla = () => (pantalla === 'si' ? 'La pantalla queda encendida mientras juegan.'
    : 'Este navegador no deja mantener la pantalla encendida: subí el tiempo de bloqueo del teléfono.');
  async function trabarPantalla() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || (traba && !traba.released)) return;
    try {
      const t = await navigator.wakeLock.request('screen');
      if (cerrada) { t.release(); return; }
      traba = t;
      pantalla = 'si';
    } catch { pantalla = 'no'; } // batería baja, sin permiso…
  }
  let cerrada = false;
  const alVolver = () => { trabarPantalla(); pintarReloj(); };
  document.addEventListener('visibilitychange', alVolver);
  // Algunos navegadores solo lo permiten después de un toque.
  document.addEventListener('pointerup', trabarPantalla);
  const tic = setInterval(pintarReloj, 10000);

  avisoFinal = vivos(calcularEstado(partida)).length <= 1; // al volver a una partida ya definida, no insistir
  pintar();
  trabarPantalla();
  if (!partida.eventos.length) abrirEmpieza();

  return () => {
    cerrada = true;
    clearInterval(tic);
    clearTimeout(relojDelta);
    document.removeEventListener('visibilitychange', alVolver);
    document.removeEventListener('pointerup', trabarPantalla);
    traba?.release().catch(() => {});
    document.body.classList.remove('jugando');
  };
}
