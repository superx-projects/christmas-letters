import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, getDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig, APPS_SCRIPT_URL } from "./config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

const params = new URLSearchParams(window.location.search);
const cartaId = params.get('id') || '';

const CACHE_KEY = 'superx_carta_catalogo_v1';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutos

let cartaData = null;
let catalogo = [];
let seleccionados = [];

// Estado del minijuego de duendes y barra de progreso
let puntosDuendes = 0;
let juegoActivo = false;
let spawnTimer = null;
let animFrame = null;
let duendes = [];

let progresoTimer = null;
let progresoActual = 0;
let productosPendientes = null;

function mostrarPop(x, y, texto) {
  const arenaEl = document.getElementById('duendesArena');
  if (!arenaEl) return;

  const pop = document.createElement('span');
  pop.className = 'duende-pop';
  pop.textContent = texto || '+1';
  pop.style.left = `${x}px`;
  pop.style.top = `${y}px`;
  arenaEl.appendChild(pop);

  setTimeout(() => {
    if (pop.parentNode) pop.parentNode.removeChild(pop);
  }, 550);
}

function crearDuende() {
  const arenaEl = document.getElementById('duendesArena');
  const scoreEl = document.getElementById('duendesScore');
  if (!juegoActivo || !arenaEl) return;

  const anchoArena = arenaEl.clientWidth || 320;
  const altoArena = arenaEl.clientHeight || 200;
  const size = window.innerWidth <= 600 ? 42 : 46;

  const desdeIzquierda = Math.random() < 0.5;
  const x = desdeIzquierda ? -size : anchoArena;
  const baseY = Math.max(8, Math.random() * (altoArena - size - 8));
  const velX = (desdeIzquierda ? 1 : -1) * (1.7 + Math.random() * 1.8);
  const faseY = Math.random() * Math.PI * 2;

  const el = document.createElement('div');
  el.className = 'duende-sprite';
  el.textContent = '🧝';
  el.style.left = `${x}px`;
  el.style.top = `${baseY}px`;

  const duende = {
    el,
    x,
    y: baseY,
    baseY,
    velX,
    faseY,
    size,
    atrapado: false
  };

  const atrapar = (ev) => {
    ev.preventDefault();
    if (duende.atrapado) return;
    duende.atrapado = true;
    puntosDuendes += 1;
    if (scoreEl) scoreEl.textContent = String(puntosDuendes);
    mostrarPop(duende.x, duende.y, '+1');
    if (el.parentNode) el.parentNode.removeChild(el);
  };

  el.addEventListener('pointerdown', atrapar);
  arenaEl.appendChild(el);
  duendes.push(duende);
}

function actualizarDuendes() {
  const arenaEl = document.getElementById('duendesArena');
  if (!juegoActivo || !arenaEl) return;

  const anchoArena = arenaEl.clientWidth || 320;
  const size = window.innerWidth <= 600 ? 42 : 46;

  for (let i = duendes.length - 1; i >= 0; i--) {
    const d = duendes[i];
    if (d.atrapado) {
      duendes.splice(i, 1);
      continue;
    }

    d.x += d.velX;
    d.faseY += 0.08;
    d.y = d.baseY + Math.sin(d.faseY) * 12;

    d.el.style.left = `${d.x}px`;
    d.el.style.top = `${d.y}px`;

    const salio = (d.velX > 0 && d.x > anchoArena + size) || (d.velX < 0 && d.x < -size * 2);
    if (salio) {
      if (d.el.parentNode) d.el.parentNode.removeChild(d.el);
      duendes.splice(i, 1);
    }
  }

  animFrame = requestAnimationFrame(actualizarDuendes);
}

function setProgresoCarga(pct, textoEstado) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  progresoActual = clamped;

  const fillEl = document.getElementById('cargaProgresoFill');
  const pctEl = document.getElementById('cargaPorcentajeTexto');
  const txtEl = document.getElementById('cargaEstadoTexto');

  if (fillEl) fillEl.style.width = `${clamped}%`;
  if (pctEl) pctEl.textContent = `${clamped}%`;
  if (txtEl && textoEstado) txtEl.textContent = textoEstado;
}

