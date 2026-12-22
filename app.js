/* =====================================================
   PERLA AYURVEDA · FISIOTERAPIA — app.js
   ===================================================== */

import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  createUserWithEmailAndPassword, sendPasswordResetEmail, updatePassword,
  reauthenticateWithCredential, EmailAuthProvider }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyAqIArLBFpdTsNZDUSWuoWkjyrkrBKc8Gs",
  authDomain: "perla-ayurveda.firebaseapp.com",
  projectId: "perla-ayurveda",
  storageBucket: "perla-ayurveda.firebasestorage.app",
  messagingSenderId: "19756679359",
  appId: "1:19756679359:web:65a56a5665bb1c0831060a",
};
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

/* ---------- ESTADO GENERAL ---------- */
const COLECCIONES = ["clientes", "servicios", "paquetes", "ventas", "citas", "atenciones"];
let ultimoGuardado = {};
let colaGuardado = Promise.resolve();
let avisoLogin = "";

/* ---------- UTILIDADES ---------- */
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const soles = (n) => "S/ " + (+n || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pad = (n) => String(n).padStart(2, "0");
const aISO = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const hoy = () => aISO(new Date());
const sumarDias = (iso, n) => { const d = new Date(iso + "T00:00"); d.setDate(d.getDate() + n); return aISO(d); };
const manana = () => sumarDias(hoy(), 1);
const diasEntre = (iso) => Math.round((new Date(iso + "T00:00") - new Date(hoy() + "T00:00")) / 864e5);
const fCorta = (s) => (s ? new Date(s + "T00:00").toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" }) : "");
const fDia = (s) => new Date(s + "T00:00").toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" });
const hora12 = (h) => { const [a, b] = h.split(":").map(Number); return (a % 12 || 12) + (b ? ":" + pad(b) : "") + (a < 12 ? " am" : " pm"); };
const aMin = (h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const aHora = (m) => pad(Math.floor(m / 60)) + ":" + pad(m % 60);
const minutosAhora = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const telWA = (t) => { const n = String(t || "").replace(/\D/g, ""); return n.length === 9 && n[0] === "9" ? "51" + n : n.length === 11 && n.startsWith("51") ? n : ""; };
const nombreCorto = (nombre) => { const n = String(nombre).split(" ")[0]; return n.charAt(0) + n.slice(1).toLowerCase(); };
const inicioSemana = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return aISO(d); };
const finSemana = () => sumarDias(inicioSemana(), 6);
const RANGOS = () => {
  const h = hoy();
  return {
    dia: [h, h], semana: [inicioSemana(), finSemana()],
    mes: [h.slice(0, 7) + "-01", h.slice(0, 7) + "-31"], anio: [h.slice(0, 4) + "-01-01", h.slice(0, 4) + "-12-31"],
  };
};

/* ---------- SECCIONES Y PERMISOS ---------- */
const SECCIONES = [["hoy", "Hoy"], ["sala", "Sala en vivo"], ["inicio", "Resumen"], ["citas", "Citas"],
  ["clientes", "Clientes"], ["registrar", "Registrar cliente"], ["antiguos", "Servicios antiguos"], ["deudas", "Deudas por cobrar"], ["nuevos", "Pacientes nuevos"], ["servicios", "Servicios"], ["paquetes", "Paquetes"], ["vender", "Vender paquetes"], ["porfinalizar", "Por finalizar"], ["finalizaron", "Finalizaron"], ["ganancias", "Ganancias"]];
const ETQ_SEC = Object.fromEntries([...SECCIONES, ["configuracion", "Configuración"]]);

let USUARIOS = [];

let YO = null;
const puede = (sec) => !!YO && (YO.owner || (YO.permisos || []).includes(sec));
const secciones = () => [...SECCIONES.map((s) => s[0]).filter(puede), ...(YO && YO.owner ? ["configuracion"] : [])];

/* ---------- DATOS ---------- */
const AJUSTES_DEF = { clinica: "Perla Ayurveda", inicio: "08:00", fin: "20:00", paso: 30,
  duracionDefault: 60, vigenciaDias: 90, novinoConsume: true, recursos: ["Sala 1", "Sala 2"],
  formularioUrl: "", formularioMin: 5, avisoSesiones: 2 };
let D = {};


function normalizar() {
  ["clientes", "servicios", "paquetes", "atenciones", "citas", "ventas"].forEach((k) => { D[k] ||= []; });
  D.ajustes = { ...AJUSTES_DEF, ...(D.ajustes || {}) };
  if (!D.ajustes.recursos || !D.ajustes.recursos.length) D.ajustes.recursos = ["Sala 1"];
  D.servicios.forEach((s) => { s.duracion = +s.duracion || D.ajustes.duracionDefault; });
  D.ventas.forEach((v) => {
    if (!v.abonos) v.abonos = [{ fecha: v.fecha, monto: +v.precio || 0, metodo: "Pago completo" }];
    if (!v.vence) v.vence = sumarDias(v.fecha, D.ajustes.vigenciaDias);
  });
  D.clientes.forEach((c) => { c.ficha ||= {}; });
  D.seguim ||= {}; D.seguim.manual ||= []; D.seguim.marcas ||= {};
  D.citas.forEach((c) => { c.recurso ||= D.ajustes.recursos[0]; });
}
// Primera vez: toma lo que hay en este navegador (localStorage), solo para migrar
function datosIniciales() {
  const local = JSON.parse(localStorage.getItem("fisio_datos2") || "null");
  if (local) return local;
  return { clientes: [], servicios: [], paquetes: [], atenciones: [], citas: [], ventas: [],
    ajustes: {}, seguim: {}, formVistos: [], sembrados: [] };
}

const conIds = (lista) => { lista.forEach((x) => { if (!x.id) x.id = uid(); }); return lista; };
const partesConfig = () => ({ ajustes: D.ajustes, formVistos: D.formVistos, sembrados: D.sembrados });

async function cargarColeccion(nombre) {
  const snap = await getDocs(collection(db, nombre));
  const lista = [];
  snap.forEach((d) => lista.push({ ...d.data(), id: d.id }));
  return lista;
}

// Recuerda lo que ya está en la nube para enviar después solo los cambios
function registrarEstado() {
  ultimoGuardado = {};
  COLECCIONES.forEach((c) => D[c].forEach((x) => { ultimoGuardado[c + "/" + x.id] = JSON.stringify(x); }));
  ultimoGuardado["clinica/ajustes"] = JSON.stringify(partesConfig());
  ultimoGuardado["clinica/seguimiento"] = JSON.stringify(D.seguim);
}

async function cargarDatosDeLaNube() {
  const [cfgSnap, segSnap] = await Promise.all([
    getDoc(doc(db, "clinica", "ajustes")),
    getDoc(doc(db, "clinica", "seguimiento")),
  ]);

  if (!cfgSnap.exists()) {
    // Primera vez: no hay nada en la nube, se sube lo que tienes en este navegador
    D = datosIniciales();
    COLECCIONES.forEach((c) => conIds(D[c] ||= []));
    normalizar();
    if (!(await guardarCambios(true))) throw new Error("No se pudieron subir los datos iniciales");
    registrarEstado();
    return;
  }

  const cfg = cfgSnap.data();
  D = {
    ajustes: cfg.ajustes || {}, formVistos: cfg.formVistos || [], sembrados: cfg.sembrados || [],
    seguim: segSnap.exists() ? segSnap.data() : {},
  };
  for (const c of COLECCIONES) D[c] = await cargarColeccion(c);
  COLECCIONES.forEach((c) => conIds(D[c]));
  normalizar();
  registrarEstado();
}

// Envía a Firestore solo los registros que cambiaron (o todo, la primera vez)
async function guardarCambios(todo = false) {
  const ops = [], nuevo = {};
  const marcar = (ruta, datos, ref) => {
    const txt = JSON.stringify(datos);
    nuevo[ruta] = txt;
    if (todo || ultimoGuardado[ruta] !== txt) ops.push({ ref, datos: JSON.parse(txt) });
  };

  COLECCIONES.forEach((c) => D[c].forEach((x) => marcar(c + "/" + x.id, x, doc(db, c, x.id))));
  marcar("clinica/ajustes", partesConfig(), doc(db, "clinica", "ajustes"));
  marcar("clinica/seguimiento", D.seguim, doc(db, "clinica", "seguimiento"));

  // Registros que estaban en la nube y ya no existen aquí → se borran
  Object.keys(ultimoGuardado).forEach((ruta) => {
    if (nuevo[ruta] !== undefined) return;
    const [col, id] = ruta.split("/");
    ops.push({ ref: doc(db, col, id), datos: null });
    nuevo[ruta] = null;
  });

  try {
    for (let i = 0; i < ops.length; i += 450) { // Firestore acepta hasta 500 operaciones por lote
      const lote = writeBatch(db);
      ops.slice(i, i + 450).forEach((o) => (o.datos === null ? lote.delete(o.ref) : lote.set(o.ref, o.datos)));
      await lote.commit();
    }
    for (const [ruta, txt] of Object.entries(nuevo)) {
      if (txt === null) delete ultimoGuardado[ruta];
      else ultimoGuardado[ruta] = txt;
    }
    return true;
  } catch (err) {
    console.error("Error al guardar en la nube:", err);
    return false;
  }
}

// Reemplaza al guardar() anterior. Los guardados se hacen en orden para que no se pisen.
async function guardar() {
  colaGuardado = colaGuardado.then(() => guardarCambios());
  if (!(await colaGuardado)) aviso("No se pudo guardar en la nube. Revisa tu conexión a internet.");
}

/* ---------- FORMULARIO DE GOOGLE: PACIENTES NUEVOS ---------- */
// Registros del formulario que ya estaban en tu hoja (16 al 19 de noviembre de 2026).
// Se agregan una sola vez. Teléfono y distrito se completan solos al conectar el enlace.
const DE_FORMULARIO = [
  { dni: "76148019", nombre: "CARLOS HUAROTE CADENILLAS", sexo: "Hombre", nacimiento: "1997-12-02", correo: "CARLOHUARTOTE15@GMAIL.COM", direccion: "AV. UNION 477", registro: "2026-11-16", hora: "12:01" },
  { dni: "70454267", nombre: "GUADALUPE VASQUEZ ZUÑIGA", sexo: "Mujer", nacimiento: "1997-02-25", correo: "", direccion: "UPIS DEL CARMEN", registro: "2026-11-16", hora: "16:55" },
  { dni: "40171154", nombre: "PATRICIA QUIJANDRIA SABASTIZAGA", sexo: "Mujer", nacimiento: "1979-05-27", correo: "PPQUIJANDRIA@YAHOO.COM", direccion: "", registro: "2026-11-17", hora: "09:07" },
  { dni: "49430346", nombre: "JESUS LEONARDO SARAVIA CAMACHO", sexo: "Hombre", nacimiento: "1994-07-08", correo: "GENOELISABET29@GMAIL.COM", direccion: "AV UNION 145", registro: "2026-11-17", hora: "15:19" },
  { dni: "21857492", nombre: "EDNA MARISOL YATACO YALLE", sexo: "Mujer", nacimiento: "1968-10-25", correo: "ADNAMARISOLYATACOYALLE@GAMIL.COM", direccion: "", registro: "2026-11-18", hora: "11:41" },
  { dni: "999999999", nombre: "LISA CASTRO OLIVA", sexo: "Mujer", nacimiento: "1976-01-15", correo: "LISA5472C@GMAIL.COM", direccion: "EL OTRO SITIO", registro: "2026-11-18", hora: "17:27" },
  { dni: "40021247", nombre: "LUIS EUGENIO CRUZ TABOADA", sexo: "Hombre", nacimiento: "1978-10-24", correo: "", direccion: "JR CAÑETE 145", registro: "2026-11-19", hora: "20:34" },
];

const dniDudoso = (d) => !/^\d{8}$/.test(d || "") || /^(\d)\1+$/.test(d);

// Agrega los clientes nuevos (por DNI) y completa campos vacíos de los que ya existen.
function fusionarClientes(lista, fuente) {
  D.formVistos ||= [];
  let nuevos = 0, completados = 0;
  lista.forEach((r) => {
    const dni = String(r.dni || "").replace(/\D/g, "");
    if (!dni || !r.nombre) return;
    const ex = D.clientes.find((c) => c.dni === dni);
    if (ex) {
      let toco = false;
      ["telefono", "correo", "direccion", "distrito", "nacimiento", "sexo", "origen"].forEach((k) => {
        if (!ex[k] && r[k]) { ex[k] = r[k]; toco = true; }
      });
      if (toco) completados++;
      if (!D.formVistos.includes(dni)) D.formVistos.push(dni);
      return;
    }
    if (D.formVistos.includes(dni)) return; // ya lo habías eliminado: no se vuelve a agregar
    D.clientes.push({
      id: uid(), dni, nombre: r.nombre.trim().toUpperCase(), sexo: r.sexo || "", nacimiento: r.nacimiento || "",
      telefono: r.telefono || "", correo: r.correo || "", direccion: r.direccion || "", distrito: r.distrito || "",
      origen: r.origen || "", registro: r.registro || hoy(), registroHora: r.hora || "", consentimiento: "",
      fuente, ficha: {},
    });
    D.formVistos.push(dni);
    nuevos++;
  });
  return { nuevos, completados };
}

function sembrarFormulario() {
  D.sembrados ||= [];
  if (D.sembrados.includes("form-nov-2026")) return;
  fusionarClientes(DE_FORMULARIO, "formulario");
  D.sembrados.push("form-nov-2026");
  guardar();
}

// Lector de CSV (comas, comillas y saltos de línea dentro de una celda)
function parseCSV(txt, sep = ",") {
  const filas = []; let f = [], c = "", q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { f.push(c); c = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && txt[i + 1] === "\n") i++; f.push(c); filas.push(f); f = []; c = ""; }
    else c += ch;
  }
  if (c !== "" || f.length) { f.push(c); filas.push(f); }
  return filas;
}

function fechaISO(t) { // "16/11/2026 12:01:08", "2026-11-16" o "11/16/2026"
  const s = String(t || "").trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) {
    let dia = +m[1], mes = +m[2];
    if (mes > 12 && dia <= 12) [dia, mes] = [mes, dia];
    return `${m[3]}-${pad(mes)}-${pad(dia)}`;
  }
  return "";
}
const titulo = (t) => String(t || "").toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());

// Convierte las filas de la hoja de respuestas en clientes
function filasAClientes(filas) {
  const hi = filas.findIndex((f) => f.some((c) => /dni/.test(norm(c))) && f.some((c) => /nombre/.test(norm(c))));
  if (hi < 0) throw new Error("No encontré las columnas DNI y nombre. ¿Es la hoja de respuestas del formulario?");
  const cab = filas[hi].map(norm);
  const col = (re) => cab.findIndex((h) => re.test(h));
  const ix = { ts: col(/marca|timestamp|fecha y hora/), nombre: col(/nombre/), dni: col(/dni/), sexo: col(/sexo|genero/),
    nac: col(/nacimiento/), correo: col(/correo|email/), dir: col(/direccion/), dist: col(/distrito/),
    tel: col(/telefono|celular|whatsapp/), origen: col(/enter|conoci/) };
  const v = (f, k) => (ix[k] >= 0 && f[ix[k]] != null ? String(f[ix[k]]).trim() : "");
  return filas.slice(hi + 1).map((f) => {
    const hm = v(f, "ts").match(/(\d{1,2}):(\d{2})/);
    return { dni: v(f, "dni").replace(/\D/g, ""), nombre: v(f, "nombre"), sexo: titulo(v(f, "sexo")),
      nacimiento: fechaISO(v(f, "nac")), correo: v(f, "correo"), direccion: v(f, "dir"), distrito: titulo(v(f, "dist")),
      telefono: v(f, "tel").replace(/[^\d+]/g, ""), origen: titulo(v(f, "origen")),
      registro: fechaISO(v(f, "ts")) || hoy(), hora: hm ? pad(hm[1]) + ":" + hm[2] : "" };
  }).filter((r) => r.dni && r.nombre);
}

let sync = { estado: "", ultima: 0, cargando: false };
const syncHTML = () => {
  const url = (D.ajustes.formularioUrl || "").trim();
  if (!url) return `<strong>Lectura automática desactivada.</strong> ${YO && YO.owner
    ? '<button type="button" class="btn secundario" data-irconfig="1">Conectar el formulario</button>'
    : "Pide a la administradora que conecte el formulario."}`;
  const hora = sync.ultima ? new Date(sync.ultima).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" }) : "—";
  return `<strong>Conectado al formulario.</strong> ${sync.cargando ? "Actualizando…" : sync.estado.startsWith("error")
    ? '<span class="error">' + esc(sync.estado) + "</span>" : "Última lectura: " + hora + "."}
    <button type="button" class="btn secundario" data-sync="1">Actualizar ahora</button>`;
};
const refrescarSync = () => { const el = $("#syncEstado"); if (el) el.innerHTML = syncHTML(); };

async function sincronizarFormulario(manual) {
  // Solo la administradora revisa el formulario; así los demás no envían cambios de configuración
  if (!YO || !YO.owner) return;
  const url = (D.ajustes.formularioUrl || "").trim();
  if (!url) { if (manual) aviso("Primero pega el enlace del formulario en Configuración."); return; }
  if (sync.cargando) return;
  sync.cargando = true; refrescarSync();
  try {
    const r = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("El enlace respondió con error " + r.status + ".");
    const res = fusionarClientes(filasAClientes(parseCSV(await r.text())), "formulario");
    guardar();
    sync.ultima = Date.now(); sync.estado = "ok";
    if (res.nuevos) aviso(res.nuevos + (res.nuevos === 1 ? " paciente nuevo" : " pacientes nuevos") + " del formulario");
    else if (manual) aviso("Todo al día: no hay pacientes nuevos");
  } catch (err) {
    sync.estado = "error: " + (err.message && !/fetch/i.test(err.message) ? err.message
      : "no se pudo leer el enlace. Revisa que esté publicado en la web como CSV.");
  } finally {
    sync.cargando = false; refrescarSync();
    if (YO && !$("#panel").hidden && $("#modal").hidden && ["nuevos", "clientes", "inicio"].includes(pestanaActual)) render();
  }
}

// Importación manual (sin enlace): archivo CSV o filas copiadas desde la hoja
function importarTexto(txt) {
  const sep = txt.includes("\t") ? "\t" : ",";
  const res = fusionarClientes(filasAClientes(parseCSV(txt, sep)), "formulario");
  guardar();
  return res;
}

// ---------- IMPORTAR SERVICIOS Y PAQUETES DESDE LA HOJA ----------
const aNumero = (t) => { const n = parseFloat(String(t || "").replace(/[^\d.,-]/g, "").replace(",", ".")); return isNaN(n) ? NaN : n; };

// Servicios: columnas TRATAMIENTOS y COSTOS (la hoja DATOS). Los paquetes se omiten aquí.
function importarServicios(txt) {
  const filas = parseCSV(txt, txt.includes("\t") ? "\t" : ",");
  const hi = filas.findIndex((f) => f.some((c) => /trat|servicio/.test(norm(c))) && f.some((c) => /costo|precio/.test(norm(c))));
  const cab = hi >= 0 ? filas[hi].map(norm) : [];
  const a = hi >= 0 ? cab.findIndex((h) => /trat|servicio/.test(h)) : 0;
  const b = hi >= 0 ? cab.findIndex((h) => /costo|precio/.test(h)) : 1;
  const lista = hi >= 0 ? filas.slice(hi + 1) : filas;
  let nuevos = 0; const omitidos = [];
  lista.forEach((f) => {
    const nombre = String(f[a] || "").trim().replace(/\s+/g, " ");
    if (!nombre || /sesion|paquete/i.test(nombre)) return;
    const precio = aNumero(f[b]);
    if (isNaN(precio)) { omitidos.push(nombre + " (sin precio)"); return; }
    if (D.servicios.some((s) => norm(s.nombre) === norm(nombre))) return;
    D.servicios.push({ id: uid(), nombre, precio, duracion: D.ajustes.duracionDefault });
    nuevos++;
  });
  return { nuevos, omitidos };
}

// Paquetes: filas cuyo nombre trae las sesiones, p. ej. "PAQUETE TERAPIA (11 SESIONES)"
function importarPaquetes(txt) {
  const filas = parseCSV(txt, txt.includes("\t") ? "\t" : ",");
  let nuevos = 0; const omitidos = [];
  filas.forEach((f) => {
    const original = String(f[0] || "").trim().replace(/\s+/g, " ");
    const m = original.match(/(\d+)\s*SESIONES?/i);
    if (!m) return;
    const sesiones = +m[1];
    const nombre = original.replace(/\(?\s*\d+\s*SESIONES?\s*\)?/i, "").replace(/\s+/g, " ").trim();
    const precio = aNumero(f[1]);
    if (isNaN(precio) || precio <= 0 || precio >= 10000) { omitidos.push(original + " (precio: " + (f[1] || "vacío") + ")"); return; }
    if (D.paquetes.some((p) => norm(p.nombre) === norm(nombre) && +p.sesiones === sesiones)) return;
    D.paquetes.push({ id: uid(), nombre, sesiones, precio });
    nuevos++;
  });
  return { nuevos, omitidos };
}

function ejecutarImport(k, txt) {
  const r = k === "srv" ? importarServicios(txt) : k === "ant" ? importarAntiguos(txt) : importarPaquetes(txt);
  guardar();
  aviso(r.nuevos + (k === "srv" ? " servicios nuevos" : k === "ant" ? " atenciones antiguas nuevas" + (r.vinculados ? " (" + r.vinculados + " vinculadas a clientes)" : "") : " paquetes nuevos") + (r.omitidos.length ? " · " + r.omitidos.length + " omitidos" : ""));
  if (r.omitidos.length) alert("Estos no se importaron:\n\n" + r.omitidos.slice(0, 10).join("\n") + (r.omitidos.length > 10 ? "\n…" : ""));
  render();
}

// ---------- SERVICIOS ANTIGUOS DESDE LA HOJA DE VENTAS ----------
// Columnas: FECHA, NOMBRES Y APELLIDO, DNI, SERVICIO, COSTO, DESCUENTO, TOTAL, OBSERVACION, P. EFECTIVO, P. YAPE
function fechaCSV(t) {
  const m = String(t || "").trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/);
  if (!m) return "";
  const y = m[3].length === 2 ? "20" + m[3] : m[3];
  return y + "-" + pad(+m[2]) + "-" + pad(+m[1]);
}

// Formato de hoja copiada con todo en una columna: FECHA(número Excel),NOMBRE;DNI,HORARIO(fracción),TRATAMIENTO
const serialISO = (n) => new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10);
const horaFrac = (x) => {
  const f = parseFloat(String(x || "").replace(",", "."));
  if (isNaN(f)) return "";
  const m = Math.round(f * 1440);
  return pad(Math.floor(m / 60)) + ":" + pad(m % 60);
};

// Busca el precio en la lista por nombre parecido (ignora palabras comunes)
const palabrasDe = (t) => new Set(norm(t).replace(/\(.*?\)/g, " ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
  .filter((w) => w.length > 2 && !["paquete", "paquetes", "sesion", "sesiones", "tratamiento", "terapia", "para", "con", "del", "los", "las"].includes(w)));
function mejorPrecio(nombre, lista) {
  const A = palabrasDe(nombre);
  if (!A.size) return null;
  let mejor = null, puntaje = 0;
  lista.forEach((x) => {
    const B = palabrasDe(x.nombre);
    if (!B.size) return;
    const inter = [...A].filter((w) => B.has(w)).length;
    const p = inter / new Set([...A, ...B]).size;
    if (p > puntaje) { puntaje = p; mejor = x; }
  });
  return puntaje >= 0.5 ? mejor : null;
}

function importarSerial(txt) {
  const lineas = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const existentes = new Set(D.atenciones.map((a) => [a.fecha, norm(a.pacienteId ? C(a.pacienteId).nombre : (a.nombre || "")), norm(a.servicio), +a.total || 0].join("|")));
  let nuevos = 0, vinculados = 0, noImportadas = 0; const omitidos = [];
  // Paquetes ya cobrados por paciente (existentes y de esta importación)
  const pagados = new Set(D.atenciones.filter((a) => +a.total > 0)
    .map((a) => (a.pacienteId || norm(a.nombre)) + "|" + norm(a.servicio)));
  const sinPrecio = new Set();
  lineas.forEach((l) => {
    const m = l.match(/^"?(\d{5})"?\s*,(.*)$/);
    if (!m) return;
    const [quien, hora, ...resto] = m[2].split(",");
    const tratamiento = resto.join(",").replace(/"/g, "").trim();
    if (/reprog|cancel/i.test(tratamiento)) { noImportadas++; return; }
    const [nombreRaw, dniRaw = ""] = quien.split(";");
    const nombre = String(nombreRaw || "").trim().replace(/\s+/g, " ");
    const dni = dniRaw.replace(/\D/g, "");
    if (!nombre) { omitidos.push(l.slice(0, 60) + " (sin nombre)"); return; }
    const fecha = serialISO(+m[1]);
    const cli = (dni && D.clientes.find((c) => c.dni === dni)) || D.clientes.find((c) => norm(c.nombre) === norm(nombre)) || null;
    const srv = tratamiento || "TERAPIA";
    const esPaq = /sesion/i.test(srv);
    const ref = mejorPrecio(srv, esPaq ? D.paquetes : D.servicios);
    const precioLista = ref ? +ref.precio || 0 : 0;
    if (!ref && tratamiento) sinPrecio.add(srv);
    const clave2 = (cli ? cli.id : norm(nombre)) + "|" + norm(srv);
    let total = precioLista, pago = "";
    if (esPaq && precioLista > 0) {
      if (pagados.has(clave2)) { total = 0; pago = "Paquete"; }
      else pagados.add(clave2);
    }
    const k = [fecha, norm(cli ? cli.nombre : nombre), norm(srv), total].join("|");
    if (existentes.has(k)) return;
    const reg = { id: uid(), fecha, servicio: srv, tipo: /compra/i.test(srv) ? "compra" : "terapia", total, pago,
      obs: "Horario " + horaFrac(hora) + (tratamiento ? "" : " · tratamiento no anotado") };
    if (cli) { reg.pacienteId = cli.id; vinculados++; } else reg.nombre = nombre;
    D.atenciones.push(reg);
    existentes.add(k);
    nuevos++;
  });
  if (noImportadas) omitidos.push(noImportadas + " citas reprogramadas o canceladas (no se importan)");
  if (sinPrecio.size) omitidos.push("Sin precio en tu lista (quedaron en 0): " + [...sinPrecio].slice(0, 10).join(", "));
  return { nuevos, vinculados, omitidos };
}

function importarAntiguos(txt) {
  if (/^\s*"?\d{5}"?\s*,/m.test(txt)) return importarSerial(txt);
  const sep = txt.includes("\t") ? "\t" : (txt.split("\n")[0].includes(";") ? ";" : ",");
  const filas = parseCSV(txt, sep);
  const hi = filas.findIndex((f) => f.some((c) => norm(c).trim() === "fecha") && f.some((c) => /servicio/.test(norm(c))));
  if (hi < 0) throw new Error("No encontré la fila de títulos (FECHA, SERVICIO...). Revisa que el archivo sea la hoja de ventas.");
  const cab = filas[hi].map((c) => norm(c).trim());
  const col = (re) => cab.findIndex((h) => re.test(h));
  const cFecha = col(/^fecha$/), cNom = col(/nombre/), cDni = col(/^dni/), cSrv = col(/servicio/),
    cCosto = col(/^costo/), cDesc = col(/descuento/), cTotal = col(/^total/), cObs = col(/observ/),
    cEfe = col(/efectivo/), cYape = col(/yape/);
  const clave = (fecha, nombre, srv, total) => [fecha, norm(nombre), norm(srv), total].join("|");
  const existentes = new Set(D.atenciones.map((a) => clave(a.fecha, a.pacienteId ? C(a.pacienteId).nombre : (a.nombre || ""), a.servicio, +a.total || 0)));
  let nuevos = 0, vinculados = 0; const omitidos = [];
  filas.slice(hi + 1).forEach((f) => {
    const srv = String(f[cSrv] || "").trim();
    if (!srv) return;
    const fecha = fechaCSV(f[cFecha]);
    if (!fecha) { omitidos.push(srv + " (sin fecha válida)"); return; }
    const nombre = String(f[cNom] || "").trim().replace(/\s+/g, " ");
    const dni = String(f[cDni] || "").replace(/\D/g, "");
    let cli = dni ? D.clientes.find((c) => c.dni === dni) : null;
    if (!cli && nombre) cli = D.clientes.find((c) => norm(c.nombre) === norm(nombre));
    if (!cli && !nombre) { omitidos.push(srv + " (sin nombre)"); return; }
    let total = aNumero(f[cTotal]);
    if (isNaN(total)) total = Math.max(0, (aNumero(f[cCosto]) || 0) - (aNumero(f[cDesc]) || 0));
    const pago = aNumero(f[cEfe]) > 0 ? "Efectivo" : aNumero(f[cYape]) > 0 ? "Yape" : "";
    const k = clave(fecha, cli ? cli.nombre : nombre, srv, total);
    if (existentes.has(k)) return;
    const reg = { id: uid(), fecha, servicio: srv, tipo: /compra/i.test(srv) ? "compra" : "terapia",
      total, pago, obs: String(f[cObs] || "").trim() };
    if (cli) { reg.pacienteId = cli.id; vinculados++; } else reg.nombre = nombre;
    D.atenciones.push(reg);
    existentes.add(k);
    nuevos++;
  });
  return { nuevos, vinculados, omitidos };
}

const importHTML = (k) => {
  const ok = puede(k === "srv" ? "servicios" : k === "ant" ? "clientes" : "paquetes");
  if (!ok) return "";
  const cosa = k === "srv" ? "servicios" : k === "ant" ? "servicios antiguos" : "paquetes";
  const ayuda = k === "srv"
    ? "Usa las columnas TRATAMIENTOS y COSTOS de la hoja DATOS."
    : k === "ant" ? "Usa la hoja de ventas tal como la descargas: FECHA, NOMBRES Y APELLIDO, DNI, SERVICIO, TOTAL, OBSERVACION, P. EFECTIVO, P. YAPE." : "Usa la lista de paquetes de la hoja DATOS: el nombre con las sesiones entre paréntesis y el precio al lado.";
  return `<details class="caja"><summary>Importar ${cosa} desde la hoja</summary>
    <p class="muted">${ayuda} Descarga la hoja como CSV (Archivo → Descargar → CSV) o pega las filas copiadas.</p>
    <input type="file" data-impfile="${k}" accept=".csv,text/csv,text/plain">
    <textarea id="imp-${k}" placeholder="Pega aquí las filas copiadas de la hoja"></textarea>
    <button type="button" class="btn" data-imp="${k}" style="margin-top:8px">Importar lo pegado</button>
    <p class="msg" id="impmsg-${k}"></p></details>`;
};

// ---------- MEJORAS: PAQUETES, CLIENTES Y GANANCIAS ----------
const paqObj = () => D.paquetes.find((p) => p.id === paqSel);
const mesNombre = (mm) => new Date(mm + "-01T00:00").toLocaleDateString("es-PE", { month: "long", year: "numeric" });

// Buscador de paquetes para vender; si no existe, permite crearlo ahí mismo
function resPaqHTML() {
  const q = norm(textoPaq.trim());
  const elegido = paqObj() ? `<p class="muted">Elegido: <strong>${esc(paqObj().nombre)}</strong></p>` : "";
  if (!q) return elegido;
  const lista = D.paquetes.filter((p) => norm(p.nombre).includes(q)).slice(0, 8);
  if (!lista.length) return `${elegido}<div class="caja"><strong>No encontré "${esc(textoPaq.trim())}".</strong>
      <p class="muted">Créalo aquí mismo y se usará en esta venta.</p>
      <div class="form" style="grid-template-columns:2fr 1fr 1fr">
        <label>Nombre<input id="nPaqNom" value="${esc(textoPaq.trim())}"></label>
        <label>Sesiones<input id="nPaqSes" type="number" min="1"></label>
        <label>Precio (S/)<input id="nPaqPre" type="number" min="0" step="0.5"></label>
      </div>
      <button type="button" class="btn" data-crearpaq="1">Crear paquete y usarlo</button></div>`;
  return `${elegido}<div class="caja">${lista.map((p) => `<div class="fila click" data-selpaq="${p.id}" style="${paqSel === p.id ? "background:var(--soft)" : ""}">
    <div class="crece"><strong>${esc(p.nombre)}</strong></div>
    <span class="muted">${p.sesiones} ses. · ${soles(p.precio)}</span></div>`).join("")}</div>`;
}

// Resumen: paquetes vendidos por mes y paquete más vendido
function resumenPaquetesHTML() {
  if (!D.ventas.length) return "";
  const porMes = {}, porPaq = {};
  D.ventas.forEach((v) => {
    const m = String(v.fecha || "").slice(0, 7);
    if (m) { porMes[m] ||= { n: 0, valor: 0 }; porMes[m].n++; porMes[m].valor += +v.precio || 0; }
    porPaq[v.nombre] = (porPaq[v.nombre] || 0) + 1;
  });
  const meses = Object.keys(porMes).sort().reverse();
  const top = Object.entries(porPaq).sort((a, b) => b[1] - a[1]);
  return `<details class="caja"><summary><strong>Resumen de paquetes: ventas por mes y el más vendido</strong></summary>
    ${top.length ? `<p><strong>Paquete más vendido:</strong> ${esc(top[0][0])} (${top[0][1]} ventas)</p>` : ""}
    <div class="scroll"><table><thead><tr><th>Mes</th><th class="num">Paquetes vendidos</th><th class="num">Valor vendido</th></tr></thead><tbody>
    ${meses.map((m) => `<tr><td>${mesNombre(m)}</td><td class="num">${porMes[m].n}</td><td class="num">${soles(porMes[m].valor)}</td></tr>`).join("")}
    </tbody></table></div>
    ${top.length > 1 ? `<p class="muted">Ranking: ${top.slice(0, 5).map(([n, k]) => `${esc(n)} (${k})`).join(" · ")}</p>` : ""}
  </details>`;
}

// Clientes: de qué distritos vienen
function distritosHTML() {
  const grupos = {}; let sin = 0;
  D.clientes.forEach((x) => {
    const k = norm(x.distrito).trim();
    if (!k) { sin++; return; }
    grupos[k] ||= { k, nombre: String(x.distrito).trim().toUpperCase(), n: 0 };
    grupos[k].n++;
  });
  const lista = Object.values(grupos).sort((a, b) => b.n - a.n);
  if (!lista.length) return "";
  return `<span class="muted" style="align-self:center;font-weight:600">¿De dónde vienen?</span>
    ${lista.slice(0, 8).map((x) => `<button type="button" class="chip ${filtroDist === x.k ? "sel" : ""}" data-dist="${x.k}" title="${Math.round(x.n / D.clientes.length * 100)}% de tus clientes">${esc(x.nombre)} (${x.n})</button>`).join("")}
    ${sin ? `<span class="muted" style="align-self:center">${sin} sin distrito</span>` : ""}`;
}

// Ganancias: elegir desde qué mes hasta qué mes
function rangoHTML() {
  const actual = hoy().slice(0, 7);
  let desde = mesDesde || actual, hasta = mesHasta || actual;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const movs = movimientos(desde + "-01", hasta + "-31");
  const meses = [];
  let [y, m] = desde.split("-").map(Number);
  const [yf, mf] = hasta.split("-").map(Number);
  while (y * 100 + m <= yf * 100 + mf) { meses.push(y + "-" + pad(m)); if (++m > 12) { m = 1; y++; } }
  const porMes = meses.map((mm) => ({ mm, items: movs.filter((x) => x.fecha.startsWith(mm)) }));
  const max = Math.max(1, ...porMes.map((x) => total(x.items)));
  const metodosTxt = (items) => {
    const p = {};
    items.forEach((x) => { const k = x.pago || "Sin método"; p[k] = (p[k] || 0) + x.monto; });
    const e = Object.entries(p).sort((a, b) => b[1] - a[1]);
    return e.length ? e.map(([k, v]) => `${esc(k)} ${soles(v)}`).join(" · ") : "—";
  };
  const tabla = (items) => `<div class="scroll"><table><thead><tr><th>Fecha</th><th>Detalle</th><th>Método</th><th class="num">Monto</th></tr></thead><tbody>
    ${items.slice().sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => `<tr><td>${fCorta(x.fecha)}</td><td>${esc(x.texto)}</td><td>${esc(x.pago || "—")}</td><td class="num"><strong>${soles(x.monto)}</strong></td></tr>`).join("")}
    </tbody></table></div>`;
  return `<section class="caja"><h3>Ganancias por rango de meses</h3>
    <div class="form" style="grid-template-columns:1fr 1fr 1fr">
      <label>Desde<input type="month" data-mes="desde" value="${desde}"></label>
      <label>Hasta<input type="month" data-mes="hasta" value="${hasta}"></label>
      <div><strong>Total del rango: ${soles(total(movs))}</strong></div>
    </div>
    <p class="muted">Por método en todo el rango: ${metodosTxt(movs)}</p>
    ${porMes.map((x) => {
      const t = total(x.items);
      return `<details class="caja" ${porMes.length === 1 ? "open" : ""}>
        <summary><strong>${mesNombre(x.mm)}</strong> · ${x.items.length} ingresos · <strong>${soles(t)}</strong>
          <div class="barra"><span style="width:${Math.round(t / max * 100)}%"></span></div></summary>
        <p class="muted">Por método: ${metodosTxt(x.items)}</p>
        ${x.items.length ? tabla(x.items) : '<div class="vacio">Sin ingresos este mes.</div>'}
      </details>`;
    }).join("")}
  </section>`;
}

// ---------- NUEVAS FUNCIONES: REACTIVAR, CANALES, SALDOS, HORAS, EVA, SERVICIOS ANTIGUOS, EDITAR ----------
// 1) Clientes para reactivar (sin terapia hace 60+ días o nunca)
function reactivarHTML() {
  const lista = D.clientes.map((c) => { const u = historial(c.id).find(esTerapia); return { c, u: u ? u.fecha : "" }; })
    .filter((x) => !x.u || -diasEntre(x.u) >= 60)
    .sort((a, b) => (a.u || "0").localeCompare(b.u || "0"));
  if (!lista.length) return "";
  return `<details class="caja"><summary><strong>Clientes para reactivar</strong> (${lista.length} sin venir hace 60 días o más)</summary>
    ${lista.slice(0, 40).map(({ c, u }) => `<div class="fila"><div class="crece"><strong>${esc(c.nombre)}</strong>
      <div class="muted">${u ? "Última terapia: " + fCorta(u) : "Nunca tuvo una terapia registrada"}</div></div>
      ${telWA(c.telefono) ? `<a class="btn secundario" target="_blank" rel="noopener" href="https://wa.me/${telWA(c.telefono)}?text=${encodeURIComponent(`Hola ${nombreCorto(c.nombre)}, te extrañamos en Perla Ayurveda. ¿Te gustaría agendar tu próxima terapia?`)}">WhatsApp</a>` : ""}</div>`).join("")}
  </details>`;
}

// 2) ¿Cómo se enteraron de la clínica?
function canalesHTML() {
  const g = {}; let sin = 0;
  D.clientes.forEach((c) => { const k = String(c.origen || "").trim(); if (!k) { sin++; return; } g[k] = (g[k] || 0) + 1; });
  const lista = Object.entries(g).sort((a, b) => b[1] - a[1]);
  if (!lista.length) return "";
  const max = lista[0][1], N = D.clientes.length || 1;
  return `<details class="caja"><summary><strong>¿Cómo se enteraron de la clínica?</strong></summary>
    ${lista.map(([n, k]) => `<div class="fila"><div class="crece"><strong>${esc(n)}</strong>
      <div class="barra"><span style="width:${Math.round(k / max * 100)}%"></span></div></div>
      <span class="muted">${k} · ${Math.round(k / N * 100)}%</span></div>`).join("")}
    ${sin ? `<p class="muted">${sin} clientes sin dato.</p>` : ""}
  </details>`;
}

// 3) Cobros pendientes de paquetes
function saldosHTML() {
  const deben = D.ventas.filter((v) => saldoDe(v) > 0).sort((a, b) => saldoDe(b) - saldoDe(a));
  const tot = deben.reduce((s, v) => s + saldoDe(v), 0);
  return `<details class="caja"><summary><strong>Cobros pendientes de paquetes</strong> (${deben.length} · ${soles(tot)})</summary>
    ${deben.length ? deben.map(filaVenta).join("") : '<div class="vacio">Nadie debe saldo de paquete.</div>'}
  </details>`;
}

// 4) Horas pico: citas por día y hora
function horasHTML() {
  const activas = D.citas.filter((c) => !["cancelada", "reprogramada"].includes(c.estado));
  if (!activas.length) return "";
  const mapa = {}; let max = 1;
  activas.forEach((c) => {
    const dia = new Date(c.fecha + "T00:00").getDay(), h = c.hora.slice(0, 2), k = h + "|" + dia;
    mapa[k] = (mapa[k] || 0) + 1; max = Math.max(max, mapa[k]);
  });
  const horas = [...new Set(activas.map((c) => c.hora.slice(0, 2)))].sort();
  const orden = [1, 2, 3, 4, 5, 6, 0];
  return `<details class="caja"><summary><strong>Horas pico</strong> (citas por día y hora)</summary>
    <div class="scroll"><table><thead><tr><th>Hora</th>${DIAS.map(([n, t]) => `<th class="num">${t}</th>`).join("")}</tr></thead><tbody>
    ${horas.map((h) => `<tr><td>${h}:00</td>${orden.map((dn) => {
      const n = mapa[h + "|" + dn] || 0;
      return `<td class="num" style="background:rgba(109,63,201,${(n / max * 0.6).toFixed(2)})">${n || ""}</td>`;
    }).join("")}</tr>`).join("")}
    </tbody></table></div></details>`;
}

// 5) Evolución del dolor (EVA) por cliente
function evaHTML(c) {
  const serie = ((c.ficha && c.ficha.eva) || []).slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
  const pts = serie.map((p, i) => [serie.length > 1 ? 20 + i * (560 / (serie.length - 1)) : 300, 150 - p.valor * 12]);
  const svg = serie.length ? `<svg viewBox="0 0 600 180" style="width:100%;max-width:600px">
      <line x1="20" y1="150" x2="580" y2="150" style="stroke:var(--line)"/>
      ${pts.length > 1 ? `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" style="stroke:var(--primary);stroke-width:3"/>` : ""}
      ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="5" style="fill:var(--primary)"><title>${fCorta(serie[i].fecha)}: ${serie[i].valor}/10</title></circle>`).join("")}
    </svg>` : '<div class="vacio">Aún no hay registros de dolor.</div>';
  return `<section class="caja"><h3>Evolución del dolor (EVA 0 a 10)</h3>
    ${svg}
    <form class="form" data-eva="${c.id}" style="grid-template-columns:1fr 1fr 2fr auto;align-items:end">
      <label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label>
      <label>EVA (0 a 10)<input type="number" name="valor" min="0" max="10" step="1" required></label>
      <label>Nota<input name="nota"></label>
      <button class="btn">Guardar</button>
    </form>
    ${serie.length ? `<div class="scroll"><table><tbody>${serie.slice().reverse().map((p) => `<tr><td>${fCorta(p.fecha)}</td><td class="num">${p.valor}/10</td><td>${esc(p.nota || "")}</td></tr>`).join("")}</tbody></table></div>` : ""}
  </section>`;
}

// 6) Servicios antiguos (de la ficha de papel)
function serviciosAntiguosHTML(c) {
  return `<details class="caja"><summary><strong>Agregar servicio antiguo</strong> (de tu ficha de papel)</summary>
    <form class="form" data-antiguo="${c.id}" style="grid-template-columns:1fr 2fr 1fr 1fr">
      <label>Fecha<input type="date" name="fecha" required></label>
      <label>Servicio<input name="servicio" list="listaSrvAnt" required placeholder="Ej. Masaje relajante"></label>
      <label>Monto cobrado (S/)<input type="number" name="monto" min="0" step="0.5" value="0"></label>
      <label>Pago<select name="pago"><option>Efectivo</option><option>Yape</option><option>Plin</option><option>Transferencia</option><option>Tarjeta</option><option>Paquete</option></select></label>
      <label style="grid-column:1/-1">Observación<input name="obs"></label>
      <datalist id="listaSrvAnt">${D.servicios.map((s) => `<option value="${esc(s.nombre)}">`).join("")}</datalist>
      <button class="btn" style="grid-column:1/-1">Guardar servicio</button>
    </form></details>`;
}

// 7) Editar datos del cliente
function abrirEditarCliente(id) {
  const c = C(id), f = c.ficha || {}, v = (x) => esc(x || "");
  const opts = (lista, actual) => [...new Set([...lista, actual].filter(Boolean))]
    .map((o) => `<option ${actual === o ? "selected" : ""}>${esc(o)}</option>`).join("");
  abrirDialogo(`<div class="modal-top"><h2>Editar datos</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <form class="form" data-editar="${c.id}" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
      <label>DNI<input name="dni" value="${v(c.dni)}" inputmode="numeric" maxlength="8" required></label>
      <label>Nombres y apellidos<input name="nombre" value="${v(c.nombre)}" required></label>
      <label>Sexo<select name="sexo">${opts(["Mujer", "Hombre"], c.sexo)}</select></label>
      <label>Fecha de nacimiento<input type="date" name="nacimiento" value="${v(c.nacimiento)}"></label>
      <label>Teléfono (WhatsApp)<input name="telefono" value="${v(c.telefono)}" required></label>
      <label>Correo<input name="correo" type="email" value="${v(c.correo)}"></label>
      <label>Dirección<input name="direccion" value="${v(c.direccion)}"></label>
      <label>Distrito<input name="distrito" value="${v(c.distrito)}"></label>
      <label>¿Cómo se enteró?<select name="origen">${opts(["Recomendación", "Facebook", "Anuncio o volante", "Otro"], c.origen)}</select></label>
      <label>Motivo de consulta<input name="motivo" value="${v(f.motivo)}"></label>
      <label>¿Embarazo?<select name="embarazo">${opts(["No aplica", "No", "Sí"], f.embarazo)}</select></label>
      <label style="grid-column:1/-1">Antecedentes, alergias y medicamentos<textarea name="antecedentes">${v(f.antecedentes)}</textarea></label>
      <p class="error msg" style="grid-column:1/-1"></p>
      <button class="btn" style="grid-column:1/-1">Guardar cambios</button>
    </form>`);
}

/* ---------- CONSULTAS ---------- */
const C = (id) => D.clientes.find((c) => c.id === id) || { nombre: "(cliente eliminado)", dni: "", telefono: "" };
const S = (id) => D.servicios.find((s) => s.id === id) || (id ? { nombre: "(servicio eliminado)", precio: 0 } : { nombre: "Evaluación · tratamiento por definir", precio: 0 });
const durSrv = (id) => +S(id).duracion || D.ajustes.duracionDefault;
const nombreAt = (a) => (a.pacienteId ? C(a.pacienteId).nombre : a.nombre) || "Sin nombre";
const clientesOrdenados = () => D.clientes.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));