function iniciarSimulacionProgreso() {
  detenerSimulacionProgreso();
  setProgresoCarga(8, 'Consultando el taller de Santa...');

  progresoTimer = setInterval(() => {
    if (progresoActual < 88) {
      const paso = progresoActual < 45 ? 7 : 3;
      setProgresoCarga(progresoActual + paso, 'Trayendo regalos desde el Polo Norte...');
    }
  }, 900);
}

function detenerSimulacionProgreso() {
  if (progresoTimer) {
    clearInterval(progresoTimer);
    progresoTimer = null;
  }
}

function marcarTrineoListo(lista) {
  detenerSimulacionProgreso();
  productosPendientes = lista;
  setProgresoCarga(100, '¡Todos los regalos llegaron al taller!');

  const bannerEl = document.getElementById('duendesListoBanner');
  if (bannerEl) {
    bannerEl.style.display = 'flex';
  }
}

function entrarALlenarTrineo() {
  const lista = Array.isArray(productosPendientes) ? productosPendientes : catalogo;
  detenerMinijuego();
  renderCatalogo(lista.slice(0, 40));
}

function iniciarMinijuego() {
  const boxEl = document.getElementById('duendesLoaderBox');
  const arenaEl = document.getElementById('duendesArena');
  const scoreEl = document.getElementById('duendesScore');
  const bannerEl = document.getElementById('duendesListoBanner');
  if (!boxEl || !arenaEl || juegoActivo) return;

  juegoActivo = true;
  puntosDuendes = 0;
  if (scoreEl) scoreEl.textContent = '0';
  if (bannerEl) bannerEl.style.display = 'none';
  arenaEl.innerHTML = '';
  duendes = [];
  boxEl.style.display = 'block';

  crearDuende();
  spawnTimer = setInterval(() => {
    if (duendes.length < 4) crearDuende();
  }, 900);

  animFrame = requestAnimationFrame(actualizarDuendes);
}

function detenerMinijuego() {
  juegoActivo = false;
  detenerSimulacionProgreso();
  if (spawnTimer) {
    clearInterval(spawnTimer);
    spawnTimer = null;
  }
  if (animFrame) {
    cancelAnimationFrame(animFrame);
    animFrame = null;
  }
  const boxEl = document.getElementById('duendesLoaderBox');
  const bannerEl = document.getElementById('duendesListoBanner');
  if (bannerEl) bannerEl.style.display = 'none';
  if (boxEl) boxEl.style.display = 'none';
}

function leerCacheCatalogo() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.productos) || !parsed.productos.length) return null;
    const vigente = (Date.now() - (parsed.guardadoEn || 0)) < CACHE_TTL_MS;
    return { productos: parsed.productos, vigente };
  } catch (e) {
    return null;
  }
}

function guardarCacheCatalogo(productos) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      guardadoEn: Date.now(),
      productos
    }));
  } catch (e) {}
}

async function iniciar() {
  if (cartaId.length !== 12) {
    document.body.innerHTML = '<p style="text-align:center;margin-top:60px;">Enlace mágico no válido.</p>';
    return;
  }

  const snap = await getDoc(doc(db, 'cartas_navidad', cartaId));
  if (!snap.exists()) {
    document.body.innerHTML = '<p style="text-align:center;margin-top:60px;">No encontramos esta carta.</p>';
    return;
  }

  cartaData = snap.data();
  seleccionados = cartaData.items || [];

  if (cartaData.estado !== 'armando') {
    mostrarPantallaEnviada();
    return;
  }

  document.getElementById('saludoCarta').textContent =
    `Hola Papá Noel, soy ${cartaData.nombre_nino}. Este año me porté muy bien y me gustaría pedirte:`;
  document.getElementById('mensajeNino').value = cartaData.mensaje_nino || '';
  document.getElementById('mainApp').style.display = 'block';

  renderCarta();
  await cargarCatalogo();
}