const ESTADO = { pendiente: "Pendiente", llego: "Llegó", atendida: "Atendida", novino: "No vino",
  cancelada: "Cancelada", reprogramada: "Reprogramada" };
const ETQ = { terapia: "Terapia", sesion: "Sesión de paquete", paquete: "Compra de paquete", compra: "Compra",
  reprogramo: "Reprogramó", cancelo: "Canceló", sindato: "Sin detalle", cita: "Cita atendida" };
const LIBRES_HORARIO = ["cancelada", "reprogramada", "novino"];
const ocupaHorario = (c) => !LIBRES_HORARIO.includes(c.estado);
// Una sesión de paquete queda reservada mientras la cita esté activa
const reservaSesion = (c) => !!c.ventaId && (["pendiente", "llego", "atendida"].includes(c.estado) ||
  (c.estado === "novino" && D.ajustes.novinoConsume));
const usadasDe = (v) => D.citas.filter((c) => c.ventaId === v.id &&
  (c.estado === "atendida" || (c.estado === "novino" && D.ajustes.novinoConsume))).length + D.atenciones.filter((a) => a.ventaId === v.id).length;
const programadasDe = (v) => D.citas.filter((c) => c.ventaId === v.id && ["pendiente", "llego"].includes(c.estado)).length;
const restantes = (v) => v.sesiones - D.citas.filter((c) => c.ventaId === v.id && reservaSesion(c)).length - D.atenciones.filter((a) => a.ventaId === v.id).length;
const pagado = (v) => (v.abonos || []).reduce((s, a) => s + (+a.monto || 0), 0);
const saldoDe = (v) => Math.max(0, (+v.precio || 0) - pagado(v));
const vencido = () => false; // los paquetes no vencen
const ventasActivas = (cid) => D.ventas.filter((v) => (!cid || v.pacienteId === cid) && restantes(v) > 0 && !vencido(v));
const citasDe = (f) => D.citas.filter((c) => c.fecha === f && !["cancelada", "reprogramada"].includes(c.estado))
  .sort((a, b) => a.hora.localeCompare(b.hora));
const esTerapia = (x) => ["terapia", "sesion", "cita"].includes(x.tipo);
const total = (m) => m.reduce((s, x) => s + x.monto, 0);

function srvFrecuentes() {
  const cnt = {}, porNombre = {};
  D.servicios.forEach((s) => { cnt[s.id] = 0; porNombre[norm(s.nombre)] = s.id; });
  D.atenciones.forEach((a) => { const id = porNombre[norm(a.servicio)]; if (id) cnt[id]++; });
  D.citas.forEach((c) => { if (c.servicioId in cnt) cnt[c.servicioId]++; });
  return D.servicios.slice().sort((a, b) => cnt[b.id] - cnt[a.id]);
}

// Dinero que entró entre dos fechas: atenciones del Excel, citas sueltas y abonos de paquetes
function movimientos(desde, hasta) {
  const m = [];
  const dentro = (f) => f >= desde && f <= hasta;
  D.atenciones.forEach((a) => {
    const fcobro = a.pago === "Debe" ? "" : (a.fechaPago || a.fecha);
    if (a.total > 0 && fcobro && dentro(fcobro)) m.push({ fecha: fcobro, texto: nombreAt(a) + " · " + (a.servicio || ETQ[a.tipo]), monto: +a.total, pago: a.pago || "" });
  });
  D.citas.forEach((c) => {
    if (c.estado === "atendida" && !c.ventaId && dentro(c.fecha))
      m.push({ fecha: c.fecha, texto: C(c.pacienteId).nombre + " · " + S(c.servicioId).nombre + (c.pago ? " · " + c.pago : ""), monto: +c.precio, pago: c.pago || "" });
  });
  D.ventas.forEach((v) => (v.abonos || []).forEach((ab) => {
    if (dentro(ab.fecha)) m.push({ fecha: ab.fecha, texto: "Abono · " + C(v.pacienteId).nombre + " · " + v.nombre + (ab.metodo ? " · " + ab.metodo : ""), monto: +ab.monto, pago: ab.metodo || "" });
  }));
  return m.filter((x) => x.monto > 0).sort((a, b) => b.fecha.localeCompare(a.fecha));
}

function historial(cid) {
  const h = [];
  D.atenciones.filter((a) => a.pacienteId === cid).forEach((a) =>
    h.push({ fecha: a.fecha, servicio: a.servicio || "—", tipo: a.tipo, obs: a.obs, total: a.total, pago: a.pago }));
  D.citas.filter((c) => c.pacienteId === cid && c.estado === "atendida").forEach((c) =>
    h.push({ fecha: c.fecha, servicio: S(c.servicioId).nombre, tipo: "cita", obs: c.ventaId ? "Con paquete" : "", total: c.ventaId ? 0 : +c.precio, pago: c.pago || "" }));
  D.ventas.filter((v) => v.pacienteId === cid).forEach((v) =>
    h.push({ fecha: v.fecha, servicio: "Paquete " + v.nombre, tipo: "paquete", obs: `${v.sesiones} sesiones`, total: pagado(v), pago: "" }));
  return h.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

function proxCumple(c) {
  if (!c.nacimiento) return null;
  const [y, m, d] = c.nacimiento.split("-").map(Number);
  const h = new Date(hoy() + "T00:00");
  let n = new Date(h.getFullYear(), m - 1, d);
  if (n < h) n = new Date(h.getFullYear() + 1, m - 1, d);
  return { dias: Math.round((n - h) / 864e5), edad: n.getFullYear() - y, fecha: n };
}
const cumpleanios = () => D.clientes.map((c) => ({ c, k: proxCumple(c) }))
  .filter((x) => x.k && x.k.dias <= 30).sort((a, b) => a.k.dias - b.k.dias);

/* ---------- MENSAJES DE WHATSAPP ---------- */
const urlWA = (c) => "https://wa.me/" + telWA(C(c.pacienteId).telefono) + "?text=" +
  encodeURIComponent(`Hola ${nombreCorto(C(c.pacienteId).nombre)}, te esperamos mañana a las ${hora12(c.hora)} en Perla Ayurveda.`);
const urlWAPaq = (v) => "https://wa.me/" + telWA(C(v.pacienteId).telefono) + "?text=" +
  encodeURIComponent(`Hola ${nombreCorto(C(v.pacienteId).nombre)}, le quedan ${restantes(v)} sesiones de su paquete "${v.nombre}" en Perla Ayurveda. ¿Desea que coordinemos sus próximas citas?`);

/* ---------- UI BASE ---------- */
let pestanaActual = "hoy", filtroCitas = "proximas", periodo = "dia", filtroCli = "todos";
let paqSel = "", textoPaq = "", mesDesde = "", mesHasta = "", filtroDist = "";
let textoBusqueda = "", textoSrv = "", clienteSel = null, cfgTab = "usuarios", cobrando = null;
let salaCobroId = null;     // cita de la sala que espera el método de pago
let nc = null;              // estado de la ventana "Nueva cita"
let resolverDialogo = null; // para confirmaciones

const DIAS = [[1, "Lun"], [2, "Mar"], [3, "Mié"], [4, "Jue"], [5, "Vie"], [6, "Sáb"], [0, "Dom"]];

function aviso(t) {
  const a = $("#aviso");
  a.textContent = t; a.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => (a.hidden = true), 4000);
}

function abrirDialogo(html) {
  const m = $("#modal");
  m.innerHTML = `<div class="modal">${html}</div>`;
  m.hidden = false;
}
function cerrarModal() {
  nc = null;
  if (resolverDialogo) { const r = resolverDialogo; resolverDialogo = null; r(false); }
  $("#modal").hidden = true;
  $("#modal").innerHTML = "";
}
function confirmar(html, aceptar = "Sí, continuar") {
  return new Promise((resolver) => {
    resolverDialogo = resolver;
    abrirDialogo(`<h2>Confirmar</h2><p>${html}</p>
      <div class="cobro" style="justify-content:flex-end;margin-top:14px">
        <button type="button" class="btn secundario" data-dlg="0">Cancelar</button>
        <button type="button" class="btn" data-dlg="1">${aceptar}</button></div>`);
  });
}

/* ---------- LOGIN (FIREBASE AUTH) ---------- */
async function cargarPerfil(user) {
  const snap = await getDoc(doc(db, "usuarios", user.uid));
  if (!snap.exists() || snap.data().activo !== true) return null;
  return { ...snap.data(), id: user.uid };
}

// Crea la cuenta sin cerrar la sesión de la administradora (usa una app secundaria)
async function crearCuentaAuth(correo, clave) {
  const sec = initializeApp(firebaseConfig, "alta-" + Date.now());
  try {
    const authSec = getAuth(sec);
    const cred = await createUserWithEmailAndPassword(authSec, correo, clave);
    await signOut(authSec);
    return cred.user.uid;
  } finally {
    await deleteApp(sec);
  }
}

function mensajeAuth(err) {
  const c = (err && err.code) || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found"))
    return "Correo o contraseña incorrectos.";
  if (c.includes("email-already-in-use")) return "Ya existe una cuenta con ese correo.";
  if (c.includes("weak-password")) return "La contraseña debe tener al menos 6 caracteres.";
  if (c.includes("invalid-email")) return "El correo no es válido.";
  if (c.includes("too-many-requests")) return "Demasiados intentos. Espera unos minutos.";
  if (c.includes("permission-denied")) return "No tienes permiso para hacer esto.";
  return "Ocurrió un error: " + ((err && err.message) || err);
}

// Solo se muestra el panel cuando los datos ya se descargaron de Firestore
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    mostrarLogin(avisoLogin);
    avisoLogin = "";
    return;
  }
  mostrarCargando();
  try {
    const perfil = await cargarPerfil(user);
    if (!perfil) {
      avisoLogin = "Tu cuenta no tiene acceso o está desactivada. Pide a la administradora que la active.";
      await signOut(auth);
      return;
    }
    YO = perfil;
    await cargarDatosDeLaNube();
    USUARIOS = YO.owner ? await cargarColeccion("usuarios") : [];
    if (YO.owner) { sembrarFormulario(); sembrarSeguimiento(); }
    mostrarPanel();
  } catch (err) {
    console.error(err);
    avisoLogin = "No se pudieron cargar los datos. Revisa tu conexión e inténtalo de nuevo.";
    await signOut(auth);
  }
});

function mostrarLogin(msg = "") {
  YO = null;
  $("#panel").hidden = true;
  $("#login").hidden = false;
  $("#loginTitulo").textContent = "Iniciar sesión";
  $("#loginAyuda").textContent = "Ingresa con tu correo y contraseña.";
  $("#loginError").textContent = msg;
  $("#loginBoton").disabled = false;
}

function mostrarCargando() {
  $("#login").hidden = false;
  $("#loginAyuda").textContent = "Cargando datos de la clínica…";
  $("#loginError").textContent = "";
  $("#loginBoton").disabled = true;
}

function mostrarPanel() {
  $("#login").hidden = true;
  $("#panel").hidden = false;
  $("#loginBoton").disabled = false;
  render();
  if (D.ajustes.formularioUrl) sincronizarFormulario(false);
}

$("#formLogin").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#loginError").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("#inUsuario").value.trim(), $("#inClave").value);
    e.target.reset();
  } catch (err) {
    $("#loginError").textContent = mensajeAuth(err);
  }
});

$("#btnSalir").addEventListener("click", () => signOut(auth));

/* ---------- CLIENTES: FORMULARIO COMPARTIDO ---------- */
function formCliente(publico) {
  return `<form class="form" id="${publico ? "fCliPublico" : "fCli"}" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
    ${publico ? '<h1>Registro de cliente</h1><p class="muted">Completa tus datos para registrarte en la clínica.</p>' : ""}
    <label>DNI<input name="dni" inputmode="numeric" maxlength="8" pattern="[0-9]{8}" required></label>
    <label>Nombres y apellidos<input name="nombre" required></label>
    <label>Sexo<select name="sexo"><option>Mujer</option><option>Hombre</option></select></label>
    <label>Fecha de nacimiento<input type="date" name="nacimiento"></label>
    <label>Teléfono (WhatsApp)<input name="telefono" type="tel" required></label>
    <label>Correo<input name="correo" type="email"></label>
    <label>Dirección<input name="direccion"></label>
    <label>Distrito<input name="distrito"></label>
    <label>¿Cómo se enteró?<select name="origen"><option>Recomendación</option><option>Facebook</option><option>Anuncio o volante</option><option>Otro</option></select></label>
    <label>Motivo de consulta<input name="motivo"></label>
    <label>¿Embarazo?<select name="embarazo"><option>No aplica</option><option>No</option><option>Sí</option></select></label>
    <label style="grid-column:1/-1">Antecedentes, alergias y medicamentos<textarea name="antecedentes"></textarea></label>
    <label class="check" style="grid-column:1/-1"><input type="checkbox" name="consentimiento" value="si">
      Acepto que mis datos personales y de salud se usen para mi atención (Ley 29733).</label>
    <p class="error msg" style="grid-column:1/-1"></p>
    <button class="btn" style="grid-column:1/-1">${publico ? "Registrarme" : "Guardar cliente"}</button>
  </form>`;
}

function validarCliente(d) {
  const dni = (d.dni || "").trim();
  if (!/^\d{8}$/.test(dni)) return "El DNI debe tener 8 dígitos.";
  if (D.clientes.some((c) => c.dni === dni)) return "Ya existe un registro con ese DNI.";
  const tel = (d.telefono || "").replace(/\D/g, "");
  if (tel.length < 9) return "El teléfono debe tener 9 dígitos.";
  if (D.clientes.some((c) => (c.telefono || "").replace(/\D/g, "") === tel)) return "Ya existe un cliente con ese teléfono.";
  if (!d.consentimiento) return "Falta el consentimiento para guardar datos de salud.";
  return null;
}

function crearCliente(d) {
  D.clientes.push({
    id: uid(), dni: d.dni.trim(), nombre: d.nombre.trim().toUpperCase(), sexo: d.sexo,
    nacimiento: d.nacimiento || "", telefono: d.telefono.trim(), correo: d.correo || "",
    direccion: d.direccion || "", distrito: d.distrito || "", origen: d.origen,
    registro: hoy(), registroHora: new Date().toTimeString().slice(0, 5), fuente: "app", consentimiento: hoy(),
    ficha: { motivo: d.motivo || "", antecedentes: d.antecedentes || "", embarazo: d.embarazo || "No aplica" },
  });
}

function clientesFiltrados() {
  const r = RANGOS();
  if (!textoBusqueda.trim() && !filtroDist && filtroCli === "todos") return [];
  let l = D.clientes;
  if (filtroCli !== "todos") l = l.filter((c) => c.registro >= r[filtroCli][0] && c.registro <= r[filtroCli][1]);
  if (filtroDist) l = l.filter((c) => norm(c.distrito).trim() === filtroDist);
  const q = norm(textoBusqueda.trim());
  if (q) l = l.filter((c) => norm(c.nombre + " " + c.dni + " " + c.telefono).includes(q));
  return l.slice().sort((a, b) => (filtroCli === "todos" ? a.nombre.localeCompare(b.nombre) : b.registro.localeCompare(a.registro)));
}

function listaClientesHTML() {
  const l = clientesFiltrados();
  if (!l.length) return (!textoBusqueda.trim() && !filtroDist && filtroCli === "todos") ? '<div class="vacio">Escribe un nombre, DNI o teléfono para buscar un cliente.</div>' : '<div class="vacio">No hay clientes con ese filtro.</div>';
  return l.map((c) => {
    const n = historial(c.id).filter(esTerapia).length;
    return `<div class="fila click" data-cli="${c.id}"><div class="crece"><strong>${esc(c.nombre)}</strong>
      <div class="muted">DNI ${esc(c.dni)} · ${esc(c.telefono || "sin teléfono")} · ${esc(c.distrito)}</div></div>
      <span class="muted">Registro: ${fCorta(c.registro)}</span><span class="etq">${n} terapias</span></div>`;
  }).join("");
}

/* ---------- PAQUETES: FILAS ---------- */
function filaVenta(v) {
  const usadas = usadasDe(v), prog = programadasDe(v), libres = restantes(v), saldo = saldoDe(v);
  const pct = Math.min(100, Math.round((usadas / v.sesiones) * 100));
  const sesiones = [
    ...D.citas.filter((c) => c.ventaId === v.id).map((c) => ({ fecha: c.fecha, txt: S(c.servicioId).nombre + " · " + ESTADO[c.estado] })),
    ...D.atenciones.filter((a) => a.ventaId === v.id).map((a) => ({ fecha: a.fecha, txt: (a.servicio || "Sesión") + " · Atendida" })),
  ].sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));
  const abonos = (v.abonos || []).slice().sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));
  const ultima = sesiones.length ? fCorta(sesiones[sesiones.length - 1].fecha) : "—";
  return `<div class="fila" style="flex-direction:column;align-items:stretch">
    <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center">
      <div class="crece"><strong>${esc(C(v.pacienteId).nombre)}</strong>
        <div class="muted">${esc(v.nombre)} · comprado el ${fCorta(v.fecha)} · valor ${soles(v.precio)}${v.descuento ? " (descuento " + soles(v.descuento) + ")" : ""}</div>
        <div class="barra"><span style="width:${pct}%"></span></div>
        <div class="muted">${usadas} usadas · ${prog} programadas · ${libres} libres de ${v.sesiones} · última sesión: ${ultima}</div>
      </div>
      <div class="num-col">${libres <= 0 ? '<span class="etq atendida">Finalizado</span> ' : ""}${saldo > 0 ? `<span class="etq llego">Debe ${soles(saldo)}</span>` : '<span class="etq atendida">Pagado</span>'}</div>
      <div class="acciones">${saldo > 0 ? `<button class="btn secundario" data-abonar="${v.id}">Abonar</button>` : ""}<button class="btn peligro" data-delventa="${v.id}">Eliminar</button></div>
    </div>
    <details style="margin-top:8px"><summary class="muted">Ver detalle: pagos y sesiones</summary>
      <div class="muted" style="margin-top:6px"><strong>Pagos:</strong> ${abonos.length ? abonos.map((ab) => `${fCorta(ab.fecha)} · ${esc(ab.metodo || "")} · ${soles(ab.monto)}`).join(" | ") : "Sin pagos registrados"}</div>
      <div class="muted" style="margin-top:6px"><strong>Sesiones:</strong> ${sesiones.length ? sesiones.map((x) => `${fCorta(x.fecha)} · ${esc(x.txt)}`).join(" | ") : "Aún sin sesiones"}</div>
    </details>
  </div>`;
}

/* ---------- CITAS: FILAS ---------- */
function filaCita(c, conFecha) {
  return `<div class="fila">
    <div class="hora">${esc(hora12(c.hora))}</div>
    <div class="crece"><strong>${esc(C(c.pacienteId).nombre)}</strong>
      <div class="muted">${conFecha ? fDia(c.fecha) + " · " : ""}${esc(S(c.servicioId).nombre)} · ${durSrv(c.servicioId)} min · ${esc(c.recurso || "")} · ${c.ventaId ? "Paquete" : soles(c.precio)}</div></div>
    <span class="etq ${c.estado}">${ESTADO[c.estado] || c.estado}</span>
    <select data-st="${c.id}"><option value="">Cambiar estado…</option>
      ${Object.entries(ESTADO).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}</select>
    ${c.porDefinir ? `<button type="button" class="btn" data-asignar="${c.id}">Asignar tratamiento</button>` : ""}
    ${puede("citas") ? `<button class="btn peligro" data-delcita="${c.id}">Eliminar</button>` : ""}</div>`;
}

function filaHoy(c, esHoy) {
  let acc;
  if (!esHoy) {
    const ok = telWA(C(c.pacienteId).telefono);
    acc = ok ? `<a class="gran wa ${c.recordado ? "hecho" : ""}" href="${urlWA(c)}" target="_blank" rel="noopener" data-recordado="${c.id}">${c.recordado ? "✓ Avisado" : "Recordar"}</a>`
      : '<span class="muted">Sin teléfono válido</span>';
  } else if (cobrando === c.id) {
    acc = `<div class="cobro"><b>¿Cómo pagó ${soles(c.precio)}?</b>
      <button class="gran pago" data-pago="Efectivo" data-id="${c.id}">Efectivo</button>
      <button class="gran pago" data-pago="Yape" data-id="${c.id}">Yape</button>
      <button class="gran sec" data-cancobro="1">Volver</button></div>`;
  } else if (["atendida", "novino", "cancelada", "reprogramada"].includes(c.estado)) {
    acc = `<span class="etq ${c.estado}">${ESTADO[c.estado]}${c.pago ? " · " + c.pago : ""}</span>
      ${c.estado === "atendida" && c.ventaId ? `<button class="btn" data-siguiente="${c.id}">Agendar siguiente</button>` : ""}
      <button class="btn secundario" data-acc="pendiente" data-id="${c.id}">Corregir</button>`;
  } else {
    acc = `${c.estado === "llego" ? '<span class="etq llego">Llegó</span>' : `<button class="gran sec" data-acc="llego" data-id="${c.id}">Llegó</button>`}
      <button class="gran ok" data-acc="atendida" data-id="${c.id}">Atendido</button>
      <button class="gran no" data-acc="novino" data-id="${c.id}">No vino</button>
      <button class="btn secundario" data-reprog="${c.id}">Reprogramar</button>`;
  }
  if (c.porDefinir) acc = `<button type="button" class="btn" data-asignar="${c.id}">Asignar tratamiento</button> ${acc}`;
  return `<div class="cita-hoy ${c.estado}"><div class="hora">${hora12(c.hora)}</div>
    <div class="crece"><strong>${esc(C(c.pacienteId).nombre)}</strong>
    <div class="muted">${esc(S(c.servicioId).nombre)} · ${durSrv(c.servicioId)} min · ${esc(c.recurso || "")}${c.ventaId ? " · Paquete" : ""}</div></div>
    <div class="acciones">${acc}</div></div>`;
}

/* ---------- SERVICIOS ---------- */
function listaSrvHTML() {
  const q = norm(textoSrv.trim());
  const l = srvFrecuentes().filter((s) => !q || norm(s.nombre).includes(q));
  if (!l.length) return '<div class="vacio">No hay servicios con ese nombre.</div>';
  return l.map((s) => `<div class="fila"><div class="crece"><strong>${esc(s.nombre)}</strong>
    <div class="muted">${durSrv(s.id)} min</div></div>
    <span class="monto">${soles(s.precio)}</span>
    <button class="btn peligro" data-delsrv="${s.id}">Eliminar</button></div>`).join("");
}

/* ---------- SALA EN VIVO ---------- */
const salaRango = () => ({ ini: aMin(D.ajustes.inicio), fin: aMin(D.ajustes.fin) });
const horaAhora = () => new Date().toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Actualiza el reloj y la línea roja sin redibujar toda la pantalla
function latirSala() {
  const el = $("#salaReloj");
  if (!el) return;
  el.textContent = horaAhora();
  const l = $("#salaLinea"), r = salaRango(), m = minutosAhora();
  if (l) {
    l.hidden = m < r.ini || m > r.fin;
    l.style.left = "calc(130px + (100% - 130px) * " + (m - r.ini) / (r.fin - r.ini) + ")";
  }
}