async function cargarCatalogo() {
  const cache = leerCacheCatalogo();
  const grid = document.getElementById('productsGrid');

  if (cache && cache.vigente) {
    catalogo = cache.productos;
    productosPendientes = catalogo;
    detenerMinijuego();
    renderCatalogo(catalogo.slice(0, 40));
    return;
  }

  grid.innerHTML = '';
  productosPendientes = null;
  iniciarMinijuego();
  iniciarSimulacionProgreso();

  try {
    const res = await fetch(APPS_SCRIPT_URL);
    const data = await res.json();
    catalogo = data.productos || [];
    if (catalogo.length) {
      guardarCacheCatalogo(catalogo);
    }
    marcarTrineoListo(catalogo);
  } catch (e) {
    detenerSimulacionProgreso();
    if (cache && cache.productos && cache.productos.length) {
      catalogo = cache.productos;
      marcarTrineoListo(catalogo);
    } else {
      detenerMinijuego();
      grid.innerHTML =
        '<p style="color:#fca5a5;">No se pudo conectar con el taller. Recargá la página.</p>';
    }
  }
}

function calcularTotal() {
  return seleccionados.reduce((acc, it) => acc + (Number(it.precio) * Number(it.cantidad)), 0);
}

function actualizarTrineo() {
  const total = calcularTotal();
  const max = Number(cartaData.presupuesto_max);
  const ratio = total / max;
  const pct = Math.min(100, Math.round(ratio * 100));

  const sack = document.getElementById('sackIcon');
  const fill = document.getElementById('meterFill');
  const title = document.getElementById('sleighTitle');
  const desc = document.getElementById('sleighDesc');

  fill.style.width = `${pct}%`;
  sack.classList.remove('heavy');

  if (seleccionados.length === 0) {
    sack.style.transform = 'scale(0.9)';
    fill.style.background = '#38bdf8';
    title.textContent = 'El saco de Papá Noel está vacío';
    desc.textContent = 'Buscá tus regalos favoritos y sumalos a tu carta.';
  } else if (ratio < 0.45) {
    sack.style.transform = 'scale(1.05)';
    fill.style.background = 'linear-gradient(90deg, #38bdf8, #4ade80)';
    title.textContent = '¡Todavía entra mucha magia en el saco!';
    desc.textContent = 'El trineo está re liviano, podés seguir agregando deseos si querés.';
  } else if (ratio <= 1.0) {
    sack.style.transform = 'scale(1.25)';
    fill.style.background = 'linear-gradient(90deg, #4ade80, #ffc400)';
    title.textContent = '¡El saco está casi lleno y listo para volar!';
    desc.textContent = '¡Excelente elección! Los renos pueden llevar todo perfectamente.';
  } else {
    sack.classList.add('heavy');
    fill.style.background = '#ef4444';
    title.textContent = '¡Uy! El saco quedó demasiado pesado para los renos';
    desc.textContent = 'Sacá algún regalo de la lista para que el trineo pueda despegar.';
  }

  const btnSend = document.getElementById('btnEnviarCarta');
  btnSend.disabled = !(seleccionados.length > 0 && ratio <= 1.0);
}

function renderCatalogo(lista) {
  const grid = document.getElementById('productsGrid');
  if (!lista.length) {
    grid.innerHTML = '<p style="color:#94a3b8;font-size:13px;">No encontramos regalos con ese nombre.</p>';
    return;
  }
  const totalActual = calcularTotal();
  const max = Number(cartaData.presupuesto_max);

  grid.innerHTML = '';
  lista.forEach((prod) => {
    const excederia = (totalActual + prod.precio) > max;
    const card = document.createElement('div');
    card.className = 'prod-item';
    card.innerHTML = `
      <div>
        <img src="${prod.imagen || ''}" alt="" loading="lazy">
        <div class="prod-title">${prod.titulo}</div>
      </div>
      <button type="button" class="btn-add" ${excederia ? 'disabled' : ''}>
        ${excederia ? 'Saco lleno 🎒' : '+ Pedir regalo'}
      </button>
    `;
    card.querySelector('button').onclick = () => agregarItem(prod);
    grid.appendChild(card);
  });
}