function abrirSalaDetalle(id) {
  const c = D.citas.find((x) => x.id === id);
  if (!c) return;
  const cobroPend = !c.ventaId && +c.precio > 0;
  const esperaPago = salaCobroId === c.id;
  abrirDialogo(`<div class="modal-top"><h2>${esc(C(c.pacienteId).nombre)}</h2>
      <button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <p class="muted">${hora12(c.hora)} · ${durSrv(c.servicioId)} min · ${esc(S(c.servicioId).nombre)} · ${c.ventaId ? "Paquete" : soles(c.precio)}</p>
    <p><span class="etq ${c.estado}">${ESTADO[c.estado]}${c.pago ? " · " + esc(c.pago) : ""}</span></p>
    <h3>Sala</h3>
    <select data-salasel="${c.id}">${D.ajustes.recursos.map((r) => `<option ${r === c.recurso ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>
    <h3>Estado</h3>
    ${esperaPago ? `<p><strong>¿Cómo pagó ${soles(c.precio)}?</strong></p>
      <div class="opciones">
        <button class="gran pago" data-spago="Efectivo" data-id="${c.id}">Efectivo</button>
        <button class="gran pago" data-spago="Yape" data-id="${c.id}">Yape</button>
      </div>`
      : `<div class="opciones">
        <button class="gran sec" data-sacc="llego" data-id="${c.id}">Llegó</button>
        <button class="gran ok" data-sacc="atendida" data-id="${c.id}" data-cobra="${cobroPend ? 1 : 0}">Atendido</button>
        <button class="gran no" data-sacc="novino" data-id="${c.id}">No vino</button>
        <button class="btn secundario" data-sacc="pendiente" data-id="${c.id}">Volver a pendiente</button>
        <button class="btn secundario" data-reprog="${c.id}">Reprogramar</button>
      </div>`}`);
}



/* ---------- PANTALLAS ---------- */
const vistas = {
  inicio() {
    return `<section class="caja"><h3>¿De dónde vienen tus clientes?</h3><div class="chips">${distritosHTML()}</div></section>${canalesHTML()}` + vistas.inicioBase();
  },
  inicioBase() {
    const h = hoy(), r = RANGOS();
    const citasHoy = citasDe(h);
    const pend = citasHoy.filter((c) => c.estado === "pendiente").length;
    const paqMes = D.ventas.filter((v) => v.fecha >= r.mes[0] && v.fecha <= r.mes[1]).length;
    const nuevosMes = D.clientes.filter((c) => c.registro >= r.mes[0] && c.registro <= r.mes[1]).length;
    const alerta = ventasActivas().filter((v) => restantes(v) <= 2);
    const cumples = cumpleanios();
    return `<div class="tarjetas">
      <div class="tarjeta" data-tab="citas"><span class="muted">Citas de hoy</span><div class="cifra">${citasHoy.length}</div><small>${pend} pendientes</small></div>
      <div class="tarjeta" data-tab="paquetes"><span class="muted">Paquetes vendidos este mes</span><div class="cifra">${paqMes}</div><small>${ventasActivas().length} activos</small></div>
      <div class="tarjeta" data-tab="ganancias"><span class="muted">Ganancias de hoy</span><div class="cifra">${soles(total(movimientos(h, h)))}</div><small>Ver semana y mes</small></div>
      <div class="tarjeta" data-tab="clientes"><span class="muted">Clientes</span><div class="cifra">${D.clientes.length}</div><small>${nuevosMes} nuevos este mes</small></div>
    </div>
    <div class="dos">
      <section class="caja"><h3>Agenda de hoy</h3>${citasHoy.length ? citasHoy.map((c) => filaCita(c, false)).join("") : '<div class="vacio">No hay citas para hoy.</div>'}</section>
      <section class="caja"><h3>Cumpleaños próximos</h3>${cumples.length ? cumples.slice(0, 12).map(({ c, k }) => `<div class="fila"><div class="crece"><strong>${esc(c.nombre)}</strong>
        <div class="muted">Cumple ${k.edad} años · ${k.fecha.toLocaleDateString("es-PE", { day: "numeric", month: "long" })}</div></div>
        <span class="cumple">${k.dias === 0 ? "¡Hoy!" : k.dias === 1 ? "Mañana" : "En " + k.dias + " días"}</span></div>`).join("")
        : '<div class="vacio">Nadie cumple años en los próximos 30 días.</div>'}</section>
    </div>
    <section class="caja"><h3>Paquetes por terminar</h3>${alerta.length ? alerta.map((v) => `<div class="fila">
      <div class="crece"><strong>${esc(C(v.pacienteId).nombre)}</strong>
      <div class="muted">${esc(v.nombre)} · ${restantes(v)} sesiones libres</div></div>
      ${telWA(C(v.pacienteId).telefono) ? `<a class="gran wa" href="${urlWAPaq(v)}" target="_blank" rel="noopener">Avisar</a>` : ""}</div>`).join("")
      : '<div class="vacio">Ningún paquete está por terminar.</div>'}</section>`;
  },

  citas() {
    const h = hoy();
    let lista = D.citas.filter((c) => filtroCitas === "hoy" ? c.fecha === h : filtroCitas === "proximas" ? c.fecha >= h : true)
      .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    if (filtroCitas === "todas") lista = lista.reverse();
    const listo = D.clientes.length && D.servicios.length;
    return `<h2>Citas</h2>
    ${listo ? '<button class="btn gran" data-nueva="1">+ Nueva cita</button>' : '<div class="caja vacio">Primero registra al menos un cliente y un servicio.</div>'}
    ${horasHTML()}
    <div class="seccion">
      <div style="max-width:220px;margin-bottom:10px"><select id="filtro">
        ${[["proximas", "Próximas"], ["hoy", "Solo hoy"], ["todas", "Todas"]].map(([v, t]) => `<option value="${v}" ${filtroCitas === v ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="caja">${lista.length ? lista.map((c) => filaCita(c, true)).join("") : '<div class="vacio">No hay citas en esta vista.</div>'}</div>
    </div>`;
  },

  clientes() {
    if (clienteSel) return detalleCliente(clienteSel);
    const r = RANGOS();
    const cuenta = (k) => D.clientes.filter((c) => c.registro >= r[k][0] && c.registro <= r[k][1]).length;
    const chip = (k, t, n) => `<button class="chip ${filtroCli === k ? "sel" : ""}" data-fil="${k}">${t} (${n})</button>`;
    const sinVincular = {};
    D.atenciones.filter((a) => !a.pacienteId && a.nombre).forEach((a) => { sinVincular[a.nombre] = (sinVincular[a.nombre] || 0) + 1; });
    const nSin = Object.keys(sinVincular).length;
    return `<h2>Clientes</h2>
    <div class="chips">${chip("todos", "Todos", D.clientes.length)}${chip("semana", "Nuevos esta semana", cuenta("semana"))}${chip("mes", "Nuevos este mes", cuenta("mes"))}${chip("anio", "Nuevos este año", cuenta("anio"))}</div>
    ${reactivarHTML()}
    ${duplicadosHTML()}
    ${importHTML("ant")}
    <input class="buscador" id="buscar" placeholder="Buscar por nombre, DNI o teléfono" value="${esc(textoBusqueda)}">
    ${filtroDist ? `<p class="muted">Mostrando clientes de <strong>${esc((D.clientes.find((c) => norm(c.distrito).trim() === filtroDist) || {}).distrito || "")}</strong>
      · <button type="button" class="btn secundario" data-dist="">Quitar filtro</button></p>` : ""}
    <div class="caja" id="lista">${listaClientesHTML()}</div>
    ${nSin ? `<details class="caja"><summary>${nSin} personas atendidas sin registro de cliente</summary>
      <p class="muted">Aparecen en tus atenciones pero no en el formulario. Su dinero sí cuenta en Ganancias.</p>
      ${Object.entries(sinVincular).sort().map(([n, k]) => `<div class="fila"><div class="crece">${esc(n)}</div><span class="muted">${k} atenciones</span></div>`).join("")}</details>` : ""}`;
  },

  servicios() {
    return `<h2>Servicios</h2>
    <form class="form" id="fSrv">
      <label>Nombre<input name="nombre" required></label>
      <label>Precio (S/)<input name="precio" type="number" min="0" step="0.5" required></label>
      <label>Duración (min)<input name="duracion" type="number" min="5" step="5" value="${D.ajustes.duracionDefault}" required></label>
      <button class="btn">Guardar servicio</button>
    </form>
    <input class="buscador" id="buscarSrv" placeholder="Buscar servicio…" value="${esc(textoSrv)}" autocomplete="off">
    <div class="caja" id="listaSrv">${listaSrvHTML()}</div>
    ${importHTML("srv")}`;
  },

  paquetes() {
    const listo = D.clientes.length;
    const ventas = D.ventas.slice().reverse();
    return `<h2>Paquetes</h2>
    ${saldosHTML()}
    <div class="caja">${ventas.length ? ventas.map(filaVenta).join("") : '<div class="vacio">Aún no hay paquetes vendidos.</div>'}</div>

    <div class="seccion"><h2>Catálogo de paquetes</h2>
    ${importHTML("paq")}
    <details class="caja"><summary>+ Crear paquete</summary>
      <form class="form" id="fPaq">
        <label>Nombre<input name="nombre" required></label>
        <label>Sesiones<input name="sesiones" type="number" min="1" required></label>
        <label>Precio (S/)<input name="precio" type="number" min="0" step="0.5" required></label>
        <button class="btn">Crear paquete</button>
      </form></details>
    <div class="caja">${D.paquetes.map((q) => `<div class="fila"><div class="crece"><strong>${esc(q.nombre)}</strong>
      <div class="muted">${q.sesiones} sesiones</div></div><span class="monto">${soles(q.precio)}</span>
      <button class="btn peligro" data-delpaq="${q.id}">Eliminar</button></div>`).join("") || '<div class="vacio">Aún no hay paquetes.</div>'}</div></div>`;
  },

  ganancias() {
    const r = RANGOS(), nombres = { dia: "Hoy", semana: "Esta semana", mes: "Este mes", anio: "Este año" };
    const mov = (k) => movimientos(r[k][0], r[k][1]);
    const porCobrar = D.ventas.reduce((s, v) => s + saldoDe(v), 0);
    const d = mov(periodo);
    return `${rangoHTML()}
    ${resumenPaquetesHTML()}
    <div class="tarjetas">${["dia", "semana", "mes", "anio"].map((k) => `<div class="tarjeta ${periodo === k ? "sel" : ""}" data-per="${k}">
      <span class="muted">${nombres[k]}</span><div class="cifra">${soles(total(mov(k)))}</div></div>`).join("")}</div>
    <p class="muted">Por cobrar en paquetes: <strong>${soles(porCobrar)}</strong></p>
    <section class="caja"><h3>Detalle: ${nombres[periodo].toLowerCase()}</h3>
      ${d.length ? `<div class="scroll"><table><tbody>${d.map((x) => `<tr><td>${fDia(x.fecha)}</td><td>${esc(x.texto)}</td><td class="num"><strong>${soles(x.monto)}</strong></td></tr>`).join("")}</tbody></table></div>`
        : '<div class="vacio">Sin ingresos en este periodo.</div>'}</section>`;
  },

  configuracion() {
    if (!YO || !YO.owner) return vistas.sinacceso();
    const tab = (k, t) => `<button class="chip ${cfgTab === k ? "sel" : ""}" data-cfg="${k}">${t}</button>`;
    const cuerpo = cfgTab === "usuarios" ? usuariosHTML() : cfgTab === "ajustes" ? ajustesHTML() : respaldoHTML();
    return `<h2>Configuración</h2>
    <div class="chips">${tab("usuarios", "Usuarios y accesos")}${tab("ajustes", "Clínica y horarios")}${tab("respaldo", "Respaldo")}</div>
    ${cuerpo}`;
  },

  sinacceso() {
    return `<div class="caja vacio">No tienes acceso a ninguna sección. Pide a la administradora que te dé permisos.</div>`;
  },
};
vistas.sala = function () {
  const h = hoy(), recs = D.ajustes.recursos, r = salaRango(), total = r.fin - r.ini;
  const pct = (m) => ((m - r.ini) / total) * 100;
  const ahora = minutosAhora();
  const citas = citasDe(h);
  const colDe = (c) => (recs.includes(c.recurso) ? c.recurso : recs[0]);
  const activas = citas.filter((c) => ["pendiente", "llego"].includes(c.estado));
  const enCurso = activas.filter((c) => aMin(c.hora) <= ahora && ahora < aMin(c.hora) + durSrv(c.servicioId));
  const prox = activas.find((c) => aMin(c.hora) > ahora);
  const horas = [];
  for (let m = r.ini; m <= r.fin; m += 60) horas.push(m);
  const fechaTxt = new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" });

  const bloque = (c) => {
    const dur = durSrv(c.servicioId);
    return `<button type="button" class="blq ${c.estado}" data-sdet="${c.id}" style="left:${pct(aMin(c.hora))}%;width:${(dur / total) * 100}%;right:auto;top:8px;bottom:8px;justify-content:center">
      <strong>${esc(C(c.pacienteId).nombre)}</strong>
      <span>${hora12(c.hora)} · ${dur} min</span>
      <span>${esc(S(c.servicioId).nombre)}${c.ventaId ? " · Paquete" : ""}</span>
      <em>${ESTADO[c.estado]}</em>
    </button>`;
  };

  const txtProx = prox
    ? `<strong>Siguiente: ${esc(C(prox.pacienteId).nombre)}</strong> · ${hora12(prox.hora)} · ${esc(colDe(prox))}
       <small>${aMin(prox.hora) - ahora > 0 ? "En " + (aMin(prox.hora) - ahora) + " minutos" : "Ya es su hora"}</small>`
    : `<strong>No hay más citas pendientes hoy</strong>`;
  const txtCurso = enCurso.length
    ? enCurso.map((c) => `${esc(C(c.pacienteId).nombre)} (${esc(colDe(c))})`).join(" · ")
    : "Ninguna";

  const cabecera = `<div style="display:grid;grid-template-columns:130px 1fr;background:var(--soft)">
      <div></div>
      <div style="position:relative;height:36px">
        ${horas.map((m) => `<span style="position:absolute;top:9px;left:${pct(m)}%;transform:translateX(-50%);font-size:14px;font-weight:700;color:var(--muted)">${hora12(aHora(m))}</span>`).join("")}
      </div>
    </div>`;
  const filas = recs.map((x) => `<div style="display:grid;grid-template-columns:130px 1fr;border-top:1px solid var(--line)">
      <div style="padding:14px 12px;font-weight:700;color:var(--primary)">${esc(x)}</div>
      <div style="position:relative;height:110px">
        ${horas.map((m) => `<i style="position:absolute;top:0;bottom:0;left:${pct(m)}%;border-left:1px dashed var(--line)"></i>`).join("")}
        ${citas.filter((c) => colDe(c) === x).map(bloque).join("")}
      </div>
    </div>`).join("");

  return `<div class="sala">
    <div class="sala-top">
      <div><h2>${esc(D.ajustes.clinica)} · Agenda de hoy</h2>
        <p class="muted" style="text-transform:capitalize">${fechaTxt}</p></div>
      <div class="sala-reloj" id="salaReloj">${horaAhora()}</div>
      <button type="button" class="btn secundario" data-fullscreen="1">Pantalla completa</button>
    </div>
    <div class="sala-prox">${txtProx}<small>En curso: ${txtCurso}</small></div>
    <div class="sala-wrap" style="overflow-x:auto">
      <div style="min-width:900px;position:relative">
        ${cabecera}
        ${filas}
        <div id="salaLinea" hidden style="position:absolute;top:0;bottom:0;width:3px;background:#e0245e;z-index:3;pointer-events:none;left:130px"></div>
      </div>
    </div>
    <div class="sala-leyenda">
      <span><i style="background:#f3eefc"></i>Pendiente</span>
      <span><i style="background:#fff4dc"></i>Llegó</span>
      <span><i style="background:#e6f6ee"></i>Atendido</span>
      <span><i style="background:#fbe7f0"></i>No vino</span>
      <span>Toca una cita para cambiar su estado o de sala</span>
    </div>
  </div>`;
};

function detalleCliente(id) {
  const c = C(id), h = historial(id), f = c.ficha || {};
  const ter = h.filter(esTerapia).length;
  const gastado = h.reduce((s, x) => s + (+x.total || 0), 0);
  const ult = h.find(esTerapia);
  const vs = D.ventas.filter((v) => v.pacienteId === id);
  const dato = (t, v) => `<div><span>${t}</span>${esc(v || "—")}</div>`;
  return `<button class="btn secundario" data-volver="1" style="margin-bottom:14px">← Volver a clientes</button>
  <h2>${esc(c.nombre)} <button type="button" class="btn secundario" data-editcli="${c.id}" style="font-size:14px;vertical-align:middle">Editar datos</button> <button type="button" class="btn secundario" data-unir="${c.id}" style="font-size:14px;vertical-align:middle">Unir con otra ficha</button></h2>
  <div class="tarjetas">
    <div class="tarjeta"><span class="muted">Terapias realizadas</span><div class="cifra">${ter}</div></div>
    <div class="tarjeta"><span class="muted">Paquetes comprados</span><div class="cifra">${vs.length}</div></div>
    <div class="tarjeta"><span class="muted">Total pagado</span><div class="cifra">${soles(gastado)}</div></div>
    <div class="tarjeta"><span class="muted">Última terapia</span><div class="cifra" style="font-size:20px">${ult ? fCorta(ult.fecha) : "—"}</div></div>
  </div>
  <section class="caja"><h3>Datos del cliente</h3><div class="datos">
    ${dato("DNI", c.dni)}${dato("Sexo", c.sexo)}${dato("Fecha de nacimiento", fCorta(c.nacimiento))}${dato("Teléfono", c.telefono)}
    ${dato("Correo", c.correo)}${dato("Dirección", c.direccion)}${dato("Distrito", c.distrito)}
    ${dato("Cómo se enteró", c.origen)}${dato("Registrado el", fCorta(c.registro))}</div></section>
  <section class="caja"><h3>Ficha clínica</h3><div class="datos">
    ${dato("Motivo de consulta", f.motivo)}${dato("Antecedentes, alergias y medicamentos", f.antecedentes)}
    ${dato("Embarazo", f.embarazo)}${dato("Consentimiento firmado", c.consentimiento ? fCorta(c.consentimiento) : "")}</div></section>
  ${evaHTML(c)}
  ${serviciosAntiguosHTML(c)}
  <section class="caja"><h3>Paquetes</h3>${vs.length ? vs.map(filaVenta).join("") : '<div class="vacio">Este cliente no tiene paquetes.</div>'}</section>
  <section class="caja"><h3>Historial de atenciones</h3>
    ${h.length ? `<div class="scroll"><table><thead><tr><th>Fecha</th><th>Servicio</th><th>Tipo</th><th>Detalle</th><th class="num">Monto</th></tr></thead><tbody>
    ${h.map((x) => `<tr><td>${fCorta(x.fecha)}</td><td>${esc(x.servicio)}</td><td><span class="etq ${x.tipo}">${ETQ[x.tipo] || x.tipo}</span></td>
      <td>${esc(x.obs)}${x.pago ? " " + esc(x.pago) : ""}</td><td class="num">${x.total ? soles(x.total) : "—"}</td></tr>`).join("")}
    </tbody></table></div>` : '<div class="vacio">Este cliente aún no tiene atenciones registradas.</div>'}</section>`;
}

/* ---------- CONFIGURACIÓN: USUARIOS ---------- */
function usuariosHTML() {
  const checks = (sel = []) => `<div class="perm-grid">${SECCIONES.map(([k, t]) =>
    `<label class="check"><input type="checkbox" name="sec" value="${k}" ${sel.includes(k) ? "checked" : ""}> ${t}</label>`).join("")}</div>`;
  const tarjeta = (u) => `<div class="caja">
    <div class="fila"><div class="crece"><strong>${esc(u.nombre)}</strong> <span class="muted">${esc(u.usuario)}</span></div>
      <span class="etq ${u.activo ? "atendida" : "cancelada"}">${u.owner ? "Administradora" : u.activo ? "Activo" : "Desactivado"}</span></div>
    ${u.owner ? '<p class="muted">Tiene acceso a todas las secciones y a esta configuración.</p>' : `
    <form class="form" data-permisos="${u.id}" style="grid-template-columns:1fr">
      <p class="muted">Secciones que puede ver:</p>
      ${checks(u.permisos)}
      <div class="cobro">
        <button class="btn">Guardar accesos</button>
        <button type="button" class="btn secundario" data-toggle-user="${u.id}">${u.activo ? "Desactivar" : "Activar"}</button>
        <button type="button" class="btn secundario" data-reset="${u.id}">Enviar enlace para cambiar contraseña</button>
        <button type="button" class="btn peligro" data-del-user="${u.id}">Quitar acceso</button>
      </div>
    </form>`}
  </div>`;
  return `<div class="seccion"><h3>Usuarios</h3>${USUARIOS.map(tarjeta).join("")}</div>
  <details class="caja"><summary>+ Crear usuario</summary>
    <p class="muted">Crea la cuenta con un correo y una contraseña temporal. Luego la persona puede cambiarla desde "Mi contraseña".</p>
    <form class="form" id="fUsuario" style="grid-template-columns:1fr 1fr">
      <label>Nombre<input name="nombre" required></label>
      <label>Correo electrónico<input name="usuario" type="email" required autocomplete="off"></label>
      <label>Contraseña temporal (mínimo 6)<input type="password" name="clave" minlength="6" required autocomplete="new-password"></label>
      <div style="grid-column:1/-1"><p class="muted">Elige qué secciones puede ver:</p>${checks(["hoy", "citas", "clientes"])}</div>
      <div style="grid-column:1/-1"><button class="btn">Crear usuario</button></div>
    </form></details>`;
}

/* ---------- CONFIGURACIÓN: AJUSTES ---------- */
function ajustesHTML() {
  const a = D.ajustes;
  return `<form class="form" id="fAjustes" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
    <label>Nombre de la clínica<input name="clinica" value="${esc(a.clinica)}" required></label>
    <label>Hora de inicio<input type="time" name="inicio" value="${a.inicio}" required></label>
    <label>Hora de cierre<input type="time" name="fin" value="${a.fin}" required></label>
    <label>Intervalo entre horas<select name="paso">${[15, 30, 60].map((n) => `<option value="${n}" ${a.paso == n ? "selected" : ""}>${n} minutos</option>`).join("")}</select></label>
    <label>Duración por defecto (min)<input type="number" name="duracionDefault" min="5" step="5" value="${a.duracionDefault}" required></label>
    <label>Salas o camillas (separadas por coma)<input name="recursos" value="${esc(a.recursos.join(", "))}" required></label>
    <label style="grid-column:1/-1">Enlace del formulario (hoja de Google publicada como CSV)<input name="formularioUrl" type="url" placeholder="https://docs.google.com/spreadsheets/d/e/…/pub?output=csv" value="${esc(a.formularioUrl || "")}"></label>
    <label>Revisar el formulario cada<select name="formularioMin">${[2, 5, 10, 30].map((n) => `<option value="${n}" ${(+a.formularioMin || 5) === n ? "selected" : ""}>${n} minutos</option>`).join("")}</select></label>
    <details class="caja" style="grid-column:1/-1"><summary>¿Cómo obtengo el enlace?</summary>
      <ol class="muted"><li>Abre la hoja de respuestas del formulario en Google Sheets.</li>
      <li>Archivo → Compartir → <strong>Publicar en la web</strong>.</li>
      <li>Elige la pestaña de respuestas (no “Todo el documento”) y el formato <strong>Valores separados por comas (.csv)</strong>.</li>
      <li>Pulsa Publicar, copia el enlace y pégalo aquí.</li></ol>
      <p class="error">Ojo: quien tenga ese enlace puede leer la hoja (DNI, teléfonos, direcciones). No lo compartas.</p></details>
    <label class="check"><input type="checkbox" name="novinoConsume" value="si" ${a.novinoConsume ? "checked" : ""}> Si el paciente no vino, se descuenta la sesión del paquete</label>
    <div style="grid-column:1/-1"><button class="btn">Guardar ajustes</button></div>
  </form>`;
}

/* ---------- CONFIGURACIÓN: RESPALDO ---------- */
function respaldoHTML() {
  return `<div class="caja"><h3>Descargar respaldo</h3>
    <p class="muted">Guarda clientes, servicios, paquetes, citas y ajustes en un archivo. No incluye contraseñas.</p>
    <button type="button" class="btn" data-exportar="1">Descargar respaldo (.json)</button></div>
  <div class="caja"><h3>Restaurar respaldo</h3>
    <p class="muted">Reemplaza TODOS los datos actuales por los del archivo.</p>
    <input type="file" id="impFile" accept="application/json"></div>`;
}

function exportar() {
  const blob = new Blob([JSON.stringify({ version: 2, fecha: new Date().toISOString(), datos: D }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "respaldo-fisio-" + hoy() + ".json";
  a.click();
}

async function importar(file) {
  let datos;
  try {
    const j = JSON.parse(await file.text());
    datos = j.datos || j;
    if (!Array.isArray(datos.clientes)) throw new Error();
  } catch {
    alert("El archivo no es un respaldo válido.");
    return;
  }
  if (!(await confirmar("Se reemplazarán <strong>todos</strong> los datos actuales. ¿Continuar?", "Sí, restaurar"))) return;
  D = datos;
  normalizar();
  guardar();
  aviso("Respaldo restaurado");
  render();
}

/* ---------- NUEVA CITA ---------- */
const horasDelDia = () => {
  const out = [], fin = aMin(D.ajustes.fin);
  for (let m = aMin(D.ajustes.inicio); m < fin; m += D.ajustes.paso) out.push(aHora(m));
  return out;
};

// ¿Se cruza con otra cita? Solo choca si ya no quedan salas libres en ese horario
function seSolapan(c, a, b) {
  return aMin(c.hora) < b && a < aMin(c.hora) + durSrv(c.servicioId);
}
function choca(fecha, hora, dur, excluir) {
  const a = aMin(hora), b = a + dur;
  const ocupadas = D.citas.filter((c) => c.id !== excluir && c.fecha === fecha && ocupaHorario(c) && seSolapan(c, a, b));
  return ocupadas.length >= D.ajustes.recursos.length;
}
// Primera sala libre en ese horario
function recursoLibre(fecha, hora, dur, excluir) {
  const a = aMin(hora), b = a + dur;
  const usadas = D.citas.filter((c) => c.id !== excluir && c.fecha === fecha && ocupaHorario(c) && seSolapan(c, a, b))
    .map((c) => c.recurso);
  return D.ajustes.recursos.find((r) => !usadas.includes(r)) || D.ajustes.recursos[0];
}

function abrirNueva(pre = {}) {
  const top = srvFrecuentes()[0];
  nc = { cli: "", q: "", qs: "", srv: top ? top.id : "", precio: top ? top.precio : 0, ventaId: "",
    bloque: false, dias: [1, 3, 5], fecha: hoy(), hora: "", reprogramaDe: "", ...pre };
  if (!("precio" in pre)) nc.precio = S(nc.srv).precio || 0;
  if (nc.cli && !("ventaId" in pre)) nc.ventaId = ventasActivas(nc.cli)[0]?.id || "";
  dibujarModal();
}

function resCli() {
  const q = norm(nc.q.trim());
  if (q.length < 2) return '<div class="vacio">Escribe el nombre, DNI o teléfono del cliente.</div>';
  const l = D.clientes.filter((c) => norm(c.nombre + " " + c.dni + " " + c.telefono).includes(q)).slice(0, 8);
  if (l.length) return l.map((c) => `<button type="button" class="opc lista" data-nccli="${c.id}"><strong>${esc(c.nombre)}</strong> <span class="muted">DNI ${esc(c.dni)}</span></button>`).join("");
  return `<div class="vacio">No está registrado. ${puede("clientes") ? '<button type="button" class="btn secundario" data-irclientes="1">Registrar cliente nuevo</button>' : ""}</div>`;
}

function resSrv() {
  const q = norm(nc.qs.trim());
  const l = q ? srvFrecuentes().filter((s) => norm(s.nombre).includes(q)) : srvFrecuentes().slice(0, 4);
  if (!l.length) return '<div class="vacio">No hay servicios con ese nombre.</div>';
  return `<div class="opciones">${l.map((s) => `<button type="button" class="opc ${nc.srv === s.id ? "sel" : ""}" data-ncsrv="${s.id}">${esc(s.nombre)} <small>${soles(s.precio)} · ${durSrv(s.id)} min</small></button>`).join("")}</div>`;
}

function planBloque(v) {
  const fechas = [], saltadas = [], dur = durSrv(nc.srv);
  const d = new Date(nc.fecha + "T00:00");
  for (let i = 0; i < 365 && fechas.length < restantes(v) && nc.dias.length; i++, d.setDate(d.getDate() + 1)) {
    if (!nc.dias.includes(d.getDay())) continue;
    (choca(aISO(d), nc.hora, dur, nc.reprogramaDe) ? saltadas : fechas).push(aISO(d));
  }
  return { fechas, saltadas };
}

function dibujarModal() {
  const m = $("#modal");
  if (!nc) return cerrarModal();
  const sc = m.firstElementChild ? m.firstElementChild.scrollTop : 0;
  const vs = nc.cli ? ventasActivas(nc.cli) : [];
  const v = vs.find((x) => x.id === nc.ventaId);
  const srv = S(nc.srv), dur = durSrv(nc.srv);
  const plan = v && nc.bloque && nc.hora ? planBloque(v) : null;
  const conflicto = !nc.bloque && nc.hora && choca(nc.fecha, nc.hora, dur, nc.reprogramaDe);
  const pend = tienePendiente(nc.cli, nc.reprogramaDe);
  const listo = nc.cli && (nc.srv || nc.evaluacion) && nc.hora && !pend && !conflicto && (!nc.bloque || (plan && plan.fechas.length));
  const chip = (attr, val, txt, sel, cls = "") => `<button type="button" class="opc ${sel ? "sel" : ""} ${cls}" ${attr}="${val}">${txt}</button>`;

  m.hidden = false;
  m.innerHTML = `<div class="modal">
    <div class="modal-top"><h2>${nc.reprogramaDe ? "Reprogramar cita" : "Nueva cita"}</h2>
      <button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>

    <h3>1. Cliente</h3>
    ${nc.cli ? `<div class="fila"><div class="crece"><strong>${esc(C(nc.cli).nombre)}</strong></div>
        ${nc.reprogramaDe ? "" : '<button type="button" class="btn secundario" data-nccambiar="1">Cambiar</button>'}</div>`
      : `<input id="ncBusca" class="buscador" placeholder="Buscar por nombre, DNI o teléfono" value="${esc(nc.q)}" autocomplete="off">
         <div id="ncRes">${resCli()}</div>`}

    ${deudaHTML()}
    ${pend ? '<div class="caja" style="border-color:#b0306a;background:#fbe7f0"><strong style="color:#b0306a">No se puede agendar a nadie hasta asignar el tratamiento de las evaluaciones pendientes.</strong><p class="muted" style="margin:6px 0 0">Revisa la lista "Evaluaciones sin tratamiento" en Hoy y asigna cada tratamiento.</p></div>' : ""}
    <h3>2. Servicio</h3>
    <button type="button" class="opc ${nc.evaluacion ? "sel" : ""}" data-ncevalua="1" style="margin-bottom:8px">Evaluación (tratamiento por definir)</button>
    <input id="ncBuscaSrv" class="buscador" placeholder="Buscar servicio (ej. masaje, terapia…)" value="${esc(nc.qs)}" autocomplete="off">
    <div id="ncResSrv">${resSrv()}</div>
    <p class="muted">Elegido: <strong>${nc.evaluacion ? "Evaluación" : esc(srv.nombre)}</strong> · ${durSrv(nc.srv)} min</p>

    ${v || nc.evaluacion ? "" : `<div class="form" style="grid-template-columns:1fr 1fr 1fr;margin-top:8px">
      <label>Costo (S/)<input id="ncPrecio" type="number" min="0" step="0.5" value="${nc.precio}"></label>
      <label>Descuento (S/)<input id="ncDesc" type="number" min="0" step="0.5" value="${nc.desc || 0}"></label>
      <div><strong id="ncTotal">Total a cobrar: ${soles(Math.max(0, (+nc.precio || 0) - (+nc.desc || 0)))}</strong></div>
    </div>`}

    ${vs.length ? `<h3>3. Cobro</h3>
      <div class="opciones">${chip("data-nccobro", "", "Pago individual", !nc.ventaId)}
        ${vs.map((x) => chip("data-nccobro", x.id, `Paquete ${esc(x.nombre)} (${restantes(x)} libres)`, nc.ventaId === x.id)).join("")}</div>
      ${v ? `<label class="check"><input type="checkbox" id="ncBloque" ${nc.bloque ? "checked" : ""}> Agendar todas las sesiones libres de una vez</label>` : ""}` : ""}

    <h3>${nc.bloque ? "Desde el día" : "Día"} <span class="muted">${fDia(nc.fecha)}</span></h3>
    <div class="opciones">${chip("data-ncfecha", "hoy", "Hoy", nc.fecha === hoy())}${chip("data-ncfecha", "man", "Mañana", nc.fecha === manana())}
      <input type="date" id="ncFecha" value="${nc.fecha}" style="width:auto"></div>
    ${nc.bloque ? `<h3>Días de la semana</h3><div class="opciones">${DIAS.map(([n, t]) => chip("data-ncdia", n, t, nc.dias.includes(n))).join("")}</div>` : ""}

    <h3>Hora <span class="muted">· dura ${dur} min</span></h3>
    <div class="opciones horas">${horasDelDia().map((h) => {
      const ocup = !nc.bloque && choca(nc.fecha, h, dur, nc.reprogramaDe);
      return `<button type="button" class="opc ${nc.hora === h ? "sel" : ""} ${ocup ? "ocup" : ""}" data-nchora="${h}" ${ocup ? "disabled" : ""}>${hora12(h)}</button>`;
    }).join("")}</div>
    ${!nc.bloque ? '<p class="muted">Las horas deshabilitadas ya no tienen salas libres.</p>' : ""}
    ${conflicto ? '<p class="error">Ese horario ya no tiene salas libres. Elige otra hora.</p>' : ""}

    ${plan ? `<div class="caja resumen"><strong>Se crearán ${plan.fechas.length} citas:</strong> ${plan.fechas.map(fDia).join(", ")}
      ${plan.saltadas.length ? `<p class="muted">Se saltan ${plan.saltadas.map(fDia).join(", ")} porque no hay salas libres a esa hora.</p>` : ""}</div>` : ""}

    <button type="button" class="btn gran grande" data-ncok="1" ${listo ? "" : "disabled"}>
      ${nc.reprogramaDe ? "Guardar nueva fecha" : plan ? `Agendar ${plan.fechas.length} sesiones` : "Agendar cita"}</button>
  </div>`;
  if (m.firstElementChild) m.firstElementChild.scrollTop = sc;
}

function agendar() {
  if (tienePendiente(nc.cli, nc.reprogramaDe)) return;
  const v = D.ventas.find((x) => x.id === nc.ventaId);
  const dur = durSrv(nc.srv);
  const base = { pacienteId: nc.cli, servicioId: nc.evaluacion ? "" : nc.srv, porDefinir: !!nc.evaluacion, hora: nc.hora, ventaId: v ? v.id : "",
    precio: v || nc.evaluacion ? 0 : Math.max(0, (+nc.precio || 0) - (+nc.desc || 0)), descuento: v || nc.evaluacion ? 0 : +nc.desc || 0, estado: "pendiente" };
  let n = 1;
  if (v && nc.bloque) {
    const p = planBloque(v);
    n = p.fechas.length;
    if (!n) return;
    p.fechas.forEach((f) => D.citas.push({ id: uid(), fecha: f, ...base, recurso: recursoLibre(f, nc.hora, dur, "") }));
  } else {
    if (choca(nc.fecha, nc.hora, dur, nc.reprogramaDe)) return;
    if (nc.reprogramaDe) {
      const vieja = D.citas.find((c) => c.id === nc.reprogramaDe);
      if (vieja) vieja.estado = "reprogramada";
    }
    D.citas.push({ id: uid(), fecha: nc.fecha, ...base, recurso: recursoLibre(nc.fecha, nc.hora, dur, nc.reprogramaDe) });
  }
  guardar();
  aviso(n === 1 ? (nc.reprogramaDe ? "Cita reprogramada: " : "Cita agendada: ") + C(nc.cli).nombre + ", " + fDia(nc.fecha) + " " + hora12(nc.hora)
    : n + " citas agendadas para " + C(nc.cli).nombre);
  cerrarModal();
  render();
}

function abrirAbono(id) {
  const v = D.ventas.find((x) => x.id === id);
  if (!v) return;
  abrirDialogo(`<div class="modal-top"><h2>Registrar pago</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <p><strong>${esc(C(v.pacienteId).nombre)}</strong> · ${esc(v.nombre)}</p>
    <p class="muted">Total ${soles(v.precio)} · pagado ${soles(pagado(v))} · debe <strong>${soles(saldoDe(v))}</strong></p>
    <form class="form" id="fAbono" data-venta="${v.id}" style="grid-template-columns:1fr 1fr">
      <label>Monto (S/)<input type="number" name="monto" min="0.5" step="0.5" max="${saldoDe(v)}" value="${saldoDe(v)}" required></label>
      <label>Método<select name="metodo"><option>Efectivo</option><option>Yape</option><option>Plin</option><option>Transferencia</option><option>Tarjeta</option></select></label>
      <label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label>
      <div style="grid-column:1/-1"><button class="btn grande">Registrar pago</button></div>
    </form>`);
}

function abrirMiClave() {
  abrirDialogo(`<div class="modal-top"><h2>Cambiar mi contraseña</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <form class="form" id="fMiClave" style="grid-template-columns:1fr">
      <label>Contraseña actual<input type="password" name="actual" required></label>
      <label>Nueva contraseña (mínimo 6)<input type="password" name="nueva" minlength="6" required></label>
      <label>Repetir nueva contraseña<input type="password" name="repetir" minlength="6" required></label>
      <p class="error msg"></p>
      <button class="btn grande">Guardar</button>
    </form>`);
}

/* ---------- HOY, MAÑANA E IMPRESIÓN ---------- */
// ---------- UNIR FICHAS DUPLICADAS ----------
let unirOrigen = "", unirBusca = "";

function unirResHTML() {
  const q = norm(unirBusca.trim());
  if (q.length < 2) return '<div class="vacio">Escribe el nombre, DNI o teléfono de la ficha correcta.</div>';
  const l = D.clientes.filter((c) => c.id !== unirOrigen && norm(c.nombre + " " + c.dni + " " + c.telefono).includes(q)).slice(0, 8);
  if (!l.length) return '<div class="vacio">No encontré esa ficha.</div>';
  return l.map((c) => `<button type="button" class="opc lista" data-unirdest="${c.id}"><strong>${esc(c.nombre)}</strong> <span class="muted">DNI ${esc(c.dni)}</span></button>`).join("");
}

function abrirUnir(id) {
  unirOrigen = id; unirBusca = "";
  abrirDialogo(`<div class="modal-top"><h2>Unir con otra ficha</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <p class="muted">La ficha de <strong>${esc(C(id).nombre)}</strong> se va a eliminar. Sus citas, paquetes, atenciones y registros de dolor pasan a la ficha que elijas.</p>
    <input id="unirBusca" class="buscador" placeholder="Busca la ficha correcta (nombre, DNI o teléfono)" autocomplete="off">
    <div id="unirRes">${unirResHTML()}</div>`);
}

function unirClientes(origenId, destinoId) {
  const o = C(origenId), d = C(destinoId);
  if (!o || !d || origenId === destinoId) return;
  D.citas.forEach((c) => { if (c.pacienteId === o.id) c.pacienteId = d.id; });
  D.ventas.forEach((v) => { if (v.pacienteId === o.id) v.pacienteId = d.id; });
  D.atenciones.forEach((a) => { if (a.pacienteId === o.id) a.pacienteId = d.id; });
  ["sexo", "nacimiento", "telefono", "correo", "direccion", "distrito", "origen", "dni"].forEach((k) => {
    if (!d[k] && o[k]) d[k] = o[k];
  });
  d.ficha = { ...(o.ficha || {}), ...(d.ficha || {}) };
  if (!d.ficha.antecedentes && o.ficha && o.ficha.antecedentes) d.ficha.antecedentes = o.ficha.antecedentes;
  d.ficha.eva = [...((d.ficha && d.ficha.eva) || []), ...((o.ficha && o.ficha.eva) || [])];
  D.clientes = D.clientes.filter((c) => c.id !== o.id);
  clienteSel = d.id;
  guardar(); cerrarModal(); aviso("Fichas unidas en " + d.nombre); render();
}

function duplicadosHTML() {
  const g = {};
  D.clientes.forEach((c) => { const k = norm(c.nombre).trim(); (g[k] ||= []).push(c); });
  const grupos = Object.values(g).filter((l) => l.length > 1);
  if (!grupos.length) return "";
  return `<details class="caja" open><summary><strong>Posibles fichas duplicadas</strong> (${grupos.length})</summary>
    ${grupos.map((l) => `<div style="border-bottom:1px solid var(--line);padding:6px 0">${l.map((c) => `<div class="fila click" data-cli="${c.id}">
      <div class="crece"><strong>${esc(c.nombre)}</strong><div class="muted">DNI ${esc(c.dni || "sin DNI")} · ${esc(c.telefono || "sin teléfono")}</div></div>
      <span class="muted">Abrir ficha</span></div>`).join("")}</div>`).join("")}
  </details>`;
}

// ---------- EVALUACIONES SIN TRATAMIENTO ----------
// Mientras haya una evaluación sin tratamiento, no se agenda a nadie
const tienePendiente = (pid, excluir) => D.citas.some((c) => c.porDefinir && c.id !== excluir &&
  !["cancelada", "reprogramada"].includes(c.estado));

function pendientesTratHTML() {
  const l = D.citas.filter((c) => c.porDefinir && !["cancelada", "reprogramada"].includes(c.estado))
    .sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
  if (!l.length) return "";
  return `<details class="caja" open><summary><strong>Evaluaciones sin tratamiento</strong> (${l.length})</summary>
    ${l.map((c) => `<div class="fila"><div class="crece"><strong>${esc(C(c.pacienteId).nombre)}</strong>
      <div class="muted">${fDia(c.fecha)} · ${hora12(c.hora)} · no se puede agendar a nadie hasta asignar este tratamiento</div></div>
      <button type="button" class="btn" data-asignar="${c.id}">Asignar tratamiento</button></div>`).join("")}
  </details>`;
}

let asigId = "", asigSrv = "", asigBusca = "", asigCosto = "";
function asigResHTML() {
  const q = norm(asigBusca.trim());
  const l = D.servicios.filter((s) => !q || norm(s.nombre).includes(q)).slice(0, 10);
  if (!l.length) return '<div class="vacio">No hay tratamientos con ese nombre. Créalo en Servicios.</div>';
  return l.map((s) => `<button type="button" class="opc lista ${asigSrv === s.id ? "sel" : ""}" data-asigsrv="${s.id}"><strong>${esc(s.nombre)}</strong> <small>${soles(s.precio)}</small></button>`).join("");
}
function dibujarAsignar() {
  const c = D.citas.find((x) => x.id === asigId);
  if (!c) return cerrarModal();
  const srv = D.servicios.find((x) => x.id === asigSrv);
  abrirDialogo(`<div class="modal-top"><h2>Asignar tratamiento</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <p><strong>${esc(C(c.pacienteId).nombre)}</strong> · ${fDia(c.fecha)} · ${hora12(c.hora)}</p>
    <input id="asigBusca" class="buscador" placeholder="Buscar tratamiento" autocomplete="off" value="${esc(asigBusca)}">
    <div id="asigRes">${asigResHTML()}</div>
    ${srv ? `<p class="muted">Elegido: <strong>${esc(srv.nombre)}</strong></p>` : ""}
    <label>Costo (S/)<input id="asigCosto" type="number" min="0" step="0.5" value="${asigCosto}"></label>
    <button type="button" class="btn grande" data-asigok="1" ${srv ? "" : "disabled"}>Guardar tratamiento</button>`);
}
function abrirAsignar(id) {
  const c = D.citas.find((x) => x.id === id);
  if (!c) return;
  asigId = id; asigSrv = ""; asigBusca = ""; asigCosto = "";
  dibujarAsignar();
}
function guardarAsignar() {
  const c = D.citas.find((x) => x.id === asigId), srv = D.servicios.find((x) => x.id === asigSrv);
  if (!c || !srv) return;
  c.servicioId = srv.id;
  c.porDefinir = false;
  if (!c.ventaId) c.precio = +asigCosto || 0;
  guardar(); cerrarModal(); aviso("Tratamiento asignado: " + srv.nombre); render();
}

// Deuda de paquetes del paciente seleccionado en Nueva cita
function deudaHTML() {
  if (!nc || !nc.cli) return "";
  const debe = D.ventas.filter((v) => v.pacienteId === nc.cli && saldoDe(v) > 0);
  if (!debe.length) return "";
  const tot = debe.reduce((t, v) => t + saldoDe(v), 0);
  return `<div class="caja" style="border-color:#b0306a;background:#fbe7f0">
    <strong style="color:#b0306a">Esta persona debe ${soles(tot)}</strong>
    ${debe.map((v) => `<div class="muted">${esc(v.nombre)} · debe ${soles(saldoDe(v))} · compró el ${fCorta(v.fecha)}</div>`).join("")}
  </div>`;
}

function actualizaTotal() {
  const el = $("#ncTotal");
  if (el) el.textContent = "Total a cobrar: " + soles(Math.max(0, (+nc.precio || 0) - (+nc.desc || 0)));
}

function abrirCobroCita(id) {
  const c = D.citas.find((x) => x.id === id);
  if (!c) return;
  abrirDialogo(`<div class="modal-top"><h2>¿Cómo pagó?</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <p><strong>${esc(C(c.pacienteId).nombre)}</strong> · ${soles(c.precio)}</p>
    <div class="opciones">${["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"].map((m) =>
      `<button type="button" class="gran pago" data-cobrar="${c.id}" data-metodo="${m}">${m}</button>`).join("")}</div>`);
}

// ---------- VENDER PAQUETES (sección única) ----------
let vnCli = "", vnBusca = "";
function vnResHTML() {
  const q = norm(vnBusca.trim());
  if (q.length < 2) return "";
  const l = D.clientes.filter((c) => norm(c.nombre + " " + c.dni + " " + c.telefono).includes(q)).slice(0, 6);
  if (!l.length) return '<div class="vacio">No está registrado. Regístralo en Clientes primero.</div>';
  return l.map((c) => `<button type="button" class="opc lista" data-vncli="${c.id}"><strong>${esc(c.nombre)}</strong> <span class="muted">DNI ${esc(c.dni)}</span></button>`).join("");
}

// ---------- SERVICIOS ANTIGUOS (sección propia) ----------
let antFecha = hoy(), antPac = "", antNombre = "", antBusca = "", antTipo = "sesion", antSrv = "", antSrvBusca = "",
  antPaq = "", antPaqBusca = "", antCosto = "", antPago = "Efectivo", antVenta = "";
const PAGOS_ANT = ["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta", "Debe"];
let antHora = "";
let antVence = "";
let antDesc = "";

function antResHTML() {
  const q = norm(antBusca.trim());
  if (q.length < 2) return "";
  const l = D.clientes.filter((c) => norm(c.nombre + " " + c.dni + " " + c.telefono).includes(q)).slice(0, 6);
  if (l.length) return l.map((c) => `<button type="button" class="opc lista" data-antpac="${c.id}"><strong>${esc(c.nombre)}</strong> <span class="muted">DNI ${esc(c.dni)}</span></button>`).join("");
  if (/\d/.test(antBusca)) return '<div class="vacio">No está registrado. Regístralo primero en Clientes para elegirlo aquí.</div>';
  return '<div class="vacio">No está registrado. <button type="button" class="btn secundario" data-antnombre="1">Usar solo este nombre</button></div>';
}

function antSrvResHTML() {
  const q = norm(antSrvBusca.trim());
  const l = q ? D.servicios.filter((s) => norm(s.nombre).includes(q)).slice(0, 8) : srvFrecuentes().slice(0, 4);
  if (!l.length) return '<div class="vacio">No hay servicios con ese nombre.</div>';
  return `<div class="opciones">${l.map((s) => `<button type="button" class="opc ${antSrv === s.id ? "sel" : ""}" data-antsrv="${s.id}">${esc(s.nombre)} <small>${soles(s.precio)}</small></button>`).join("")}</div>`;
}

function antPaqResHTML() {
  const q = norm(antPaqBusca.trim());
  const l = q ? D.paquetes.filter((p) => norm(p.nombre).includes(q)).slice(0, 8) : D.paquetes.slice(0, 6);
  if (!l.length) return '<div class="vacio">No hay paquetes con ese nombre. Créalo en Paquetes.</div>';
  return `<div class="opciones">${l.map((p) => `<button type="button" class="opc ${antPaq === p.id ? "sel" : ""}" data-antpaq="${p.id}">${esc(p.nombre)} <small>${p.sesiones} ses. · ${soles(p.precio)}</small></button>`).join("")}</div>`;
}

function guardarAntiguo() {
  const pac = antPac ? C(antPac) : null;
  if (!pac && !antNombre) { alert("Elige primero el paciente."); return; }
  if (antTipo === "paquete") {
    const p = D.paquetes.find((x) => x.id === antPaq);
    if (!p) { alert("Elige el paquete que compró."); return; }
    if (!pac) { alert("Para vender un paquete, el paciente tiene que estar registrado en Clientes."); return; }
    const monto = Math.max(0, (antCosto === "" ? p.precio : (+antCosto || 0)) - (+antDesc || 0));
    D.ventas.push({ id: uid(), pacienteId: pac.id, nombre: p.nombre, sesiones: p.sesiones, precio: monto, fecha: antFecha,
      vence: antVence || sumarDias(antFecha, D.ajustes.vigenciaDias), abonos: antPago === "Debe" ? [] : [{ fecha: antFecha, monto, metodo: antPago }] });
    aviso("Paquete registrado: " + p.nombre);
  } else {
    const srv = D.servicios.find((x) => x.id === antSrv);
    const v = antVenta ? D.ventas.find((x) => x.id === antVenta) : null;
    if (!srv && !v) { alert("Elige el servicio que realizó, o el paquete del que salió la sesión."); return; }
    if (v && restantes(v) <= 0) { alert("Ese paquete ya no tiene sesiones libres."); return; }
    const bruto = antCosto === "" ? (srv ? srv.precio : 0) : (+antCosto || 0);
    const monto = v ? 0 : Math.max(0, bruto - (+antDesc || 0));
    const reg = { id: uid(), fecha: antFecha, hora: antHora, servicio: srv ? srv.nombre : "Sesión de " + v.nombre, tipo: "terapia", total: monto,
      pago: v ? "Paquete" : antPago, obs: "" };
    if (pac) reg.pacienteId = pac.id; else reg.nombre = antNombre;
    if (v) reg.ventaId = v.id;
    D.atenciones.push(reg);
    aviso("Servicio registrado" + (pac ? ": " + pac.nombre : ""));
  }
  // Se limpian los datos del paciente; la fecha se queda
  antPac = ""; antNombre = ""; antBusca = ""; antSrv = ""; antSrvBusca = "";
  antPaq = ""; antPaqBusca = ""; antCosto = ""; antVenta = ""; antVence = ""; antDesc = "";
  guardar();
  render();
}

vistas.antiguos = function () {
  const pac = antPac ? C(antPac) : null;
  const ventas = pac ? D.ventas.filter((v) => v.pacienteId === pac.id && restantes(v) > 0) : [];
  const pagoSel = `<label>Pago<select id="antPago">${PAGOS_ANT.map((p) => `<option ${antPago === p ? "selected" : ""}>${p}</option>`).join("")}</select></label>`;
  const pacHTML = pac
    ? `<div class="fila"><div class="crece"><strong>${esc(pac.nombre)}</strong><div class="muted">DNI ${esc(pac.dni)}</div></div><button type="button" class="btn secundario" data-antcambiar="1">Cambiar</button></div>`
    : antNombre
      ? `<div class="fila"><div class="crece"><strong>${esc(antNombre)}</strong><div class="muted">Sin registro (solo nombre)</div></div><button type="button" class="btn secundario" data-antcambiar="1">Cambiar</button></div>`
      : `<input id="antBusca" class="buscador" placeholder="Escribe el DNI o el nombre del paciente" autocomplete="off" value="${esc(antBusca)}"><div id="antRes">${antResHTML()}</div>`;
  const tipos = `<div class="opciones">
      <button type="button" class="opc ${antTipo === "sesion" ? "sel" : ""}" data-anttipo="sesion">Sesión o servicio</button>
      <button type="button" class="opc ${antTipo === "paquete" ? "sel" : ""}" data-anttipo="paquete">Compró un paquete</button></div>`;
  let cuerpo;
  if (antTipo === "paquete") {
    const elegido = D.paquetes.find((p) => p.id === antPaq);
    cuerpo = `<label>Buscar paquete<input id="antPaqBusca" class="buscador" placeholder="Escribe el nombre del paquete" autocomplete="off" value="${esc(antPaqBusca)}"></label>
      <div id="antPaqRes">${antPaqResHTML()}</div>
      ${elegido ? `<p class="muted">Elegido: <strong>${esc(elegido.nombre)}</strong></p>` : ""}
      <div class="form" style="grid-template-columns:1fr 1fr">
        <label>Costo cobrado (S/)<input id="antCosto" type="number" min="0" step="0.5" value="${antCosto}" placeholder="${elegido ? elegido.precio : ""}"></label>
        <label>Descuento (S/)<input id="antDesc" type="number" min="0" step="0.5" value="${antDesc}"></label>
        ${pagoSel}
      </div>`;
  } else {
    const elegido = D.servicios.find((s) => s.id === antSrv);
    cuerpo = `<label>Buscar servicio<input id="antSrvBusca" class="buscador" placeholder="Escribe el servicio (ej. masaje, terapia…)" autocomplete="off" value="${esc(antSrvBusca)}"></label>
      <div id="antSrvRes">${antSrvResHTML()}</div>
      ${elegido ? `<p class="muted">Elegido: <strong>${esc(elegido.nombre)}</strong></p>` : ""}
      ${ventas.length ? `<label>¿Esta sesión salió de un paquete?<select id="antVenta"><option value="">No, pago normal</option>${ventas.map((v) => `<option value="${v.id}" ${antVenta === v.id ? "selected" : ""}>${esc(v.nombre)} · ${restantes(v)} libres</option>`).join("")}</select></label>` : ""}
      <div class="form" style="grid-template-columns:1fr 1fr">
        ${antVenta ? '<p class="muted">Se descuenta una sesión del paquete. No se cobra de nuevo.</p>'
          : `<label>Costo (S/)<input id="antCosto" type="number" min="0" step="0.5" value="${antCosto}"></label><label>Descuento (S/)<input id="antDesc" type="number" min="0" step="0.5" value="${antDesc}"></label>${pagoSel}`}
      </div>`;
  }
  const dia = D.atenciones.filter((a) => a.fecha === antFecha).slice().reverse();
  const tot = dia.reduce((s, a) => s + (+a.total || 0), 0);
  return `<h2>Servicios antiguos</h2>
    <div class="form" style="grid-template-columns:260px 1fr;align-items:center">
      <label>Fecha de los servicios<input type="date" id="antFecha" value="${antFecha}"></label>
      <label>Hora<input type="time" id="antHora" value="${antHora}"></label>
      <p class="muted">La fecha se queda igual para todos los pacientes de ese día. Cámbiala solo cuando pases a otro día.</p>
    </div>
    <section class="caja">
      <h3>1. Paciente</h3>${pacHTML}
      <h3>2. ¿Qué hizo?</h3>${tipos}
      ${cuerpo}
      <button type="button" class="btn gran grande" data-antguardar="1">Guardar y seguir con el siguiente</button>
    </section>
    <section class="caja"><h3>Registrados el ${fDia(antFecha)} · ${dia.length} · ${soles(tot)}</h3>
      ${dia.length ? dia.slice(0, 60).map((a) => `<div class="fila"><div class="crece"><strong>${esc(nombreAt(a))}</strong>
        <div class="muted">${a.hora ? hora12(a.hora) + " · " : ""}${esc(a.servicio || "")} · ${a.ventaId ? "Sesión de paquete" : esc(a.pago || "")}</div></div>
        <span class="monto">${a.total ? soles(a.total) : "—"}</span>
        <button type="button" class="btn peligro" data-delant="${a.id}">Quitar</button></div>`).join("")
        : '<div class="vacio">Aún no has registrado servicios para este día.</div>'}
    </section>`;
};

vistas.vender = function () {
  if (!D.clientes.length) return '<h2>Vender paquetes</h2><div class="caja vacio">Primero registra al menos un cliente.</div>';
  const cli = vnCli ? C(vnCli) : null;
  const elegido = paqObj();
  return `<h2>Vender paquetes</h2>
    <section class="caja">
      <h3>1. Cliente</h3>
      ${cli ? `<div class="fila"><div class="crece"><strong>${esc(cli.nombre)}</strong><div class="muted">DNI ${esc(cli.dni)}</div></div><button type="button" class="btn secundario" data-vncambiar="1">Cambiar</button></div>`
        : `<input id="vnBusca" class="buscador" placeholder="Escribe el DNI o el nombre del cliente" autocomplete="off" value="${esc(vnBusca)}"><div id="vnRes">${vnResHTML()}</div>`}
      <h3>2. Paquete</h3>
      <input id="buscaPaq" class="buscador" placeholder="Escribe el nombre del paquete…" autocomplete="off" value="${esc(textoPaq)}">
      <div id="resPaq">${resPaqHTML()}</div>
      <h3>3. Cobro</h3>
      <form class="form" id="fVenta" style="grid-template-columns:1fr 1fr 1fr">
        <input type="hidden" name="pacienteId" value="${vnCli}">
        <input type="hidden" name="paqueteId" id="paqId" value="${paqSel}">
        <label>Precio (S/)<input type="number" name="precio" id="inPaqPrecio" min="0" step="0.5" value="${elegido ? elegido.precio : ""}" required></label>
        <label>Descuento (S/)<input type="number" name="descuento" min="0" step="0.5" value="0"></label>
        <label>Pago inicial (S/)<input type="number" name="pago" min="0" step="0.5" value="0"></label>
        <label>Método<select name="metodo"><option>Efectivo</option><option>Yape</option><option>Plin</option><option>Transferencia</option><option>Tarjeta</option></select></label>
        <label>Fecha<input type="date" name="fecha" value="${hoy()}" required></label>
        <button class="btn grande" style="grid-column:1/-1">Vender paquete</button>
      </form>
    </section>`;
};

function abrirCobroDeuda(id) {
  const a = D.atenciones.find((x) => x.id === id);
  if (!a) return;
  abrirDialogo(`<div class="modal-top"><h2>¿Cómo pagó?</h2><button type="button" class="btn secundario" data-cerrar="1">Cerrar</button></div>
    <p><strong>${esc(nombreAt(a))}</strong> · ${esc(a.servicio || "")} · ${soles(a.total)}</p>
    <div class="opciones">${["Efectivo", "Yape", "Plin", "Transferencia", "Tarjeta"].map((m) =>
      `<button type="button" class="gran pago" data-cobradeuda="${a.id}" data-metodo="${m}">${m}</button>`).join("")}</div>`);
}

vistas.deudas = function () {
  const l = D.atenciones.filter((a) => a.pago === "Debe" && +a.total > 0).sort((x, y) => x.fecha.localeCompare(y.fecha));
  const tot = l.reduce((s, a) => s + (+a.total || 0), 0);
  const grupos = {};
  l.forEach((a) => { const k = nombreAt(a); (grupos[k] ||= []).push(a); });
  return `<h2>Deudas por cobrar</h2>
    <p class="muted">Total por cobrar: <strong>${soles(tot)}</strong> · ${l.length} servicios · ${Object.keys(grupos).length} personas</p>
    ${l.length ? Object.entries(grupos).sort((a, b) => a[0].localeCompare(b[0])).map(([n, items]) => `<section class="caja">
      <h3>${esc(n)} · ${soles(items.reduce((s, a) => s + (+a.total || 0), 0))}</h3>
      ${items.map((a) => `<div class="fila"><div class="crece"><strong>${esc(a.servicio || "")}</strong>
        <div class="muted">${fCorta(a.fecha)}${a.hora ? " · " + hora12(a.hora) : ""}</div></div>
        <span class="monto">${soles(a.total)}</span>
        <button type="button" class="btn" data-cobrardeuda="${a.id}">Cobrar</button></div>`).join("")}
    </section>`).join("") : '<div class="caja vacio">Nadie debe por servicios.</div>'}`;
};

vistas.registrar = function () {
  return `<h2>Registrar cliente nuevo</h2>${formCliente(false)}`;
};

vistas.hoy = function () {
  const h = hoy(), m = manana(), lh = citasDe(h), lm = citasDe(m);
  const faltan = lm.filter((c) => !c.recordado && telWA(C(c.pacienteId).telefono)).length;
  const bloque = (titulo, f, lista, esHoy, extra) => `<section class="dia"><div class="dia-barra"><h2>${titulo} <span class="muted">${fDia(f)}</span></h2>
    <div class="dia-botones">${extra}<button class="btn secundario" data-imprimir="${f}">Imprimir agenda</button></div></div>
    ${lista.length ? lista.map((c) => filaHoy(c, esHoy)).join("") : '<div class="vacio">No hay citas.</div>'}</section>`;
  return pendientesTratHTML() + bloque("Hoy", h, lh, true, "") +
    bloque("Mañana", m, lm, false, lm.length ? `<button class="btn" data-recordar="1" ${faltan ? "" : "disabled"}>${faltan ? `Recordar a los de mañana (${faltan})` : "Todos avisados"}</button>` : "");
};

function imprimir(f) {
  $("#hojaImpresion").innerHTML = `<h1>${esc(D.ajustes.clinica)} · Agenda</h1><h2>${fDia(f)}</h2>
    <table><thead><tr><th>Hora</th><th>Cliente</th><th>Teléfono</th><th>Servicio</th><th>Sala</th><th>Cobro</th><th>Pago</th></tr></thead><tbody>
    ${citasDe(f).map((c) => `<tr><td>${hora12(c.hora)}</td><td>${esc(C(c.pacienteId).nombre)}</td><td>${esc(C(c.pacienteId).telefono)}</td>
    <td>${esc(S(c.servicioId).nombre)}</td><td>${esc(c.recurso || "")}</td><td>${c.ventaId ? "Paquete" : soles(c.precio)}</td><td></td></tr>`).join("")}</tbody></table>`;
  window.print();
}

/* ---------- RENDER Y NAVEGACIÓN ---------- */
function render() {
  $("#hoy").textContent = new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (YO) $("#quien").textContent = YO.nombre + (YO.owner ? " · Administradora" : "");
  const lista = secciones();
  if (!lista.includes(pestanaActual)) pestanaActual = lista[0] || "sinacceso";
  $("#nav").innerHTML = lista.map((id) => `<button data-tab="${id}" class="${id === pestanaActual ? "activa" : ""}">${ETQ_SEC[id]}</button>`).join("");
  try {
    $("#app").innerHTML = (vistas[pestanaActual] || vistas.sinacceso)();
  } catch (err) {
    console.error(err);
    $("#app").innerHTML = `<div class="caja error"><strong>Esta sección tuvo un error.</strong>
      <p class="muted">${esc(err.message)}</p><p class="muted">Avísame con este mensaje para corregirlo.</p></div>`;
  }
  $("#btnNueva").hidden = !puede("citas");
  latirSala();
}

$("#btnMiClave").addEventListener("click", abrirMiClave);

/* ---------- EVENTOS: CLIC ---------- */
document.addEventListener("click", async (e) => {
  const q = (s) => e.target.closest(s);
  const d = (s, k) => { const el = q(s); return el ? el.dataset[k] : undefined; };

  if (q("[data-editcli]")) { abrirEditarCliente(d("[data-editcli]", "editcli")); return; }
  if (q("[data-dist]")) {
    const k = d("[data-dist]", "dist");
    filtroDist = k && filtroDist !== k ? k : "";
    render();
    return;
  }
  if (q("[data-antpac]")) { antPac = d("[data-antpac]", "antpac"); antNombre = ""; antBusca = ""; render(); return; }
  if (q("[data-antnombre]")) { antNombre = antBusca.trim(); antBusca = ""; render(); return; }
  if (q("[data-antcambiar]")) { antPac = ""; antNombre = ""; antBusca = ""; render(); return; }
  if (q("[data-anttipo]")) { antTipo = d("[data-anttipo]", "anttipo"); antSrv = ""; antPaq = ""; antVenta = ""; antCosto = ""; render(); return; }
  if (q("[data-antsrv]")) { antSrv = d("[data-antsrv]", "antsrv"); antCosto = String(S(antSrv).precio || ""); render(); return; }
  if (q("[data-antpaq]")) { antPaq = d("[data-antpaq]", "antpaq"); const p = D.paquetes.find((x) => x.id === antPaq); antCosto = p ? String(p.precio) : ""; render(); return; }
  if (q("[data-antguardar]")) { guardarAntiguo(); return; }
  if (q("[data-delant]")) {
    const a = D.atenciones.find((x) => x.id === d("[data-delant]", "delant"));
    if (a && await confirmar(`¿Quitar el servicio de ${esc(nombreAt(a))} del ${fCorta(a.fecha)}?`, "Sí, quitar")) {
      D.atenciones = D.atenciones.filter((x) => x !== a); guardar(); render();
    }
    return;
  }
  if (q("[data-unir]")) { abrirUnir(d("[data-unir]", "unir")); return; }
  if (q("[data-unirdest]")) {
    const dest = d("[data-unirdest]", "unirdest");
    const o = C(unirOrigen), t = C(dest);
    if (await confirmar(`¿Unir ${esc(o.nombre)} con ${esc(t.nombre)}? La ficha de ${esc(o.nombre)} se eliminará. No se puede deshacer.`, "Sí, unir")) {
      unirClientes(unirOrigen, dest);
    }
    return;
  }
  if (q("[data-ncevalua]")) { nc.evaluacion = !nc.evaluacion; if (nc.evaluacion) nc.srv = ""; return dibujarModal(); }
  if (q("[data-asignar]")) { abrirAsignar(d("[data-asignar]", "asignar")); return; }
  if (q("[data-asigsrv]")) {
    asigSrv = d("[data-asigsrv]", "asigsrv");
    const srv = D.servicios.find((x) => x.id === asigSrv);
    asigCosto = srv ? String(srv.precio) : "";
    dibujarAsignar(); return;
  }
  if (q("[data-asigok]")) { guardarAsignar(); return; }
  if (q("[data-vncli]")) { vnCli = d("[data-vncli]", "vncli"); vnBusca = ""; render(); return; }
  if (q("[data-vncambiar]")) { vnCli = ""; vnBusca = ""; render(); return; }
  if (q("[data-cobrardeuda]")) { abrirCobroDeuda(d("[data-cobrardeuda]", "cobrardeuda")); return; }
  if (q("[data-cobradeuda]")) {
    const a = D.atenciones.find((x) => x.id === d("[data-cobradeuda]", "cobradeuda"));
    if (a) { a.pago = d("[data-cobradeuda]", "metodo"); a.fechaPago = hoy(); guardar(); }
    cerrarModal(); render(); return;
  }
  if (q("[data-cobrar]")) {
    const c = D.citas.find((x) => x.id === d("[data-cobrar]", "cobrar"));
    if (c) { c.estado = "atendida"; c.pago = d("[data-cobrar]", "metodo"); guardar(); }
    cerrarModal(); render(); return;
  }
  if (q("[data-selpaq]")) {
    paqSel = d("[data-selpaq]", "selpaq");
    const p = paqObj();
    if ($("#paqId")) $("#paqId").value = paqSel;
    if (p && $("#inPaqPrecio")) $("#inPaqPrecio").value = p.precio;
    if ($("#resPaq")) $("#resPaq").innerHTML = resPaqHTML();
    return;
  }
  if (q("[data-crearpaq]")) {
    const nombre = ($("#nPaqNom").value || "").trim(), ses = +$("#nPaqSes").value, precio = +$("#nPaqPre").value;
    if (!nombre || !(ses > 0) || !(precio >= 0)) { alert("Escribe el nombre, las sesiones y el precio del paquete."); return; }
    const nuevo = { id: uid(), nombre, sesiones: ses, precio };
    D.paquetes.push(nuevo);
    paqSel = nuevo.id; textoPaq = "";
    const cli = document.querySelector('select[name="pacienteId"]');
    if (cli) preVenta = cli.value;
    guardar(); aviso("Paquete creado: " + nombre); render();
    return;
  }

  // Diálogos
  if (q("[data-dlg]")) {
    const r = resolverDialogo;
    resolverDialogo = null;
    cerrarModal();
    return r && r(d("[data-dlg]", "dlg") === "1");
  }
  if (q("[data-cerrar]")) return cerrarModal();

  // Navegación
  if (q("[data-tab]")) {
    const t = d("[data-tab]", "tab");
    if (secciones().includes(t)) { pestanaActual = t; clienteSel = null; render(); }
    return;
  }
  if (q("[data-nueva]") || q("#btnNueva")) { if (puede("citas")) abrirNueva(); return; }
  if (q("[data-per]")) { periodo = d("[data-per]", "per"); return render(); }
  if (q("[data-fil]")) { filtroCli = d("[data-fil]", "fil"); return render(); }
  if (q("[data-cli]")) { clienteSel = d("[data-cli]", "cli"); render(); window.scrollTo(0, 0); return; }
  if (q("[data-volver]")) { clienteSel = null; return render(); }
  if (q("[data-cfg]")) { cfgTab = d("[data-cfg]", "cfg"); return render(); }
  if (q("[data-imprimir]")) return imprimir(d("[data-imprimir]", "imprimir"));
  if (q("[data-irclientes]") && nc) { cerrarModal(); pestanaActual = "clientes"; clienteSel = null; return render(); }

  // Pantalla de sala
  if (q("[data-fullscreen]")) {
    if (document.fullscreenElement) document.exitFullscreen();
    else {
      document.documentElement.requestFullscreen?.();
      navigator.wakeLock?.request("screen").catch(() => {});
    }
    return;
  }
  if (q("[data-sdet]")) { salaCobroId = null; return abrirSalaDetalle(d("[data-sdet]", "sdet")); }
  if (q("[data-sacc]")) {
    const c = D.citas.find((x) => x.id === d("[data-sacc]", "id"));
    const est = d("[data-sacc]", "sacc");
    if (!c) return;
    if (est === "atendida" && d("[data-sacc]", "cobra") === "1") { salaCobroId = c.id; return abrirSalaDetalle(c.id); }
    c.estado = est;
    if (est === "atendida") c.pago = c.ventaId ? "Paquete" : "";
    if (est === "pendiente") c.pago = "";
    salaCobroId = null;
    guardar(); cerrarModal(); return render();
  }
  if (q("[data-spago]")) {
    const c = D.citas.find((x) => x.id === d("[data-spago]", "id"));
    if (c) { c.estado = "atendida"; c.pago = d("[data-spago]", "spago"); }
    salaCobroId = null;
    guardar(); cerrarModal(); return render();
  }

  // Hoy: estados y cobro
  if (q("[data-acc]")) {
    const c = D.citas.find((x) => x.id === d("[data-acc]", "id"));
    const est = d("[data-acc]", "acc");
    if (!c) return;
    if (est === "atendida" && !c.ventaId && +c.precio > 0) { cobrando = c.id; return render(); }
    c.estado = est;
    if (est === "atendida") c.pago = c.ventaId ? "Paquete" : "";
    if (est === "pendiente") c.pago = "";
    guardar();
    return render();
  }
  if (q("[data-pago]")) {
    const c = D.citas.find((x) => x.id === d("[data-pago]", "id"));
    if (!c) return;
    c.estado = "atendida"; c.pago = d("[data-pago]", "pago"); cobrando = null;
    guardar(); return render();
  }
  if (q("[data-cancobro]")) { cobrando = null; return render(); }
  if (q("[data-recordado]")) {
    const c = D.citas.find((x) => x.id === d("[data-recordado]", "recordado"));
    if (c) { c.recordado = true; guardar(); }
    setTimeout(render, 300);
    return;
  }
  if (q("[data-recordar]")) {
    const c = citasDe(manana()).find((x) => !x.recordado && telWA(C(x.pacienteId).telefono));
    if (c) { window.open(urlWA(c), "_blank"); c.recordado = true; guardar(); render(); }
    return;
  }
  if (q("[data-reprog]")) {
    const c = D.citas.find((x) => x.id === d("[data-reprog]", "reprog"));
    if (c) abrirNueva({ cli: c.pacienteId, srv: c.servicioId, ventaId: c.ventaId, precio: c.precio, reprogramaDe: c.id, fecha: hoy() });
    return;
  }
  if (q("[data-siguiente]")) {
    const c = D.citas.find((x) => x.id === d("[data-siguiente]", "siguiente"));
    if (c) abrirNueva({ cli: c.pacienteId, srv: c.servicioId, ventaId: c.ventaId, precio: 0, fecha: sumarDias(c.fecha, 7), hora: c.hora });
    return;
  }

  // Eliminaciones (con aviso de lo que pasa con las citas)
  if (q("[data-delcita]")) {
    const c = D.citas.find((x) => x.id === d("[data-delcita]", "delcita"));
    if (!c) return;
    const extra = reservaSesion(c) ? " Se devolverá una sesión al paquete." : "";
    if (await confirmar(`¿Eliminar la cita de ${esc(C(c.pacienteId).nombre)}?${extra}`, "Sí, eliminar")) {
      D.citas = D.citas.filter((x) => x !== c); guardar(); render();
    }
    return;
  }
  if (q("[data-delventa]")) {
    const v = D.ventas.find((x) => x.id === d("[data-delventa]", "delventa"));
    if (!v) return;
    const pend = D.citas.filter((c) => c.ventaId === v.id && ["pendiente", "llego"].includes(c.estado)).length;
    const ok = await confirmar(`¿Eliminar el paquete ${esc(v.nombre)} de ${esc(C(v.pacienteId).nombre)}?
      ${pend ? `Se eliminarán también ${pend} citas programadas. ` : ""}Las citas ya atendidas se conservan como atención normal.`, "Sí, eliminar");
    if (!ok) return;
    D.citas = D.citas.filter((c) => !(c.ventaId === v.id && ["pendiente", "llego"].includes(c.estado)));
    D.citas.forEach((c) => { if (c.ventaId === v.id) { c.ventaId = ""; c.precio = 0; c.pago = "Paquete"; } });
    D.ventas = D.ventas.filter((x) => x !== v);
    guardar(); aviso("Paquete eliminado"); render();
    return;
  }
  if (q("[data-delsrv]")) {
    const s = D.servicios.find((x) => x.id === d("[data-delsrv]", "delsrv"));
    if (!s) return;
    const n = D.citas.filter((c) => c.servicioId === s.id).length;
    if (await confirmar(`¿Eliminar el servicio ${esc(s.nombre)}?${n ? ` ${n} citas quedarán con "(servicio eliminado)".` : ""}`, "Sí, eliminar")) {
      D.servicios = D.servicios.filter((x) => x !== s); guardar(); render();
    }
    return;
  }
  if (q("[data-delpaq]")) {
    const p = D.paquetes.find((x) => x.id === d("[data-delpaq]", "delpaq"));
    if (p && await confirmar(`¿Eliminar el paquete ${esc(p.nombre)} del catálogo? Las ventas ya hechas no se afectan.`, "Sí, eliminar")) {
      D.paquetes = D.paquetes.filter((x) => x !== p); guardar(); render();
    }
    return;
  }

  // Paquetes
  if (q("[data-abonar]")) return abrirAbono(d("[data-abonar]", "abonar"));
  if (q("[data-extender]")) {
    const v = D.ventas.find((x) => x.id === d("[data-extender]", "extender"));
    if (!v) return;
    v.vence = sumarDias(v.vence < hoy() ? hoy() : v.vence, 30);
    guardar(); aviso("Vigencia extendida hasta " + fCorta(v.vence)); render();
    return;
  }

  // Configuración (solo la administradora)
  if (q("[data-exportar]")) { if (YO && YO.owner) exportar(); return; }
  if (q("[data-reset]")) {
    const u = USUARIOS.find((x) => x.id === d("[data-reset]", "reset"));
    if (YO && YO.owner && u) {
      try { await sendPasswordResetEmail(auth, u.usuario); aviso("Enlace enviado a " + u.usuario); }
      catch (err) { alert(mensajeAuth(err)); }
    }
    return;
  }
  if (q("[data-toggle-user]")) {
    const u = USUARIOS.find((x) => x.id === d("[data-toggle-user]", "toggleUser"));
    if (YO && YO.owner && u && !u.owner) {
      const nuevo = !u.activo;
      try {
        await updateDoc(doc(db, "usuarios", u.id), { activo: nuevo });
        u.activo = nuevo;
      } catch (err) { alert(mensajeAuth(err)); }
      render();
    }
    return;
  }
  if (q("[data-del-user]")) {
    const u = USUARIOS.find((x) => x.id === d("[data-del-user]", "delUser"));
    if (YO && YO.owner && u && !u.owner &&
        await confirmar(`¿Quitar el acceso de ${esc(u.nombre)}? Ya no podrá entrar a la app.`, "Sí, quitar")) {
      try {
        await deleteDoc(doc(db, "usuarios", u.id));
        USUARIOS.splice(USUARIOS.indexOf(u), 1);
      } catch (err) { alert(mensajeAuth(err)); }
      render();
    }
    return;
  }

  // Nueva cita (ventana)
  if (!nc) return;
  if (q("[data-nccli]")) {
    nc.cli = d("[data-nccli]", "nccli");
    nc.ventaId = ventasActivas(nc.cli)[0]?.id || "";
    nc.bloque = false;
    return dibujarModal();
  }
  if (q("[data-nccambiar]")) { nc.cli = ""; nc.ventaId = ""; nc.bloque = false; return dibujarModal(); }
  if (q("[data-ncsrv]")) {
    nc.evaluacion = false;
    nc.srv = d("[data-ncsrv]", "ncsrv");
    nc.precio = S(nc.srv).precio || 0;
    return dibujarModal();
  }
  if (q("[data-nccobro]")) {
    nc.ventaId = d("[data-nccobro]", "nccobro") || "";
    if (!nc.ventaId) nc.bloque = false;
    return dibujarModal();
  }
  if (q("[data-ncfecha]")) { nc.fecha = d("[data-ncfecha]", "ncfecha") === "hoy" ? hoy() : manana(); return dibujarModal(); }
  if (q("[data-ncdia]")) {
    const n = +d("[data-ncdia]", "ncdia");
    nc.dias = nc.dias.includes(n) ? nc.dias.filter((x) => x !== n) : [...nc.dias, n];
    return dibujarModal();
  }
  if (q("[data-nchora]")) { nc.hora = d("[data-nchora]", "nchora"); return dibujarModal(); }
  if (q("[data-ncok]")) return agendar();
});

/* ---------- EVENTOS: ESCRIBIR Y CAMBIAR ---------- */
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "buscar") { textoBusqueda = t.value; $("#lista").innerHTML = listaClientesHTML(); return; }
  if (t.id === "buscarSrv") { textoSrv = t.value; $("#listaSrv").innerHTML = listaSrvHTML(); return; }
  if (t.id === "buscaPaq") { textoPaq = t.value; $("#resPaq").innerHTML = resPaqHTML(); return; }
  if (t.id === "antBusca") { antBusca = t.value; $("#antRes").innerHTML = antResHTML(); return; }
  if (t.id === "antSrvBusca") { antSrvBusca = t.value; $("#antSrvRes").innerHTML = antSrvResHTML(); return; }
  if (t.id === "antPaqBusca") { antPaqBusca = t.value; $("#antPaqRes").innerHTML = antPaqResHTML(); return; }
  if (t.id === "antCosto") { antCosto = t.value; return; }
  if (t.id === "antHora") { antHora = t.value; return; }
  if (t.id === "antVence") { antVence = t.value; return; }
  if (t.id === "antDesc") { antDesc = t.value; return; }
  if (t.id === "vnBusca") { vnBusca = t.value; $("#vnRes").innerHTML = vnResHTML(); return; }
  if (t.id === "asigBusca") { asigBusca = t.value; $("#asigRes").innerHTML = asigResHTML(); return; }
  if (t.id === "asigCosto") { asigCosto = t.value; return; }
  if (t.id === "unirBusca") { unirBusca = t.value; $("#unirRes").innerHTML = unirResHTML(); return; }
  if (!nc) return;
  if (t.id === "ncBusca") { nc.q = t.value; $("#ncRes").innerHTML = resCli(); }
  else if (t.id === "ncBuscaSrv") { nc.qs = t.value; $("#ncResSrv").innerHTML = resSrv(); }
  else if (t.id === "ncPrecio") { nc.precio = t.value; actualizaTotal(); }
  else if (t.id === "ncDesc") { nc.desc = t.value; actualizaTotal(); }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset.st && t.value) {
    const c = D.citas.find((x) => x.id === t.dataset.st);
    if (c && t.value === "atendida" && !c.ventaId && +c.precio > 0) { abrirCobroCita(c.id); return render(); }
    if (c) {
      c.estado = t.value;
      if (c.estado === "atendida") c.pago = c.ventaId ? "Paquete" : (c.pago || "");
      guardar(); render();
    }
    return;
  }
  if (t.dataset.salasel) {
    const c = D.citas.find((x) => x.id === t.dataset.salasel);
    const dur = c ? durSrv(c.servicioId) : 0, a = c ? aMin(c.hora) : 0;
    const ocupada = c && D.citas.some((x) => x.id !== c.id && x.fecha === c.fecha && x.recurso === t.value &&
      ocupaHorario(x) && seSolapan(x, a, a + dur));
    if (ocupada) { alert("Esa sala ya está ocupada en ese horario."); t.value = c.recurso; return; }
    if (c) { c.recurso = t.value; guardar(); render(); }
    return;
  }
  if (t.id === "antFecha" && t.value) { antFecha = t.value; return render(); }
  if (t.id === "antVenta") { antVenta = t.value; return render(); }
  if (t.id === "antPago") { antPago = t.value; return; }
  if (t.dataset.mes) { if (t.dataset.mes === "desde") mesDesde = t.value; else mesHasta = t.value; return render(); }
  if (t.id === "filtro") { filtroCitas = t.value; return render(); }
  if (t.id === "impFile" && t.files[0]) return importar(t.files[0]);
  if (t.id === "selPaq") { const el = $("#inPaqPrecio"); if (el) el.value = t.selectedOptions[0].dataset.p; return; }
  if (!nc) return;
  if (t.id === "ncFecha" && t.value) { nc.fecha = t.value; dibujarModal(); }
  if (t.id === "ncBloque") { nc.bloque = t.checked; dibujarModal(); }
});

/* ---------- EVENTOS: FORMULARIOS ---------- */
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.id === "formLogin") return; // lo maneja su propio listener
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f));

  // Registro de clientes (público y desde el panel)
  if (f.id === "fCliPublico" || f.id === "fCli") {
    const msg = f.querySelector(".msg");
    const err = validarCliente(d);
    if (err) { msg.className = "error msg"; msg.textContent = err; return; }
    crearCliente(d); guardar(); f.reset();
    if (f.id === "fCliPublico") { msg.className = "ok msg"; msg.textContent = "¡Registro guardado! Gracias por registrarte."; return; }
    aviso("Cliente registrado");
    return render();
  }
  if (f.id === "fSrv") {
    D.servicios.push({ id: uid(), nombre: d.nombre.trim(), precio: +d.precio, duracion: +d.duracion || D.ajustes.duracionDefault });
    guardar(); f.reset(); aviso("Servicio guardado"); return render();
  }
  if (f.id === "fPaq") {
    D.paquetes.push({ id: uid(), nombre: d.nombre.trim(), sesiones: +d.sesiones, precio: +d.precio });
    guardar(); return render();
  }
  if (f.id === "fVenta") {
    if (!d.pacienteId) { alert("Elige primero el cliente."); return; }
    const q = D.paquetes.find((x) => x.id === d.paqueteId);
    if (!q) { alert("Elige un paquete de la lista o créalo con el botón de arriba."); return; }
    const pago = +d.pago || 0;
    D.ventas.push({ id: uid(), pacienteId: d.pacienteId, nombre: q.nombre, sesiones: q.sesiones, precio: Math.max(0, (+d.precio || 0) - (+d.descuento || 0)), descuento: +d.descuento || 0,
      fecha: d.fecha, vence: sumarDias(d.fecha, D.ajustes.vigenciaDias),
      abonos: pago > 0 ? [{ fecha: d.fecha, monto: pago, metodo: d.metodo }] : [] });
    paqSel = ""; textoPaq = ""; vnCli = ""; vnBusca = "";
    guardar(); aviso("Paquete vendido"); return render();
  }
  if (f.dataset.eva) {
    const c = D.clientes.find((x) => x.id === f.dataset.eva);
    if (!c) return;
    c.ficha ||= {}; c.ficha.eva ||= [];
    c.ficha.eva.push({ fecha: d.fecha, valor: Math.max(0, Math.min(10, +d.valor || 0)), nota: (d.nota || "").trim() });
    guardar(); aviso("Registro de dolor guardado"); return render();
  }
  if (f.dataset.antiguo) {
    const c = D.clientes.find((x) => x.id === f.dataset.antiguo);
    if (!c) return;
    D.atenciones.push({ id: uid(), pacienteId: c.id, fecha: d.fecha, servicio: d.servicio.trim(), tipo: "terapia",
      total: +d.monto || 0, pago: d.pago, obs: (d.obs || "").trim() });
    guardar(); aviso("Servicio agregado a la ficha"); return render();
  }
  if (f.dataset.editar) {
    const c = D.clientes.find((x) => x.id === f.dataset.editar);
    const msg = f.querySelector(".msg");
    if (!c) return;
    const dni = (d.dni || "").trim(), tel = (d.telefono || "").replace(/\D/g, "");
    if (!/^\d{8}$/.test(dni)) { msg.textContent = "El DNI debe tener 8 dígitos."; return; }
    if (D.clientes.some((x) => x.id !== c.id && x.dni === dni)) { msg.textContent = "Ya existe otro cliente con ese DNI."; return; }
    if (tel.length < 9) { msg.textContent = "El teléfono debe tener 9 dígitos."; return; }
    if (D.clientes.some((x) => x.id !== c.id && (x.telefono || "").replace(/\D/g, "") === tel)) { msg.textContent = "Ya existe otro cliente con ese teléfono."; return; }
    Object.assign(c, { dni, nombre: d.nombre.trim().toUpperCase(), sexo: d.sexo, nacimiento: d.nacimiento || "",
      telefono: d.telefono.trim(), correo: d.correo || "", direccion: d.direccion || "", distrito: d.distrito || "", origen: d.origen });
    c.ficha = { ...(c.ficha || {}), motivo: d.motivo || "", antecedentes: d.antecedentes || "", embarazo: d.embarazo || "No aplica" };
    guardar(); cerrarModal(); aviso("Datos actualizados"); return render();
  }
  if (f.id === "fAbono") {
    const v = D.ventas.find((x) => x.id === f.dataset.venta);
    if (!v) return;
    const monto = Math.min(+d.monto || 0, saldoDe(v));
    if (monto <= 0) return;
    v.abonos.push({ fecha: d.fecha, monto, metodo: d.metodo });
    guardar(); cerrarModal(); aviso("Pago registrado: " + soles(monto)); return render();
  }
  if (f.id === "fMiClave") {
    const msg = f.querySelector(".msg");
    if (d.nueva !== d.repetir) { msg.textContent = "Las contraseñas nuevas no coinciden."; return; }
    try {
      const user = auth.currentUser;
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, d.actual));
      await updatePassword(user, d.nueva);
      cerrarModal(); aviso("Contraseña actualizada");
    } catch (err) {
      const c = (err && err.code) || "";
      msg.textContent = c.includes("invalid-credential") || c.includes("wrong-password")
        ? "La contraseña actual no es correcta." : mensajeAuth(err);
    }
    return;
  }

  // Configuración
  if (f.id === "fUsuario") {
    if (!YO || !YO.owner) return;
    const correo = d.usuario.trim().toLowerCase();
    if (USUARIOS.some((u) => u.usuario === correo)) { alert("Ya existe un usuario con ese correo."); return; }
    try {
      const permisos = [...f.querySelectorAll("input[name=sec]:checked")].map((i) => i.value);
      const uidNuevo = await crearCuentaAuth(correo, d.clave);
      const datos = { nombre: d.nombre.trim(), usuario: correo, owner: false, activo: true, permisos };
      await setDoc(doc(db, "usuarios", uidNuevo), datos);
      USUARIOS.push({ ...datos, id: uidNuevo });
      f.reset(); aviso("Usuario creado: " + datos.nombre); return render();
    } catch (err) {
      alert(mensajeAuth(err));
      return;
    }
  }
  if (f.dataset.permisos) {
    if (!YO || !YO.owner) return;
    const u = USUARIOS.find((x) => x.id === f.dataset.permisos);
    if (u && !u.owner) {
      u.permisos = [...f.querySelectorAll("input[name=sec]:checked")].map((i) => i.value);
      try {
        await updateDoc(doc(db, "usuarios", u.id), { permisos: u.permisos });
        aviso("Accesos guardados: " + u.nombre);
      } catch (err) { alert(mensajeAuth(err)); }
    }
    return;
  }
  if (f.id === "fAjustes") {
    if (aMin(d.fin) <= aMin(d.inicio)) { alert("La hora de cierre debe ser posterior a la de inicio."); return; }
    const recs = (d.recursos || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!recs.length) { alert("Escribe al menos una sala o camilla."); return; }
    Object.assign(D.ajustes, {
      clinica: d.clinica.trim(), inicio: d.inicio, fin: d.fin, paso: +d.paso,
      duracionDefault: +d.duracionDefault,
      novinoConsume: !!d.novinoConsume, recursos: recs,
      formularioUrl: (d.formularioUrl || "").trim(), formularioMin: +d.formularioMin || 5,
    });
    D.citas.forEach((c) => { if (!recs.includes(c.recurso)) c.recurso = recs[0]; });
    guardar(); aviso("Ajustes guardados");
    if (D.ajustes.formularioUrl) sincronizarFormulario(true);
    return render();
  }
});


/* ---------- PACIENTES NUEVOS ---------- */
let filtroNuevos = "semana";
vistas.nuevos = function () {
  if (clienteSel) return detalleCliente(clienteSel);
  const r = RANGOS();
  const ant = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); const m = aISO(d).slice(0, 7); return [m + "-01", m + "-31"]; })();
  const rg = { semana: r.semana, mes: r.mes, anterior: ant };
  const en = (k) => D.clientes.filter((c) => c.registro >= rg[k][0] && c.registro <= rg[k][1]);
  const sel = rg[filtroNuevos] ? filtroNuevos : "semana";
  const nombres = { semana: "esta semana", mes: "este mes", anterior: "el mes pasado" };
  const tuvoCita = (c) => D.citas.some((x) => x.pacienteId === c.id && x.estado !== "cancelada") ||
    D.atenciones.some((a) => a.pacienteId === c.id) || D.ventas.some((v) => v.pacienteId === c.id);
  const lista = en(sel).sort((a, b) => (b.registro + (b.registroHora || "")).localeCompare(a.registro + (a.registroHora || "")));
  const sinCita = lista.filter((c) => !tuvoCita(c)).length;
  const tj = (k, t) => `<div class="tarjeta ${sel === k ? "sel" : ""}" data-nfil="${k}"><span class="muted">${t}</span><div class="cifra">${en(k).length}</div><small>pacientes nuevos</small></div>`;
  const fila = (c) => {
    const wa = telWA(c.telefono);
    const msg = `Hola ${nombreCorto(c.nombre)}, ¡${c.sexo === "Mujer" ? "bienvenida" : "bienvenido"} a Perla Ayurveda! Gracias por registrarte. ¿Le gustaría agendar su primera cita?`;
    return `<div class="fila"><div class="crece"><strong>${esc(c.nombre)}</strong>
      <div class="muted">DNI ${esc(c.dni)} · ${esc(c.telefono || "sin teléfono")}${c.distrito ? " · " + esc(c.distrito) : ""}</div>
      <div class="muted">Se registró el ${fDia(c.registro)}${c.registroHora ? ", " + hora12(c.registroHora) : ""}${c.fuente === "formulario" ? " · formulario" : ""}</div></div>
      ${dniDudoso(c.dni) ? '<span class="etq cancelada">Revisar DNI</span>' : ""}
      <span class="etq ${tuvoCita(c) ? "atendida" : "llego"}">${tuvoCita(c) ? "Ya tiene cita" : "Sin cita todavía"}</span>
      <div class="acciones">
        ${puede("citas") ? `<button type="button" class="btn secundario" data-agendarcli="${c.id}">Agendar</button>` : ""}
        ${wa ? `<a class="btn secundario" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : ""}
        ${puede("clientes") ? `<button type="button" class="btn secundario" data-cli="${c.id}">Ver ficha</button>` : ""}
      </div></div>`;
  };
  return `<h2>Pacientes nuevos</h2>
    <div class="caja" id="syncEstado">${syncHTML()}</div>
    <div class="tarjetas">${tj("semana", "Esta semana")}${tj("mes", "Este mes")}${tj("anterior", "Mes pasado")}</div>
    <section class="caja"><h3>Registrados ${nombres[sel]} (${lista.length})${lista.length ? " · " + sinCita + " sin cita todavía" : ""}</h3>
      ${lista.length ? lista.map(fila).join("") : '<div class="vacio">Nadie se ha registrado ' + nombres[sel] + ".</div>"}</section>
    ${puede("clientes") ? `<details class="caja"><summary>Importar sin enlace (archivo o filas copiadas)</summary>
      <p class="muted">En tu hoja de Google: Archivo → Descargar → CSV, y súbelo aquí. O selecciona las filas, cópialas y pégalas abajo (con los títulos de las columnas).</p>
      <input type="file" id="impCSV" accept=".csv,text/csv,text/plain">
      <textarea id="impTexto" placeholder="Pega aquí las filas copiadas de la hoja"></textarea>
      <button type="button" class="btn" data-imptexto="1" style="margin-top:8px">Importar lo pegado</button>
      <p class="msg" id="impMsg"></p></details>` : ""}`;
};

// Clics de esta sección (aparte del manejador principal)
document.addEventListener("click", (e) => {
  const q = (s) => e.target.closest(s);
  if (q("[data-nfil]")) { filtroNuevos = q("[data-nfil]").dataset.nfil; render(); return; }
  if (q("[data-sync]")) { sincronizarFormulario(true); return; }
  if (q("[data-irconfig]")) { pestanaActual = "configuracion"; cfgTab = "ajustes"; render(); return; }
  if (q("[data-agendarcli]")) { if (puede("citas")) abrirNueva({ cli: q("[data-agendarcli]").dataset.agendarcli }); return; }
  if (q("[data-imp]")) {
    const k = q("[data-imp]").dataset.imp, txt = ($("#imp-" + k).value || "").trim(), msg = $("#impmsg-" + k);
    if (!txt) { msg.className = "msg"; msg.textContent = "Pega primero las filas o elige un archivo."; return; }
    try { ejecutarImport(k, txt); }
    catch (err) { msg.className = "error msg"; msg.textContent = err.message; }
    return;
  }
  if (q("[data-imptexto]")) {
    const txt = ($("#impTexto").value || "").trim(), msg = $("#impMsg");
    if (!txt) { msg.textContent = "Pega primero las filas."; return; }
    try { const r = importarTexto(txt); aviso(r.nuevos + " pacientes nuevos agregados"); render(); }
    catch (err) { msg.className = "error msg"; msg.textContent = err.message; }
  }
});
document.addEventListener("change", async (e) => {
  if (e.target.id !== "impCSV" || !e.target.files[0]) return;
  try { const r = importarTexto(await e.target.files[0].text()); aviso(r.nuevos + " pacientes nuevos agregados"); render(); }
  catch (err) { const m = $("#impMsg"); if (m) { m.className = "error msg"; m.textContent = err.message; } }
});

document.addEventListener("change", async (e) => {
  const k = e.target.dataset && e.target.dataset.impfile;
  if (!k || !e.target.files[0]) return;
  try { ejecutarImport(k, await e.target.files[0].text()); }
  catch (err) { const m = $("#impmsg-" + k); if (m) { m.className = "error msg"; m.textContent = err.message; } }
});

// Lectura automática: al abrir, cada tantos minutos y al volver a la pestaña
setInterval(() => {
  const min = Math.max(1, +D.ajustes.formularioMin || 5);
  if (YO && !$("#panel").hidden && D.ajustes.formularioUrl && Date.now() - sync.ultima >= min * 60000) sincronizarFormulario(false);
}, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && YO && D.ajustes.formularioUrl && Date.now() - sync.ultima >= 60000) sincronizarFormulario(false);
});

/* ---------- RENOVACIONES: POR FINALIZAR Y FINALIZARON ---------- */
let preVenta = "";
// Casos que la clínica ya conocía antes de usar la app (se agregan una sola vez)
const SEG_INICIAL = [
  { dni: "70756171", estado: "finalizo", paquete: "", fecha: "" },
  { dni: "21802487", estado: "finalizo", paquete: "", fecha: "" },
  { dni: "90217775", estado: "finalizo", paquete: "", fecha: "" },
  { dni: "21855337", estado: "por_finalizar", paquete: "PAQUETE TERAPIA (11 SESIONES)", fecha: "2026-11-21" },
];
function sembrarSeguimiento() {
  D.sembrados ||= [];
  if (D.sembrados.includes("seg-nov-2026")) return;
  SEG_INICIAL.forEach((x) => {
    const c = D.clientes.find((k) => k.dni === x.dni);
    if (c) D.seguim.manual.push({ id: uid(), pacienteId: c.id, estado: x.estado, paquete: x.paquete, fecha: x.fecha, nota: "", creado: hoy() });
  });
  D.sembrados.push("seg-nov-2026");
  guardar();
}

const paqueteReciente = (cid) => {
  const a = D.atenciones.filter((x) => x.pacienteId === cid && /^PAQUETE/i.test(x.servicio || "")).sort((p, q) => q.fecha.localeCompare(p.fecha))[0];
  return a ? titulo(a.servicio) : "";
};

// Arma las dos listas: paquetes vendidos en la app (automático) + casos anotados a mano
function renovaciones() {
  const h = hoy(), av = +D.ajustes.avisoSesiones || 2, fin = [], por = [];
  D.ventas.forEach((v, i) => {
    if (D.ventas.some((w, j) => j > i && w.pacienteId === v.pacienteId && w.fecha >= v.fecha)) return; // ya renovó
    const usadas = usadasDe(v), quedan = v.sesiones - usadas;
    const progs = D.citas.filter((c) => c.ventaId === v.id && ["pendiente", "llego"].includes(c.estado)).map((c) => c.fecha).sort();
    const ultUso = D.citas.filter((c) => c.ventaId === v.id && c.estado === "atendida").map((c) => c.fecha).sort().pop() || v.fecha;
    const base = { clave: "v:" + v.id, cid: v.pacienteId, paquete: v.nombre, sesiones: v.sesiones, usadas, quedan, vence: v.vence, auto: true };
    if (quedan <= 0) fin.push({ ...base, fecha: ultUso, motivo: "completo" });
    else if (quedan <= av)
      por.push({ ...base, fecha: progs.length >= quedan ? progs[quedan - 1] : "", motivo: "auto" });
  });
  D.seguim.manual.forEach((m) => {
    const desde = m.fecha || m.creado;
    if (D.ventas.some((w) => w.pacienteId === m.pacienteId && w.fecha >= desde)) return; // ya renovó
    const base = { clave: "m:" + m.id, cid: m.pacienteId, paquete: m.paquete || paqueteReciente(m.pacienteId), fecha: m.fecha, nota: m.nota, auto: false };
    if (m.estado === "finalizo") fin.push({ ...base, motivo: "manual" });
    else if (m.fecha && m.fecha < h) fin.push({ ...base, motivo: "fecha" });
    else por.push({ ...base, motivo: "manual" });
  });
  const visible = (x) => !(D.seguim.marcas[x.clave] || {}).oculto;
  const cmp = (a, b, dir) => (!a.fecha && !b.fecha ? 0 : !a.fecha ? 1 : !b.fecha ? -1 : dir * a.fecha.localeCompare(b.fecha));
  return { fin: fin.filter(visible).sort((a, b) => cmp(a, b, -1)), por: por.filter(visible).sort((a, b) => cmp(a, b, 1)) };
}

function filaSeg(x, tipo) {
  const c = C(x.cid), m = D.seguim.marcas[x.clave] || {}, wa = telWA(c.telefono), h = hoy();
  const paq = x.paquete ? `su paquete "${x.paquete}"` : "su paquete de sesiones";
  const msg = tipo === "fin"
    ? `Hola ${nombreCorto(c.nombre)}, esperamos que se encuentre muy bien. Ya completó ${paq} en Perla Ayurveda. ¿Le gustaría renovarlo para continuar con su tratamiento?`
    : x.fecha === h ? `Hola ${nombreCorto(c.nombre)}, hoy finaliza ${paq} en Perla Ayurveda. ¿Desea que coordinemos su renovación para continuar su tratamiento?`
    : `Hola ${nombreCorto(c.nombre)}, ${x.auto ? "le quedan " + x.quedan + " sesiones de" : "está por finalizar"} ${paq} en Perla Ayurveda. ¿Desea que coordinemos su renovación?`;
  const ult = historial(x.cid).find(esTerapia);
  let estado;
  if (tipo === "por") {
    estado = x.fecha === h ? '<span class="etq llego">Finaliza HOY</span>'
      : x.fecha ? `<span class="etq">Finaliza ${x.fecha === manana() ? "mañana" : fDia(x.fecha)}</span>`
      : '<span class="etq">Por terminar</span>';
  } else {
    const hace = x.fecha ? ` · hace ${Math.max(0, -diasEntre(x.fecha))} días` : "";
    estado = x.motivo === "completo" ? `<span class="etq atendida">Finalizado${x.fecha ? " · " + fDia(x.fecha) + hace : ""}</span>`
      : x.motivo === "vencio" ? `<span class="etq cancelada">Venció con ${x.quedan} sesiones sin usar</span>`
      : `<span class="etq atendida">Finalizó su paquete${x.fecha ? " · " + fDia(x.fecha) + hace : ""}</span>`;
  }
  return `<div class="fila"><div class="crece"><strong>${esc(c.nombre)}</strong>
      <div class="muted">DNI ${esc(c.dni)} · ${esc(c.telefono || "sin teléfono")}</div>
      <div class="muted">${x.paquete ? esc(x.paquete) : "Paquete sin registrar"}${x.auto ? ` · ${x.usadas} de ${x.sesiones} sesiones` : ""}${ult ? " · última visita " + fDia(ult.fecha) : ""}</div>
      ${x.nota ? `<div class="muted">${esc(x.nota)}</div>` : ""}</div>
    ${estado}${m.contactado ? `<span class="etq atendida">Contactado ${fDia(m.contactado)}</span>` : ""}
    <div class="acciones">
      ${wa ? `<a class="btn secundario" target="_blank" rel="noopener" href="https://wa.me/${wa}?text=${encodeURIComponent(msg)}">WhatsApp</a>` : ""}
      <button type="button" class="btn secundario" data-segcontacto="${x.clave}">${m.contactado ? "Quitar marca" : "Ya le escribí"}</button>
      ${puede("paquetes") ? `<button type="button" class="btn secundario" data-renovar="${x.cid}">Vender paquete</button>` : ""}
      <button type="button" class="btn peligro" data-segquitar="${x.clave}">Ya renovó / quitar</button>
    </div></div>`;
}

function vistaSeg(tipo) {
  const lista = renovaciones()[tipo], h = hoy();
  const contactados = lista.filter((x) => (D.seguim.marcas[x.clave] || {}).contactado).length;
  const tj = (t, n, sub) => `<div class="tarjeta" style="cursor:default"><span class="muted">${t}</span><div class="cifra">${n}</div><small>${sub}</small></div>`;
  const titulo2 = tipo === "fin" ? "Pacientes que finalizaron su paquete" : "Pacientes por finalizar su paquete";
  const ayuda = tipo === "fin"
    ? "Terminaron todas sus sesiones (o el paquete venció) y todavía no compraron otro. Desaparecen solos cuando les vendes un paquete nuevo."
    : `Les quedan ${+D.ajustes.avisoSesiones || 2} sesiones o menos. Desaparecen solos cuando renuevan.`;
  return `<h2>${titulo2}</h2><p class="muted">${ayuda}</p>
    <div class="tarjetas">${tj("Total", lista.length, tipo === "fin" ? "sin renovar" : "por renovar")}
      ${tipo === "por" ? tj("Finalizan hoy", lista.filter((x) => x.fecha === h).length, "hay que ofrecerles renovar") : ""}
      ${tj("Sin contactar", lista.length - contactados, "pendientes de escribirles")}${tj("Contactados", contactados, "ya se les escribió")}</div>
    <div class="caja">${lista.length ? lista.map((x) => filaSeg(x, tipo)).join("") : '<div class="vacio">No hay pacientes en esta lista.</div>'}</div>
    <details class="caja"><summary>+ Agregar un paciente a esta lista</summary>
      <p class="muted">Para paquetes que se vendieron antes de usar la app. Los vendidos desde la app aparecen solos.</p>
      <form class="form" id="fSeg" data-estado="${tipo === "fin" ? "finalizo" : "por_finalizar"}">
        <label>Paciente<input name="cliente" list="dlCli" placeholder="Escribe el nombre o el DNI" autocomplete="off" required></label>
        <label>Paquete (opcional)<input name="paquete" placeholder="Ej.: Paquete terapia (10 sesiones)"></label>
        <label>${tipo === "fin" ? "Fecha en que terminó (opcional)" : "Fecha en que termina"}<input type="date" name="fecha" ${tipo === "por" ? "required" : ""}></label>
        <label>Nota (opcional)<input name="nota"></label>
        <button class="btn">Agregar</button><p class="error msg" style="grid-column:1/-1"></p></form>
      <datalist id="dlCli">${clientesOrdenados().map((c) => `<option value="${esc(c.nombre)} · ${esc(c.dni)}"></option>`).join("")}</datalist></details>`;
}
vistas.finalizaron = () => vistaSeg("fin");
vistas.porfinalizar = () => vistaSeg("por");

document.addEventListener("click", async (e) => {
  const q = (s) => e.target.closest(s);
  if (q("[data-segcontacto]")) {
    const k = q("[data-segcontacto]").dataset.segcontacto, m = (D.seguim.marcas[k] ||= {});
    m.contactado = m.contactado ? "" : hoy(); guardar(); render(); return;
  }
  if (q("[data-segquitar]")) {
    const k = q("[data-segquitar]").dataset.segquitar;
    if (!(await confirmar("¿Quitar a este paciente de la lista? Úsalo si ya renovó o ya no hay que contactarlo.", "Sí, quitar"))) return;
    if (k.startsWith("m:")) D.seguim.manual = D.seguim.manual.filter((m) => "m:" + m.id !== k);
    else (D.seguim.marcas[k] ||= {}).oculto = true;
    guardar(); render(); return;
  }
  if (q("[data-renovar]")) { preVenta = q("[data-renovar]").dataset.renovar; pestanaActual = "paquetes"; clienteSel = null; render(); preVenta = ""; window.scrollTo(0, 0); }
});

document.addEventListener("submit", (e) => {
  const f = e.target;
  if (f.id !== "fSeg") return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f)), msg = f.querySelector(".msg");
  const dni = (d.cliente.match(/(\d{8,9})\s*$/) || [])[1], nom = norm(d.cliente.trim());
  const c = (dni && D.clientes.find((x) => x.dni === dni)) || D.clientes.find((x) => norm(x.nombre) === nom);
  if (!c) { msg.textContent = "Elige un paciente de la lista (escribe su nombre o DNI)."; return; }
  D.seguim.manual.push({ id: uid(), pacienteId: c.id, estado: f.dataset.estado, paquete: (d.paquete || "").trim(),
    fecha: d.fecha || "", nota: (d.nota || "").trim(), creado: hoy() });
  guardar(); aviso(c.nombre + " agregado a la lista"); render();
});

/* ---------- ARRANQUE ---------- */
// El arranque ocurre en onAuthStateChanged (ver LOGIN)

// Reloj de la sala: cada segundo; la pantalla completa se redibuja cada 30 segundos
let tic = 0;
setInterval(() => {
  tic++;
  latirSala();
  if (tic % 30 === 0 && pestanaActual === "sala" && YO && !$("#panel").hidden && $("#modal").hidden) render();
}, 1000);


/* ---------- VERSIÓN DE LA APP (esquina inferior izquierda) ---------- */
const APP_VERSION = "Versión 14.12.2026 · 8";
(() => {
  const e = document.createElement("div");
  e.textContent = APP_VERSION;
  e.style.cssText = "position:fixed;left:8px;bottom:6px;font-size:12px;color:var(--muted);background:rgba(255,255,255,.9);padding:2px 8px;border-radius:8px;z-index:100;pointer-events:none";
  document.body.appendChild(e);
})();