async function agregarItem(prod) {
  const existe = seleccionados.find((i) => i.id === prod.id);
  if (existe) {
    existe.cantidad += 1;
  } else {
    seleccionados.push({
      id: prod.id,
      tn_product_id: prod.tn_product_id || prod.id,
      variantes: Array.isArray(prod.variantes) ? prod.variantes : [],
      titulo: prod.titulo,
      precio: prod.precio,
      imagen: prod.imagen,
      cantidad: 1
    });
  }
  renderCarta();
  filtrarCatalogo();
  await guardarBorrador();
}

async function quitarItem(idx) {
  if (seleccionados[idx].cantidad > 1) {
    seleccionados[idx].cantidad -= 1;
  } else {
    seleccionados.splice(idx, 1);
  }
  renderCarta();
  filtrarCatalogo();
  await guardarBorrador();
}

function renderCarta() {
  const ul = document.getElementById('wishList');
  ul.innerHTML = '';
  if (!seleccionados.length) {
    ul.innerHTML = '<li style="color:#8c735b;font-size:13px;padding:14px 0;">Todavía no elegiste ningún regalo...</li>';
  } else {
    seleccionados.forEach((it, idx) => {
      const li = document.createElement('li');
      li.className = 'wish-row';
      li.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;">
          <img src="${it.imagen || ''}" alt="">
          <span>${it.titulo} ${it.cantidad > 1 ? `(x${it.cantidad})` : ''}</span>
        </div>
        <button type="button" class="btn-del">Quitar</button>
      `;
      li.querySelector('button').onclick = () => quitarItem(idx);
      ul.appendChild(li);
    });
  }
  actualizarTrineo();
}

async function guardarBorrador() {
  try {
    await updateDoc(doc(db, 'cartas_navidad', cartaId), {
      items: seleccionados,
      total_actual: calcularTotal(),
      mensaje_nino: document.getElementById('mensajeNino').value.trim()
    });
  } catch (e) {}
}

function filtrarCatalogo() {
  const q = document.getElementById('searchInput').value.toLowerCase().trim();
  if (!q) {
    renderCatalogo(catalogo.slice(0, 40));
    return;
  }
  const filtrados = catalogo.filter((p) => p.titulo.toLowerCase().includes(q)).slice(0, 50);
  renderCatalogo(filtrados);
}

document.getElementById('searchInput').addEventListener('input', filtrarCatalogo);

const btnIrTrineo = document.getElementById('btnIrAlTrineo');
if (btnIrTrineo) {
  btnIrTrineo.addEventListener('click', entrarALlenarTrineo);
}

document.getElementById('btnEnviarCarta').addEventListener('click', async () => {
  const btn = document.getElementById('btnEnviarCarta');
  btn.disabled = true;
  btn.textContent = 'Enviando con los renos... 🦌';

  try {
    await updateDoc(doc(db, 'cartas_navidad', cartaId), {
      estado: 'enviada',
      items: seleccionados,
      total_actual: calcularTotal(),
      mensaje_nino: document.getElementById('mensajeNino').value.trim(),
      enviada_en: serverTimestamp()
    });
    cartaData.estado = 'enviada';
    mostrarPantallaEnviada();
  } catch (err) {
    alert('No se pudo enviar la carta: ' + err.message);
    btn.disabled = false;
    btn.textContent = 'Enviar Carta al Polo Norte 🎅✨';
  }
});

function mostrarPantallaEnviada() {
  detenerMinijuego();
  document.getElementById('mainApp').style.display = 'none';
  document.getElementById('sentScreen').style.display = 'block';
  document.getElementById('sentText').textContent =
    `¡Gracias ${cartaData.nombre_nino}! Los duendes del Polo Norte ya recibieron tu carta con estos deseos:`;
  const ul = document.getElementById('sentItemsList');
  ul.innerHTML = seleccionados.map((i) => `<li>${i.titulo} ${i.cantidad > 1 ? `(x${i.cantidad})` : ''}</li>`).join('');
}

iniciar();