/* ================================================
   Eco Estrés Cardíaco — app.js  v1.0
   ================================================ */

// ── ESTADO GLOBAL ──────────────────────────────
const WM = {
    reposo: {},   // segId → score 0-5
    estres: {}
};

// Definición de los 17 segmentos AHA
// Orientación estándar eco: visto desde el ápex, LATERAL a la derecha, SEPTAL a la izquierda.
// Sentido horario desde 12h: Anterior → Anterolateral → Inferolateral → Inferior → Inferoseptal → Anteroseptal
const SEGMENTS = [
    // Basales (ring 0) — horario desde 12h: Ant(0), AL(1), IL(2), Inf(3), IS(4), AS(5)
    { id:1,  name:'Basal Anterior',       ring:0, pos:0, territory:'DA' },
    { id:6,  name:'Basal Anterolateral',  ring:0, pos:1, territory:'Cx' },
    { id:5,  name:'Basal Inferolateral',  ring:0, pos:2, territory:'Cx' },
    { id:4,  name:'Basal Inferior',       ring:0, pos:3, territory:'CD' },
    { id:3,  name:'Basal Inferoseptal',   ring:0, pos:4, territory:'CD' },
    { id:2,  name:'Basal Anteroseptal',   ring:0, pos:5, territory:'DA' },
    // Medios (ring 1) — mismo orden horario
    { id:7,  name:'Mid Anterior',         ring:1, pos:0, territory:'DA' },
    { id:12, name:'Mid Anterolateral',    ring:1, pos:1, territory:'Cx' },
    { id:11, name:'Mid Inferolateral',    ring:1, pos:2, territory:'Cx' },
    { id:10, name:'Mid Inferior',         ring:1, pos:3, territory:'CD' },
    { id:9,  name:'Mid Inferoseptal',     ring:1, pos:4, territory:'CD' },
    { id:8,  name:'Mid Anteroseptal',     ring:1, pos:5, territory:'DA' },
    // Apicales (ring 2, 4 seg a 90°) — horario: Ant(0), Lat(1), Inf(2), Sep(3)
    { id:13, name:'Apical Anterior',      ring:2, pos:0, territory:'DA' },
    { id:16, name:'Apical Lateral',       ring:2, pos:1, territory:'Cx' },
    { id:15, name:'Apical Inferior',      ring:2, pos:2, territory:'CD' },
    { id:14, name:'Apical Septal',        ring:2, pos:3, territory:'DA' },
    // Apex (ring 3)
    { id:17, name:'Apex',                 ring:3, pos:0, territory:'DA' }
];

// Radios [interior, exterior] por anillo
const RING_RADII = [[85,140],[45,85],[15,45],[0,15]];
const RING_COUNTS = [6,6,4,1];
const CX = 150, CY = 150;

const SCORE_COLORS = ['#9CA3AF','#22C55E','#FDE047','#FB923C','#EF4444','#A855F7'];
const SCORE_LABELS = ['—','Normal','Hipoc.L','Hipoc.M','Acinesia','Discinesia'];

let currentProtocol = 'ejercicio';
let currentSpecialTab = 'eao_ejercicio';   // la pestaña de quien hace ejercicio

// ── INIT ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    // Inicializar scores en 0 (no evaluado)
    // Arrancan en NORMAL: lo habitual es que la motilidad sea normal y marcar lo
    // anormal es menos trabajo que confirmar 34 segmentos. El 0 "no evaluado" sigue
    // disponible en el pincel para los segmentos que no se vieron.
    SEGMENTS.forEach(s => { WM.reposo[s.id] = 1; WM.estres[s.id] = 1; });

    initTheme();
    document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);

    pintarIndicacionesPropias();
    buildSegmentsTable();
    renderBullsEye('svg-reposo', 'reposo');
    renderBullsEye('svg-estres', 'estres');
    updateWMSI();
    sincronizarBarraMotilidad();

    // Sincronizar peso dobutamina/dipiridamol con peso principal
    document.getElementById('peso').addEventListener('input', () => {
        const p = document.getElementById('peso').value;
        if (p) document.getElementById('dob_peso').value = p;
        if (p) document.getElementById('dip_peso').value = p;
        calcDobutamina();
        calcDipiridamol();
        calcGeometria();
    });

    // Recalcular lo derivado al cambiar datos que lo alimentan
    document.getElementById('altura').addEventListener('input', calcGeometria);
    ['ej_protocolo', 'peso'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', () => calcCargaYMets());
    });
    document.getElementById('sexo').addEventListener('change', calcGeometria);

    ['sexo', 'ant_betabloq', 'ant_crononeg', 'fevi_reposo', 'fevi_pico'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', calcEjercicio);
    });

    // Antes el patrón global se recalculaba al cambiar la FEy; hoy lo elige el
    // operador (autocompletarPatron no hace nada) y esto sólo refresca lo deducido.
    ['input', 'change'].forEach(ev => document.getElementById('fevi_reposo')
        .addEventListener(ev, () => { autocompletarPatron(); refrescarDeducidos(); }));

    // Sólo la presentación/conexión basal: mismos cálculos y mismos cortes.
    ['peso', 'altura', 'sexo', 'ddvi', 'siv_d', 'pp_d', 'fevi_reposo',
     'e_onda_rep', 'a_onda_rep', 'e_prima_rep', 'e_prima_lat_rep', 'vrt_rep', 'volvi_reposo']
        .forEach(id => ['input', 'change'].forEach(ev =>
            document.getElementById(id).addEventListener(ev, () => {
                calcGeometria(); calcDiastolico();
            })));
    calcGeometria(); calcDiastolico();

    // Cambiar el trastorno de conducción reclasifica los segmentos septales:
    // hay que rehacer el resumen de motilidad y el aviso del WMSI.
    ['change', 'input'].forEach(ev =>
        document.getElementById('ecg_conduccion').addEventListener(ev, updateWMSI));

    // "Ritmo de marcapasos" se puede marcar en Ritmo de base o en Trastorno de conducción.
    // Si sólo se marca en el primero, la exclusión septal no se aplicaba y los segmentos
    // septales salían atribuidos a un territorio coronario. Se mantienen sincronizados.
    document.getElementById('ecg_ritmo').addEventListener('change', () => {
        sincronizarCasillasConduccion();
        calcDiastolico();
        const cond = document.getElementById('ecg_conduccion');
        if (document.getElementById('ecg_ritmo').value === 'marcapasos' && cond.value !== 'marcapasos') {
            cond.value = 'marcapasos';
            updateWMSI();
            showNotice('Ritmo de marcapasos: los segmentos septales quedan fuera del análisis isquémico.', 'warn');
        }
    });
    document.getElementById('ecg_conduccion').addEventListener('change', () => {
        const ritmo = document.getElementById('ecg_ritmo');
        if (document.getElementById('ecg_conduccion').value === 'marcapasos' && ritmo.value !== 'marcapasos') {
            ritmo.value = 'marcapasos';
        }
    });

    // Bloque ECG del rediseño V9: construye las listas de hallazgos y los eventos de
    // arritmia, y mantiene sincronizados los campos del modelo anterior (ocultos).
    if (typeof ECGmod !== 'undefined') ECGmod.init();

    // Fecha del estudio: por defecto hoy
    setFechaHoy();
    nuevoEstudioId();   // id del estudio en curso; cambia al iniciar uno nuevo
    initFirma();

    calcEjercicio();
    // Tocar un campo deducido = el operador toma el control de ese campo
    CAMPOS_DEDUCIDOS.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const tomar = () => marcarManual(id);
        el.addEventListener('change', tomar);
        if (el.type === 'number' || el.type === 'text') el.addEventListener('input', tomar);
    });

    document.querySelectorAll('.chk-pre').forEach(el => el.addEventListener('change', updateChecklistBadge));
    document.querySelectorAll('.chk-arr').forEach(el => el.addEventListener('change', avisarArritmias));
    document.getElementById('arr_sintomas').addEventListener('change', avisarArritmias);
    updateChecklistBadge();
    renderBancos();
    renderMedicacion();

    // Limpieza única: el historial local, la casuística y la cola de envío se
    // discontinuaron. Se borran sus claves de ESTA computadora al cargar. El
    // borrador del estudio en curso también se descarta (ver iniciarFormulario).
    ['eco-estres-historial', 'eco-estres-casuistica', 'ecoestres_cola_envio']
        .forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* noop */ } });
    refrescarBadgePlanilla();

    // La app abre siempre en blanco (al final, con todo ya construido)
    iniciarFormulario();
});

// ── TEMA ──────────────────────────────────────
function initTheme() {
    const saved = localStorage.getItem('eco-estres-theme') || 'light';
    document.documentElement.setAttribute('data-theme', saved);
    document.getElementById('theme-icon').textContent = saved === 'dark' ? '☀️' : '🌙';
}
function toggleTheme() {
    const curr = document.documentElement.getAttribute('data-theme');
    const next = curr === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    document.getElementById('theme-icon').textContent = next === 'dark' ? '☀️' : '🌙';
    localStorage.setItem('eco-estres-theme', next);
}

// ══════════════════════════════════════════════
//  CAMPOS DEDUCIDOS CON OVERRIDE
//  La app carga el valor y muestra de dónde salió; el operador lo corrige y su
//  criterio manda a partir de ahí.
//
//  La marca de "esto lo toqué a mano" VIAJA DENTRO DEL BORRADOR. Cuando vivía sólo
//  en memoria pasaba esto: el borrador guardaba bien el valor corregido, pero al
//  restaurarlo la bandera arrancaba en falso y el primer recálculo lo pisaba. La
//  corrección se perdía en silencio y la nota volvía a decir "podés corregirlo".
// ══════════════════════════════════════════════
let camposCorregidos = {};   // { [idCampo]: true }

function fueCorregido(id) { return camposCorregidos[id] === true; }

// onchange/oninput de todo campo deducido: a partir de acá manda el operador
function marcarManual(id, nota) {
    camposCorregidos[id] = true;
    notaOrigen(id, nota || 'Corregido a mano: la app ya no lo modifica.', true);
}

// Devuelve el campo al control de la app. Se usa cuando aparece un dato que manda
// sobre lo escrito a mano: los METs de la ergometría sobre los METs calculados.
function olvidarCorreccion(id) { delete camposCorregidos[id]; }

const NOTA_MANUAL = 'Corregido a mano: la app ya no lo modifica.';

// Al restaurar un estudio, las notas tienen que volver a distinguir lo que puso la
// app de lo que corregiste vos. Los recálculos reescriben las suyas; ésta reescribe
// las manuales, que ningún recálculo toca justamente por estar marcadas.
function refrescarNotasOrigen() {
    Object.keys(camposCorregidos).forEach(id => {
        if (camposCorregidos[id]) notaOrigen(id, NOTA_MANUAL, true);
    });
}

function notaOrigen(id, texto, manual) {
    const el = document.getElementById(id + '_origen');
    if (!el) return;
    el.textContent = texto;
    el.classList.toggle('origen-manual', !!manual);
}

// Escribe el valor deducido salvo que el operador ya lo haya corregido.
// `valor` null significa "no hay datos para deducirlo": no se toca el campo.
function sugerir(id, valor, nota) {
    const el = document.getElementById(id);
    if (!el || fueCorregido(id)) return;
    if (valor === null || valor === undefined) { notaOrigen(id, nota || ''); return; }
    if (el.type === 'checkbox') el.checked = !!valor;
    else el.value = valor;
    notaOrigen(id, nota || '');
}

// ── PATRÓN DE LA ALTERACIÓN ───────────────────
// Global = hipoquinesia difusa sin distribución coronaria. Lo marca el operador.
// detectarPatronGlobal() sólo alimenta un aviso: ≥12 de 17 segmentos alterados en
// reposo, los tres territorios y FEy ≤40 %.
function marcarPatronManual() {
    marcarManual('patron_motilidad', 'Elegido a mano: la app ya no lo modifica.');
}

function detectarPatronGlobal() {
    const alterados = SEGMENTS.filter(sg => WM.reposo[sg.id] > 1);
    if (alterados.length < 12) return false;
    const terr = new Set(alterados.map(sg => sg.territory));
    if (terr.size < 3) return false;
    const fey = num('fevi_reposo');
    return fey > 0 && fey <= 40;
}

// Lucas, 18/11/2026: el patrón global lo elige él, nunca la app. Arranca en
// segmentario y sólo cambia con el selector; la función queda para no tocar a
// quienes la llaman.
function autocompletarPatron() {}

// ── ESTUDIO DIASTÓLICO ────────────────────────
function marcarDiastolicoManual() {
    marcarManual('diast_resultado', 'Corregido a mano: el cálculo ya no lo modifica.');
}

// ══════════════════════════════════════════════
//  GEOMETRÍA DEL VENTRÍCULO IZQUIERDO
//  Se cargan las tres medidas crudas y la app hace el resto: masa por la fórmula
//  del cubo, indexación por superficie corporal y espesor relativo. Cargar la masa
//  ya calculada obligaría a hacer la cuenta afuera, que es justo lo que se evita.
//  Masa = 0,8 × 1,04 × [(DDVI + SIV + PP)³ − DDVI³] + 0,6   (ASE, en cm)
// ══════════════════════════════════════════════
const IMVI_ALTO = { M: 115, F: 95 };   // g/m²
const RWT_ALTO = 0.42;

// Rangos de plausibilidad, en milímetros. La fórmula del cubo no valida nada: con un
// DDVI de 3 y una pared de 13 devuelve un RWT de 8,67 con la misma cara que con 0,38.
// Los `min`/`max` del input no alcanzan: el navegador no bloquea lo que se tipea.
const RANGO_VI = {
    ddvi: { min: 25, max: 80, nombre: 'el DDVI' },
    siv:  { min: 4,  max: 25, nombre: 'el septum' },
    pp:   { min: 4,  max: 25, nombre: 'la pared posterior' }
};
// Si las tres entran en el rango de centímetros, el error es de unidad y no de medida.
// Cargar 4,8 / 0,9 / 0,9 devolvía un RWT de 0,38 —correcto— con masa indexada 0 y
// geometría "normal": la falla más peligrosa, porque no se nota.
const SOSPECHA_CM = { ddvi: 10, siv: 3, pp: 3 };
// Guarda sobre lo derivado. Los rangos por campo son anchos a propósito —un DDVI de
// 80 mm existe en una dilatada y un septum de 25 mm en una hipertrófica— pero la
// COMBINACIÓN puede ser imposible: 25 mm de cavidad con 25 mm de pared da un RWT de
// 2,0, y ningún corazón adulto tiene una masa indexada de 9 g/m².
const RANGO_RWT = { min: 0.10, max: 1.00 };
const RANGO_IMVI = { min: 10, max: 600 };

// Qué tiene de implausible el trío de medidas. Devuelve [] si está todo bien.
function problemasMedidasVI(ddvi, siv, pp) {
    const vals = { ddvi, siv, pp };
    const cargados = Object.keys(vals).filter(k => vals[k] > 0);
    if (!cargados.length) return [];
    if (cargados.every(k => vals[k] < SOSPECHA_CM[k]))
        return [`Las medidas del ventrículo van en milímetros y las cargadas parecen estar en ` +
                `centímetros (${cargados.map(k => nProsa(vals[k], 1)).join(' / ')}). ` +
                `Un DDVI de 4,8 cm se carga como 48.`];
    return cargados
        .filter(k => vals[k] < RANGO_VI[k].min || vals[k] > RANGO_VI[k].max)
        .map(k => `${RANGO_VI[k].nombre.replace(/^./, c => c.toUpperCase())} de ${nProsa(vals[k], 1)} mm está fuera del rango ` +
                  `plausible (${RANGO_VI[k].min} a ${RANGO_VI[k].max} mm). Revisá la medida o la unidad.`);
}

// Un único lugar donde se calcula. Antes el informe leía la masa indexada del campo
// de pantalla: al formatear ese campo con coma decimal, parseFloat lo habría truncado
// en silencio. Los números se calculan de las medidas crudas y el campo es sólo vista.
function medidasVI() {
    const ddvi = num('ddvi'), siv = num('siv_d'), pp = num('pp_d');
    const peso = num('peso'), altura = num('altura');
    const bsa = (peso > 0 && altura > 0)
        ? 0.007184 * Math.pow(altura, 0.725) * Math.pow(peso, 0.425) : null;
    const problemas = problemasMedidasVI(ddvi, siv, pp);
    const vacio = { ddvi, siv, pp, bsa, masa: null, imvi: null, rwt: null, problemas };
    // Con una medida implausible no se calcula nada: un número absurdo con formato de
    // resultado es peor que un campo vacío, porque se copia al informe sin sospecha.
    if (problemas.length) return vacio;
    if (!(ddvi > 0 && siv > 0 && pp > 0)) return vacio;

    // La fórmula del cubo va en centímetros
    const d = ddvi / 10, s = siv / 10, p = pp / 10;
    const masa = 0.8 * 1.04 * (Math.pow(d + s + p, 3) - Math.pow(d, 3)) + 0.6;
    const imvi = bsa ? masa / bsa : null;
    const rwt = (2 * p) / d;
    // Guarda sobre lo derivado: ninguna combinación dentro de rango debería llegar acá,
    // pero si llega, no se clasifica geometría sobre un número imposible.
    if (rwt < RANGO_RWT.min || rwt > RANGO_RWT.max)
        return { ...vacio, problemas: [`El espesor relativo calculado (${nProsa(rwt, 2)}) es imposible. ` +
            `Revisá el DDVI y la pared posterior.`] };
    if (imvi !== null && (imvi < RANGO_IMVI.min || imvi > RANGO_IMVI.max))
        return { ...vacio, problemas: [`La masa indexada calculada (${nProsa(imvi, 0)} g/m²) es imposible. ` +
            `Revisá las tres medidas, el peso y la altura.`] };
    return { ddvi, siv, pp, bsa, masa, imvi, rwt, problemas: [] };
}

// Vista automática separada del valor efectivo conservado para informes antiguos.
// Los selects ocultos mantienen IDs, opciones y persistencia; no son controles de carga.
function pintarResultadoBasal(id, calculado, nombres, nota) {
    const panel = document.getElementById(id + '_calculo');
    const aviso = document.getElementById(id + '_discrepancia');
    const campo = document.getElementById(id);
    const txt = valor => nombres[valor] || 'No clasificable con los datos disponibles';
    if (panel) {
        panel.textContent = txt(calculado);
        // Con veredicto firme la nota de procedencia sobra en pantalla (styles.css la oculta);
        // sin veredicto, o indeterminado, la nota dice qué falta y se muestra.
        panel.dataset.clasificado = calculado && calculado !== 'indeterminada' ? '1' : '';
    }
    if (aviso) {
        const manual = fueCorregido(id);
        aviso.hidden = !manual;
        aviso.textContent = manual
            ? `Corrección manual guardada: ${textoSelect(id) || 'No evaluada'}. ` +
              `Se conserva como resultado utilizado en el informe. Cálculo actual: ${txt(calculado)}.` +
              (campo.value !== (calculado || '') ? ' Difiere del cálculo automático; revisar el estudio recuperado.' : '')
            : '';
    }
    // La nota del cálculo permanece visible aun con una corrección histórica.
    if (fueCorregido(id)) notaOrigen(id, 'Corrección manual conservada. ' + (nota || ''), true);
}

function mostrarDatosBasalesHeredados() {
    const aviso = document.getElementById('datos-basales-heredados-aviso');
    if (!aviso) return;
    const datos = [];
    if (v('reposo_libre')) datos.push('descripción libre de reposo');
    if (v('pp_reposo') && fueCorregido('pp_reposo')) datos.push('presión pulmonar corregida manualmente');
    if (v('vd_funcion')) datos.push('función del ventrículo derecho');
    aviso.hidden = !datos.length;
    aviso.textContent = datos.length
        ? 'Datos conservados del estudio: ' + listarEnProsa(datos) +
          '. Sus controles ya no se muestran; los valores siguen disponibles para el informe y los módulos. No fueron borrados.'
        : '';
}

function calcGeometria() {
    const { ddvi, siv, pp, bsa, masa, imvi, rwt, problemas } = medidasVI();

    const setVal2 = (id, txt) => { const el = document.getElementById(id); if (el) el.value = txt; };
    const box = document.getElementById('geometria_criterios');
    const pintar = (valor, nota) => pintarResultadoBasal('geometria_vi', valor, {
        normal: 'Geometría ventricular normal', remodelado: 'Remodelado concéntrico',
        hvi_concentrica: 'Hipertrofia ventricular concéntrica',
        hvi_excentrica: 'Hipertrofia ventricular excéntrica'
    }, nota);

    // Medida implausible: los campos derivados quedan vacíos, no se propone geometría
    // y el problema se dice al lado del campo. Lo mismo vuelve a salir en la
    // validación al generar el informe.
    if (problemas.length) {
        setVal2('imvi', ''); setVal2('rwt', '');
        if (box) {
            box.style.display = 'block';
            box.innerHTML = problemas.map(p =>
                `<div class="criterio-ase criterio-alto">▲ ${p}</div>`).join('');
        }
        sugerir('geometria_vi', '', problemas[0]);
        pintar('', problemas[0]);
        return;
    }

    if (masa === null) {
        setVal2('imvi', ''); setVal2('rwt', '');
        if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        const faltan = [];
        if (!(ddvi > 0)) faltan.push('el DDVI');
        if (!(siv > 0)) faltan.push('el septum');
        if (!(pp > 0)) faltan.push('la pared posterior');
        const nota = faltan.length
            ? `Falta ${listarEnProsa(faltan)} para calcular la masa y el espesor relativo.` : '';
        sugerir('geometria_vi', '', nota);
        pintar('', nota);
        return;
    }

    setVal2('rwt', nProsa(rwt, 2));
    if (imvi === null) {
        setVal2('imvi', '');
        if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        const nota = `Masa ${nProsa(masa, 0)} g y RWT ${nProsa(rwt, 2)}. Falta el peso y la altura para indexar la masa.`;
        sugerir('geometria_vi', '', nota);
        pintar('', nota);
        return;
    }

    setVal2('imvi', nProsa(imvi, 0));

    const sexo = document.getElementById('sexo').value === 'F' ? 'F' : 'M';
    const corte = IMVI_ALTO[sexo];
    const masaAlta = imvi > corte;
    const espesorAlto = rwt > RWT_ALTO;

    const geo = masaAlta
        ? (espesorAlto ? 'hvi_concentrica' : 'hvi_excentrica')
        : (espesorAlto ? 'remodelado' : 'normal');

    const notaGeo = 'Calculado desde las medidas basales, la masa indexada y el espesor relativo.';
    sugerir('geometria_vi', geo, notaGeo);
    pintar(geo, notaGeo);

    if (box) {
        box.style.display = 'block';
        box.innerHTML =
            `<div class="criterio-ase ${masaAlta ? 'criterio-alto' : 'criterio-normal'}">` +
            `${masaAlta ? '▲' : '✓'} Masa indexada ${nProsa(imvi, 0)} g/m² ` +
            `<span class="criterio-corte">(corte ${corte} g/m² en ${sexo === 'F' ? 'mujeres' : 'varones'})</span></div>` +
            `<div class="criterio-ase ${espesorAlto ? 'criterio-alto' : 'criterio-normal'}">` +
            `${espesorAlto ? '▲' : '✓'} RWT ${nProsa(rwt, 2)} ` +
            `<span class="criterio-corte">(corte ${nProsa(RWT_ALTO, 2)})</span></div>`;
    }
}

const GEOMETRIA_PROSA = {
    normal: 'geometría ventricular normal',
    remodelado: 'remodelado concéntrico',
    hvi_concentrica: 'hipertrofia ventricular concéntrica',
    hvi_excentrica: 'hipertrofia ventricular excéntrica'
};

// ══════════════════════════════════════════════
//  FUNCIÓN DIASTÓLICA EN REPOSO — ASE 2025 (Nagueh et al., JASE 2025;38:537-69)
//  Tres ejes: relajación (e'), E/e' y VRT. Con los tres normales, normal; con e'
//  bajo sólo y E/A ≤0,8, grado I; con presión de AI elevada, grado II (E/A <2) o
//  III (E/A ≥2). Cuando los ejes no concuerdan, deciden los complementarios (acá,
//  el LAVi >34). Lo que la guía no puede decidir queda `indeterminada`.
//  Criterio propio (Lucas, 18/11/2026): sin VRT se calcula con lo que hay. e' y E/e'
//  normales → normal; e' bajo con E/e' elevado → presiones elevadas. Se declara en
//  pantalla. Con FEy <50 % la relajación se da por alterada, y E/A ≥2 es grado III.
//  null = faltan datos para empezar (E o e').
// ══════════════════════════════════════════════
const LAVI_ALTO = 34;      // mL/m², marcador complementario
const VRT_ALTO  = 2.8;     // m/s (≥)
const EE_ALTO   = 14;      // E/e' promedio (≥); septal ≥15, lateral ≥13

// Cortes de e' reducido por edad (ASE 2025, tabla 6). Sin edad, los generales.
function cortesEPrima(edad) {
    if (edad >= 20 && edad < 40)  return { sep: 7, lat: 10, prom: 9,   estricto: true,  rotulo: '20-39 años' };
    if (edad >= 40 && edad <= 65) return { sep: 6, lat: 8,  prom: 7,   estricto: true,  rotulo: '40-65 años' };
    if (edad > 65)                return { sep: 6, lat: 7,  prom: 6.5, estricto: true,  rotulo: '>65 años' };
    return { sep: 6, lat: 7, prom: 6.5, estricto: false, rotulo: 'sin edad' };
}

function datosDiastolicos() {
    const nn = id => { const x = num(id); return x > 0 ? x : null; };
    const E   = nn('e_onda_rep');
    const A   = nn('a_onda_rep');
    const sep = nn('e_prima_rep');
    const lat = nn('e_prima_lat_rep');
    const vrt = nn('vrt_rep');
    const volAI = nn('volvi_reposo');
    const peso = num('peso'), altura = num('altura');
    const bsa = (peso > 0 && altura > 0)
        ? 0.007184 * Math.pow(altura, 0.725) * Math.pow(peso, 0.425) : null;
    const lavi = (volAI !== null && bsa) ? volAI / bsa : null;
    // E/e' promedio si están los dos; si sólo hay uno, ese (con su corte propio)
    const ePrima = (sep !== null && lat !== null) ? (sep + lat) / 2 : (sep !== null ? sep : lat);
    const eeTipo = (sep !== null && lat !== null) ? 'prom' : (sep !== null ? 'sep' : 'lat');
    const ee = (E !== null && ePrima) ? E / ePrima : null;
    const ea = (E !== null && A !== null) ? E / A : null;
    const edad = parseInt(v('edad')) || 0;
    return { E, A, sep, lat, ePrima, vrt, lavi, bsa, ee, eeTipo, ea, edad, fey: nn('fevi_reposo') };
}

const EE_CORTE = { prom: EE_ALTO, sep: 15, lat: 13 };

// ¿E/e' elevado? null si no hay E/e'. Lo usa también el informe.
function eeElevado(D) {
    if (D.ee === null) return null;
    return Math.round(D.ee * 10) / 10 >= EE_CORTE[D.eeTipo];
}

const coma = x => String(x).replace('.', ',');

function criterioEPrima(D) {
    if (D.sep === null && D.lat === null) return null;
    const k = cortesEPrima(D.edad);
    const bajo = (D.sep !== null && (k.estricto ? D.sep < k.sep : D.sep <= k.sep)) ||
                 (D.lat !== null && (k.estricto ? D.lat < k.lat : D.lat <= k.lat)) ||
                 (D.sep !== null && D.lat !== null && (k.estricto ? D.ePrima < k.prom : D.ePrima <= k.prom));
    const op = k.estricto ? '<' : '≤';
    const partes = [];
    if (D.sep !== null) partes.push('septal ' + nProsa(D.sep, 1));
    if (D.lat !== null) partes.push('lateral ' + nProsa(D.lat, 1));
    return { nombre: `e' ${partes.join(' / ')} cm/s`, alto: bajo,
             corte: `septal ${op}${coma(k.sep)}, lateral ${op}${coma(k.lat)} o promedio ${op}${coma(k.prom)} cm/s; ${k.rotulo}` };
}

function clasificarDiastolica() {
    const D = datosDiastolicos();
    // En fibrilación auricular el algoritmo estándar no se aplica (sin onda A, ciclos
    // irregulares): no se arriesga un grado. Lo pidió Lucas el 03/11/2026.
    if (enFibrilacionAuricular()) return { grado: null, fa: true, criterios: [], faltan: [] };
    const feyReducida = D.fey !== null && D.fey < 50;

    const criterios = [];
    const cE = criterioEPrima(D);
    if (cE) criterios.push(cE);
    const eeAlto = eeElevado(D);
    if (eeAlto !== null) criterios.push({ nombre: `E/e' ${D.eeTipo === 'prom' ? 'promedio' : D.eeTipo === 'sep' ? 'septal' : 'lateral'} ${nProsa(D.ee, 1)}`,
                                          alto: eeAlto, corte: `≥${EE_CORTE[D.eeTipo]}` });
    const vrtAlta = D.vrt !== null ? D.vrt >= VRT_ALTO : null;
    if (vrtAlta !== null) criterios.push({ nombre: `VRT ${nProsa(D.vrt, 1)} m/s`, alto: vrtAlta, corte: `≥${nProsa(VRT_ALTO, 1)} m/s` });
    const laviAlto = D.lavi !== null ? D.lavi > LAVI_ALTO : null;
    if (laviAlto !== null) criterios.push({ nombre: `LAVi ${nProsa(D.lavi, 0)} mL/m² (complementario)`, alto: laviAlto, corte: `>${LAVI_ALTO} mL/m²` });

    const base = { criterios, feyReducida, ea: D.ea, E: D.E, sinVRT: D.vrt === null };

    // Para empezar hace falta la relajación (e', o FEy <50 %) y el E/e'.
    if ((!cE && !feyReducida) || eeAlto === null) {
        // Con FEy reducida y sin E/e' todavía se puede graduar por E/A en los extremos
        if (feyReducida && D.ea !== null) {
            if (D.ea <= 0.8) return { grado: 'g1', ...base, presiones: 'normales', via: 'FEy <50 % con E/A ≤0,8' };
            if (D.ea >= 2)   return { grado: 'g3', ...base, presiones: 'elevadas', via: 'FEy <50 % con E/A ≥2' };
        }
        return { grado: null, ...base, faltan: faltantesDiastolicos(D) };
    }

    const relajacionAlterada = feyReducida || cE.alto;
    // Grado según E/A, una vez establecido que la presión de AI está elevada
    const elevadas = (via) => {
        if (D.ea === null) return { grado: 'indeterminada', ...base, presiones: 'elevadas', via, faltan: ['la onda A (para graduar por E/A)'] };
        return { grado: D.ea >= 2 ? 'g3' : 'g2', ...base, presiones: 'elevadas', via };
    };
    const normales = (via) => relajacionAlterada
        ? { grado: 'g1', ...base, presiones: 'normales', via }
        : { grado: 'normal', ...base, presiones: 'normales', via };
    // Ejes discordantes: decide el complementario; sin él, indeterminada
    const complementario = (motivo) => {
        if (laviAlto === true)  return elevadas(`${motivo}; LAVi >${LAVI_ALTO} mL/m²`);
        if (laviAlto === false) return normales(`${motivo}; LAVi ≤${LAVI_ALTO} mL/m²`);
        return { grado: 'indeterminada', ...base, presiones: eeAlto ? null : 'normales', empate: true, motivo };
    };

    // FEy reducida: E/A ≥2 es grado III (patrón restrictivo)
    if (feyReducida && D.ea !== null && D.ea >= 2) return { grado: 'g3', ...base, presiones: 'elevadas', via: 'FEy <50 % con E/A ≥2' };

    // ── Los tres ejes (o dos, sin VRT: criterio propio)
    if (!relajacionAlterada) {
        if (!eeAlto && vrtAlta !== true) return normales(D.vrt === null ? "e' y E/e' normales (sin VRT)" : "e', E/e' y VRT normales");
        return complementario(eeAlto && vrtAlta ? "e' normal con E/e' y VRT elevados"
                              : eeAlto ? "e' normal con E/e' elevado" : "e' normal con VRT elevada");
    }
    // Relajación alterada
    if (eeAlto && vrtAlta !== false) return elevadas(D.vrt === null ? "e' bajo con E/e' elevado (sin VRT)" : "e' bajo con E/e' y VRT elevados");
    if (eeAlto || vrtAlta) return complementario(eeAlto ? "E/e' elevado con VRT normal" : "VRT elevada con E/e' normal");
    // e' bajo con E/e' (y VRT) normales
    if (D.ea === null) return { grado: 'indeterminada', ...base, presiones: 'normales', faltan: ['la onda A (para el cociente E/A)'] };
    if (D.ea <= 0.8) return normales("e' bajo con E/A ≤0,8");
    return complementario("e' bajo con E/A >0,8 (puede ser pseudonormal)");
}

function faltantesDiastolicos(D) {
    const f = [];
    if (D.E === null) f.push('la onda E');
    if (D.A === null) f.push('la onda A');
    if (D.sep === null && D.lat === null) f.push("el e' tisular");
    return f;
}

const DIAST_GRADO_PROSA = {
    normal: 'normal',
    g1: 'disfunción diastólica grado I (alteración de la relajación)',
    g2: 'disfunción diastólica grado II (patrón pseudonormal)',
    g3: 'disfunción diastólica grado III (patrón restrictivo)',
    indeterminada: 'indeterminada'
};

// Qué se afirma sobre las presiones de llenado. El grado I cursa con presiones
// normales; el II y el III, elevadas. Sin grado o con grado normal se mantiene la
// frase original del Word.
function presionesLlenadoEnProsa(grado) {
    const T = NARRATIVA;
    if (grado === 'g2' || grado === 'g3') return T.presionesElevadas;
    if (grado === 'indeterminada') {
        const p = presionesIndeterminada();
        return p === 'normales' ? T.presionesNormales : p === 'elevadas' ? T.presionesElevadas : T.presionesNoClasificable;
    }
    return T.presionesNormales;   // '', 'normal' y 'g1'
}

// Con la función diastólica indeterminada, las presiones se informan igual cuando el
// cálculo las establece (Lucas, 18/11/2026): con E/e' normal, "presiones normales".
// Sólo con E/e' elevado y sin nada que lo confirme queda "sin poder clasificar".
function presionesIndeterminada() {
    const R = clasificarDiastolica();
    if (R.grado === 'indeterminada' && R.presiones) return R.presiones;
    const alto = eeElevado(datosDiastolicos());
    return alto === false ? 'normales' : null;
}

function autocompletarDiastolicaReposo() {
    const R = clasificarDiastolica();
    const nota = notaDiastolica(R).replace(/ Podés corregirlo\./g, '');
    sugerir('diast_grado', R.grado === null ? '' : R.grado, nota);
    pintarResultadoBasal('diast_grado', R.grado, DIAST_GRADO_PROSA, nota);

    // Los criterios, uno por uno, con su corte: es la parte que permite discutir
    // el veredicto en vez de aceptarlo.
    const box = document.getElementById('diast_grado_criterios');
    if (!box) return;
    if (!R.criterios || !R.criterios.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = R.criterios.map(c =>
        `<div class="criterio-ase ${c.alto ? 'criterio-alto' : 'criterio-normal'}">` +
        `${c.alto ? '▲' : '✓'} ${c.nombre} <span class="criterio-corte">(corte ${c.corte})</span></div>`
    ).join('');
}

function notaDiastolica(R) {
    if (R.fa) return 'Fibrilación auricular: el algoritmo diastólico estándar no se aplica.';
    if (R.grado === null)
        return R.faltan && R.faltan.length
            ? `Falta ${listarEnProsa(R.faltan)} para clasificar por ASE.`
            : 'Sin datos suficientes para clasificar.';
    const propio = R.via && /sin VRT/.test(R.via)
        ? " Criterio propio: sin VRT se clasifica con e' y E/e' (la ASE 2025 pide también la VRT)." : '';
    if (R.grado === 'indeterminada') {
        const pres = R.presiones === 'normales' ? ' Presiones de llenado normales por E/e\'.'
                   : R.presiones === 'elevadas' ? ' Presiones de llenado elevadas.' : '';
        if (R.empate) return `Indeterminada por ASE 2025: ${R.motivo}, sin LAVi que decida.${pres}`;
        return `Indeterminada: falta ${listarEnProsa(R.faltan || [])}.${pres}`;
    }
    if (R.via) return `Por ASE 2025: ${R.via}.${propio} Podés corregirlo.`;
    return 'Deducido por el algoritmo ASE 2025. Podés corregirlo.';
}

// ══════════════════════════════════════════════
//  INTERPRETACIÓN DEDUCIDA
//  Resultado, territorio, extensión y hallazgos repetían a mano un juicio que el
//  motor del informe ya hacía. Tanto, que buena parte de validarEstudio() existía
//  para avisar cuando el valor manual NO coincidía con la deducción de la app.
//  Ahora los escribe la app y esa validación queda para cuando la corregís a propósito.
// ══════════════════════════════════════════════

// Un único origen de verdad: lo usa el autocompletado Y la validación, así no
// pueden contradecirse entre sí.
function resultadoSugerido(H, rama) {
    if (!rama) return null;

    // En un estudio pedido por viabilidad, las ramas de isquemia no describen lo que
    // se fue a buscar: un "negativo" ahí se lee como "no hay isquemia" cuando la
    // pregunta era si el miocardio es recuperable. Se responde esa pregunta.
    if (document.getElementById('indicacion').value === 'viabilidad') {
        const c = contarMotilidad();
        if (c.viables > 0) return 'viabilidad_positiva';
        if (c.cicatriz > 0) return 'viabilidad_negativa';
        return null;   // todavía no hay motilidad suficiente para responder
    }

    // Sin isquemia y con respuesta hipertensiva, la opción específica describe el
    // estudio mejor que un "negativo" a secas.
    if (rama === 'negativa' && H.hipertension) return 'hta_respuesta';
    return {
        negativa: 'negativo', secuela: 'negativo', dilatada: 'negativo', aislado: 'negativo',
        discordancia: 'negativo', positivaUnico: 'positivo', positivaMulti: 'positivo',
        hipotensiva: 'positivo', noConcluyente: 'no_concluyente',
        diastolico: 'diastolico_positivo'
    }[rama] || null;
}

// Los valores del select combinan los territorios en orden alfabético de la sigla
const TERRITORIOS_A_VALOR = {
    'DA': 'da', 'CD': 'cd', 'Cx': 'cx',
    'CD+DA': 'da_cd', 'Cx+DA': 'da_cx', 'CD+Cx': 'cd_cx'
};

function territorioSugerido(H) {
    if (H.patronApical) return 'apical';   // no se reparte entre vasos
    const t = [...H.territoriosIsquemia].sort();
    if (!t.length) return 'ninguno';
    if (t.length >= 3) return 'trivascular';
    return TERRITORIOS_A_VALOR[t.join('+')] || 'ninguno';
}

// Las propias opciones del select dicen la regla: 1-2 / 3-4 / ≥5 segmentos
function extensionSugerida(H) {
    const n = H.isquemicos.length;
    if (!n) return '';
    return n <= 2 ? 'leve' : n <= 4 ? 'moderada' : 'extensa';
}

// PSAP = 4 × VRT² + PAD. Sin medición de la vena cava se asume una PAD normal, y la
// nota lo dice: es un valor que se corrige, no un dato medido.
const PAD_ASUMIDA = 5;
function psapSugerida(H) {
    const vrt = parseFloat(String(H.vrtReposo || '').replace(',', '.'));
    if (!Number.isFinite(vrt) || vrt <= 0) return null;
    return Math.round(4 * vrt * vrt + PAD_ASUMIDA);
}

function autocompletarInterpretacion() {
    let H, rama;
    try { H = recolectarHallazgos(); rama = elegirRama(H); }
    catch (e) { return; }   // formulario a medio cargar: no se propone nada

    // ── Resultado del estudio
    const res = resultadoSugerido(H, rama);
    sugerir('resultado_estudio', res,
        res ? 'Deducido de la motilidad, el ECG y la hemodinamia. Podés corregirlo.' : '');
    updateResultBanner();   // el cambio fue por código: el cartel no se entera solo

    // ── Territorio comprometido
    const terr = territorioSugerido(H);
    sugerir('territorio_afectado', terr, H.territoriosIsquemia.length
        ? `Deducido de los segmentos con isquemia inducible (${H.territoriosIsquemia.join(' + ')}). Podés corregirlo.`
        : 'Sin isquemia inducible en el bull\'s eye. Podés corregirlo.');

    // ── Extensión de la isquemia
    const n = H.isquemicos.length;
    sugerir('extension_isquemia', extensionSugerida(H), n
        ? `${n} ${n === 1 ? 'segmento' : 'segmentos'} con isquemia inducible. Podés corregirlo.`
        : 'Sin isquemia inducible. Podés corregirlo.');

    // ── Presión pulmonar estimada
    const psap = psapSugerida(H);
    if (psap !== null) sugerir('pp_reposo', psap,
        `4 × VRT² + ${PAD_ASUMIDA} mmHg de PAD asumida (sin medir la cava). Corregila si estimaste otra PAD.`);

    // ── Hallazgos que ya están cargados en otro lado del formulario.
    //    Angina y disnea quedan afuera: son síntomas que observa el operador.
    const hayEV = H.arritmias.some(a =>
        ['arr_ev_mono', 'arr_ev_poli', 'arr_bigeminia', 'arr_dupletas'].includes(a.id));
    // El rápidamente ascendente es respuesta fisiológica: no marca descenso del ST.
    sugerir('hal_st_dep',        H.stTipo === 'infra' && H.stMorfologia !== 'ascendente_rapido');
    sugerir('hal_st_ele',        H.stTipo === 'supra');
    sugerir('hal_hipotension',   H.hipotension);
    sugerir('hal_hipertensiva',  H.hipertension);
    sugerir('hal_arritmia',      H.hayArritmiaRelevante);
    sugerir('hal_extrasistoles', hayEV);

    // Van acá y no sólo en calcEjercicio(): dependen del WMSI pico y de los segmentos
    // isquémicos, y antes cambiar el bull's eye dejaba en pantalla una categoría de
    // riesgo vieja y un panel de avisos sin la extensión de la isquemia. Importa más
    // desde que la conducta sugerida salió del informe y vive sólo en estos paneles.
    sugerirCategorizacion();
    renderAvisosClinicos();
    renderComparacionMotilidad();
    renderAntecedentesHeredados();
    marcarInformeDesactualizado();
    calcProgresion();

    // Depende de la TA basal y de esfuerzo, de los METs y de la VRT post-esfuerzo:
    // campos que viven fuera de su propio panel.
    calcEAoEjercicio();
    calcViabilidad();
}

// Estudio recuperado de antes del 28/10/2026, cuando `ant_crm` era "CRM / ATC".
// Mientras esté en true, el informe no afirma cirugía: dice que el dato es previo
// al cambio. Se limpia en cuanto el operador toca la casilla, porque ahí sí eligió.
let CRM_AMBIGUO = false;

function marcarCrmResuelto() { CRM_AMBIGUO = false; refrescarDeducidos(); }

// Campos que la app deduce: al tocarlos, el operador toma el control del campo.
const CAMPOS_DEDUCIDOS = [
    'patron_motilidad', 'diast_resultado', 'diast_grado', 'geometria_vi', 'eaoej_veredicto', 'viab_respuesta',
    'resultado_estudio', 'territorio_afectado',
    'extension_isquemia', 'categorizacion', 'pp_reposo', 'hal_st_dep', 'hal_st_ele',
    'hal_hipotension', 'hal_hipertensiva', 'hal_arritmia', 'hal_extrasistoles'
];

// recolectarHallazgos() recorre todo el formulario: no conviene una vez por tecla.
let deducirTimer = null;
function refrescarDeducidos() {
    if (deducirTimer) clearTimeout(deducirTimer);
    deducirTimer = setTimeout(autocompletarInterpretacion, 250);
}

// ══════════════════════════════════════════════
//  TEST DIASTÓLICO DE ESFUERZO — CRITERIO ASE 2016
//
//  CRITERIO DE ASE 2016, PENDIENTE DE ACTUALIZAR A ASE 2025. El panel lo dice.
//
//  Positivo: las TRES
//    · con esfuerzo, E/e' promedio >14 (o septal >15 si sólo hay septal)
//    · con esfuerzo, VRT >2,8 m/s
//    · en reposo, e' septal <7 cm/s
//  Normal: E/e' promedio <10 en reposo Y con esfuerzo, y VRT <2,8 m/s
//  Indeterminado: cualquier otra combinación
//  Datos insuficientes: falta el E/e' post o la VRT. NUNCA sale como negativo:
//    antes, con E/e' 8 y VRT sin cargar, la app autocompletaba "negativo" y el
//    informe afirmaba que no había aumento de presiones sin haberlo medido.
// ══════════════════════════════════════════════
const DIAST_EE_PROMEDIO = 14;   // E/e' promedio con esfuerzo
const DIAST_EE_SEPTAL   = 15;   // si sólo se cargó el septal
const DIAST_VRT         = 2.8;  // m/s
const DIAST_EPRIMA_SEP  = 7;    // e' septal en reposo, cm/s
const DIAST_EE_NORMAL   = 10;   // E/e' promedio para llamarlo normal

function evaluarDiastolicoEsfuerzo() {
    const ee = (fase) => {
        const E = num('e_onda_' + fase);
        const sep = num('e_prima_' + fase), lat = num('e_prima_lat_' + fase);
        const promedio = sep > 0 && lat > 0;
        const eprima = promedio ? (sep + lat) / 2 : (sep > 0 ? sep : lat);
        if (!(E > 0) || !(eprima > 0)) return null;
        return { valor: E / eprima, promedio };
    };
    const rep = ee('rep'), est = ee('est');
    const vrt = num('vrt_est');
    const eprimaSep = num('e_prima_rep');
    if (enFibrilacionAuricular()) return { clave: 'fa', falta: [], detalle: [] };

    // Sin E/e' post-esfuerzo no hay estudio diastólico: no se concluye nada.
    if (!est) return { clave: 'insuficiente', falta: ["el E/e' post-esfuerzo"], detalle: [] };

    // Sin VRT (sin insuficiencia tricuspídea para medir) el estudio se informa igual con
    // los parámetros que hay (Lucas, 11/11/2026). Antes caía en "No evaluado" aunque E y
    // e' de las dos fases estuvieran cargados.
    const hayVRT = vrt > 0;

    // El corte depende de qué se cargó: promedio >14, septal aislado >15.
    const corteEE = est.promedio ? DIAST_EE_PROMEDIO : DIAST_EE_SEPTAL;
    const cEE  = est.valor > corteEE;
    const cVRT = hayVRT && vrt > DIAST_VRT;
    // El e' septal de reposo es el tercer criterio; si no está, no se puede afirmar.
    const cEprima = eprimaSep > 0 && eprimaSep < DIAST_EPRIMA_SEP;

    const detalle = [
        { ok: cEE,  txt: `E/e' ${est.promedio ? 'promedio' : 'septal'} post-esfuerzo ` +
                         `${nProsa(est.valor, 1)} (corte > ${corteEE})` },
        { ok: cVRT, txt: hayVRT
            ? `VRT post-esfuerzo ${nProsa(vrt, 1)} m/s (corte > ${nProsa(DIAST_VRT, 1)})`
            : 'VRT post-esfuerzo no medible: se concluye con E/e\' y e\'' },
        { ok: cEprima, txt: eprimaSep > 0
            ? `e' septal en reposo ${nProsa(eprimaSep, 1)} cm/s (corte < ${DIAST_EPRIMA_SEP})`
            : "e' septal en reposo no consignado" },
    ];

    // Positivo: todos los criterios disponibles. Sin VRT, E/e' post elevado y e' septal
    // de reposo bajo; con uno solo de los dos queda indeterminado, no positivo.
    if (cEE && cEprima && (cVRT || !hayVRT)) return { clave: 'positivo', sinVRT: !hayVRT, detalle };

    // Normal exige E/e' bajo en LAS DOS fases, no sólo post (y VRT normal si se midió).
    const normal = rep && rep.valor < DIAST_EE_NORMAL &&
                   est.valor < DIAST_EE_NORMAL && (!hayVRT || vrt < DIAST_VRT);
    if (normal) return { clave: 'negativo', sinVRT: !hayVRT, detalle };

    return { clave: 'indeterminado', sinVRT: !hayVRT, detalle };
}

const DIAST_ETIQUETA = {
    positivo:      'Positivo',
    negativo:      'Normal',
    indeterminado: 'Indeterminado',
    insuficiente:  'Datos insuficientes',
    fa:            'No aplicable en fibrilación auricular',
};

function autocompletarDiastolico(veredicto) {
    sugerir('diast_resultado', veredicto, veredicto === 'no_evaluado'
        ? 'Se completa solo desde E/e\' y VRT; podés corregirlo.'
        : 'Completado desde E/e\' y VRT; podés corregirlo.');
}

// ── FIRMA DEL INFORME ─────────────────────────
// Es configuración del operador, no un dato del estudio: vive en localStorage,
// fuera del borrador y fuera del repositorio.
const FIRMA_KEY = 'eco-estres-firma';

function initFirma() {
    const el = document.getElementById('firma_informe');
    if (!el) return;
    try { el.value = localStorage.getItem(FIRMA_KEY) || ''; } catch (e) { /* noop */ }
    el.addEventListener('input', () => {
        try { localStorage.setItem(FIRMA_KEY, el.value); } catch (e) { /* noop */ }
    });
}

function firmaInforme() {
    return v('firma_informe') || (typeof NARRATIVA !== 'undefined' ? NARRATIVA.firma : '') || '';
}

// ── FECHA DEL ESTUDIO ─────────────────────────
function setFechaHoy() {
    const el = document.getElementById('fecha_estudio');
    if (!el || el.value) return;
    const d = new Date();
    el.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── BSA ───────────────────────────────────────
function calcBSA() {
    const peso = parseFloat(document.getElementById('peso').value);
    const altura = parseFloat(document.getElementById('altura').value);
    if (peso > 0 && altura > 0) {
        const bsa = 0.007184 * Math.pow(altura, 0.725) * Math.pow(peso, 0.425);
        document.getElementById('sc_display').value = nProsa(bsa, 2) + ' m²';
    } else {
        document.getElementById('sc_display').value = '';
    }
}

// ── CAMBIO DE EDAD ─────────────────────────────
function onEdadChange() {
    calcEjercicio();
    calcDobutamina();
    calcDiastolico();   // los cortes de e' dependen de la edad (ASE 2025)
}

// ── PROTOCOLO TABS ────────────────────────────
function setProtocol(proto) {
    currentProtocol = proto;
    document.querySelectorAll('.protocol-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.protocol === proto);
    });
    document.querySelectorAll('.protocol-panel').forEach(p => p.style.display = 'none');
    document.getElementById('panel-' + proto).style.display = 'block';
}

// ── HELPERS HEMODINÁMICOS ─────────────────────
function num(id) {
    const el = document.getElementById(id);
    const n = parseFloat(el ? el.value : '');
    return isNaN(n) ? 0 : n;
}
// Extrae la sistólica de un texto tipo "185/90" (protocolos farmacológicos)
function sistolica(txt) {
    if (!txt) return 0;
    const m = String(txt).match(/(\d{2,3})/);
    return m ? parseInt(m[1]) : 0;
}
// TA de una fila del registro hemodinámico como texto "130/80"
function taFila(fila) {
    const s = num('esf_' + fila + '_tas'), d = num('esf_' + fila + '_tad');
    if (!s && !d) return '';
    // Sin la diastólica se informa sólo la sistólica: "130/—" se lee como un error
    // de carga y no como un dato que falta.
    if (!d) return String(s);
    if (!s) return '—/' + d;
    return s + '/' + d;
}
// METs predichos por edad y sexo. Las ecuaciones (Morris en hombres, Gulati en
// mujeres) se hicieron en CINTA; en cicloergómetro se obtienen 10-20 % menos METs
// porque trabajan menos grupos musculares, y el % del predicho salía bajo en casi
// todos. CRITERIO PROPIO (Lucas, 02/12/2026), declarado en pantalla: el predicho se
// multiplica por 0,85 para la bici.
const FACTOR_CICLOERGOMETRO = 0.85;
function metsPredichos(edad, sexo) {
    if (!(edad > 0)) return null;
    return (sexo === 'F' ? 14.7 - 0.13 * edad : 18 - 0.15 * edad) * FACTOR_CICLOERGOMETRO;
}
// categoriaMETs devuelve la frase entera y con dos órdenes distintos: "capacidad
// funcional reducida" pero "buena capacidad funcional". Quitarle el prefijo servía
// para la mitad de los casos; la otra mitad salía duplicada en el informe de la rama
// dilatada: "La capacidad funcional fue buena capacidad funcional."
// Recuperación de la FC: pasiva en decúbito (protocolo habitual) o activa. El corte
// de 12 lpm se derivó con recuperación activa, por eso el informe dice cuál fue.
function valorRecuperacion() {
    const el = document.getElementById('ej_recuperacion');
    return el && el.value === 'activa' ? 'activa' : 'pasiva';
}

function adjetivoMETs(mets) {
    if (!(mets > 0)) return '';
    if (mets < 5)  return 'reducida';
    if (mets < 7)  return 'regular';
    if (mets < 10) return 'buena';
    return 'excelente';
}

// Bandas de pantalla (Lucas, 02/12/2026): <5 severamente reducida, 5–7 reducida,
// 7–10 adecuada, >10 excelente. El informe sigue con su propio criterio
// (capacidadReducida: <5 METs o <85 % del predicho) y con adjetivoMETs.
function categoriaMETs(mets) {
    if (!(mets > 0)) return null;
    if (mets < 5)  return 'capacidad funcional severamente reducida';
    if (mets < 7)  return 'capacidad funcional reducida';
    if (mets < 10) return 'capacidad funcional adecuada';
    return 'excelente capacidad funcional';
}

// ── CALCULADORA EJERCICIO (post-esfuerzo) ─────
// ══════════════════════════════════════════════
//  CARGA Y METs DEL CICLOERGÓMETRO
//
//  La carga salía a mano aunque el protocolo la determina, y los METs también,
//  cuando se calculan con la carga y el peso.
//
//  Astrand en este laboratorio: etapa 1 = 150 Kgm/min y cada etapa suma 150.
//
//  METs por la fórmula del ACSM para cicloergómetro (ACSM's Guidelines for
//  Exercise Testing and Prescription), con la carga en Kgm/min:
//    VO2 (mL/kg/min) = 1,8 × carga / peso + 7        1 MET = 3,5 mL/kg/min
//  El 7 son el metabolismo basal (3,5) más el pedaleo sin carga (3,5).
//  Antes se pasaba a vatios (× 0,1635) y se multiplicaba por 10,8: eso da 1,766 en
//  lugar de 1,8 y subestimaba ~0,1 MET (Lucas, 18/11/2026: "como debe ser").
//  La fórmula supone estado estable: si la última etapa no se completó, sobreestima.
// ══════════════════════════════════════════════
const ASTRAND_KGM_POR_ETAPA = 150;
const ACSM_CICLO_FACTOR = 1.8;
// Diferencia a partir de la cual se avisa que el ergómetro informa otros METs.
const METS_DIFERENCIA_AVISO = 0.3;

function cargaDeEtapa(etapa, protocolo) {
    if (!(etapa > 0)) return null;
    // Sólo Astrand tiene escalones fijos en este laboratorio: con otro protocolo la
    // carga la escribe el operador y la app no la inventa.
    if (protocolo !== 'astrand') return null;
    return etapa * ASTRAND_KGM_POR_ETAPA;
}

function metsDeCarga(kgm, peso) {
    if (!(kgm > 0) || !(peso > 0)) return null;
    const vo2 = 7 + (ACSM_CICLO_FACTOR * kgm) / peso;
    return Math.round((vo2 / 3.5) * 10) / 10;
}

/**
 * @param {boolean} cargaManual true cuando el operador escribió la carga: ahí la
 *                              etapa deja de mandar, pero los METs se siguen
 *                              calculando con lo que haya escrito.
 */
function calcCargaYMets(cargaManual) {
    if (cargaManual) marcarManual('ej_carga', 'Puesta a mano: la etapa ya no la recalcula.');

    const protocolo = v('ej_protocolo');
    const nota = document.getElementById('etapa-carga-nota');
    if (nota) nota.textContent = protocolo === 'astrand'
        ? `En Astrand: etapa 1 = ${ASTRAND_KGM_POR_ETAPA} Kgm/min, y cada etapa suma ${ASTRAND_KGM_POR_ETAPA}.`
        : 'Con este protocolo la carga se escribe a mano: la app no la deduce.';

    const deEtapa = cargaDeEtapa(num('ej_etapa'), protocolo);
    if (deEtapa !== null) sugerir('ej_carga', deEtapa,
        `Etapa ${num('ej_etapa')} del protocolo de Astrand. Podés corregirla.`);

    // Los METs del informe salen de la fórmula del ACSM (Lucas, 18/11/2026). El valor
    // del ergómetro ya no la pisa: queda para comparar, y si difiere se avisa. Sólo
    // cuando la fórmula no puede calcularse (falta carga o peso) se usa el del
    // ergómetro, para no dejar el dato vacío.
    const metsErgo = num('ej_mets_ergo');
    const metsFormula = metsDeCarga(num('ej_carga'), num('peso'));
    const mets = metsFormula !== null ? metsFormula : (metsErgo > 0 ? metsErgo : null);
    if (mets !== null) {
        const estable = ' Supone estado estable: si la última etapa no se completó, sobreestima.';
        sugerir('ej_mets', mets, metsFormula !== null
            ? `Fórmula del ACSM para cicloergómetro (1,8 × carga ÷ peso + 7), con ${num('ej_carga')} Kgm/min y ${num('peso')} kg.` + estable +
              (metsErgo > 0 && Math.abs(metsErgo - metsFormula) >= METS_DIFERENCIA_AVISO
                  ? ` El ergómetro informa ${nProsa(metsErgo)} METs: el informe usa ${nProsa(metsFormula)}.` : '') +
              ' Podés corregirlos.'
            : 'Tomados del informe de la ergometría: falta la carga o el peso para la fórmula del ACSM.');
    } else if (!fueCorregido('ej_mets')) {
        const falta = !(num('ej_carga') > 0) ? 'la carga' : 'el peso';
        notaOrigen('ej_mets', `Falta ${falta} para calcular los METs con la fórmula del ACSM, ` +
            'o cargá los de la ergometría.');
    }
    calcEjercicio();
}

function calcEjercicio() {
    const edad = parseInt(v('edad')) || 0;
    const sexo = document.getElementById('sexo').value;
    const fcPico  = num('esf_max_fc');
    const fcRec   = num('esf_rec_fc');
    const tasBasal = num('esf_basal_tas');
    const tasPico  = num('esf_max_tas');
    const fcImg = num('ej_fc_img');
    const set = (id, txt, color) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = txt;
        el.style.color = color || '';
    };

    // Doble producto por fila
    ['basal', 'max', 'rec'].forEach(f => {
        const fc = num('esf_' + f + '_fc'), tas = num('esf_' + f + '_tas');
        const cel = document.getElementById('esf_' + f + '_dp');
        if (cel) cel.textContent = (fc > 0 && tas > 0) ? (fc * tas).toLocaleString('es-AR') : '—';
    });

    // FC predicha y adecuación
    if (edad > 0) {
        const fcMax = 220 - edad;
        const fc85 = Math.round(fcMax * 0.85);
        set('fc_max_predicha', fcMax + ' lpm');
        set('fc_85', fc85 + ' lpm');
        if (fcPico > 0) {
            const pct = Math.round((fcPico / fcMax) * 100);
            const ok = pct >= 85;
            set('pct_fc', pct + ' %', ok ? 'var(--color-success)' : 'var(--color-error)');
            const bb = document.getElementById('ant_betabloq').checked ||
                !!(document.getElementById('ant_crononeg') || {}).checked;
            set('resp_cronotrop',
                ok ? '✓ Adecuada (≥85%)'
                   : '✗ Sub-máxima — reduce la sensibilidad del estudio' + (bb ? ' (bajo tratamiento que frena la FC)' : ''),
                ok ? 'var(--color-success)' : 'var(--color-error)');
            // En cicloergómetro la FC pico es ~10 lpm menor que en cinta a igual esfuerzo:
            // el %FCMT crudo da falsos positivos. El índice cronotrópico y la reserva
            // de FC discriminan mejor la incompetencia real.
            const fcBasal = num('esf_basal_fc');
            if (fcBasal > 0 && fcMax > fcBasal) {
                const ic = (fcPico - fcBasal) / (fcMax - fcBasal);
                const reserva = fcPico / fcBasal;
                const corteIC = corteIndiceCrono(bb);
                const bajo = ic < corteIC && reserva < CORTE_RESERVA_FC;
                set('ind_cronotrop',
                    `IC ${ic.toFixed(2).replace('.', ',')} (anormal <${corteIC.toFixed(2).replace('.', ',')}${bb ? ' con betabloqueo' : ''}) · ` +
                    `reserva ${reserva.toFixed(2).replace('.', ',')} (anormal <1,80) — ` +
                    (bajo ? '⚠ Sugiere incompetencia cronotrópica'
                          : ic < corteIC || reserva < CORTE_RESERVA_FC ? 'uno solo por debajo: no alcanza' : '✓ Normal'),
                    bajo ? 'var(--color-warning)' : 'var(--color-success)');
            } else set('ind_cronotrop', '—');
        } else {
            set('pct_fc', '—'); set('resp_cronotrop', '—'); set('ind_cronotrop', '—');
        }
    } else {
        ['fc_max_predicha', 'fc_85', 'pct_fc', 'resp_cronotrop', 'ind_cronotrop'].forEach(id => set(id, '—'));
    }

    // Doble producto en el máximo esfuerzo
    const avisoDP = document.getElementById('aviso-dp');
    if (fcPico > 0 && tasPico > 0) {
        const dp = fcPico * tasPico;
        const pctFC = edad > 0 ? Math.round((fcPico / (220 - edad)) * 100) : 0;
        set('doble_producto', `${dp.toLocaleString('es-AR')} — ${dp >= 25000 ? '✓ Carga hemodinámica adecuada' : dp < 20000 ? '⚠ <20.000: estímulo insuficiente' : '⚠ <25.000: carga submáxima'}`,
            dp >= 25000 ? 'var(--color-success)' : dp < 20000 ? 'var(--color-error)' : 'var(--color-warning)');
        // En el borde del umbral con buena respuesta cronotrópica, la decisión es del operador
        if (avisoDP) {
            if (dp >= 18000 && dp < 20000 && pctFC >= 85) {
                avisoDP.style.display = 'block';
                avisoDP.innerHTML = `<strong>⚠ Doble producto en el límite.</strong> ${dp.toLocaleString('es-AR')} ` +
                    `queda por debajo de 20.000 y el informe va a salir <strong>no concluyente por estímulo insuficiente</strong>, ` +
                    `pero la respuesta cronotrópica fue buena (${pctFC} % de la FCMT). ` +
                    `Si considerás que el estímulo fue adecuado, corregí el resultado a mano antes de firmar.`;
            } else avisoDP.style.display = 'none';
        }
    } else {
        set('doble_producto', '—');
        if (avisoDP) avisoDP.style.display = 'none';
    }

    // Respuesta tensional
    if (tasBasal > 0 && tasPico > 0) {
        const d = tasPico - tasBasal;
        let txt, col;
        if (d <= -10) { txt = `${d} mmHg — ⚠ RESPUESTA HIPOTENSIVA (marcador de alto riesgo)`; col = 'var(--color-error)'; }
        else if (tasPico >= 210) { txt = `+${d} mmHg (pico ${tasPico}) — ⚠ Respuesta hipertensiva`; col = 'var(--color-warning)'; }
        else if (d < 20) { txt = `+${d} mmHg — ⚠ Respuesta tensional plana (<20 mmHg)`; col = 'var(--color-warning)'; }
        else { txt = `+${d} mmHg — ✓ Normotensiva`; col = 'var(--color-success)'; }
        set('resp_tensional', txt, col);
    } else set('resp_tensional', '—');

    // HRR al primer minuto
    if (fcPico > 0 && fcRec > 0) {
        const hrr = fcPico - fcRec;
        const pasiva = valorRecuperacion() === 'pasiva';
        set('hrr1', `${hrr} lpm — ${hrr > 12 ? '✓ Normal (>12 lpm)' : '⚠ Anormal (≤12 lpm): marcador pronóstico adverso'}` +
            (pasiva && hrr > 12 && hrr <= 22 ? ' · el corte de 12 se derivó con recuperación activa; en decúbito la caída normal es mayor' : ''),
            hrr > 12 ? 'var(--color-success)' : 'var(--color-warning)');
    } else set('hrr1', '—');

    // Capacidad funcional (METs cargados a mano)
    const mets = num('ej_mets');
    if (mets > 0) {
        const pred = metsPredichos(edad, sexo);
        const pctMets = pred ? Math.round((mets / pred) * 100) : null;
        set('cap_funcional', `${mets.toFixed(1)} METs${pctMets ? ` · ${pctMets} % del predicho` : ''} — ${categoriaMETs(mets)}`,
            mets < 5 ? 'var(--color-error)' : mets < 7 ? 'var(--color-warning)' : 'var(--color-success)');
    } else set('cap_funcional', '—');

    // % de FC pico al adquirir la primera imagen post-esfuerzo
    const aviso = document.getElementById('aviso-adquisicion');
    if (fcPico > 0 && fcImg > 0) {
        const pctAdq = Math.round((fcImg / fcPico) * 100);
        const ok = pctAdq >= 85;
        set('pct_fc_adq', `${pctAdq} % (${fcImg} de ${fcPico} lpm)`, ok ? 'var(--color-success)' : 'var(--color-error)');
        if (aviso) {
            if (ok) aviso.style.display = 'none';
            else {
                aviso.style.display = 'block';
                aviso.innerHTML = `<strong>⚠ Adquisición tardía.</strong> La primera imagen post-esfuerzo se tomó con el ` +
                    `${pctAdq} % de la FC pico${num('ej_seg_img') ? ', a los ' + num('ej_seg_img') + ' segundos' : ''}. ` +
                    `Por debajo del 85 % la isquemia puede haberse resuelto: <strong>la sensibilidad del estudio está reducida</strong> ` +
                    `y así debe constar en el informe.`;
            }
        }
    } else {
        set('pct_fc_adq', '—');
        if (aviso) aviso.style.display = 'none';
    }

    sugerirCategorizacion();
    avisarArritmias();
    renderAvisosClinicos();
}

// Aviso de pantalla: qué arritmias van a pasar a la conclusión y cuáles no.
function avisarArritmias() {
    const aviso = document.getElementById('aviso-arritmias');
    if (!aviso) return;
    const marcadas = ARRITMIAS.filter(a => document.getElementById(a.id) && document.getElementById(a.id).checked);
    if (!marcadas.length) { aviso.style.display = 'none'; return; }
    const relevantes = marcadas.filter(a => a.relevante);
    const sintomatica = document.getElementById('arr_sintomas').value === 'sintomatica';
    aviso.style.display = 'block';
    if (relevantes.length || sintomatica) {
        aviso.style.borderLeftColor = 'var(--color-warning)';
        aviso.style.background = 'var(--color-warning-bg)';
        aviso.innerHTML = '<strong>Pasa a la conclusión.</strong> ' +
            (relevantes.length ? relevantes.map(a => a.txt).join(', ') : marcadas.map(a => a.txt).join(', ')) +
            (sintomatica && !relevantes.length ? ' (por ser sintomática)' : '') +
            ' — tiene peso pronóstico propio.';
    } else {
        aviso.style.borderLeftColor = 'var(--color-success)';
        aviso.style.background = 'var(--color-success-bg)';
        aviso.innerHTML = '<strong>Queda sólo en el bloque ECG.</strong> ' + marcadas.map(a => a.txt).join(', ') +
            ' — patrón benigno, no modifica la conclusión.';
    }
}

// ══════════════════════════════════════════════
//  LISTAS QUE APRENDEN (indicaciones y medicación)
//  Se guardan en esta computadora y se ordenan por frecuencia:
//  lo que más usás queda primero y a un clic.
// ══════════════════════════════════════════════
const BANCO_IND_KEY = 'eco-estres-indicaciones';
const BANCO_MED_KEY = 'eco-estres-medicacion';
const BANCO_TOPE = 14;

let medicacionActual = [];   // [{nombre, dosis}] del estudio en curso

function leerBanco(key) {
    try { return JSON.parse(localStorage.getItem(key)) || []; }
    catch (e) { return []; }
}
function guardarBanco(key, lista) {
    try { localStorage.setItem(key, JSON.stringify(lista.slice(0, 60))); } catch (e) { /* noop */ }
}

// Suma un uso o lo crea si es nuevo, y reordena por frecuencia
function registrarEnBanco(key, item) {
    if (!item.nombre) return;
    const lista = leerBanco(key);
    const clave = item.nombre.trim().toLowerCase();
    const yaEsta = lista.find(x => x.nombre.trim().toLowerCase() === clave);
    if (yaEsta) {
        yaEsta.usos = (yaEsta.usos || 0) + 1;
        if (item.dosis) yaEsta.dosis = item.dosis;   // la última dosis usada manda
    } else {
        lista.push({ nombre: item.nombre.trim(), dosis: (item.dosis || '').trim(), usos: 1 });
    }
    lista.sort((a, b) => (b.usos || 0) - (a.usos || 0));
    guardarBanco(key, lista);
}

function olvidarDelBanco(key, nombre) {
    guardarBanco(key, leerBanco(key).filter(x => x.nombre.trim().toLowerCase() !== nombre.trim().toLowerCase()));
    renderBancos();
}

function usarIndicacion(nombre) {
    const el = document.getElementById('indicacion_libre');
    const actual = el.value.trim();
    if (actual.toLowerCase().includes(nombre.toLowerCase())) return;
    el.value = actual ? actual.replace(/\.?\s*$/, '') + '. ' + nombre : nombre;
    el.dispatchEvent(new Event('input', { bubbles: true }));
}

function agregarMedicacion(nombre, dosis) {
    const elN = document.getElementById('med_nombre'), elD = document.getElementById('med_dosis');
    const n = (nombre !== undefined ? nombre : elN.value).trim();
    const d = (dosis !== undefined ? dosis : elD.value).trim();
    if (!n) { elN.focus(); return; }
    if (!medicacionActual.some(m => m.nombre.toLowerCase() === n.toLowerCase()))
        medicacionActual.push({ nombre: n, dosis: d });
    registrarEnBanco(BANCO_MED_KEY, { nombre: n, dosis: d });
    if (nombre === undefined) { elN.value = ''; elD.value = ''; elN.focus(); }
    renderMedicacion(); renderBancos();
}

function quitarMedicacion(i) {
    medicacionActual.splice(i, 1);
    renderMedicacion();
}

function renderMedicacion() {
    const cont = document.getElementById('med-lista');
    if (!cont) return;
    cont.innerHTML = medicacionActual.length
        ? medicacionActual.map((m, i) =>
            `<span class="med-item">${m.nombre}${m.dosis ? ' <em>' + m.dosis + '</em>' : ''}` +
            `<button type="button" class="med-quitar" onclick="quitarMedicacion(${i})" title="Quitar">✕</button></span>`).join('')
        : '<span class="firma-nota">Sin medicación cargada.</span>';
}

function medicacionEnTexto() {
    return medicacionActual.map(m => m.nombre + (m.dosis ? ' ' + m.dosis : '')).join(', ');
}

function chipHTML(x, accion) {
    return `<span class="chip" onclick="${accion}" title="${x.usos || 1} uso(s)">` +
        `${x.nombre}${x.dosis ? ' <em>' + x.dosis + '</em>' : ''}</span>`;
}

function renderBancos() {
    const esc = t => JSON.stringify(t).replace(/"/g, '&quot;');
    const ind = document.getElementById('chips-indicacion');
    if (ind) {
        const lista = leerBanco(BANCO_IND_KEY).slice(0, BANCO_TOPE);
        ind.innerHTML = lista.length
            ? '<span class="chips-titulo">Usadas antes:</span>' +
              lista.map(x => chipHTML(x, `usarIndicacion(${esc(x.nombre)})`)).join('')
            : '';
    }
    const med = document.getElementById('chips-medicacion');
    if (med) {
        const lista = leerBanco(BANCO_MED_KEY).slice(0, BANCO_TOPE);
        med.innerHTML = lista.length
            ? '<span class="chips-titulo">Un clic para agregar:</span>' +
              lista.map(x => chipHTML(x, `agregarMedicacion(${esc(x.nombre)},${esc(x.dosis || '')})`)).join('')
            : '<span class="firma-nota">Los fármacos que cargues quedan acá, a un clic, ordenados por uso.</span>';
    }
}

// La indicación escrita se aprende al generar el informe, no en cada tecla
function aprenderIndicacion() {
    const txt = v('indicacion_libre');
    if (txt) registrarEnBanco(BANCO_IND_KEY, { nombre: txt });
}

// ══════════════════════════════════════════════
//  AVISOS CLÍNICOS — sólo pantalla, nunca al informe
//  Regla de diseño: un aviso entra si cruza datos que NO se leen juntos
//  y si aparece poco. Todo lo que ya sale en el informe o en otro aviso
//  queda afuera a propósito: un panel que grita quince cosas se ignora.
// ══════════════════════════════════════════════
// Caras del ECG y sus segmentos (17 segmentos). Se pide Q en ≥2 derivaciones de la
// cara y todos sus segmentos puntuados normales en reposo.
const CARAS_Q = [
    { cara: 'inferior', leads: ['DII', 'DIII', 'aVF'], segs: [4, 10, 15] },
    { cara: 'anterior', leads: ['V1', 'V2', 'V3', 'V4'], segs: [1, 2, 7, 8, 13, 14] },
    { cara: 'lateral',  leads: ['DI', 'aVL', 'V5', 'V6'], segs: [5, 6, 11, 12, 16] }
];
function ondasQSinCorrelato(H) {
    if (H.motilidadSinConfirmar || !H.ecgEstado) return [];
    const q = new Set();
    (H.ecgEstado.q || []).forEach(x => {
        if (['q', 'qs', 'sec'].includes(x.id)) (x.leads || []).forEach(l => q.add(l));
    });
    if (!q.size) return [];
    return CARAS_Q
        .map(c => ({ ...c, leads: c.leads.filter(l => q.has(l)) }))
        .filter(c => c.leads.length >= 2 && c.segs.every(id => WM.reposo[id] === 1));
}

function evaluarAvisosClinicos() {
    const H = recolectarHallazgos();
    const A = [];
    const alto = (t, f) => A.push({ nivel: 'alto', titulo: t, fundamento: f });
    const atencion = (t, f) => A.push({ nivel: 'atencion', titulo: t, fundamento: f });

    // 1 · Caída de la FEy con el esfuerzo
    if (H.caidaFey)
        alto(`La FEy cae de ${H.feyReposo} % a ${H.feyEstres} % con el esfuerzo`,
             'La caída de la FEy inducida por ejercicio es marcador de isquemia extensa.');

    // 2 · Capacidad funcional reducida.
    // Si la prueba se detuvo por causa no cardiovascular, el dato pronóstico no se lee igual.
    if (H.mets > 0 && H.mets < 5) {
        const muscular = ['fatiga', 'otro'].includes(H.causaDetencion);
        atencion(`Capacidad funcional ${H.mets} METs`,
            'Menos de 5 METs es predictor independiente de mortalidad, más allá del resultado del eco.' +
            (muscular ? ` La prueba se detuvo por ${H.causaDetencionTxt}: si el límite fue muscular u ortopédico y no cardiovascular, el valor pronóstico es menor.` : ''));
    }

    // 3 · Recuperación de la FC al primer minuto.
    //     Si sale negativo la FC de recuperación cargada supera a la del pico: eso es
    //     un dato mal cargado, no un hallazgo, y hay que decirlo así.
    if (H.hrr1 !== null && H.hrr1 < 0)
        atencion(`La FC de recuperación (${H.fcRec} lpm) es mayor que la del pico (${H.fcPico} lpm)`,
            'Revisá los dos valores: mientras la diferencia sea negativa no se puede calcular el HRR₁, ' +
            'y el dato queda fuera del informe.');
    else if (H.hrr1 !== null && H.hrr1 <= 12)
        atencion(`HRR₁ de ${H.hrr1} lpm`,
            'Una caída menor a 12 lpm en el primer minuto de recuperación se asocia a mayor mortalidad, con independencia de la isquemia.' +
            (H.hrr1 <= 6 ? ' Por debajo de 6 lpm la app lo lleva a riesgo alto: ese segundo corte es criterio propio de esta app, no de guía —la guía sólo define ≤12 como anormal.' : ''));

    // 3b · FC de recuperación casi en la basal: recuperó más del 80 % de la subida en
    //      un minuto. Suele ser una FC tomada tarde, y el HRR₁ sale falsamente bueno.
    if (H.hrr1 !== null && H.hrr1 >= 0 && H.fcBasal > 0 && H.fcPico > H.fcBasal &&
        H.fcRec <= H.fcBasal + 0.2 * (H.fcPico - H.fcBasal))
        atencion(`FC al minuto 1 de recuperación (${H.fcRec} lpm) casi en la basal (${H.fcBasal} lpm)`,
            'Recuperó más del 80 % de la subida en el primer minuto. Confirmá que se tomó a los 60 segundos ' +
            'de detenido el esfuerzo: medida más tarde, el HRR₁ sale falsamente normal.');

    // 3d · Arritmia basal "desaparece" con el esfuerzo, pero el mismo tipo está cargado
    //      en el esfuerzo: el informe diría las dos cosas.
    const ecgE = H.ecgEstado || {};
    (ecgE.arrBasal || []).forEach(ev => {
        if (ev.evol === 'desaparecen' && (ecgE.arrEsf || []).some(x => x.type === ev.type))
            atencion('Arritmia basal que "desaparece" pero está cargada en el esfuerzo',
                'Marcaste que las arritmias basales desaparecieron con el esfuerzo y cargaste el mismo tipo en el ' +
                'esfuerzo o la recuperación. Revisá cuál de las dos es la correcta: el informe dice ambas.');
    });

    // 3c · Ondas Q en el ECG basal con la cara correspondiente normal en reposo.
    //      No cambia el informe: cruza dos cargas que no se leen juntas.
    ondasQSinCorrelato(H).forEach(c =>
        atencion(`Ondas Q en cara ${c.cara} (${c.leads.join(', ')}) con motilidad de reposo normal en esa cara`,
            'El ECG basal sugiere secuela y los segmentos de esa cara están normales en reposo. Puede ser un ' +
            'infarto no transmural o un falso patrón por posición de electrodos, pero también un dato mal cargado: ' +
            'revisá el ECG y el bull\'s eye.'));

    // 4 · Umbral isquémico bajo
    if (H.isquemicos.length && H.dobleProducto > 0 && H.dobleProducto < 20000)
        alto(`Isquemia a doble producto ${H.dobleProducto.toLocaleString('es-AR')}`,
             'Umbral isquémico bajo: sugiere lesión severa o enfermedad de múltiples vasos.');

    // 5 · Incompetencia cronotrópica. El %FCMT crudo da falsos positivos en bici:
    // se usa el índice cronotrópico y la reserva de FC.
    // Se exigen AMBOS por debajo del corte, no cualquiera: con "o" alcanza un índice
    // apenas bajo para disparar en alguien que pedaleó bien, que es el falso positivo
    // que se quería evitar.
    if (cronotropicaReducida(H)) {
        atencion(`Índice cronotrópico ${H.indiceCronotropico.toFixed(2)} · reserva de FC ${H.reservaFC.toFixed(2)}`,
            `Índice <${H.frenoFC ? '0,62 (corte con betabloqueo)' : '0,80'} y reserva <1,80 (paso E del ABCDE) ` +
            'sugieren incompetencia cronotrópica, que es un hallazgo pronóstico propio y no sólo un test submáximo.');
    }

    // 6 · Respuesta tensional plana: no dispara alarma porque técnicamente subió
    if (H.tasBasal > 0 && H.tasPico > 0) {
        const d = H.tasPico - H.tasBasal;
        if (d > -10 && d < 20)
            atencion(`La TA sistólica sube sólo ${d} mmHg (de ${H.tasBasal} a ${H.tasPico})`,
                'Un incremento menor a 20 mmHg es una respuesta tensional plana: se asocia a disfunción ventricular ' +
                'o enfermedad coronaria significativa, aunque no llegue a ser una caída franca.');
    }

    // Un único segmento nuevo: criterio propio, se avisa para que el operador lo sepa.
    if ((H.aislados || []).length)
        atencion(`Una sola alteración nueva: segmento ${segmentosEnProsa(H.aislados)}`,
            'Criterio propio de la app: un único segmento nuevo se informa como hallazgo aislado de significado ' +
            'incierto y no hace positivo el estudio. Un territorio cuenta con dos o más segmentos alterados.');

    // Texto libre de reposo (campo heredado) que contradice el bull's eye. No cambia
    // el informe: avisa.
    if (H.reposoLibre) {
        const libre = H.reposoLibre.toLowerCase();
        if (H.anormalesReposo.length &&
            /motilidad[^.]*(conservada|normal)|sin (trastornos|alteraciones) de la motilidad/.test(libre))
            atencion('El texto libre de reposo dice motilidad conservada y hay segmentos alterados',
                `En el bull's eye hay ${H.anormalesReposo.length} segmento(s) con puntaje anormal en reposo. ` +
                'El informe sale con el texto libre: revisá cuál de los dos es el correcto.');
        const peor = H.anormalesReposo.reduce((m, x) => Math.max(m, CATEGORIA_GRADO[x.scoreReposo]), 0);
        const nombrado = /dis[qc]u?inesia/.test(libre) ? 3 : /a[qc]u?inesia/.test(libre) ? 2
                       : /hipo[qc]u?inesia/.test(libre) ? 1 : 0;
        if (nombrado > peor)
            atencion('El texto libre de reposo nombra un grado más grave que el cargado',
                `Dice ${['', 'hipoquinesia', 'aquinesia', 'disquinesia'][nombrado]} y el peor grado en el bull's eye de reposo es ` +
                `${['normal', 'hipoquinesia', 'aquinesia', 'disquinesia'][peor]}.`);
    }

    // 7 · Angina sin correlato. Abre la pregunta, no cierra el diagnóstico.
    // "sin angina ni dolor precordial" disparaba el aviso: la expresión no miraba la
    // negación. Se recorta el texto desde cualquier negador hasta el próximo punto.
    const sinNegados = (H.sintomasEsfuerzo || '')
        .replace(/\b(sin|no refiere|niega|ausencia de|sin signos de)\b[^.;]*/gi, ' ');
    const hayAngina = /angina|precordial|opresi|dolor/i.test(sinNegados) ||
                      H.causaDetencion === 'angina';
    if (hayAngina && !H.isquemicos.length && !H.stIsquemico)
        atencion('Angina durante el estudio sin isquemia por imagen ni cambios del ST',
            'La discordancia obliga a reconsiderar: puede tratarse de enfermedad microvascular, de dolor no cardíaco, ' +
            'o de isquemia perdida por una adquisición post-esfuerzo tardía. Conviene revisar los tiempos de adquisición.');

    // 8 · El paciente que justificaba el estudio diastólico y quedó sin hacer.
    //     Va en pantalla y no en el informe: es una oportunidad perdida del operador,
    //     no información para el clínico que lo lee.
    if (H.diastResultado === 'no_evaluado' || !H.diastResultado) {
        const motivos = [];
        if (['remodelado', 'hvi_concentrica', 'hvi_excentrica'].includes(H.geometriaVI))
            motivos.push(GEOMETRIA_PROSA[H.geometriaVI]);
        const eeRep = H.eeReposoNum;
        if (eeRep !== null && eeRep >= 10) motivos.push(`E/e' en reposo de ${nProsa(eeRep, 1)}`);
        if (['g1', 'g2', 'g3'].includes(H.diastGrado))
            motivos.push(DIAST_GRADO_PROSA[H.diastGrado]);
        if (motivos.length)
            atencion(`Estudio diastólico de esfuerzo sin evaluar, con ${listarEnProsa(motivos)}`,
                'Es el perfil en el que el estudio diastólico rinde: presiones de llenado limítrofes en ' +
                'reposo que se desenmascaran con el ejercicio. Alcanza con E, e\' y VRT post-esfuerzo.');
    }

    // 9b · Progresión respecto del estudio previo. Va al panel y no al informe: el
    // informe describe el cambio, lo que ese cambio implica para el seguimiento es
    // conducta.
    const prog = H.progresion;
    if (prog && prog.vmaxRapida)
        alto(`La Vmax progresa ${nProsa(prog.vmax, 2)} m/s por año`,
             `Por encima de ${nProsa(VMAX_PROGRESION_RAPIDA, 1)} m/s anuales la progresión se considera ` +
             'rápida y acorta el intervalo de control.');
    if (prog && prog.aortaCrece)
        alto(`La aorta ascendente crece ${nProsa(prog.aorta, 1)} mm por año`,
             'Un crecimiento de 3 mm anuales o más cambia el seguimiento de la aorta, con ' +
             'independencia del diámetro actual.');

    // 9c · EAo MODERADA: los cortes de la severa no valen igual.
    if (H.eaoEjEnUso && H.eaoModerada) {
        atencion('Estudio de EAo moderada: los cortes de la app son de EAo severa',
            'El salto del gradiente con el esfuerzo y el veredicto de "deja de considerarse ' +
            'asintomático" salen de series de EAo SEVERA asintomática. En una moderada son ' +
            'orientativos, no criterio: la decisión se apoya en los síntomas, la capacidad ' +
            'funcional y la progresión.');
    }

    // 9d · Volumen sistólico indexado bajo: el gradiente subestima la severidad.
    const vsi = num('eaoej_vsi');
    if (H.eaoEjEnUso && vsi > 0 && vsi < 35)
        atencion(`Volumen sistólico indexado ${vsi} mL/m²`,
            'Por debajo de 35 mL/m² el gradiente subestima la severidad: una EAo de bajo flujo ' +
            'puede tener gradiente bajo con área severa.');

    // 9 · Extensión de la isquemia. Cuenta segmentos NUEVOS, no anormales totales.
    if (H.isquemicos.length >= 5)
        alto(`Isquemia inducible en ${H.isquemicos.length} segmentos nuevos`,
             'Cinco o más segmentos definen isquemia extensa, con indicación de evaluación invasiva. ' +
             'La extensión suele subestimarse al contar sobre el bull\'s eye.');

    return A;
}

function renderAvisosClinicos() {
    const card = document.getElementById('card-avisos');
    const cont = document.getElementById('avisos-clinicos');
    if (!card || !cont) return;
    let avisos;
    try { avisos = evaluarAvisosClinicos(); }
    catch (e) { card.style.display = 'none'; return; }
    if (!avisos.length) { card.style.display = 'none'; cont.innerHTML = ''; return; }
    card.style.display = 'block';
    cont.innerHTML = avisos.map(a =>
        `<div class="aviso-clinico aviso-${a.nivel}">` +
        `<div class="aviso-titulo">${a.nivel === 'alto' ? 'Riesgo alto' : 'Atención'}: ${a.titulo}</div>` +
        `<div class="aviso-fundamento">${a.fundamento}</div></div>`
    ).join('');
}

// ══════════════════════════════════════════════
//  CATEGORIZACIÓN DE RIESGO SUGERIDA
//  Anclada en el WMSI pico, el predictor más validado del eco estrés:
//  1,0 → 0,8-0,9 % de eventos/año · 1,1-1,7 → 2,6-3,1 % · >1,7 → 5,2-5,5 %.
//  Sugiere y explica el porqué; la decisión es del operador.
// ══════════════════════════════════════════════
function evaluarCategorizacion() {
    const H = recolectarHallazgos();
    // Misma tabla que usa el informe: no pueden discrepar por construcción.
    const activos = hallazgosActivos(H);
    const alto = [], intermedio = [];
    activos.forEach(h => {
        const peso = pesoDe(h, H);
        if (!peso) return;                    // se menciona, no categoriza
        const m = h.motivo(H);
        if (!m) return;
        // La conducta ya no va al informe: acompaña al motivo sólo en pantalla.
        let c = '';
        try { c = (h.conducta && h.conducta(H)) || ''; } catch (e) { c = ''; }
        (peso === 'alto' ? alto : intermedio).push({ motivo: m, conducta: c });
    });

    const nivel = alto.length ? 'alto' : intermedio.length ? 'intermedio' : 'bajo';
    return {
        nivel,
        motivos: alto.length ? alto : intermedio,
        noConcluyente: elegirRama(H) === 'noConcluyente',
        hayDatos: H.wmsiEstres !== null || H.feyReposo > 0
    };
}

// Negativo con estímulo suficiente y el eco completo: es la condición de la cifra de
// "<1 % anual". Sin FC o sin doble producto cargados no se sabe si el estímulo fue
// suficiente, así que no se afirma ("no evaluado" no es "normal").
function esNegativoBajoRiesgo(H, rama) {
    return rama === 'negativa' && !H.isquemicos.length &&
           H.pctFCmax > 0 && H.dobleProducto > 0 &&
           !H.fcSuboptima && !H.estimuloInsuficiente &&
           !H.territoriosNoEvaluables.length;
}

// Las frases pronósticas completas —cifras de eventos, estratos, juicio de riesgo—.
// Desde el 18/11/2026 no van al informe: se ven sólo en pantalla, para el operador.
function frasesPronosticoPantalla(H, rama) {
    const frases = [];
    if (esNegativoBajoRiesgo(H, rama)) frases.push(NARRATIVA.pronostico.negativoBajoRiesgo.trim());
    const ids = new Set(hallazgosActivos(H).map(h => h.id));
    const ext = fraseExtensionIsquemia(H, ids, rama, false);
    let vistaExt = false;
    hallazgosActivos(H).forEach(h => {
        let t = null;
        if (ext && HALLAZGOS_EXTENSION.includes(h.id)) { if (vistaExt) return; vistaExt = true; t = ext; }
        else { try { t = h.informe ? h.informe(H, rama) : null; } catch (e) { t = null; } }
        if (t) {
            t = t.trim().replace(/\.$/, '');
            t = t.charAt(0).toUpperCase() + t.slice(1) + '.';
            if (!frases.includes(t)) frases.push(t);
        }
    });
    return frases;
}

function panelPronosticoHTML() {
    let frases = [];
    try { const H = recolectarHallazgos(); frases = frasesPronosticoPantalla(H, elegirRama(H)); }
    catch (e) { frases = []; }
    if (!frases.length) return '';
    return '<div class="cat-pronostico"><strong>Pronóstico (no va al informe)</strong>' +
        '<ul class="cat-motivos">' + frases.map(f => `<li>${f}</li>`).join('') + '</ul></div>';
}

function sugerirCategorizacion() {
    const el = document.getElementById('categorizacion-sugerida');
    if (!el) return;
    let r;
    try { r = evaluarCategorizacion(); }
    catch (e) { el.textContent = ''; return; }
    if (!r.hayDatos) { el.textContent = ''; el.className = 'hint-sugerida'; return; }

    // El campo se rellena, no sólo se sugiere. Si el estudio no es concluyente se
    // deja vacío a propósito: categorizar ahí daría una falsa tranquilidad.
    const sel = document.getElementById('categorizacion');
    if (sel && !fueCorregido('categorizacion')) sel.value = r.noConcluyente ? '' : r.nivel;
    if (fueCorregido('categorizacion')) {
        el.innerHTML = '<strong>Categoría puesta a mano</strong>' +
            `<div class="cat-motivos">La app habría sugerido ${r.noConcluyente ? 'no categorizar' :
              ({ bajo: 'riesgo bajo', intermedio: 'riesgo intermedio', alto: 'riesgo alto' }[r.nivel])}.</div>` +
            panelPronosticoHTML();
        el.className = 'hint-sugerida cat-panel';
        return;
    }

    // Un "1 · Bajo" en pantalla se recuerda y el asterisco se pierde: si el estudio
    // no es concluyente, no se muestra categoría en absoluto.
    if (r.noConcluyente) {
        el.innerHTML = '<strong>No categorizable</strong>' +
            '<div class="cat-motivos">El estudio es no concluyente: no permite estimar el riesgo. ' +
            'Categorizar acá daría una falsa tranquilidad.</div>' + panelPronosticoHTML();
        el.className = 'hint-sugerida cat-panel';
        return;
    }

    const etiqueta = { bajo: '1 · Bajo', intermedio: '2 · Intermedio', alto: '3 · Alto' }[r.nivel];
    let html = `<strong>Sugerido: ${etiqueta}</strong>`;
    html += r.motivos.length
        ? '<ul class="cat-motivos">' + r.motivos.map(m =>
            `<li>${m.motivo}${m.conducta ? `<span class="cat-conducta">${m.conducta}</span>` : ''}</li>`).join('') + '</ul>'
        : '<div class="cat-motivos">Sin criterios de riesgo: WMSI pico normal, sin isquemia inducible ' +
          'ni marcadores de mal pronóstico.</div>';
    html += panelPronosticoHTML();
    el.innerHTML = html;
    el.className = 'hint-sugerida cat-panel hint-' + r.nivel;
}

// ── CALCULADORA DOBUTAMINA ────────────────────
function calcDobutamina() {
    const edad = parseInt(document.getElementById('edad').value) || 0;
    const peso = parseFloat(document.getElementById('dob_peso').value) || 0;
    const fcPico = parseInt(document.getElementById('dob_fc_pico').value) || 0;
    const dosisMax = parseInt(document.getElementById('dob_dosis_max').value) || 40;

    // FC targets
    if (edad > 0) {
        const fcMax = 220 - edad;
        const fc85 = Math.round(fcMax * 0.85);
        document.getElementById('dob_fc_max').textContent = fcMax + ' lpm';
        document.getElementById('dob_fc_target').textContent = fc85 + ' lpm';
        if (fcPico > 0) {
            const pct = Math.round((fcPico / fcMax) * 100);
            document.getElementById('dob_pct_fc').textContent = pct + '%';
            document.getElementById('dob_adecuacion').textContent = pct >= 85 ? '✓ Estudio adecuado' : '✗ FC sub-máxima';
            document.getElementById('dob_adecuacion').style.color = pct >= 85 ? 'var(--color-success)' : 'var(--color-error)';
        }
    }

    // Tabla de etapas
    const etapas = [5, 10, 20, 30, 40];
    const tbody = document.getElementById('dob-etapas');
    tbody.innerHTML = '';

    etapas.forEach((dosis, i) => {
        if (dosis > dosisMax) return;
        const velH = peso > 0 ? ((dosis * peso * 60) / 1000).toFixed(1) : '—';
        let rowClass = '';
        if (dosis <= 10) rowClass = 'dob-stage-low';
        else if (dosis <= 20) rowClass = 'dob-stage-mid';
        else if (dosis <= 30) rowClass = 'dob-stage-high';
        else rowClass = 'dob-stage-max';

        const tr = document.createElement('tr');
        tr.className = rowClass;
        tr.innerHTML = `
            <td><strong>E${i+1}</strong></td>
            <td><strong>${dosis}</strong></td>
            <td>3 min</td>
            <td>${velH}${peso > 0 ? ' mL/h' : ''}</td>
            <td><input type="number" placeholder="lpm" style="width:65px"></td>
            <td><input type="text" placeholder="SIS/DIA" style="width:75px"></td>
            <td><input type="text" placeholder="Sin síntomas" style="width:120px"></td>
        `;
        tbody.appendChild(tr);
    });

    // Fila atropina
    const trAtr = document.createElement('tr');
    trAtr.style.background = '#FDF4FF';
    trAtr.innerHTML = `
        <td colspan="2"><strong style="color:#7C3AED">Atropina</strong> (0.25 mg c/1 min, máx 1 mg)</td>
        <td>—</td><td>—</td>
        <td><input type="number" placeholder="lpm" style="width:65px"></td>
        <td><input type="text" placeholder="SIS/DIA" style="width:75px"></td>
        <td><input type="text" placeholder="Sin síntomas" style="width:120px"></td>
    `;
    tbody.appendChild(trAtr);
}

// ── CALCULADORA DIPIRIDAMOL ───────────────────
function calcDipiridamol() {
    const peso = parseFloat(document.getElementById('dip_peso').value) || 0;
    const protocolo = document.getElementById('dip_protocolo').value;

    if (peso <= 0) {
        ['dip_dosis_total','dip_volumen','dip_fase1','dip_fase2'].forEach(id => {
            document.getElementById(id).textContent = '—';
        });
        return;
    }

    const dosis1 = 0.56 * peso;
    const vol1 = dosis1 / 5; // amp 5 mg/mL
    const velH1 = (vol1 * 60 / 4).toFixed(1); // 4 min

    document.getElementById('dip_fase1').textContent =
        `${dosis1.toFixed(1)} mg | Vol: ${vol1.toFixed(1)} mL | Vel: ${velH1} mL/h (en 4 min)`;

    const fase2Row = document.getElementById('dip_fase2_row');

    if (protocolo === 'alto') {
        const dosis2 = 0.28 * peso;
        const vol2 = dosis2 / 5;
        const velH2 = (vol2 * 60 / 2).toFixed(1); // 2 min
        document.getElementById('dip_fase2').textContent =
            `${dosis2.toFixed(1)} mg | Vol: ${vol2.toFixed(1)} mL | Vel: ${velH2} mL/h (en 2 min)`;
        fase2Row.style.display = 'flex';
        document.getElementById('dip_dosis_total').textContent = `${(dosis1 + dosis2).toFixed(1)} mg (0.84 mg/kg)`;
        document.getElementById('dip_volumen').textContent = `${(vol1 + vol2).toFixed(1)} mL`;
    } else {
        fase2Row.style.display = 'none';
        document.getElementById('dip_dosis_total').textContent = `${dosis1.toFixed(1)} mg (0.56 mg/kg)`;
        document.getElementById('dip_volumen').textContent = `${vol1.toFixed(1)} mL`;
    }
}

// ── FEY ───────────────────────────────────────
function calcFEVI() {
    const rep = parseFloat(document.getElementById('fevi_reposo').value);
    const pico = parseFloat(document.getElementById('fevi_pico').value);
    if (rep > 0 && pico > 0) {
        const delta = pico - rep;
        const txt = (delta >= 0 ? '+' : '') + delta.toFixed(0) + '%';
        document.getElementById('delta_fevi').value = txt +
            (delta >= 5 ? ' ▲ Adecuada' : delta >= 0 ? ' → Preservada' : ' ▼ Caída (isquemia / fatiga)');
    } else {
        document.getElementById('delta_fevi').value = '';
    }
}

// ── BULL'S EYE SVG ────────────────────────────
function polar2cart(r, angleDeg) {
    const rad = (angleDeg - 90) * Math.PI / 180;
    return [CX + r * Math.cos(rad), CY + r * Math.sin(rad)];
}

// Medio sector de corrimiento, igual que motility-svg.js de la app de Doppler: sin
// esto el primer segmento arranca EN las 12 en punto en vez de estar CENTRADO ahí,
// y el eje vertical parte al 1 y al 2 en lugar de alinear el 1 con el 4.
// Basales y medios (6 sectores de 60°) arrancan en −30°; los apicales (4 de 90°), en −45°.
function ringOffset(ring) {
    return -180 / RING_COUNTS[ring];
}

function makeSegPath(ring, pos) {
    const [r1, r2] = RING_RADII[ring];
    const count = RING_COUNTS[ring];

    if (count === 1) {
        return `M ${CX} ${CY} m -${r2} 0 a ${r2} ${r2} 0 1 0 ${r2*2} 0 a ${r2} ${r2} 0 1 0 -${r2*2} 0`;
    }

    const step = 360 / count;
    const off = ringOffset(ring);
    const a1 = pos * step + off;
    const a2 = (pos + 1) * step + off;
    const [x1i, y1i] = polar2cart(r1, a1);
    const [x1o, y1o] = polar2cart(r2, a1);
    const [x2i, y2i] = polar2cart(r1, a2);
    const [x2o, y2o] = polar2cart(r2, a2);
    const large = step > 180 ? 1 : 0;
    return `M ${x1o} ${y1o} A ${r2} ${r2} 0 ${large} 1 ${x2o} ${y2o} L ${x2i} ${y2i} A ${r1} ${r1} 0 ${large} 0 ${x1i} ${y1i} Z`;
}

function getSegLabelPos(seg) {
    if (seg.ring === 3) return [CX, CY];
    const [r1, r2] = RING_RADII[seg.ring];
    const rMid = (r1 + r2) / 2;
    const step = 360 / RING_COUNTS[seg.ring];
    const aMid = (seg.pos + 0.5) * step + ringOffset(seg.ring);
    return polar2cart(rMid, aMid);
}

function renderBullsEye(svgId, stateKey) {
    const svg = document.getElementById(svgId);
    const NS = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';

    // Background circle
    const bg = document.createElementNS(NS, 'circle');
    bg.setAttribute('cx', CX); bg.setAttribute('cy', CY); bg.setAttribute('r', 148);
    bg.setAttribute('fill', 'var(--color-bg-card)');
    svg.appendChild(bg);

    SEGMENTS.forEach(seg => {
        const g = document.createElementNS(NS, 'g');
        g.setAttribute('class', 'seg-group');

        const path = document.createElementNS(NS, 'path');
        path.setAttribute('d', makeSegPath(seg.ring, seg.pos));
        path.setAttribute('class', 'seg-path');
        path.setAttribute('data-id', seg.id);
        path.setAttribute('data-key', stateKey);
        path.setAttribute('fill', SCORE_COLORS[WM[stateKey][seg.id]]);
        path.setAttribute('stroke', 'var(--color-bg-card)');
        path.setAttribute('stroke-width', '2');
        path.style.cursor = 'pointer';

        path.addEventListener('click', () => {
            // Con pincel activo el toque aplica ese grado, y volver a tocar un segmento
            // que ya lo tiene lo devuelve a normal: así se corrige un error con el mismo
            // gesto. Sin pincel se conserva el ciclado de siempre.
            // El clic va SIEMPRE al bull's eye que se tocó: el selector de fase gobierna
            // los botones de grupo y nada más. Lo contrario sería una trampa.
            marcarMotilidadTocada();
            const actual = WM[stateKey][seg.id];
            WM[stateKey][seg.id] = (GRADO_PINCEL === null)
                ? (actual + 1) % 6
                : (actual === GRADO_PINCEL ? 1 : GRADO_PINCEL);
            path.setAttribute('fill', SCORE_COLORS[WM[stateKey][seg.id]]);
            updateWMSI();
        });

        // Tooltip
        const title = document.createElementNS(NS, 'title');
        // El ápex no tiene vaso asignado: ni territoriosDe() ni los grupos se lo dan,
        // y el tooltip seguía diciendo DA.
        const terrTxt = seg.id === SEGMENTO_APEX ? 'sin vaso asignado' : seg.territory;
        title.textContent = `${seg.id}. ${seg.name} (${terrTxt}) — ${SCORE_LABELS[WM[stateKey][seg.id]]}`;
        path.appendChild(title);
        path.addEventListener('click', () => {
            title.textContent = `${seg.id}. ${seg.name} (${seg.territory}) — ${SCORE_LABELS[WM[stateKey][seg.id]]}`;
        });

        // Número y territorio. El apex (ring 3) es demasiado chico para dos
        // renglones: ahí va sólo el número.
        const [lx, ly] = getSegLabelPos(seg);
        const conTerritorio = seg.ring !== 3;
        const tinta = [2,3].includes(seg.id) || WM[stateKey][seg.id] === 0 ? '#374151' : '#fff';

        const txt = document.createElementNS(NS, 'text');
        txt.setAttribute('x', lx);
        txt.setAttribute('y', conTerritorio ? ly - 4 : ly);
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('dominant-baseline', 'middle');
        txt.setAttribute('font-size', seg.ring === 3 ? '11' : '9');
        txt.setAttribute('font-weight', 'bold');
        txt.setAttribute('fill', tinta);
        txt.style.pointerEvents = 'none';
        txt.textContent = seg.id;

        g.appendChild(path);
        g.appendChild(txt);

        if (conTerritorio) {
            const terr = document.createElementNS(NS, 'text');
            terr.setAttribute('x', lx);
            terr.setAttribute('y', ly + 6);
            terr.setAttribute('text-anchor', 'middle');
            terr.setAttribute('dominant-baseline', 'middle');
            terr.setAttribute('font-size', '7');
            terr.setAttribute('font-weight', '600');
            terr.setAttribute('fill', tinta);
            terr.style.pointerEvents = 'none';
            terr.textContent = seg.territory;
            g.appendChild(terr);
        }

        svg.appendChild(g);
    });

    // Labels de anillos
    addRingLabels(svg, NS);

    // Los paths se reconstruyen de cero: el resaltado de vista hay que reponerlo.
    if (typeof VISTA_ACTIVA !== 'undefined' && VISTA_ACTIVA) aplicarResaltadoVista();
}

// Cada etiqueta va sobre una divisoria de SU anillo, apoyada contra el borde externo:
// los números caen en el radio medio del sector, así que ahí quedan lejos de todos.
// Depende de la rotación: con el corrimiento de medio sector, las divisorias están
// en 30·k para basales y medios, y en 45+90·k para los apicales — el ángulo 0 pasó
// a ser el CENTRO de los segmentos 1, 7 y 13, y ya no sirve. Distancia al número más
// cercano: 67 px el basal, 40 el medio, 28 el apical.
// El anillo apical mide 30 px de espesor y no le entra la palabra completa.
function addRingLabels(svg, NS) {
    const labels = [
        { text: 'Basal', r: 133, a: 330 },
        { text: 'Mid',   r: 79,  a: 330 },
        { text: 'Ap.',   r: 40,  a: 315 }
    ];
    labels.forEach(l => {
        const [x, y] = polar2cart(l.r, l.a);
        const txt = document.createElementNS(NS, 'text');
        txt.setAttribute('x', x); txt.setAttribute('y', y);
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('dominant-baseline', 'middle');
        txt.setAttribute('font-size', '7.5');
        txt.setAttribute('fill', 'var(--color-text-secondary)');
        txt.setAttribute('font-style', 'italic');
        txt.setAttribute('stroke', 'var(--color-bg-card)');
        txt.setAttribute('stroke-width', '2.5');
        txt.setAttribute('paint-order', 'stroke');
        txt.style.pointerEvents = 'none';
        txt.textContent = l.text;
        svg.appendChild(txt);
    });
}

// ── WMSI ─────────────────────────────────────
// `excluir` = ids que no deben entrar en el índice. Se usa con trastorno de
// conducción: el WMSI es un índice de MOTILIDAD, y un septum alterado por
// activación eléctrica anómala no describe contractilidad. Incluirlo hace que el
// número se lea como disfunción inexistente y arruina la comparación entre
// estudios seriados del mismo paciente.
// El WMSI de la literatura (ASE) usa una escala de 1 a 4: normal, hipoquinesia,
// aquinesia, disquinesia. La app puntúa de 1 a 5 para distinguir hipoquinesia leve de
// moderada —distinción clínica que se mantiene en el bull's eye y en el informe— pero
// sumar ese puntaje crudo inflaba el índice: la aquinesia pesaba 4 en vez de 3, la
// disquinesia 5 en vez de 4 y la hipoquinesia moderada 3 en vez de 2.
// Importa porque el corte >1,7 y su "~5 % de eventos cardíacos por año" salen de
// estudios hechos con la escala 1-4: con la escala cruda, 139 de cada 150 informes que
// cruzaban ese corte no lo cruzaban en realidad.
const PESO_WMSI = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 4 };
// Marca de versión: los estudios guardados antes de este cambio tienen un índice en
// otra escala y no son comparables sin saberlo.
const ESCALA_WMSI = 'ASE 1-4, 16 seg';

// El ápex (17) queda fuera del índice. Es el único segmento del anillo apical interno,
// tiene irrigación variable —por eso `territoriosDe` tampoco le asigna vaso— y el motor
// de motilidad de la app de Doppler lo excluye: el índice tiene que ser el mismo en las
// dos apps o los estudios de un mismo paciente no se comparan.
const SEGMENTO_APEX = 17;

function calcWMSI(stateKey, excluir) {
    let sum = 0, n = 0;
    SEGMENTS.forEach(s => {
        if (s.id === SEGMENTO_APEX) return;
        if (excluir && excluir.includes(s.id)) return;
        // El 0 es "no evaluado": queda fuera del numerador y del denominador.
        const peso = PESO_WMSI[WM[stateKey][s.id]];
        if (peso) { sum += peso; n++; }
    });
    if (n === 0) return null;
    return (sum / n).toFixed(2);
}

function updateWMSI() {
    const wmsiRep = calcWMSI('reposo');
    const wmsiEst = calcWMSI('estres');

    const repTxt = wmsiRep !== null ? wmsiRep : '—';
    const estTxt = wmsiEst !== null ? wmsiEst : '—';

    document.getElementById('wmsi-reposo').textContent = repTxt;
    document.getElementById('wmsi-estres').textContent = wmsiEst !== null ? wmsiEst : '—';

    // Respuesta global (vivía en el pie de la tabla retirada: si no está, no se pinta)
    const globalResp = document.getElementById('wmsi-global-resp') || {};
    if (wmsiRep !== null && wmsiEst !== null) {
        const dif = parseFloat(wmsiEst) - parseFloat(wmsiRep);
        if (parseFloat(wmsiEst) > 1.0 && dif > 0.1) {
            globalResp.innerHTML = '<span class="response-ischemia">▲ WMSI Estrés elevado</span>';
        } else if (parseFloat(wmsiEst) <= 1.0) {
            globalResp.innerHTML = '<span class="response-normal">✓ Sin nueva anomalía</span>';
        } else {
            globalResp.innerHTML = '<span class="response-scar">Sin cambio significativo</span>';
        }
    } else {
        globalResp.textContent = '';
    }

    updateMotilidadResumen(wmsiRep, wmsiEst);
}

// ── RESUMEN DE MOTILIDAD (calidad, extensión, territorios) ──
function interpWMSI(w) {
    if (w === null) return '—';
    const v = parseFloat(w);
    if (v <= 1.0)  return `${w} — Normal`;
    if (v <= 1.6)  return `${w} — Alteración leve-moderada`;
    return `${w} — Alteración extensa (peor pronóstico)`;
}

function contarMotilidad() {
    const M = clasificarMotilidad(septumFueraDeAnalisis());
    return {
        evalRep: M.evalRep, evalEst: M.evalEst,
        isquemicos: M.isquemicos.length, aislados: M.aislados.length,
        viables: M.recuperaron.length, cicatriz: M.secuelas.length, sinPar: M.sinPar,
        territorios: esPatronApical(M.isquemicos) ? [] : territoriosDe(M.isquemicos)
    };
}

// ── RESUMEN COMPACTO DEBAJO DEL BULL'S EYE ──
// Sale de la MISMA clasificación que el informe: con el septum fuera del análisis los
// septales se apartan antes de clasificar y quedan fuera del WMSI.
function motilidadComoEnInforme() {
    const fuera = septumFueraDeAnalisis();
    const M = clasificarMotilidad(fuera);
    const excluir = fuera ? SEGMENTOS_SEPTALES : null;
    return {
        hayConduccion: fuera, septales: M.septales.map(x => x.id),
        isq: M.isquemicos, aislados: M.aislados, secuela: M.secuelas,
        sinPar: SEGMENTS.filter(sg => classifyResponse(WM.reposo[sg.id], WM.estres[sg.id]).key === 'parcial' &&
                                      !(fuera && SEGMENTOS_SEPTALES.includes(sg.id))),
        evalRep: M.evalRep, evalEst: M.evalEst,
        wmsiRep: calcWMSI('reposo', excluir),
        wmsiEst: calcWMSI('estres', excluir)
    };
}

// "7, 8, 13 (DA)" — los números de segmento con el/los territorios entre paréntesis
function listarSegmentos(segs) {
    if (!segs.length) return '—';
    const terr = [...new Set(segs.map(s => territorioAtribuido(s, segs)))].join(' + ');
    return `${segs.map(s => s.id).join(', ')} <span class="mot-terr">(${terr})</span>`;
}

function pintarResumenMotilidad() {
    const l1 = document.getElementById('mot-linea-wmsi');
    const l2 = document.getElementById('mot-linea-seg');
    if (!l1 || !l2) return;

    const M = motilidadComoEnInforme();

    // ── Línea 1: WMSI reposo → post (Δ) + calidad de la evaluación
    if (M.wmsiRep === null && M.wmsiEst === null) {
        l1.innerHTML = '<span class="mot-vacio">Sin motilidad cargada</span>';
    } else {
        const rep = M.wmsiRep !== null ? M.wmsiRep : '—';
        const est = M.wmsiEst !== null ? M.wmsiEst : '—';
        let delta = '';
        if (M.wmsiRep !== null && M.wmsiEst !== null) {
            const d = parseFloat(M.wmsiEst) - parseFloat(M.wmsiRep);
            const cls = d > 0.1 ? 'mot-mal' : 'mot-bien';
            delta = ` <span class="${cls}">Δ ${d >= 0 ? '+' : ''}${d.toFixed(2)}</span>`;
        }
        const peor = M.wmsiEst !== null ? parseFloat(M.wmsiEst) : parseFloat(M.wmsiRep);
        const palabra = peor <= 1.0 ? 'normal'
            : peor <= 1.6 ? 'alteración leve-moderada'
            : 'alteración extensa';
        const noEval = Math.max(17 - M.evalRep, 17 - M.evalEst);
        const calidad = noEval > 2
            ? `<span class="mot-ojo">⚠ ${noEval} segmento(s) no visualizados</span>`
            : `<span class="mot-bien">evaluados ${M.evalRep}/17 → ${M.evalEst}/17</span>`;

        l1.innerHTML = `<strong>WMSI</strong> ${rep} → ${est}${delta} · ${palabra} · ${calidad}` +
            (M.hayConduccion ? ' <span class="mot-terr">(septales excluidos)</span>' : '');
    }

    // ── Línea 2: qué segmentos, por categoría
    const trozo = (etiqueta, segs, clase) =>
        `<span class="${segs.length ? clase : ''}">${etiqueta}: ${listarSegmentos(segs)}</span>`;
    l2.innerHTML = [
        trozo('Isquémicos', M.isq, 'mot-mal'),
        ...(M.aislados.length ? [trozo('Nuevo aislado', M.aislados, 'mot-ojo')] : []),
        trozo('Sin cambio', M.secuela, 'mot-ojo'),
        trozo('Sin par', M.sinPar, 'mot-ojo')
    ].join(' &nbsp;·&nbsp; ');
}

function updateMotilidadResumen(wmsiRep, wmsiEst) {
    pintarResumenMotilidad();

    const c = contarMotilidad();
    const elSeg = document.getElementById('seg-evaluados');
    // Lo deducido NO puede depender de que exista un cuadro de pantalla: si falta el
    // resumen, igual se recalculan el patrón y la interpretación.
    if (!elSeg) { avisarWMSIConduccion(); autocompletarPatron(); refrescarDeducidos(); return; }

    const noEvalEst = 17 - c.evalEst;
    let txt = `Reposo ${c.evalRep}/17 · Estrés ${c.evalEst}/17`;
    let color = 'var(--color-success)';
    if (c.evalRep === 0 && c.evalEst === 0) { txt = '— (sin cargar)'; color = 'var(--color-text-secondary)'; }
    else if (noEvalEst > 2 || (17 - c.evalRep) > 2) {
        txt += ' — ⚠ >2 segmentos no visualizados: estudio subóptimo, considerar contraste';
        color = 'var(--color-warning)';
    } else if (c.sinPar > 0) {
        txt += ` — ⚠ ${c.sinPar} segmento(s) sin par reposo/estrés`;
        color = 'var(--color-warning)';
    } else {
        txt += ' — ✓ Estudio completo';
    }
    elSeg.textContent = txt;
    elSeg.style.color = color;

    document.getElementById('wmsi-rep-interp').textContent = interpWMSI(wmsiRep);
    document.getElementById('wmsi-est-interp').textContent = interpWMSI(wmsiEst);

    const elIsq = document.getElementById('seg-isquemicos');
    if (c.isquemicos === 0) {
        elIsq.textContent = c.evalEst > 0
            ? (c.aislados ? '0 — un segmento nuevo aislado: no alcanza para isquemia' : '0 — sin isquemia inducible')
            : '—';
        elIsq.style.color = '';
    } else {
        const ext = c.isquemicos <= 2 ? 'leve' : c.isquemicos <= 4 ? 'moderada' : 'extensa';
        elIsq.textContent = `${c.isquemicos} segmento(s) — extensión ${ext}` +
            (c.viables ? ` · ${c.viables} con mejoría` : '') +
            (c.cicatriz ? ` · ${c.cicatriz} sin cambio` : '');
        elIsq.style.color = 'var(--color-error)';
    }

    document.getElementById('territorios-sugeridos').textContent =
        c.territorios.length ? c.territorios.join(' + ') : '—';

    avisarWMSIConduccion();
    autocompletarPatron();
    refrescarDeducidos();   // el resultado, el territorio y la categoría dependen de esto
}

// Aviso de pantalla: con trastorno de conducción los segmentos septales inflan el WMSI
// sin que haya isquemia ni necrosis. No se escribe en el informe, es para el operador.
function avisarWMSIConduccion() {
    const aviso = document.getElementById('aviso-conduccion');
    if (!aviso) return;
    const sel = document.getElementById('ecg_conduccion');
    const conduccion = sel ? sel.value : 'ninguno';
    // Sólo BCRI, marcapasos y preexcitación excluyen el septum del informe. Avisar
    // con un BCRD prometía una exclusión que el informe nunca hacía.
    if (!CONDUCCION_LIMITA_SEPTUM.includes(conduccion)) { aviso.style.display = 'none'; return; }

    const alterados = SEGMENTOS_SEPTALES.filter(id => WM.reposo[id] > 1 || WM.estres[id] > 1);
    if (!alterados.length) { aviso.style.display = 'none'; return; }

    const nombre = (CONDUCCION_PROSA[conduccion] || {}).trastorno || 'el trastorno de conducción';
    const crudoRep = calcWMSI('reposo'), crudoEst = calcWMSI('estres');
    const valRep = calcWMSI('reposo', SEGMENTOS_SEPTALES), valEst = calcWMSI('estres', SEGMENTOS_SEPTALES);
    const par = (a, b) => (a || '—') + ' → ' + (b || '—');
    aviso.style.display = 'block';
    aviso.innerHTML = `<strong>⚠ WMSI sobreestimado en la tabla.</strong> ${alterados.length} segmento(s) septal(es) ` +
        `(${alterados.join(', ')}) están alterados por ${nombre}, no por isquemia ni necrosis.<br>` +
        `Tabla, con septum: <strong>${par(crudoRep, crudoEst)}</strong> &nbsp;·&nbsp; ` +
        `Informe, sólo segmentos valorables: <strong>${par(valRep, valEst)}</strong><br>` +
        `En el informe los septales quedan excluidos del índice, no se describen como secuela y no se atribuyen a un territorio coronario.`;
}

// ── TABLA SEGMENTOS ───────────────────────────
// Clasificación de la respuesta de UN segmento entre reposo y pico.
// Devuelve { key, label } — 'key' se usa para contar isquemia/viabilidad.
// Score 0 = NO EVALUADO: nunca debe interpretarse como normal ni como cambio.
// CRITERIOS DE LUCAS (super prompt de motilidad, 04/11/2026) — criterio propio:
//  · Sobre un segmento YA alterado, la isquemia exige cambio de CATEGORÍA
//    (hipoquinesia → aquinesia → disquinesia). De leve a moderada no hay cambio
//    significativo: las dos son hipoquinesia.
//  · Por simetría, de moderada a leve tampoco es mejoría.
//  · De disquinesia a aquinesia no es mejoría: es la misma cicatriz.
//  · Las etiquetas de mejoría no interpretan viabilidad: el eco de esfuerzo no la evalúa.
const CATEGORIA_GRADO = { 1: 0, 2: 1, 3: 1, 4: 2, 5: 3 };
function classifyResponse(scoreRep, scoreEst) {
    if (scoreRep === 0 && scoreEst === 0) return { key: 'na',        label: '—' };
    if (scoreRep === 0 || scoreEst === 0)  return { key: 'parcial',  label: 'Sin par reposo/estrés' };
    if (scoreRep === 1 && scoreEst === 1)  return { key: 'normal',   label: 'Normal' };
    if (scoreRep === 1 && scoreEst > 1)    return { key: 'isquemia', label: 'Isquemia inducible' };
    if (scoreRep > 1 && scoreEst === 1)    return { key: 'viable',   label: 'Normalización con el esfuerzo' };
    const cr = CATEGORIA_GRADO[scoreRep], ce = CATEGORIA_GRADO[scoreEst];
    if (ce > cr) return { key: 'isquemia_necrosis', label: 'Progresión sobre alteración basal' };
    if (ce < cr && !(scoreRep === 5 && scoreEst === 4))
        return { key: 'viable', label: 'Mejoría con el esfuerzo' };
    return { key: 'cicatriz', label: 'Sin cambio significativo' };
}

// ══════════════════════════════════════════════
//  CLASIFICACIÓN DE LA MOTILIDAD — una sola, para el informe y para la pantalla
//
//  Antes el informe, el resumen bajo el bull's eye y el contador clasificaban cada
//  uno por su cuenta, y bastaba tocar un criterio para que dijeran cosas distintas.
//
//  CRITERIOS PROPIOS (Lucas, 04/11/2026), declarados en pantalla:
//   · Un territorio (DA, CD, Cx) cuenta como comprometido sólo con ≥2 segmentos
//     alterados de ese territorio. Un segmento aislado se describe, no suma vaso.
//   · Si la ÚNICA alteración nueva del estudio es un segmento, no es isquemia:
//     queda en `aislados` y el estudio no sale positivo por él.
// ══════════════════════════════════════════════
const SEGMENTOS_POR_TERRITORIO_MIN = 2;

// ¿El septum queda fuera del análisis? Conducción que lo mueve mal, o cirugía previa.
// Desde el 02/12/2026 (Lucas, 11/11) sólo la conducción saca el septum del análisis:
// la cirugía previa no. Ver `cirugiaSeptalPrevia()`.
function septumFueraDeAnalisis() {
    const chk = id => !!(document.getElementById(id) || {}).checked;
    const sel = document.getElementById('ecg_conduccion');
    const conduccion = chk('ant_bcri') ? 'bcri' : chk('ant_marcapasos') ? 'marcapasos'
                     : (sel ? sel.value : 'ninguno');
    return CONDUCCION_LIMITA_SEPTUM.includes(conduccion);
}

// Cirugía cardíaca previa (CRM, RVA, RVM). Criterio de Lucas (11/11/2026): el septum
// se analiza igual. Una hipoquinesia LEVE septal en reposo que no cambia de categoría
// con el esfuerzo se atribuye a la cirugía —no a secuela isquémica ni a territorio— y
// sigue contando en el WMSI. Hipoquinesia moderada o más es un hallazgo real, y pasar
// de leve a aquinesia o disquinesia con el esfuerzo es isquemia.
// El "CRM / ATC" de estudios viejos no se toma como cirugía.
function cirugiaSeptalPrevia() {
    const chk = id => !!(document.getElementById(id) || {}).checked;
    const cuales = [];
    if (chk('ant_crm') && !CRM_AMBIGUO) cuales.push('cirugía de revascularización miocárdica');
    if (chk('ant_rva')) cuales.push('reemplazo valvular aórtico');
    if (chk('ant_rvm')) cuales.push('reemplazo valvular mitral');
    return cuales;
}
const esPostquirurgico = (r, e) => r === 2 && e >= 1 && e <= 3;

function clasificarMotilidad(septumFuera, cirugia = cirugiaSeptalPrevia().length > 0) {
    const nuevos = [], secuelas = [], septales = [], postquirurgicos = [];
    const anormalesReposo = [], recuperaron = [], sinParReposo = [];
    let evalRep = 0, evalEst = 0, sinPar = 0;
    SEGMENTS.forEach(s => {
        const r = WM.reposo[s.id], e = WM.estres[s.id];
        if (r > 0) evalRep++;
        if (e > 0) evalEst++;
        const c = classifyResponse(r, e);
        if (c.key === 'parcial') sinPar++;
        // La acinesia o discinesia de REPOSO no la explica el trastorno de conducción
        // (auditoría 26/12/2026): el BCRI y el marcapasos cambian cuándo y hacia dónde
        // se mueve el septum, pero no le sacan el engrosamiento. Ese segmento se
        // clasifica como cualquier otro (secuela, isquemia sobre necrosis) en vez de
        // apartarse como asincronía. Hasta hipoquinesia sigue fuera, como antes.
        if (septumFuera && SEGMENTOS_SEPTALES.includes(s.id) && !(r >= 4)) {
            if (r > 1 || e > 1) septales.push({ ...s, scoreReposo: r, scoreEstres: e });
            return;
        }
        if (cirugia && SEGMENTOS_SEPTALES.includes(s.id) && esPostquirurgico(r, e)) {
            postquirurgicos.push({ ...s, scoreReposo: r, scoreEstres: e, respuesta: c.key });
            return;
        }
        const seg = { ...s, scoreReposo: r, scoreEstres: e, respuesta: c.key };
        // La motilidad de REPOSO se lee del reposo y de nada más.
        if (r > 1) {
            anormalesReposo.push(seg);
            if (c.key === 'viable') recuperaron.push(seg);
            if (c.key === 'parcial') sinParReposo.push(seg);
        }
        if (c.key === 'isquemia' || c.key === 'isquemia_necrosis') nuevos.push(seg);
        if (c.key === 'cicatriz') secuelas.push(seg);
    });
    const porId = (a, b) => a.id - b.id;
    [nuevos, secuelas, septales, postquirurgicos, anormalesReposo, recuperaron, sinParReposo].forEach(l => l.sort(porId));
    // Un único segmento nuevo en todo el estudio: hallazgo aislado, no isquemia.
    const aislado = nuevos.length === 1;
    return {
        isquemicos: aislado ? [] : nuevos,
        aislados: aislado ? nuevos : [],
        // Los que empeoraron sobre una alteración basal ("isquemia sobre necrosis").
        progresaron: aislado ? [] : nuevos.filter(x => x.respuesta === 'isquemia_necrosis'),
        secuelas, septales, postquirurgicos, anormalesReposo, recuperaron, sinParReposo,
        evalRep, evalEst, sinPar
    };
}

const RESP_CLASS = {
    na: '', parcial: 'response-partial', normal: 'response-normal',
    isquemia: 'response-ischemia', isquemia_necrosis: 'response-ischemia',
    viable: 'response-viability', cicatriz: 'response-scar'
};

function getResponse(scoreRep, scoreEst) {
    const r = classifyResponse(scoreRep, scoreEst);
    const short = { na: '—', parcial: '⚠ Sin par', normal: 'Normal', isquemia: 'Isquemia',
        isquemia_necrosis: 'Isq. s/ necrosis', viable: 'Viabilidad', cicatriz: 'Cicatriz' }[r.key];
    if (r.key === 'na') return '<span style="color:var(--color-text-secondary)">—</span>';
    return `<span class="${RESP_CLASS[r.key]}" title="${r.label}">${short}</span>`;
}

// La tabla "Ver detalle por segmentos" se retiró (04/11/2026): el bull's eye y la
// barra de grados alcanzan. buildSegmentsTable() queda como función vacía porque la
// llaman los refrescos de pantalla y los tests.
function buildSegmentsTable() {}

function setScore(segId, stateKey, score) {
    marcarMotilidadTocada();
    WM[stateKey][segId] = score;
    updateWMSI();
    // Actualizar color en SVG correspondiente
    const svgId = stateKey === 'reposo' ? 'svg-reposo' : 'svg-estres';
    const path = document.querySelector(`#${svgId} path[data-id="${segId}"]`);
    if (path) path.setAttribute('fill', SCORE_COLORS[score]);
}

// ── ESTRÉS DIASTÓLICO ─────────────────────────
function calcDiastolico() {
    // E/e' promedio si hay septal y lateral; si sólo hay uno, se usa ese.
    const eeDe = (fase) => {
        const E = num('e_onda_' + fase);
        const sep = num('e_prima_' + fase), lat = num('e_prima_lat_' + fase);
        const eprima = (sep > 0 && lat > 0) ? (sep + lat) / 2 : (sep > 0 ? sep : lat);
        if (!(E > 0) || !(eprima > 0)) return null;
        return { valor: E / eprima, promedio: sep > 0 && lat > 0, eprima };
    };
    const rep = eeDe('rep'), est = eeDe('est');

    const interp = (x) => x > 14 ? '↑ Elevado' : x > 8 ? 'Normal-alto' : '✓ Normal';
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

    document.getElementById('ee_reposo').value = rep ? nProsa(rep.valor, 1) : '';
    document.getElementById('ee_estres').value = est ? nProsa(est.valor, 1) : '';

    // E/A y LAVi: los dos derivados que pide el algoritmo ASE
    const D = datosDiastolicos();
    const setVal2 = (id, txt) => { const el = document.getElementById(id); if (el) el.value = txt; };
    setVal2('ea_reposo', D.ea !== null ? nProsa(D.ea, 2) : '');
    setVal2('lavi_reposo', D.lavi !== null ? nProsa(D.lavi, 1) + ' mL/m²' : '');
    autocompletarDiastolicaReposo();
    set('diast_rep_interp', rep ? `E/e' ${nProsa(rep.valor, 1)}${rep.promedio ? ' (promedio)' : ' (septal)'} — ${interp(rep.valor)}` : '—');
    set('diast_est_interp', est ? `E/e' ${nProsa(est.valor, 1)}${est.promedio ? ' (promedio)' : ' (septal)'} — ${interp(est.valor)}` : '—');

    // Respuesta de e' al esfuerzo: lo esperable es que suba
    if (rep && est) {
        const d = est.eprima - rep.eprima;
        set('diast_eprima_resp', `e' ${nProsa(rep.eprima, 1)} → ${nProsa(est.eprima, 1)} cm/s ` +
            (d > 0 ? `(+${nProsa(d, 1)}) — ✓ incremento presente` : `(${nProsa(d, 1)}) — ⚠ sin el incremento esperado`));
    } else set('diast_eprima_resp', '—');

    // Criterio ASE: E/e' promedio >14 con esfuerzo Y VRT >2,8 m/s
    const vrtEst = num('vrt_est');
    if (est) {
        pintarDiastolicoEsfuerzo();
    } else {
        pintarDiastolicoEsfuerzo();
    }
}

// Muestra el veredicto con sus tres criterios a la vista, y lo lleva al campo que
// va al informe. El selector manual se fue: el resultado es automático.
function pintarDiastolicoEsfuerzo() {
    const r = evaluarDiastolicoEsfuerzo();
    const box = document.getElementById('diast-criterios');
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

    if (r.clave === 'insuficiente') {
        set('diast_respuesta', 'Datos insuficientes — falta ' + listarEnProsa(r.falta));
        autocompletarDiastolico('no_evaluado');
        if (box) {
            box.style.display = 'block';
            box.innerHTML = '<div class="criterio-ase criterio-alto">▲ No se puede concluir: falta ' +
                listarEnProsa(r.falta) + '. <strong>No sale como negativo</strong>: ' +
                'afirmar que no hubo aumento de las presiones sin haberlo medido sería falso.</div>';
        }
        return;
    }

    if (r.clave === 'fa') {
        set('diast_respuesta', DIAST_ETIQUETA.fa);
        autocompletarDiastolico('no_evaluado');
        if (box) {
            box.style.display = 'block';
            box.innerHTML = '<div class="criterio-ase criterio-normal">En fibrilación auricular el algoritmo ' +
                'diastólico estándar no se aplica: el test no se interpreta.</div>';
        }
        return;
    }
    const icono = { positivo: '⚠ ', negativo: '✓ ', indeterminado: '' }[r.clave] || '';
    set('diast_respuesta', icono + DIAST_ETIQUETA[r.clave]);
    // Indeterminado es un resultado, no "no evaluado": se evaluó y no alcanzó para
    // afirmar ni descartar.
    autocompletarDiastolico(r.clave);

    if (box) {
        box.style.display = 'block';
        box.innerHTML = r.detalle.map(d =>
            `<div class="criterio-ase ${d.ok ? 'criterio-alto' : 'criterio-normal'}">` +
            `${d.ok ? '▲' : '✓'} ${d.txt}</div>`).join('') +
            '<div class="criterio-ase criterio-corte">Criterio de <strong>ASE 2016</strong>: ' +
            'las tres condiciones para positivo. Sin VRT medible se concluye con los criterios ' +
            'disponibles (E/e\' y e\'): <strong>criterio propio</strong>. ' +
            '<strong>Pendiente de actualizar a ASE 2025.</strong></div>';
    }
}

// ── RESULTADO BANNER ──────────────────────────
function updateResultBanner() {
    const val = document.getElementById('resultado_estudio').value;
    const banner = document.getElementById('resultado-banner');
    if (!val) { banner.style.display = 'none'; return; }
    banner.style.display = 'block';
    banner.className = 'resultado-banner';
    const map = {
        'negativo':            { cls: 'resultado-negativo',      txt: '✓ NEGATIVO PARA ISQUEMIA INDUCIBLE' },
        'positivo':            { cls: 'resultado-positivo',      txt: '⚠ POSITIVO PARA ISQUEMIA INDUCIBLE' },
        'no_concluyente':      { cls: 'resultado-no-concluyente', txt: '— ESTUDIO NO CONCLUYENTE —' },
        'hta_respuesta':       { cls: 'resultado-no-concluyente', txt: 'RESPUESTA HIPERTENSIVA — Sin isquemia evidente' },
        'viabilidad_positiva': { cls: 'resultado-viabilidad',    txt: '✓ VIABILIDAD MIOCÁRDICA POSITIVA' },
        'viabilidad_negativa': { cls: 'resultado-no-concluyente', txt: 'VIABILIDAD NEGATIVA — Cicatriz transmural' },
        'diastolico_positivo': { cls: 'resultado-positivo',      txt: '⚠ DISFUNCIÓN DIASTÓLICA INDUCIBLE' }
    };
    const item = map[val] || { cls: '', txt: val };
    banner.classList.add(item.cls);
    banner.textContent = item.txt;
}

// ── MÓDULOS ESPECIALES ────────────────────────
function setSpecialTab(tab) {
    currentSpecialTab = tab;
    document.querySelectorAll('.special-tab').forEach(btn => {
        btn.classList.toggle('active', btn.onclick.toString().includes(`'${tab}'`));
    });
    document.querySelectorAll('.special-panel').forEach(p => p.style.display = 'none');
    document.getElementById('panel-' + tab).style.display = 'block';
}

// CFR
function calcCFR() {
    const vBas = parseFloat(document.getElementById('cfr_vel_basal').value);
    const vEst = parseFloat(document.getElementById('cfr_vel_estres').value);
    if (vBas > 0 && vEst > 0) {
        const cfr = (vEst / vBas).toFixed(2);
        document.getElementById('cfr_resultado').value = cfr;
        let interp;
        if (parseFloat(cfr) >= 2.0) interp = '✓ Normal (≥2.0)';
        else if (parseFloat(cfr) >= 1.5) interp = '⚠ Limítrofe (1.5–1.99)';
        else interp = '✗ Reducida (<1.5) — Isquemia / Disfunción microvascular';
        document.getElementById('cfr_interp').value = interp;
    } else {
        document.getElementById('cfr_resultado').value = '';
        document.getElementById('cfr_interp').value = '';
    }
}

// Strain
function calcStrain() {
    const glsRep = parseFloat(document.getElementById('strain_gls_rep').value);
    const glsEst = parseFloat(document.getElementById('strain_gls_est').value);
    if (!isNaN(glsRep) && !isNaN(glsEst)) {
        const delta = Math.abs(glsEst) - Math.abs(glsRep);
        document.getElementById('strain_reserva').value = (delta >= 0 ? '+' : '') + delta.toFixed(1) + '%';
        let interp;
        if (delta >= 2) interp = '✓ Reserva contráctil normal (ΔGLS ≥2%)';
        else if (delta >= 0) interp = '⚠ Reserva contráctil reducida (ΔGLS <2%)';
        else interp = '✗ Deterioro GLS con estrés (isquemia / disfunción subclínica)';
        document.getElementById('strain_interp').value = interp;
    }
}

// EAo
// ══════════════════════════════════════════════
//  EAo SEVERA ASINTOMÁTICA — EVALUACIÓN CON EJERCICIO
//  Otra indicación que la de bajo flujo/bajo gradiente: el paciente YA tiene EAo
//  severa y lo que se pone a prueba es si de verdad está asintomático. Si aparecen
//  síntomas o la respuesta tensional es anormal, deja de serlo — y eso cambia la
//  indicación quirúrgica, así que tiene que llegar al informe y no quedarse acá.
//
//  En cicloergómetro reclinable el gradiente y la PSAP se miden post-esfuerzo
//  inmediato, no en el pico: caen rápido, y por eso se registra a los cuántos
//  segundos se tomaron. Un ΔGradiente sin ese dato no se puede releer después.
// ══════════════════════════════════════════════
const EAOEJ_SINTOMAS = [
    { id: 'eaoej_sint_angina',     txt: 'angina' },
    { id: 'eaoej_sint_disnea',     txt: 'disnea desproporcionada' },
    { id: 'eaoej_sint_mareo',      txt: 'mareo' },
    { id: 'eaoej_sint_presincope', txt: 'presíncope' }
];

// La respuesta tensional en EAo severa tiene su propio corte: no alcanza con que no
// caiga, tiene que SUBIR al menos 20 mmHg. Un ascenso plano ya es criterio.
function respuestaTensionalEAo() {
    const basal = num('esf_basal_tas'), pico = num('esf_max_tas');
    if (!(basal > 0 && pico > 0)) return null;
    const d = pico - basal;
    // Las tres empiezan con verbo: se insertan detrás de "La respuesta tensional".
    // `corto` va en la conclusión, donde el texto ya está dentro de un paréntesis.
    // `fuerte` = criterio de intolerancia hemodinámica, el que saca al paciente de
    // la condición de asintomático: caída de TAS mayor a 20 mmHg. Un ascenso plano
    // es una respuesta ANORMAL y merece atención, pero no demuestra síntomas: antes
    // un 120 → 130 concluía que el paciente "deja de considerarse asintomático" y
    // que eso modificaba la indicación quirúrgica.
    if (d <= -20) return { d, anormal: true, fuerte: true,
        txt: `cayó ${nProsa(-d, 0)} mmHg por debajo del basal (${basal} → ${pico} mmHg)`,
        corto: `caída de ${nProsa(-d, 0)} mmHg respecto del basal` };
    if (d < 0) return { d, anormal: true, fuerte: false,
        txt: `cayó ${nProsa(-d, 0)} mmHg por debajo del basal (${basal} → ${pico} mmHg)`,
        corto: `caída de ${nProsa(-d, 0)} mmHg respecto del basal` };
    if (d < 20) return { d, anormal: true, fuerte: false,
        txt: `ascendió sólo ${nProsa(d, 0)} mmHg (${basal} → ${pico} mmHg), sin alcanzar los 20 mmHg esperados`,
        corto: `ascenso de sólo ${nProsa(d, 0)} mmHg` };
    return { d, anormal: false, fuerte: false,
        txt: `ascendió ${nProsa(d, 0)} mmHg (${basal} → ${pico} mmHg), dentro de lo esperado`,
        corto: `ascenso de ${nProsa(d, 0)} mmHg` };
}

function psapPostEsfuerzo() {
    const vrt = parseFloat(String(v('vrt_est') || '').replace(',', '.'));
    if (!Number.isFinite(vrt) || vrt <= 0) return null;
    return Math.round(4 * vrt * vrt + PAD_ASUMIDA);
}

function datosEAoEjercicio() {
    const sintomas = EAOEJ_SINTOMAS.filter(x => {
        const el = document.getElementById(x.id);
        return el && el.checked;
    });
    const gradRep = num('eaoej_grad_reposo'), gradPost = num('eaoej_grad_post');
    return {
        ava: num('eaoej_ava') || null,
        gradRep: gradRep || null,
        gradPost: gradPost || null,
        deltaGrad: (gradRep > 0 && gradPost > 0) ? gradPost - gradRep : null,
        segDoppler: num('eaoej_seg_doppler') || null,
        psapReposo: num('pp_reposo') || null,
        psapPost: psapPostEsfuerzo(),
        sintomas,
        momento: v('eaoej_sint_momento'),
        ta: respuestaTensionalEAo(),
        mets: num('ej_mets') || null,
        // Datos del control de EAo moderada y del seguimiento valvular.
        vmaxRep: num('eaoej_vmax_reposo') || null,
        vmaxPost: num('eaoej_vmax_post') || null,
        deltaVmax: (num('eaoej_vmax_reposo') > 0 && num('eaoej_vmax_post') > 0)
            ? num('eaoej_vmax_post') - num('eaoej_vmax_reposo') : null,
        ia: v('eaoej_ia'),
        iaTxt: v('eaoej_ia') ? textoSelect('eaoej_ia').toLowerCase() : '',
        aorta: num('eaoej_aorta') || null,
        vsi: num('eaoej_vsi') || null,
        primero: v('eaoej_primero'),
        // Etiqueta corta para la prosa: el texto del selector trae el paréntesis
        // explicativo y salía "primero doppler (gradiente y vrt)".
        primeroTxt: { doppler: 'el Doppler', motilidad: 'la motilidad' }[v('eaoej_primero')] || '',
        segMotilidad: num('eaoej_seg_motilidad') || null
    };
}

// ══════════════════════════════════════════════
//  VIABILIDAD MIOCÁRDICA — DOBUTAMINA BAJA DOSIS
//  El tipo de respuesta se deduce: el módulo ya registra cuántos segmentos mejoran a
//  baja dosis, y el bull's eye dice qué pasa en el pico. Mejora a baja dosis que se
//  deteriora en el pico es la respuesta bifásica; mejora que se sostiene es
//  hibernación; sin mejora es cicatriz.
//
//  El grosor dejó de ser un select de dos opciones y es una medida en milímetros: el
//  corte de 6 mm lo aplica la app. Antes había que hacer esa cuenta afuera, que es
//  justo lo que esta app existe para evitar.
// ══════════════════════════════════════════════
const GROSOR_VIABLE_MM = 6;

function moduloViabilidadEnUso() {
    return document.getElementById('indicacion').value === 'viabilidad' ||
           num('viab_seg_disfunc') > 0 || num('viab_seg_mejora') > 0 || num('viab_grosor_mm') > 0 ||
           fueCorregido('viab_respuesta');
}

function calcViabilidad() {
    const box = document.getElementById('viab_criterios');
    if (!moduloViabilidadEnUso()) {
        const sel = document.getElementById('viab_respuesta');
        if (sel && !fueCorregido('viab_respuesta')) sel.value = '';
        if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        notaOrigen('viab_respuesta', ''); notaOrigen('viab_grosor_mm', '');
        return;
    }

    // Grosor: dato crudo, corte aplicado por la app
    const grosor = num('viab_grosor_mm');
    notaOrigen('viab_grosor_mm', grosor > 0
        ? (grosor >= GROSOR_VIABLE_MM
            ? `${nProsa(grosor)} mm: grosor preservado (≥${GROSOR_VIABLE_MM} mm), compatible con miocardio viable.`
            : `${nProsa(grosor)} mm: adelgazamiento (<${GROSOR_VIABLE_MM} mm), sugiere cicatriz transmural.`)
        : '');

    const disfunc = num('viab_seg_disfunc');
    const mejora  = num('viab_seg_mejora');
    const cnt = contarMotilidad();
    const criterios = [];

    if (disfunc > 0) criterios.push({ alto: true,
        txt: `${disfunc} ${disfunc === 1 ? 'segmento' : 'segmentos'} con disfunción en reposo` });
    if (mejora > 0) criterios.push({ alto: false,
        txt: `${mejora} ${mejora === 1 ? 'segmento mejora' : 'segmentos mejoran'} a baja dosis (reserva contráctil)` });
    else if (disfunc > 0) criterios.push({ alto: true, txt: 'Ningún segmento mejora a baja dosis' });
    if (cnt.isquemicos > 0) criterios.push({ alto: true,
        txt: `${cnt.isquemicos} ${cnt.isquemicos === 1 ? 'segmento se deteriora' : 'segmentos se deterioran'} en el pico` });
    if (grosor > 0) criterios.push({ alto: grosor < GROSOR_VIABLE_MM,
        txt: `Grosor parietal ${nProsa(grosor)} mm (corte ${GROSOR_VIABLE_MM} mm)` });

    let respuesta = null, nota = '';
    if (!(disfunc > 0)) {
        nota = 'Cargá los segmentos con disfunción en reposo para clasificar la respuesta.';
    } else if (mejora > 0 && cnt.isquemicos > 0) {
        respuesta = 'bifasica';
        nota = `Bifásica: ${mejora} mejoran a baja dosis y ${cnt.isquemicos} se deterioran en el pico. Podés corregirlo.`;
    } else if (mejora > 0) {
        respuesta = 'sostenida';
        nota = `Mejora sostenida: ${mejora} mejoran a baja dosis y ninguno se deteriora en el pico. Podés corregirlo.`;
    } else {
        respuesta = 'sin_cambio';
        nota = 'Sin mejora a baja dosis: patrón de cicatriz. Podés corregirlo.';
    }
    sugerir('viab_respuesta', respuesta === null ? undefined : respuesta, nota);

    if (box) {
        if (!criterios.length) { box.style.display = 'none'; box.innerHTML = ''; }
        else {
            box.style.display = 'block';
            box.innerHTML = criterios.map(c =>
                `<div class="criterio-ase ${c.alto ? 'criterio-alto' : 'criterio-normal'}">` +
                `${c.alto ? '▲' : '✓'} ${c.txt}</div>`).join('');
        }
    }
}

// Cada uno trae su artículo: "fue una ausencia de reserva contráctil" no se dice.
const VIAB_PROSA = {
    bifasica:   'una respuesta bifásica, con mejoría de la contractilidad a baja dosis y deterioro en el pico',
    sostenida:  'una mejoría sostenida de la contractilidad, sin deterioro en el pico',
    sin_cambio: 'ausencia de reserva contráctil, sin mejoría a baja dosis'
};

// El módulo está en uso si hay evidencia REAL: la indicación, un dato valvular
// cargado, un síntoma tildado, o un veredicto puesto a mano. NO alcanza con que el
// campo de veredicto tenga valor, porque lo rellena la propia app apenas hay TA basal
// y pico — o sea, en todos los estudios. Leerlo como evidencia era circular, y por eso
// la conclusión de EAo se coló en informes sin un solo dato valvular.
// ══════════════════════════════════════════════
//  INDICACIONES PROPIAS
//  La lista cubre lo habitual, pero nadie tiene la lista completa de antemano. Las
//  que se agregan quedan guardadas en esta computadora y aparecen la próxima vez.
// ══════════════════════════════════════════════
const INDICACIONES_KEY = 'ecoestres_indicaciones';

function leerIndicacionesPropias() {
    try { return JSON.parse(localStorage.getItem(INDICACIONES_KEY)) || []; }
    catch (e) { return []; }
}

function pintarIndicacionesPropias() {
    const sel = document.getElementById('indicacion');
    if (!sel) return;
    leerIndicacionesPropias().forEach(ind => {
        if (sel.querySelector(`option[value="${ind.id}"]`)) return;
        const op = document.createElement('option');
        op.value = ind.id; op.textContent = ind.txt;
        sel.appendChild(op);
    });
}

function agregarIndicacion() {
    const txt = (prompt('Indicación nueva (queda guardada para la próxima):') || '').trim();
    if (!txt) return;
    const lista = leerIndicacionesPropias();
    const id = 'propia_' + txt.toLowerCase().replace(/[^a-z0-9]+/gi, '_').slice(0, 40);
    if (!lista.some(x => x.id === id)) {
        lista.push({ id, txt });
        try { localStorage.setItem(INDICACIONES_KEY, JSON.stringify(lista)); }
        catch (e) { showNotice('No se pudo guardar la indicación nueva.', 'warn'); }
    }
    pintarIndicacionesPropias();
    const sel = document.getElementById('indicacion');
    if (sel) { sel.value = id; sel.dispatchEvent(new Event('change', { bubbles: true })); }
}

// Las casillas de BCRI y marcapasos y el selector del bloque de ECG describen lo
// mismo: se mantienen alineados para que no digan cosas distintas.
function sincronizarConduccion() {
    const sel = document.getElementById('ecg_conduccion');
    if (!sel) return;
    const bcri = (document.getElementById('ant_bcri') || {}).checked;
    const mcp  = (document.getElementById('ant_marcapasos') || {}).checked;
    const wpw  = (document.getElementById('ant_preexcitacion') || {}).checked;
    if (bcri) sel.value = 'bcri';
    else if (mcp) sel.value = 'marcapasos';
    else if (wpw) sel.value = 'preexcitacion';
    else if (['bcri', 'marcapasos', 'preexcitacion'].includes(sel.value)) sel.value = 'ninguno';
    // La casilla de marcapasos también mueve el ritmo de base (auditoría 26/12/2026):
    // el selector se cambiaba sin evento y el ECG seguía diciendo "Ritmo sinusal, sin
    // trastornos de la conducción ni alteraciones del ST-T".
    const ritmo = document.getElementById('ecg_ritmo');
    if (ritmo) {
        if (mcp) ritmo.value = 'marcapasos';
        else if (ritmo.value === 'marcapasos') ritmo.value = 'sinusal';
    }
    refrescarDeducidos();
}

// Y al revés: si se elige en el selector, la casilla lo refleja.
function sincronizarCasillasConduccion() {
    const sel = document.getElementById('ecg_conduccion');
    if (!sel) return;
    const bcri = document.getElementById('ant_bcri');
    const mcp = document.getElementById('ant_marcapasos');
    if (bcri) bcri.checked = sel.value === 'bcri';
    if (mcp) mcp.checked = sel.value === 'marcapasos';
    const faR = document.getElementById('ant_fa_ritmo'), ritmoSel = document.getElementById('ecg_ritmo');
    if (faR && ritmoSel) faR.checked = ritmoSel.value === 'fa';
    const wpw = document.getElementById('ant_preexcitacion');
    if (wpw) wpw.checked = sel.value === 'preexcitacion';
}

// Fibrilación auricular: la casilla y el ritmo de base del ECG dicen lo mismo.
function sincronizarRitmoFA() {
    const fa = (document.getElementById('ant_fa_ritmo') || {}).checked;
    const ritmo = document.getElementById('ecg_ritmo');
    if (ritmo) {
        if (fa) ritmo.value = 'fa';
        else if (ritmo.value === 'fa') ritmo.value = 'sinusal';
    }
    calcDiastolico();
    refrescarDeducidos();
}

// ¿El estudio está en FA? Vale la casilla o el ritmo de base del ECG.
function enFibrilacionAuricular() {
    // FA en el momento del estudio. `ant_fa` (oculta) era el antecedente de FA previa
    // y no dice en qué ritmo estaba el paciente: no se usa para esto.
    const fa = (document.getElementById('ant_fa_ritmo') || {}).checked;
    const ritmo = (document.getElementById('ecg_ritmo') || {}).value;
    return !!fa || ritmo === 'fa';
}

// Estenosis aórtica / bicúspide: recién ahí se ven valvulopatía y estudio previo.
// Si el estudio ya trae esos datos, el bloque se muestra igual: no se esconde nada
// que esté alimentando el informe.
function toggleValvulopatia(origen) {
    const eao = document.getElementById('ant_eao');
    const tipo = document.getElementById('valv_tipo');
    if (eao && tipo && origen === eao) {
        if (eao.checked && !tipo.value) tipo.value = 'eao';
        if (!eao.checked && tipo.value === 'eao') tipo.value = '';
    }
    pintarBloqueValvulopatia();
    if (typeof abrirModuloValvular === 'function') abrirModuloValvular();
    refrescarDeducidos();
}
function pintarBloqueValvulopatia() {
    const bloque = document.getElementById('bloque-valvulopatia');
    if (!bloque) return;
    const tipo = (document.getElementById('valv_tipo') || {}).value;
    const eao = document.getElementById('ant_eao');
    if (eao) eao.checked = tipo === 'eao';
    const bic = (document.getElementById('ant_bicuspide') || {}).checked;
    const hayPrevio = ['prev_fecha', 'prev_vmax', 'prev_grad', 'prev_ava', 'prev_aorta']
        .some(id => (document.getElementById(id) || {}).value);
    const sev = (document.getElementById('valv_severidad') || {}).value;
    bloque.hidden = !(tipo || bic || hayPrevio || sev);
}

// ══════════════════════════════════════════════
//  DATOS DE ESTUDIOS ANTERIORES AL REDISEÑO
//  Los campos que salieron de la pantalla siguen existiendo ocultos: un estudio
//  guardado con ellos tiene que abrir completo y salir igual en su informe. Acá se
//  muestran de sólo lectura, para que no se pierdan de vista.
// ══════════════════════════════════════════════
const CAMPOS_HEREDADOS = [
    { id: 'resumen_hc',      txt: 'Resumen de historia clínica' },
    { id: 'indicacion_libre',txt: 'Motivo / detalle clínico' },
    { id: 'atc_anio',        txt: 'Año de la angioplastia' },
    { id: 'crm_anio',        txt: 'Año de la cirugía' },
];
const CASILLAS_HEREDADAS = [
    { id: 'atc_da',  txt: 'Angioplastia a la DA' },
    { id: 'atc_cd',  txt: 'Angioplastia a la CD' },
    { id: 'atc_cx',  txt: 'Angioplastia a la Cx' },
    // Factores de riesgo: salieron de la pantalla porque sólo se listaban. Un estudio
    // que los trae los sigue mostrando acá y los sigue sacando en su informe.
    { id: 'ant_dm',         txt: 'Diabetes' },
    { id: 'ant_tabaquismo', txt: 'Tabaquismo' },
    { id: 'ant_dislipemia', txt: 'Dislipemia' },
    { id: 'ant_isquemia',   txt: 'Cardiopatía isquémica' },
    { id: 'ant_fa',         txt: 'Fibrilación auricular' },
    { id: 'ant_epoc',       txt: 'EPOC o asma' },
    { id: 'ant_mcd',        txt: 'Miocardiopatía dilatada' },
    { id: 'ant_valv',       txt: 'Valvulopatía conocida' },
];

function renderAntecedentesHeredados() {
    const box = document.getElementById('antecedentes-heredados');
    if (!box) return;
    const items = [];
    CAMPOS_HEREDADOS.forEach(c => {
        const el = document.getElementById(c.id);
        const val = el && (el.value || '').trim();
        if (val) items.push(`<li><strong>${c.txt}:</strong> ${val}</li>`);
    });
    CASILLAS_HEREDADAS.forEach(c => {
        const el = document.getElementById(c.id);
        if (el && el.checked) items.push(`<li>${c.txt}</li>`);
    });
    // "Otros antecedentes" ya no se carga pero sigue saliendo en el informe.
    const otros = (document.getElementById('ant_otros') || {}).value;
    if (otros && otros.trim()) items.push(`<li><strong>Otros antecedentes:</strong> ${otros.trim()}</li>`);
    const notas = (document.getElementById('notas_privadas') || {}).value;
    if (notas && notas.trim()) items.push(`<li><strong>Notas privadas</strong> (no salen del navegador): ${notas.trim()}</li>`);

    if (!items.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = '<strong>Datos de este estudio cargados antes del rediseño.</strong> ' +
        'Ya no se cargan desde la pantalla, pero siguen guardados y siguen saliendo en el ' +
        'informe de este estudio.<ul class="cat-motivos">' + items.join('') + '</ul>';
}

// ══════════════════════════════════════════════
//  MIGRACIÓN DEL "RESUMEN DE HISTORIA CLÍNICA"
//  Era un campo que se cargaba con esfuerzo y no salía en ninguna parte: ni en el
//  informe ni en la planilla. Su contenido pasa a "Otros antecedentes relevantes",
//  que sí sale. Lo guardado antes se mueve una sola vez, sin pisar lo que ya haya.
// ══════════════════════════════════════════════
function migrarResumenHC() {
    const viejo = document.getElementById('resumen_hc');
    const nuevo = document.getElementById('ant_otros');
    if (!viejo || !nuevo) return;
    const txt = (viejo.value || '').trim();
    if (!txt) return;
    const actual = (nuevo.value || '').trim();
    nuevo.value = actual ? actual + '\n' + txt : txt;
    viejo.value = '';
    showNotice('El "Resumen de historia clínica" de este estudio pasó a "Otros antecedentes ' +
               'relevantes": ahora sale en el informe. Revisalo antes de firmar.', 'warn');
}

// ══════════════════════════════════════════════
//  PROGRESIÓN RESPECTO DEL ESTUDIO PREVIO
//  Con los datos del previo en texto libre ("gradiente previo 28") el número no
//  sirve para calcular. Cargados aparte, la progresión sale sola.
// ══════════════════════════════════════════════

// Criterios de progresión rápida. PROPIOS de la app en su umbral exacto: el de la
// Vmax es el más citado en EAo, el de la aorta se usa como señal de alarma.
const VMAX_PROGRESION_RAPIDA = 0.3;   // m/s por año
const AORTA_CRECIMIENTO_RAPIDO = 3;   // mm por año

function datosProgresion() {
    const fecha = v('prev_fecha');
    if (!fecha) return null;
    const fEst = v('fecha_estudio');
    const d0 = new Date(fecha + 'T12:00:00');
    const d1 = fEst ? new Date(fEst + 'T12:00:00') : new Date();
    const anios = (d1 - d0) / (365.25 * 24 * 3600 * 1000);
    // Menos de tres meses no permite anualizar nada sin inventar una pendiente.
    if (!(anios > 0.25)) return { anios, muyCorto: true };

    const porAnio = (ahora, antes) =>
        (ahora > 0 && antes > 0) ? (ahora - antes) / anios : null;

    const vmaxAhora = num('eaoej_vmax_reposo');
    const gradAhora = num('eaoej_grad_reposo');
    const avaAhora  = num('eaoej_ava');
    const aortaAhora = num('eaoej_aorta');

    const r = {
        anios,
        vmax:  porAnio(vmaxAhora, num('prev_vmax')),
        grad:  porAnio(gradAhora, num('prev_grad')),
        ava:   porAnio(avaAhora, num('prev_ava')),
        aorta: porAnio(aortaAhora, num('prev_aorta')),
    };
    r.vmaxRapida = r.vmax !== null && r.vmax >= VMAX_PROGRESION_RAPIDA;
    r.aortaCrece = r.aorta !== null && r.aorta >= AORTA_CRECIMIENTO_RAPIDO;
    r.hayAlgo = ['vmax', 'grad', 'ava', 'aorta'].some(k => r[k] !== null);
    return r;
}

function calcProgresion() {
    const box = document.getElementById('progresion-resultado');
    if (!box) return;
    const r = datosProgresion();
    if (!r) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    if (r.muyCorto) {
        box.innerHTML = '<strong>Intervalo demasiado corto</strong>' +
            '<div class="cat-motivos">Menos de tres meses entre los dos estudios: anualizar ' +
            'la diferencia daría una pendiente que los datos no sostienen.</div>';
        return;
    }
    if (!r.hayAlgo) {
        box.innerHTML = '<strong>Faltan los valores actuales</strong>' +
            '<div class="cat-motivos">Cargá en el módulo de EAo la Vmax, el gradiente, el área ' +
            'o la aorta de hoy para comparar con el estudio previo.</div>';
        return;
    }
    const linea = [];
    const porAnio = (txt, val, dec, uni) => { if (val !== null)
        linea.push(`${txt} ${val >= 0 ? '+' : ''}${nProsa(val, dec)} ${uni}/año`); };
    porAnio('Vmax', r.vmax, 2, 'm/s');
    porAnio('gradiente medio', r.grad, 1, 'mmHg');
    porAnio('área', r.ava, 2, 'cm²');
    porAnio('aorta', r.aorta, 1, 'mm');
    const alarmas = [];
    if (r.vmaxRapida) alarmas.push(`Progresión rápida de la Vmax (≥ ${nProsa(VMAX_PROGRESION_RAPIDA, 1)} m/s por año).`);
    if (r.aortaCrece) alarmas.push(`La aorta ascendente crece ${nProsa(r.aorta, 1)} mm por año.`);
    box.className = 'hint-sugerida cat-panel' + (alarmas.length ? ' hint-alto' : '');
    box.innerHTML = `<strong>En ${nProsa(r.anios, 1)} años:</strong>` +
        `<div class="cat-motivos">${linea.join(' · ')}</div>` +
        (alarmas.length ? `<div class="cat-motivos"><strong>${alarmas.join(' ')}</strong></div>` : '');
}

function moduloEAoEnUso() {
    const ind = document.getElementById('indicacion').value;
    if (ind === 'eao_asintomatica' || ind === 'eao_moderada') return true;
    if (num('eaoej_vmax_reposo') > 0 || num('eaoej_vmax_post') > 0) return true;
    if (num('eaoej_ava') > 0 || num('eaoej_grad_reposo') > 0 || num('eaoej_grad_post') > 0) return true;
    if (EAOEJ_SINTOMAS.some(x => { const el = document.getElementById(x.id); return el && el.checked; })) return true;
    return fueCorregido('eaoej_veredicto');
}

function calcEAoEjercicio() {
    const box0 = document.getElementById('eaoej_criterios');
    if (!moduloEAoEnUso()) {
        // Sin el módulo en uso el campo se limpia: si queda un veredicto viejo, vuelve
        // a hacer verdadero el "en uso" y el bloque se cuela de nuevo.
        const sel = document.getElementById('eaoej_veredicto');
        if (sel && !fueCorregido('eaoej_veredicto')) sel.value = '';
        if (box0) { box0.style.display = 'none'; box0.innerHTML = ''; }
        notaOrigen('eaoej_veredicto', '');
        return;
    }
    const E = datosEAoEjercicio();
    const setVal2 = (id, txt) => { const el = document.getElementById(id); if (el) el.value = txt; };
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

    setVal2('eaoej_delta_grad', E.deltaGrad === null ? ''
        : (E.deltaGrad >= 0 ? '+' : '') + nProsa(E.deltaGrad, 0) + ' mmHg');
    setVal2('eaoej_psap_post', E.psapPost === null ? '' : E.psapPost + ' mmHg');
    set('eaoej_ta', E.ta ? E.ta.txt : '—');
    set('eaoej_cf', E.mets ? `${nProsa(E.mets)} METs — ${categoriaMETs(E.mets)}` : '—');

    // ── Veredicto
    const criterios = [];
    if (E.sintomas.length) criterios.push({ cumple: true,
        txt: `Síntomas con el esfuerzo: ${listarEnProsa(E.sintomas.map(x => x.txt))}${E.momento ? ' (' + E.momento + ')' : ''}` });
    // Sólo la caída >20 mmHg cuenta como criterio para dejar de ser asintomático.
    // El ascenso plano se muestra como hallazgo, sin cumplir criterio.
    if (E.ta) criterios.push({ cumple: !!E.ta.fuerte, anormal: E.ta.anormal,
        txt: `Respuesta tensional: ${E.ta.txt}` });

    const box = document.getElementById('eaoej_criterios');
    if (!criterios.length) {
        if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        sugerir('eaoej_veredicto', undefined,
            'Cargá los síntomas y la TA basal y de esfuerzo para que la app proponga el veredicto.');
        return;
    }
    const hayCriterio = criterios.some(c => c.cumple);
    const soloTensional = !hayCriterio && criterios.some(c => c.anormal);
    sugerir('eaoej_veredicto', hayCriterio ? 'no_asintomatico' : 'asintomatico',
        hayCriterio
            ? 'Cumple criterio para dejar de considerarse asintomático. Podés corregirlo.'
            : soloTensional
                ? 'Respuesta tensional anormal, pero SIN síntomas y sin caída mayor a 20 mmHg: ' +
                  'no alcanza para dejar de considerarse asintomático. Podés corregirlo.'
                : 'Sin criterios positivos: se mantiene asintomático. Podés corregirlo.');

    if (box) {
        box.style.display = 'block';
        box.innerHTML = criterios.map(c =>
            `<div class="criterio-ase ${c.cumple ? 'criterio-alto' : 'criterio-normal'}">` +
            `${c.cumple ? '▲' : '✓'} ${c.txt}</div>`).join('') +
            (E.mets && E.mets < 5
                ? `<div class="criterio-ase criterio-alto">▲ Capacidad funcional ${nProsa(E.mets)} METs: hallazgo de apoyo, no criterio por sí solo</div>`
                : '');
    }
}

function calcEAo() {
    const gradRep = num('eao_grad_reposo'), avaRep = num('eao_ava_reposo');
    const gradDob = num('eao_grad_dob'), avaDob = num('eao_ava_dob');
    const reserva = document.getElementById('eao_reserva_flujo').value;
    const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

    // El ΔGradiente ya no depende de tener el AVA cargada: antes toda la
    // interpretación vivía dentro del if del AVA y con sólo gradientes no decía nada.
    set('eao_delta_grad', (gradRep > 0 && gradDob > 0)
        ? (gradDob - gradRep >= 0 ? '+' : '') + nProsa(gradDob - gradRep, 0) + ' mmHg' : '—');
    const dAva = (avaRep > 0 && avaDob > 0) ? avaDob - avaRep : null;
    set('eao_delta_ava', dAva === null ? '—'
        : (dAva >= 0 ? '+' : '') + nProsa(dAva, 2) + ' cm²');

    // La reserva de flujo es un dato del operador (incremento del VTI ≥20 %), no algo
    // que se pueda inferir del gradiente y el AVA. Antes el campo no se leía nunca y
    // la app dictaminaba "sin reserva de flujo" por su cuenta, pudiendo contradecir
    // lo que el propio operador había cargado dos casillas más arriba.
    if (!reserva) {
        set('eao_interp', 'Falta la reserva de flujo: sin ese dato la comparación reposo/dobutamina no es interpretable.');
        return;
    }
    if (reserva === 'ausente') {
        set('eao_interp', 'Sin reserva de flujo (VTI ↑ <20 %): la dobutamina no distingue EAo verdadera de ' +
            'pseudoestenosis. Su ausencia tiene además peso pronóstico propio.');
        return;
    }
    // Con reserva de flujo presente, la comparación sí discrimina
    if (!(gradDob > 0) || dAva === null) {
        set('eao_interp', 'Cargá gradiente medio y AVA en reposo y con dobutamina para interpretar.');
        return;
    }
    if (gradDob >= 40 && dAva < 0.3)      set('eao_interp', 'EAo VERDADERA severa (↑ gradiente, AVA sin cambio)');
    else if (gradDob < 40 && dAva >= 0.3) set('eao_interp', 'PSEUDOESTENOSIS (↑ AVA, gradiente no alcanza 40 mmHg)');
    else if (gradDob >= 40 && dAva >= 0.3) set('eao_interp', 'Indeterminado: aumentan los dos');
    else set('eao_interp', 'Indeterminado: ni el gradiente alcanza 40 mmHg ni el AVA aumenta 0,3 cm²');
}

// MCH
function calcMCH() {
    const gradRep = parseFloat(document.getElementById('mch_grad_reposo').value) || 0;
    const gradEst = parseFloat(document.getElementById('mch_grad_estres').value) || 0;
    if (gradRep > 0 && gradEst > 0) {
        const delta = gradEst - gradRep;
        document.getElementById('mch_delta_grad').value = (delta >= 0 ? '+' : '') + delta.toFixed(0) + ' mmHg';
        document.getElementById('mch_obs_latente').value =
            gradEst > 30 && gradRep <= 30 ? '✓ Obstrucción latente inducible' :
            gradEst > 30 && gradRep > 30 ? 'Obstrucción en reposo y estrés' :
            '— Sin obstrucción significativa';
    }
}

// ── CARGA RÁPIDA POR TERRITORIO ───────────────
// ══════════════════════════════════════════════
//  BARRA DE CARGA DE MOTILIDAD
//  Portada de la app de eco Doppler: un pincel de grado y botones que marcan
//  una pared, un nivel o un territorio de una sola vez. Antes había que tocar
//  segmento por segmento, en dos bull's eye.
//  Lo propio de acá: el selector de fase (reposo / estrés / ambas), que Doppler
//  no necesita, y los cinco grados (Doppler no distingue hipoquinesia leve de
//  moderada).
// ══════════════════════════════════════════════

// Grado que se aplica al tocar. null = ciclado clásico 0→1→…→5→0.
let GRADO_PINCEL = null;
// A qué bull's eye escriben los botones de grupo. El clic directo no lo mira.
let FASE_CARGA = 'reposo';
// Vista apical resaltada. Es un FILTRO visual, no un pincel: atenúa lo que no se
// ve en esa vista para puntuar sólo lo que hay en pantalla en la máquina.
let VISTA_ACTIVA = null;

const GRADO_SIN_PINCEL = 2;   // hipoquinesia leve: el grado del que se sube o se baja

function fasesDeCarga() {
    return FASE_CARGA === 'ambas' ? ['reposo', 'estres'] : [FASE_CARGA];
}

function setFaseCarga(fase) {
    FASE_CARGA = fase;
    sincronizarBarraMotilidad();
}

function setGradoPincel(grado) {
    const g = parseInt(grado);
    GRADO_PINCEL = (GRADO_PINCEL === g || !(g >= 0 && g <= 5)) ? null : g;
    sincronizarBarraMotilidad();
}

/**
 * Marca un grupo anatómico completo en la fase elegida.
 *
 * Se SUMA a lo que ya está marcado en vez de reemplazarlo, así se combinan varios
 * grupos: "anterior" y después "apicales" deja la pared anterior más el anillo
 * apical. Si el grupo entero ya tiene el grado que se iba a aplicar, el toque lo
 * apaga: el mismo botón sirve para poner y para sacar.
 */
function aplicarGrupoMotilidad(clave) {
    aplicarSegmentosMotilidad(segmentosDeGrupo(clave));
}

function aplicarSegmentosMotilidad(ids) {
    if (!ids || !ids.length) return;
    marcarMotilidadTocada();
    const grado = GRADO_PINCEL === null ? GRADO_SIN_PINCEL : GRADO_PINCEL;

    fasesDeCarga().forEach(fase => {
        const yaEsta = ids.every(id => WM[fase][id] === grado);
        const destino = yaEsta ? 1 : grado;
        ids.forEach(id => { WM[fase][id] = destino; });
        renderBullsEye('svg-' + fase, fase);
    });
    buildSegmentsTable();
    updateWMSI();
}

// ── Pared + nivel (pedido de Lucas, 10/11/2026) ──
// "Hipoquinesia → anterior → basal" pinta SÓLO el anterior basal, no todo el anillo
// basal. La pared se elige primero y queda marcada; cada nivel que se toca pinta esa
// pared a esa altura (y el mismo botón lo apaga). Sin pared elegida, el nivel pinta
// el anillo entero, como antes.
// Seis paredes, las mismas que usa el texto del informe. A nivel apical el
// ventrículo tiene cuatro segmentos: las dos septales comparten el 14 y las dos
// laterales el 16.
const PAREDES_MOTILIDAD = {
    anterior:      { basal: [1], medio: [7],  apical: [13] },
    anteroseptal:  { basal: [2], medio: [8],  apical: [14] },
    inferoseptal:  { basal: [3], medio: [9],  apical: [14] },
    inferior:      { basal: [4], medio: [10], apical: [15] },
    inferolateral: { basal: [5], medio: [11], apical: [16] },
    anterolateral: { basal: [6], medio: [12], apical: [16] },
};
const NIVEL_A_GRUPO = { basal: 'niveles.basales', medio: 'niveles.medios', apical: 'niveles.apicales' };
let PARED_ELEGIDA = null;

function elegirPared(pared) {
    PARED_ELEGIDA = (PARED_ELEGIDA === pared || !PAREDES_MOTILIDAD[pared]) ? null : pared;
    sincronizarBarraMotilidad();
}

function aplicarNivelMotilidad(nivel) {
    if (nivel === 'toda') {
        if (!PARED_ELEGIDA) { showNotice('Elegí primero una pared.', 'warn'); return; }
        const p = PAREDES_MOTILIDAD[PARED_ELEGIDA];
        aplicarSegmentosMotilidad([...new Set([...p.basal, ...p.medio, ...p.apical])]);
        return;
    }
    if (PARED_ELEGIDA) aplicarSegmentosMotilidad(PAREDES_MOTILIDAD[PARED_ELEGIDA][nivel]);
    else aplicarGrupoMotilidad(NIVEL_A_GRUPO[nivel]);
}

/** La vista se enciende y se apaga con el mismo botón. */
function setVistaMotilidad(vista) {
    VISTA_ACTIVA = (VISTA_ACTIVA === vista) ? null : vista;
    aplicarResaltadoVista();
    sincronizarBarraMotilidad();
}

function aplicarResaltadoVista() {
    const visibles = VISTA_ACTIVA ? VISTAS_APICALES[VISTA_ACTIVA] : null;
    document.querySelectorAll('#svg-reposo path[data-id], #svg-estres path[data-id]')
        .forEach(path => {
            const id = parseInt(path.getAttribute('data-id'));
            path.setAttribute('opacity', !visibles || visibles.includes(id) ? '1' : '0.18');
        });
}

/** Deja los botones reflejando qué fase, qué grado y qué vista están activos. */
function sincronizarBarraMotilidad() {
    const marcar = (sel, activo) => document.querySelectorAll(sel).forEach(btn =>
        btn.setAttribute('aria-pressed', activo(btn) ? 'true' : 'false'));
    marcar('[data-fase]',  b => b.dataset.fase === FASE_CARGA);
    marcar('[data-grado]', b => parseInt(b.dataset.grado) === GRADO_PINCEL);
    marcar('[data-vista]', b => b.dataset.vista === VISTA_ACTIVA);
    marcar('[data-pared]', b => b.dataset.pared === PARED_ELEGIDA);
    // Los botones de nivel dicen lo que van a pintar: "Anillo basal" sin pared,
    // "Anterior basal" con la pared anterior elegida.
    const PARED_TXT = { anterior: 'Anterior', anteroseptal: 'Anteroseptal', inferoseptal: 'Inferoseptal',
                        inferior: 'Inferior', inferolateral: 'Inferolateral', anterolateral: 'Anterolateral' };
    const NIVEL_TXT = { basal: 'basal', medio: 'medio', apical: 'apical' };
    document.querySelectorAll('.mb-nivel[data-nivel]').forEach(btn => {
        const n = btn.dataset.nivel;
        if (n === 'toda') {
            btn.hidden = !PARED_ELEGIDA;
            btn.textContent = PARED_ELEGIDA ? `${PARED_TXT[PARED_ELEGIDA]} completa` : 'Toda la pared';
        } else {
            btn.textContent = PARED_ELEGIDA ? `${PARED_TXT[PARED_ELEGIDA]} ${NIVEL_TXT[n]}` : `Anillo ${NIVEL_TXT[n]}`;
        }
    });
    const todo = document.getElementById('mb-todo-normal');
    if (todo) todo.textContent = '✓ Todo normal · ' +
        ({ reposo: 'Reposo', estres: 'Estrés', ambas: 'Ambas' })[FASE_CARGA];
}

/**
 * Paciente nuevo, herramientas nuevas (auditoría 26/12/2026). El pincel, la fase,
 * la vista y la pared elegidas sobrevivían a BORRAR TODO: el primer toque en el
 * paciente siguiente pintaba el grado del anterior (por ejemplo aquinesia en
 * "Ambas") y parecía que la motilidad vieja había quedado.
 */
function reiniciarHerramientasMotilidad() {
    GRADO_PINCEL = null;
    FASE_CARGA = 'reposo';
    VISTA_ACTIVA = null;
    PARED_ELEGIDA = null;
    if (typeof document !== 'undefined' && document.querySelector('#svg-reposo')) aplicarResaltadoVista();
    sincronizarBarraMotilidad();
}

/** "Todo normal" escribe en la fase elegida arriba (o en las dos con "Ambas"). */
function todoNormalFase() {
    fasesDeCarga().forEach(f => setAllNormal(f));
}

function setTerritoryScore(stateKey, territory, score) {
    marcarMotilidadTocada();
    SEGMENTS.forEach(seg => {
        if (seg.territory === territory) WM[stateKey][seg.id] = score;
    });
    renderBullsEye('svg-' + stateKey, stateKey);
    buildSegmentsTable();
    updateWMSI();
}

function setAllNormal(stateKey) {
    marcarMotilidadTocada();
    SEGMENTS.forEach(seg => { WM[stateKey][seg.id] = 1; });
    renderBullsEye('svg-' + stateKey, stateKey);
    buildSegmentsTable();
    updateWMSI();
}

function resetAllScores() {
    SEGMENTS.forEach(seg => { WM.reposo[seg.id] = 0; WM.estres[seg.id] = 0; });
    renderBullsEye('svg-reposo', 'reposo');
    renderBullsEye('svg-estres', 'estres');
    buildSegmentsTable();
    updateWMSI();
}

// ── GENERADOR DE REPORTE ──────────────────────
function generarReporte() {
    // Fecha del estudio (editable); si está vacía se usa la de hoy
    const fEst = v('fecha_estudio');
    const hoy = fEst
        ? new Date(fEst + 'T12:00:00').toLocaleDateString('es-AR', { day:'2-digit', month:'2-digit', year:'numeric' })
        : new Date().toLocaleDateString('es-AR', { day:'2-digit', month:'2-digit', year:'numeric' });
    const id = v('paciente_id');
    const nombre = v('paciente_nombre');
    const edad = v('edad');
    const sexo = document.getElementById('sexo').value === 'M' ? 'Masculino' : 'Femenino';
    const peso = v('peso');
    const altura = v('altura');
    const sc = document.getElementById('sc_display').value;
    const ventana = textoSelect('ventana');
    const contraste = document.getElementById('contraste_usado').value !== 'no' ? 'Sí' : 'No';

    // Basal: cada protocolo tiene el suyo (el de ejercicio vive en el registro hemodinámico)
    const fcRep = currentProtocol === 'ejercicio' ? (num('esf_basal_fc') || '')
                : currentProtocol === 'dobutamina' ? v('dob_fc_reposo')
                : currentProtocol === 'dipiridamol' ? v('dip_fc_reposo') : '';
    const taRep = currentProtocol === 'ejercicio' ? taFila('basal')
                : currentProtocol === 'dobutamina' ? v('dob_ta_reposo')
                : currentProtocol === 'dipiridamol' ? v('dip_ta_reposo') : '';

    // Indicación
    const indEl = document.getElementById('indicacion');
    const indicacion = indEl.value ? textoSelect('indicacion') : '—';
    const indLibre = v('indicacion_libre');

    // Antecedentes
    const ants = [];
    ['hta','dm','tabaquismo','dislipemia','isquemia','iam','crm','fa','betabloq','epoc','mcd','valv'].forEach(k => {
        if (document.getElementById('ant_' + k).checked)
            ants.push(document.getElementById('ant_' + k).nextElementSibling.textContent);
    });

    // Protocolo
    let protoTxt = '';
    if (currentProtocol === 'ejercicio') {
        const tx = id => document.getElementById(id).textContent;
        const fila = (rot, f) => `${rot.padEnd(24)} TA ${(taFila(f) || '—').padEnd(10)} FC ${String(num('esf_' + f + '_fc') || '—').padEnd(6)} ` +
            `DP ${document.getElementById('esf_' + f + '_dp').textContent.padEnd(9)} ${v('esf_' + f + '_sint')}`.trimEnd();

        protoTxt = `PROTOCOLO: EJERCICIO EN CICLOERGÓMETRO — POST-ESFUERZO
Carga alcanzada: ${v('ej_carga') || '—'}  |  Duración: ${v('ej_duracion') || '—'}
Causa de detención: ${textoSelect('ej_causa_detencion')}

REGISTRO HEMODINÁMICO
${fila('Basal', 'basal')}
${fila('Máximo esfuerzo', 'max')}
${fila('Recuperación (1er min)', 'rec')}

FC Máxima Predicha: ${tx('fc_max_predicha')}  |  Objetivo 85%: ${tx('fc_85')}  |  Alcanzado: ${tx('pct_fc')}
Respuesta cronotrópica: ${tx('resp_cronotrop')}
Respuesta tensional: ${tx('resp_tensional')}
Doble producto máximo: ${tx('doble_producto')}
Recuperación de FC al 1er min: ${tx('hrr1')}
Capacidad funcional: ${tx('cap_funcional')}

ADQUISICIÓN POST-ESFUERZO
Primera imagen a los ${v('ej_seg_img') || '—'} segundos, con FC de ${v('ej_fc_img') || '—'} lpm (${tx('pct_fc_adq')})`;

    } else if (currentProtocol === 'dobutamina') {
        const dosisMax = v('dob_dosis_max');
        const fcPico = v('dob_fc_pico');
        const pct = document.getElementById('dob_pct_fc').textContent;
        const adec = document.getElementById('dob_adecuacion').textContent;
        const atrop = document.getElementById('dob_atropina').value;
        const taPico = v('dob_ta_pico');
        const motivoEl = document.getElementById('dob_motivo_fin');
        const motivo = textoSelect('dob_motivo_fin');
        protoTxt = `PROTOCOLO: DOBUTAMINA
Dosis Máxima: ${dosisMax} mcg/kg/min  |  Atropina: ${atrop === 'no' ? 'No' : atrop + ' mg'}
FC Reposo: ${fcRep || '—'} lpm  |  TA Reposo: ${taRep || '—'} mmHg
FC Pico: ${fcPico ? fcPico + ' lpm' : '—'}  |  % FC Máxima: ${pct}
Adecuación: ${adec}
TA Pico: ${taPico || '—'} mmHg
Motivo de terminación: ${motivo}`;

    } else if (currentProtocol === 'dipiridamol') {
        const protoDip = textoSelect('dip_protocolo');
        const dosisTxt = document.getElementById('dip_dosis_total').textContent;
        const aminoEl = document.getElementById('dip_aminofilina');
        const amino = aminoEl.value !== 'no' ? textoSelect('dip_aminofilina') : 'No utilizada';
        const motivoEl = document.getElementById('dip_motivo_fin');
        const motivo = textoSelect('dip_motivo_fin');
        protoTxt = `PROTOCOLO: DIPIRIDAMOL
Protocolo: ${protoDip}
Dosis Total Administrada: ${dosisTxt}
FC Reposo: ${fcRep || '—'} lpm  |  TA Reposo: ${taRep || '—'} mmHg
FC Pico: ${v('dip_fc_pico') || '—'} lpm  |  TA Pico: ${v('dip_ta_pico') || '—'} mmHg
Aminofilina: ${amino}
Motivo de terminación: ${motivo}`;

    } else {
        const ncEl = document.getElementById('nc_tipo');
        const tipo = textoSelect('nc_tipo');
        protoTxt = `PROTOCOLO: NO CONVENCIONAL
Tipo de apremio: ${tipo}
${v('nc_descripcion') ? 'Descripción: ' + v('nc_descripcion') : ''}`;
    }

    // FEy
    const feviRep = v('fevi_reposo');
    const feviPico = v('fevi_pico');
    const feviRecup = v('fevi_recup');
    const deltaFevi = document.getElementById('delta_fevi').value;

    // Wall motion — sólo segmentos alterados o con respuesta relevante
    let wmLines = '';
    const ordenados = [...SEGMENTS].sort((a, b) => a.id - b.id);
    ordenados.forEach(seg => {
        const scRep = WM.reposo[seg.id];
        const scEst = WM.estres[seg.id];
        if (scRep === 0 && scEst === 0) return;
        if (scRep === 1 && scEst === 1) return;   // normal en ambas: no se lista
        const resp = getResponseText(scRep, scEst);
        wmLines += `  ${String(seg.id).padStart(2)}. ${seg.name.padEnd(22)} [${seg.territory}]  ` +
            `Reposo: ${SCORE_LABELS[scRep].padEnd(10)} Pico: ${SCORE_LABELS[scEst].padEnd(10)} → ${resp}\n`;
    });
    const wmsiRep = calcWMSI('reposo') || '—';
    const wmsiEst = calcWMSI('estres') || '—';
    // El MISMO criterio que el informe: sólo BCRI, marcapasos y preexcitación generan
    // movimiento septal paradójico. Con BCRD la planilla excluía los septales y el
    // informe no, así que el mismo estudio mostraba dos índices según la salida.
    const conduccionPlanilla = document.getElementById('ecg_conduccion').value;
    const wmsiValorableTxt = CONDUCCION_LIMITA_SEPTUM.includes(conduccionPlanilla)
        ? `\n  WMSI sobre segmentos valorables (sin septales): ${calcWMSI('reposo', SEGMENTOS_SEPTALES) || '—'} → ${calcWMSI('estres', SEGMENTOS_SEPTALES) || '—'}`
        : '';
    const cnt = contarMotilidad();
    const calidadTxt = (cnt.evalRep || cnt.evalEst)
        ? `Segmentos evaluados: reposo ${cnt.evalRep}/17, pico ${cnt.evalEst}/17` +
          ((17 - cnt.evalEst) > 2 || (17 - cnt.evalRep) > 2 ? ' — más de 2 segmentos no visualizados: valorar con cautela.' : '.')
        : 'Motilidad segmentaria no cargada.';
    const extensionTxt = cnt.isquemicos > 0
        ? `Isquemia inducible en ${cnt.isquemicos} ${cnt.isquemicos === 1 ? 'segmento' : 'segmentos'} — territorio ${cnt.territorios.join(' + ')}.`
        : (cnt.evalEst > 0 ? 'Sin isquemia inducible en los segmentos evaluados.' : '');

    // Motilidad en recuperación
    const recEl = document.getElementById('mot_recup');
    const recTxt = recEl.value
        ? `Recuperación: ${textoSelect('mot_recup')}` +
          (v('mot_recup_tiempo') ? ` (${v('mot_recup_tiempo')})` : '')
        : '';

    // ECG
    const ecgLineas = [
        `ECG reposo: ${textoSelect('ecg_ritmo')}` +
            (document.getElementById('ecg_conduccion').value !== 'ninguno' ? ` con ${textoSelect('ecg_conduccion')}` : '') +
            (document.getElementById('ecg_st_basal').value !== 'normal' ? `. ${textoSelect('ecg_st_basal')}` : '') +
            (v('ecg_otros_basal') ? `. ${v('ecg_otros_basal')}` : '')
    ];
    const ecgTipoEl = document.getElementById('ecg_st_tipo');
    if (ecgTipoEl.value) {
        ecgLineas.push(`Cambios del ST: ${textoSelect('ecg_st_tipo')}` +
            (v('ecg_st_mm') ? ` de ${v('ecg_st_mm')} mm` : '') +
            (v('ecg_st_deriv') ? ` en ${v('ecg_st_deriv')}` : ''));
    } else {
        ecgLineas.push('Sin cambios significativos del ST durante el estudio.');
    }
    if (v('ecg_st_aparicion')) ecgLineas.push(`Aparición: ${v('ecg_st_aparicion')}`);
    if (v('ecg_st_resolucion')) ecgLineas.push(`Resolución en recuperación: ${v('ecg_st_resolucion')}`);
    const arrMarcadas = ARRITMIAS.filter(a => document.getElementById(a.id).checked);
    if (v('ecg_arritmias')) ecgLineas.push(`Arritmias: ${v('ecg_arritmias')}`);
    else if (arrMarcadas.length) ecgLineas.push(`Arritmias: ${arrMarcadas.map(a => a.txt).join(', ')}`);

    // Diastólico
    const eeRep = document.getElementById('ee_reposo').value;
    const eeEst = document.getElementById('ee_estres').value;
    const diastResp = document.getElementById('diast_respuesta').textContent;

    // Resultado
    const resultEl = document.getElementById('resultado_estudio');
    const resultado = resultEl.value ? textoSelect('resultado_estudio') : '—';
    const territorioEl = document.getElementById('territorio_afectado');
    const territorio = textoSelect('territorio_afectado');
    const extensionEl = document.getElementById('extension_isquemia');
    const extension = extensionEl.value ? textoSelect('extension_isquemia') : '—';

    // Hallazgos
    const hals = [];
    const halMap = {
        'hal_angina':'Angina durante el estudio',
        'hal_disnea':'Disnea de esfuerzo',
        'hal_st_dep':'Descenso del ST en ECG',
        'hal_st_ele':'Elevación del ST en ECG',
        'hal_arritmia':'Arritmia significativa',
        'hal_hipotension':'Respuesta hipotensora',
        'hal_hipertensiva':'Respuesta hipertensiva',
        'hal_extrasistoles':'Extrasístoles ventriculares frecuentes'
    };
    Object.entries(halMap).forEach(([id, lbl]) => {
        if (document.getElementById(id).checked) hals.push(lbl);
    });

    const conclusion = '';   // conclusión libre retirada (18/11/2026)

    // Armar reporte
    const sep = '─'.repeat(64);
    let rep = `ECOCARDIOGRAMA DE ESTRÉS
${sep}

DATOS DEL PACIENTE
${nombre ? 'Paciente: ' + nombre + '\n' : ''}ID / HC: ${id || '—'}  |  Sexo: ${sexo}  |  Edad: ${edad || '—'} años
Peso: ${peso || '—'} kg  |  Altura: ${altura || '—'} cm  |  SC: ${sc || '—'}

INDICACIÓN
${indicacion}${indLibre ? '\n' + indLibre : ''}

ANTECEDENTES CLÍNICOS
${ants.length > 0 ? ants.join(', ') : 'Sin antecedentes registrados'}
${medicacionEnTexto() ? 'Medicación habitual: ' + medicacionEnTexto() : ''}
${v('resumen_hc') ? '\nRESUMEN DE HISTORIA CLÍNICA\n' + v('resumen_hc') : ''}

CALIDAD TÉCNICA
Ventana Acústica: ${ventana}  |  Contraste: ${contraste}

${protoTxt}

FUNCIÓN VENTRICULAR IZQUIERDA
FEy en Reposo: ${feviRep ? feviRep + '%' : '—'}  |  FEy Pico: ${feviPico ? feviPico + '%' : '—'}  |  FEy Recuperación: ${feviRecup ? feviRecup + '%' : '—'}
${deltaFevi ? 'Variación FEy: ' + deltaFevi : ''}

ECG DURANTE EL ESTRÉS
${ecgLineas.join('\n')}

MOTILIDAD PARIETAL SEGMENTARIA — MODELO AHA 17 SEGMENTOS
${sep}
${wmLines || '  Motilidad normal en todos los segmentos evaluados, en reposo y en el pico.\n'}
${sep}
  WMSI Reposo: ${wmsiRep}   |   WMSI Pico Estrés: ${wmsiEst}${wmsiValorableTxt}
  ${calidadTxt}
${extensionTxt ? '  ' + extensionTxt + '\n' : ''}${recTxt ? '  ' + recTxt + '\n' : ''}
${eeRep || eeEst ? `ESTRÉS DIASTÓLICO
E/e' Reposo: ${eeRep || '—'}   |   E/e' Estrés: ${eeEst || '—'}
Respuesta: ${diastResp}\n` : ''}
RESULTADO DEL ESTUDIO
${sep}
${resultado.toUpperCase()}
Territorio: ${territorio}${extension && extension !== '—' ? '\nExtensión de isquemia: ' + extension : ''}
${hals.length > 0 ? '\nHallazgos asociados:\n' + hals.map(h => '  • ' + h).join('\n') : ''}

${conclusion ? 'CONCLUSIÓN\n' + conclusion : ''}

${sep}
Fecha de realización: ${hoy}
Eco Estrés Cardíaco v1.1 — Calculadora Clínica
`;

    // Limpieza tipográfica: sin espacios colgando ni bloques de líneas vacías
    rep = rep.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');

    validarEstudio();

    const out = document.getElementById('reporte-output');
    out.style.display = 'block';
    out.textContent = rep;
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ══════════════════════════════════════════════
//  MOTOR NARRATIVO
//  Tres capas: recolectar hechos → elegir rama → rellenar plantillas.
//  El texto vive en report-templates.js; acá no se redacta nada.
// ══════════════════════════════════════════════

// Arritmias: cuáles tienen peso pronóstico propio y llegan a la conclusión.
// El criterio es morfología y patrón, no síntoma: unas EV polimorfas con bigeminia
// pesan aunque el paciente no haya sentido nada.
// Nombres para la línea de antecedentes del informe. Las etiquetas del formulario
// están abreviadas para la pantalla; acá van como se escriben en un informe.
const ANTECEDENTES_PROSA = [
    { id: 'ant_hta',        txt: 'hipertensión arterial' },
    { id: 'ant_dm',         txt: 'diabetes' },
    { id: 'ant_dislipemia', txt: 'dislipemia' },
    { id: 'ant_tabaquismo', txt: 'tabaquismo' },
    { id: 'ant_isquemia',   txt: 'cardiopatía isquémica' },
    { id: 'ant_iam',        txt: 'infarto de miocardio previo' },
    { id: 'ant_fa',         txt: 'fibrilación auricular' },
    // Los que cambian la lectura del septum y del ST también se nombran
    // (auditoría 26/12/2026): Reposo y la conclusión los citaban y Antecedentes
    // decía "sin antecedentes cardiovasculares consignados".
    { id: 'ant_bcri',          txt: 'bloqueo completo de rama izquierda' },
    { id: 'ant_marcapasos',    txt: 'portador de marcapasos' },
    { id: 'ant_preexcitacion', txt: 'preexcitación ventricular' },
    { id: 'ant_digoxina',   txt: 'tratamiento con digoxina' },
    { id: 'ant_mcd',        txt: 'miocardiopatía dilatada' },
    { id: 'ant_valv',       txt: 'valvulopatía' },
    { id: 'ant_rva',        txt: 'reemplazo valvular aórtico' },
    { id: 'ant_rvm',        txt: 'reemplazo valvular mitral' },
    { id: 'ant_epoc',       txt: 'EPOC o asma' }
];

const ARRITMIAS = [
    { id: 'arr_esv',       txt: 'extrasístoles supraventriculares aisladas', relevante: false },
    { id: 'arr_ev_mono',   txt: 'extrasístoles ventriculares monomorfas aisladas', relevante: false },
    { id: 'arr_ev_poli',   txt: 'extrasístoles ventriculares polimorfas', relevante: true },
    { id: 'arr_bigeminia', txt: 'bigeminia ventricular', relevante: true },
    { id: 'arr_dupletas',  txt: 'dupletas ventriculares', relevante: true },
    { id: 'arr_tvns',      txt: 'taquicardia ventricular no sostenida', relevante: true },
    { id: 'arr_fa_tsv',    txt: 'fibrilación auricular o taquicardia supraventricular inducida', relevante: true },
    { id: 'arr_aumenta',   txt: 'aumento de la ectopia ventricular con la carga', relevante: true }
];

// Sólo estos trastornos comprometen la valoración septal; el resto sólo se describe.
const CONDUCCION_LIMITA_SEPTUM = ['bcri', 'marcapasos', 'preexcitacion'];

// Segmentos septales afectados por la activación eléctrica anómala.
// El apical septal (14) queda FUERA a propósito: la asincronía del BCRI es
// sobre todo basal y media, y excluirlo perdería isquemia apical de la DA.
const SEGMENTOS_SEPTALES = [2, 3, 8, 9];

// ══════════════════════════════════════════════
//  MÓDULO ECG (rediseño V9) — listas de hallazgos, selector de derivaciones, eventos
//  de arritmia y clasificación del ST según el Documento de posición de Prueba
//  ergométrica de la SAC 2026.
//
//  El bloque visible vive en las dos tarjetas de ECG (reposo y post-esfuerzo). Su
//  estado se lee en un objeto plano —el "canónico"— y de ahí salen la clasificación,
//  el texto del informe y las columnas de la planilla.
//
//  Compatibilidad: el módulo ESCRIBE los campos del modelo anterior (ecg_st_tipo,
//  ecg_st_mm, ecg_conduccion, las casillas arr_*, …), que quedaron ocultos. Por eso
//  recolectarHallazgos() sigue leyendo esos campos para lo de siempre (H.conduccion,
//  septum, hal_st_dep/ele, avisarArritmias, digoxina), las casillas de antecedentes
//  siguen mandando, un estudio guardado con el diseño viejo abre bien, y la batería
//  de tests que puebla esos campos a mano sigue pasando. `ecgCanonico()` prefiere el
//  modelo nuevo cuando está "tocado" y cae a los campos viejos cuando no.
// ══════════════════════════════════════════════
const ECGmod = (function () {
    const d = document;
    const $ = id => d.getElementById(id);
    const ORDER = ['DI', 'DII', 'DIII', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
    const LIMB = ['DI', 'DII', 'DIII', 'aVR', 'aVL', 'aVF'], CHEST = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
    const combos = [];
    let built = false, sincronizando = false, silencioso = false;
    let COND, STB, QS, STE;

    const joined = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
    const sentence = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
    const mmTxt = v => String(v == null ? '' : v).replace('.', ',');
    const leadsTxt = a => (a && a.length) ? ' en ' + joined(a) : '';
    const clean = s => s.replace(/\s+/g, ' ').trim();
    function el(tag, cls, html) { const e = d.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

    // ── Diccionarios de texto y opciones ──
    const RITMOTXT = { sinusal: 'ritmo sinusal', bradi: 'bradicardia sinusal', taqui: 'taquicardia sinusal', fa: 'fibrilación auricular', aleteo: 'aleteo auricular', marcapasos: 'ritmo de marcapasos' };
    const MORPHTXT = { horizontal: 'horizontal', descendente: 'descendente', lent: 'lentamente ascendente', ascendente_rapido: '' };
    const MM = [['0.5', '0,5'], ['1', '1'], ['1.5', '1,5'], ['2', '2'], ['2.5', '2,5'], ['3', '3'], ['3.5', '3,5'], ['4', '4'], ['5', '5'], ['6', '6']];
    const MORPH = [['horizontal', 'Horizontal'], ['descendente', 'Descendente'], ['lent', 'Lentamente ascendente'], ['ascendente_rapido', 'Rápidamente ascendente']];
    const APAR = [['', 'Sin dato'], ['I', 'Etapa I'], ['II', 'Etapa II'], ['III', 'Etapa III'], ['IV', 'Etapa IV'], ['V', 'Etapa V'], ['VI', 'Etapa VI'], ['VII', 'Etapa VII'], ['max', 'Máximo esfuerzo'], ['rec', 'Solo en recuperación']];
    const RECUP = [['', 'Sin dato'], ['norm', 'Normaliza en la recuperación'], ['1', 'Al minuto 1'], ['2', 'Al minuto 2'], ['3', 'Al minuto 3'], ['4', 'Al minuto 4'], ['5', 'Al minuto 5'], ['6', 'Al minuto 6'], ['gt6', 'Después del minuto 6'], ['persiste', 'Persiste al finalizar'], ['acentua', 'Se acentúa en la recuperación']];
    const APARL = Object.fromEntries(APAR), RECUPL = Object.fromEntries(RECUP);
    function aparTxt(v) { if (!v) return ''; if (v === 'max') return ', en el máximo esfuerzo'; if (v === 'rec') return ', de aparición en la recuperación'; return ', desde la etapa ' + v; }
    function recupTxt(v) { if (!v) return ''; if (v === 'norm') return ', con normalización durante la recuperación'; if (v === 'gt6') return ', con normalización después del minuto 6 de la recuperación'; if (v === 'persiste') return ', que persiste al finalizar la recuperación'; if (v === 'acentua') return ', que se acentúa durante la recuperación'; return ', con normalización al minuto ' + v + ' de la recuperación'; }

    const COND_TXT = { sin: 'sin trastornos de la conducción', bav1: 'bloqueo AV de primer grado', bcrd: 'BCRD', bird: 'BIRD', bcri: 'BCRI', hbai: 'HBAI', hbpi: 'HBPI', wpw: 'preexcitación ventricular', inesp: 'trastorno inespecífico de la conducción intraventricular' };
    function condTxt(id, E) { return id === 'otra' ? ((E && E.condOtra) || 'otro trastorno de conducción') : (COND_TXT[id] || ''); }

    function stbTxt(x) {
        const L = leadsTxt(x.leads);
        switch (x.id) {
            case 'infra': return 'infradesnivel del ST de ' + mmTxt(x.mm) + ' mm' + L;
            case 'supra': return 'supradesnivel del ST de ' + mmTxt(x.mm) + ' mm' + L;
            case 'tneg': return 'ondas T negativas' + L;
            case 'tbif': return 'ondas T bifásicas' + L;
            case 'tapl': return 'ondas T aplanadas' + L;
            case 'rect': return 'rectificación del segmento ST' + L;
            case 'hvi': return 'signos de hipertrofia ventricular izquierda con sobrecarga sistólica';
            case 'dig': return 'cambios de repolarización compatibles con efecto digitálico';
            case 'rp': return 'patrón de repolarización precoz' + L;
            case 'repol': return 'alteraciones inespecíficas de la repolarización';
            default: return '';
        }
    }
    function qTxt(x) {
        const L = leadsTxt(x.leads);
        return { q: 'ondas Q patológicas', qs: 'complejos QS', sec: 'imagen sugestiva de secuela eléctrica', r: 'pobre progresión de onda R' }[x.id] + L;
    }
    function steTxt(x, E) {
        const L = leadsTxt(x.leads);
        switch (x.id) {
            // Rápidamente ascendente: respuesta fisiológica. Se describe, sin magnitud y
            // sin calificarlo de isquémico (SAC 2026).
            case 'infra': if (x.morph === 'ascendente_rapido')
                return 'infradesnivel del punto J con segmento ST rápidamente ascendente, respuesta fisiológica al esfuerzo' + L;
                return clean('infradesnivel del ST ' + (MORPHTXT[x.morph] || '') + ' de ' + mmTxt(x.mm) + ' mm') +
                (E && E.stBasal && E.stBasal.some(b => b.id === 'infra') ? ' adicional respecto del basal' : '') + L + aparTxt(x.apar) + recupTxt(x.recup);
            case 'supra': return 'supradesnivel del ST de ' + mmTxt(x.mm) + ' mm' + L + aparTxt(x.apar) + recupTxt(x.recup);
            case 'avr': return 'supradesnivel del ST en aVR de ' + mmTxt(x.mm) + ' mm';
            case 'pseudo': return 'pseudonormalización de ondas T' + L;
            case 'basal': return 'persisten las alteraciones basales del ST-T, sin cambios significativos';
            case 'otro': return (x.texto || 'otros cambios del ST-T') + L;
            case 'art': return 'segmento ST no interpretable por artefactos';
            default: return '';
        }
    }

    // ── Arritmias ──
    const PAT = {
        EV: [['bigeminia', 'Bigeminia', 'bigeminia ventricular'], ['trigeminia', 'Trigeminia', 'trigeminia ventricular'], ['duplas', 'Duplas', 'duplas ventriculares'], ['tripletas', 'Tripletas', 'tripletas ventriculares']],
        ESV: [['bigeminia', 'Bigeminia', 'bigeminia supraventricular'], ['trigeminia', 'Trigeminia', 'trigeminia supraventricular'], ['pares', 'Pares', 'pares supraventriculares'], ['rachas', 'Rachas de TSV', 'rachas de taquicardia supraventricular']]
    };
    const TITLE = { EV: 'Extrasístoles ventriculares', ESV: 'Extrasístoles supraventriculares', TVNS: 'TV no sostenida', TVS: 'TV sostenida', FA: 'FA / aleteo inducido', TSV: 'Taquicardia supraventricular', BCRI: 'BCRI inducido por el esfuerzo' };
    function evName(ev) { return { EV: 'extrasístoles ventriculares', ESV: 'extrasístoles supraventriculares', TVNS: 'taquicardia ventricular no sostenida', TVS: 'taquicardia ventricular sostenida', FA: ev.fa || 'fibrilación auricular', TSV: 'taquicardia supraventricular paroxística', BCRI: 'bloqueo completo de rama izquierda inducido por el esfuerzo' }[ev.type]; }
    function evPatsTxt(ev) { const list = PAT[ev.type]; if (!list) return []; return (ev.pats || []).map(id => (list.find(p => p[0] === id) || [])[2]).filter(Boolean); }
    function evPhrase(ev, phase) {
        let r = evName(ev);
        if (ev.type === 'EV' || ev.type === 'TVNS' || ev.type === 'TVS') { if (ev.morf) r += ' ' + ev.morf; }
        if (ev.type === 'TVNS' && ev.lat) r += ' ' + ev.lat;
        if (ev.type === 'EV' || ev.type === 'ESV') { const p = evPatsTxt(ev); if (ev.freq === 'frecuentes') r += ' frecuentes'; else if (!p.length) r += ' aisladas'; if (p.length) r += ', con ' + joined(p); }
        if (ev.type === 'BCRI') return ev.fc ? r + ', con FC de ' + ev.fc + ' lpm' : r;
        if (phase === 'Reposo') return r;
        const pl = ev.place || 'esfuerzo', stg = ev.stage || '';
        if (pl === 'recuperacion') return r + ' durante la recuperación';
        if (stg === 'max') r += pl === 'ambos' ? ' en el máximo esfuerzo y durante la recuperación' : ' en el máximo esfuerzo';
        else { r += pl === 'ambos' ? ' durante el esfuerzo y la recuperación' : ' durante el esfuerzo'; if (stg) r += ' (desde la etapa ' + stg + ')'; }
        return r;
    }
    function evolPhrase(ev) { if (!ev.evol) return ''; return 'las ' + evName(ev) + ' basales ' + ({ desaparecen: 'desaparecieron con el esfuerzo', persisten: 'persistieron durante el esfuerzo', aumentan: 'aumentaron con el esfuerzo' })[ev.evol]; }
    function isComplexVA(ev) { if (ev.type === 'TVNS' || ev.type === 'TVS') return true; if (ev.type === 'EV') return ev.morf === 'polimorfas' || (ev.pats || []).some(p => p === 'duplas' || p === 'tripletas'); return false; }

    // ══ Clasificación SAC 2026 ══
    const st = (E, id) => E.stEsf.find(x => x.id === id);
    function qLeadsSet(E) { const s = new Set(); E.q.forEach(x => { if (['q', 'qs', 'sec'].includes(x.id)) (x.leads || []).forEach(l => s.add(l)); }); return s; }
    function clasificar(E, opts) {
        opts = opts || {};
        const A = { red: [], amber: [], info: [] };
        const reasons = [];
        if (E.ritmo === 'marcapasos') reasons.push('ritmo de marcapasos');
        if (E.ritmo === 'fa') reasons.push('fibrilación auricular');
        if (E.ritmo === 'aleteo') reasons.push('aleteo auricular');
        if (E.conduccion.includes('bcri')) reasons.push('BCRI');
        if (E.conduccion.includes('wpw')) reasons.push('preexcitación ventricular');
        const bInfra = E.stBasal.find(x => x.id === 'infra');
        if (bInfra && parseFloat(bInfra.mm) >= 1) reasons.push('infradesnivel del ST basal ≥1 mm');
        if (E.stBasal.some(x => x.id === 'hvi')) reasons.push('HVI con sobrecarga');
        if (E.stBasal.some(x => x.id === 'dig')) reasons.push('efecto digitálico');
        if (opts.digoxina) reasons.push('tratamiento con digoxina');
        if (opts.stBasalNoInterp || E.stBasalNoInterp) reasons.push('alteraciones del ST basal');
        if (E.arrBasal.some(e => e.type === 'EV' && e.freq === 'frecuentes')) reasons.push('extrasistolia ventricular frecuente en reposo');
        if (st(E, 'art')) reasons.push('artefactos');
        if (reasons.length) {
            A.amber.push('ECG no interpretable para isquemia (' + joined(reasons) + '). Según la SAC, los cambios del ST no tienen valor diagnóstico confiable.');
            return { res: 'No interpretable', reasons, A };
        }
        if (!E.stEsf.length) { avisosArr(E, A); return { res: 'Negativo', reasons, A }; }
        let pos = false, nc = false;
        const ql = qLeadsSet(E);
        const infra = st(E, 'infra');
        if (infra) {
            const mm = parseFloat(infra.mm) || 0, m = infra.morph;
            if (m === 'lent') { nc = true; A.amber.push('Infradesnivel lentamente ascendente: la SAC lo considera dudoso; valorar en el contexto de la prueba.'); }
            else if (m === 'ascendente_rapido') { /* respuesta fisiológica: no cuenta */ }
            else if (mm >= 1) pos = true;
            else { nc = true; A.amber.push('Infradesnivel horizontal/descendente <1 mm: puede ser anormal según probabilidad pretest y angor.'); }
        }
        const supra = st(E, 'supra');
        if (supra) {
            const mm = parseFloat(supra.mm) || 0, L = supra.leads || [];
            if (L.length && L.every(l => ql.has(l))) A.info.push('Supradesnivel en derivaciones con ondas Q de secuela: puede atribuirse a disquinesia, no se cuenta como isquemia.');
            else if (mm >= 1) { pos = true; A.red.push('Supradesnivel del ST en derivaciones sin ondas Q: isquemia severa (transmural). Criterio de detención si ≥2 mm.'); }
            else nc = true;
        }
        if (st(E, 'avr')) { A.amber.push('Supradesnivel en aVR: variable no convencional; valorar en contexto.'); if (E.stEsf.length === 1) nc = true; }
        if (st(E, 'otro')) nc = true;
        if (st(E, 'pseudo')) A.info.push('Pseudonormalización de T: según la SAC, los cambios de polaridad de la T no tienen valor diagnóstico específico.');
        if (pos) {
            if (infra && infra.morph === 'descendente' && (parseFloat(infra.mm) || 0) > 3) A.red.push('Infradesnivel descendente >3 mm: criterio de alto riesgo ergométrico.');
            if (infra && (infra.leads || []).length >= 5) A.red.push('Cambios del ST en 5 o más derivaciones: criterio de alto riesgo (criterio propio: la SAC dice «múltiples» sin fijar número).');
            const rec = ['infra', 'supra'].map(id => st(E, id)).filter(Boolean).map(x => x.recup);
            if (rec.includes('gt6')) A.red.push('Recuperación del ST después del minuto 6: criterio de alto riesgo.');
            if (rec.includes('persiste')) A.amber.push('El ST persiste al finalizar: verificar si se superaron los 6 minutos de recuperación (alto riesgo).');
            if (E.arrEsf.some(isComplexVA)) A.red.push('Arritmia ventricular compleja asociada a isquemia: alto riesgo ergométrico.');
        }
        if (['infra', 'supra'].map(id => st(E, id)).filter(Boolean).some(x => x.recup === 'acentua')) A.amber.push('El ST se acentúa en la recuperación: puede corresponder a agravamiento de la isquemia.');
        if (bInfra && infra) A.info.push('Hay infradesnivel basal: la magnitud de esfuerzo se mide desde la desviación basal (adicional).');
        avisosArr(E, A);
        if (pos) return { res: 'Positivo', reasons, A };
        if (nc) return { res: 'No concluyente', reasons, A };
        return { res: 'Negativo', reasons, A };
    }
    // Avisos propios de las arritmias inducidas (no entran al informe).
    function avisosArr(E, A) {
        E.arrEsf.forEach(ev => {
            if (ev.type === 'TVS') A.red.push('TV sostenida durante la prueba.');
            if ((ev.type === 'TVNS' || ev.type === 'TVS') && ev.morf === 'polimorfa') A.red.push('TV polimorfa con el esfuerzo: considerar TV polimórfica catecolaminérgica.');
            if (ev.type === 'TVNS') A.amber.push('TVNS: criterio de detención si se acompaña de síntomas o descompensación hemodinámica.');
            if (ev.type === 'FA') A.amber.push('FA / aleteo inducido por el esfuerzo (criterio de detención).');
            if (ev.type === 'TSV') A.amber.push('Taquicardia supraventricular durante la prueba.');
            if (ev.type === 'BCRI') A.amber.push('BCRI inducido: el ST posterior no es interpretable; puede corresponder a isquemia o a enfermedad de la rama (si aparece a FC alta, puede ser taquicárdico-dependiente).');
        });
    }

    // ══ Prosa (cuerpo, sin el rótulo "ECG basal:" / "ECG de esfuerzo:") ══
    function reposoBody(E) {
        const ritmoTxt = E.ritmo === 'otro' ? ((E.ritmoOtro || 'otro ritmo').toLowerCase()) : RITMOTXT[E.ritmo];
        const condAb = E.conduccion.map(id => condTxt(id, E)).filter(Boolean);
        const stbAb = E.stBasal.map(stbTxt).filter(Boolean);
        const qq = E.q.map(qTxt).filter(Boolean);
        const be = E.arrBasal.map(ev => evPhrase(ev, 'Reposo'));
        const cl = [];
        // Con marcapasos, BCRI o preexcitación la repolarización es secundaria: el
        // ECG no puede decir "sin alteraciones del ST-T" (auditoría 26/12/2026).
        const mp = E.ritmo === 'marcapasos';
        const stLimitado = mp || E.conduccion.includes('bcri') || E.conduccion.includes('wpw');
        const stTxt = stbAb.length ? joined(stbAb)
            : !stLimitado ? 'sin alteraciones del ST-T'
            : 'ST-T no valorable por ' + (mp ? 'el ritmo de marcapasos' : 'el trastorno de conducción');
        if (mp) { cl.push(ritmoTxt + (condAb.length ? ', con ' + joined(condAb) : '')); cl.push(stTxt); }
        else if (!condAb.length && !stbAb.length) cl.push(ritmoTxt + ', sin trastornos de la conducción ni alteraciones del ST-T');
        else { cl.push(ritmoTxt + ', ' + (condAb.length ? 'con ' + joined(condAb) : 'sin trastornos de la conducción')); cl.push(stTxt); }
        if (qq.length) cl.push(joined(qq));
        if (E.otrosBasal) cl.push(E.otrosBasal.replace(/\.*$/, ''));
        if (be.length) cl.push(be.join('; '));
        return cl.map(sentence).join('. ') + '.';
    }
    function esfuerzoBody(E) {
        const ste = E.stEsf.map(x => steTxt(x, E)).filter(Boolean);
        const ee = E.arrEsf.map(ev => evPhrase(ev, 'Esfuerzo'));
        const evo = E.arrBasal.map(evolPhrase).filter(Boolean);
        const parts = [];
        parts.push(ste.length ? ste.join('; ') : 'sin cambios significativos del ST-T respecto del basal');
        // Un estudio del diseño anterior guardó la descripción de arritmias en texto
        // libre: si está, manda sobre los eventos (como antes), y así sigue saliendo.
        if (E.libre) parts.push(E.libre.replace(/\.*$/, ''));
        else if (ee.length) parts.push(ee.join('; ') + (E.sintomatica ? ', con síntomas asociados' : ', sin síntomas asociados'));
        // Con arritmias basales que persistieron o aumentaron, "sin arritmias durante el
        // esfuerzo" se contradecía con la oración siguiente: lo que falta son las nuevas.
        else parts.push(evo.length ? 'sin arritmias nuevas durante el esfuerzo ni la recuperación'
                                   : 'sin arritmias durante el esfuerzo ni la recuperación');
        if (evo.length) parts.push(joined(evo));
        return parts.map(sentence).join('. ') + '.';
    }
    // Sólo la parte de arritmias (para el caso de conducción, que reemplaza el ST).
    function esfuerzoArritmias(E) {
        if (E.libre) return sentence(E.libre.replace(/\.*$/, '')) + '.';
        const ee = E.arrEsf.map(ev => evPhrase(ev, 'Esfuerzo'));
        if (!ee.length) return 'Sin arritmias.';
        return sentence(ee.join('; ') + (E.sintomatica ? ', con síntomas asociados' : ', sin síntomas asociados')) + '.';
    }

    // ══ Columnas de la planilla ══
    function columnas(E) {
        const main = st(E, 'infra') || st(E, 'supra') || null;
        return {
            q: E.q.map(qTxt).join('; '),
            arrBasal: E.arrBasal.map(ev => evPhrase(ev, 'Reposo')).join('; '),
            arrEsf: (E.libre || E.arrEsf.map(ev => evPhrase(ev, 'Esfuerzo')).join('; ')),
            aparicion: (main && main.apar) ? (APARL[main.apar] || '') : '',
            recuperacion: (main && main.recup) ? (RECUPL[main.recup] || '') : ''
        };
    }

    // ══ Lectores del estado canónico ══
    function estadoVivo() {
        const ritmo = $('ecg_ritmo') ? $('ecg_ritmo').value : 'sinusal';
        const condRows = COND.abnormal();
        const otra = condRows.find(r => r.d.id === 'otra');
        return {
            ritmo,
            ritmoOtro: $('ecg_ritmo_otro') ? $('ecg_ritmo_otro').value.trim() : '',
            conduccion: condRows.map(r => r.d.id),
            condOtra: otra && otra.ui ? otra.ui.v('t') : '',
            stBasal: STB.readState(),
            stBasalNoInterp: false,
            q: QS.readState(),
            arrBasal: readEvents('Reposo'),
            stEsf: STE.readState(),
            arrEsf: readEvents('Esfuerzo'),
            otrosBasal: $('ecg_otros_basal') ? $('ecg_otros_basal').value.trim() : '',
            sintomatica: $('arr_sintomas') ? $('arr_sintomas').value === 'sintomatica' : false,
            libre: $('ecg_arritmias') ? $('ecg_arritmias').value.trim() : ''
        };
    }
    function parseDeriv(s) {
        if (!s) return [];
        const toks = String(s).toUpperCase().replace(/AVR/g, 'aVR').replace(/AVL/g, 'aVL').replace(/AVF/g, 'aVF').split(/[^A-Za-z0-9]+/);
        const set = new Set();
        toks.forEach(t => { const m = ORDER.find(l => l.toUpperCase() === t.toUpperCase()); if (m) set.add(m); });
        return ORDER.filter(l => set.has(l));
    }
    function estadoLegacy() {
        const g = id => { const e = $(id); return e ? (e.type === 'checkbox' ? e.checked : e.value) : ''; };
        const condV = g('ecg_conduccion'), conduccion = [];
        if (condV === 'bcri') conduccion.push('bcri');
        else if (condV === 'preexcitacion') conduccion.push('wpw');
        else if (condV === 'bcrd') conduccion.push('bcrd');
        else if (condV === 'hbai') conduccion.push('hbai');
        else if (condV === 'hbpi') conduccion.push('hbpi');
        else if (condV === 'bcrd_hbai') { conduccion.push('bcrd'); conduccion.push('hbai'); }
        const sb = g('ecg_st_basal'), stBasal = []; let stBasalNoInterp = false;
        if (sb === 'hvi') stBasal.push({ id: 'hvi' });
        else if (sb === 'infra_basal') stBasal.push({ id: 'infra', mm: '1', leads: [] });
        else if (sb === 'repol') stBasal.push({ id: 'repol', leads: [] });
        else if (sb === 'no_interpretable') stBasalNoInterp = true;
        const tipo = g('ecg_st_tipo'), stEsf = [];
        if (tipo === 'infra') stEsf.push({ id: 'infra', morph: g('ecg_st_morfologia') || 'horizontal', mm: g('ecg_st_mm'), leads: parseDeriv(g('ecg_st_deriv')), apar: '', recup: '' });
        else if (tipo === 'supra') stEsf.push({ id: 'supra', mm: g('ecg_st_mm'), leads: parseDeriv(g('ecg_st_deriv')), apar: '', recup: '' });
        const arrEsf = [];
        if (g('arr_esv')) arrEsf.push({ type: 'ESV', freq: 'aisladas', pats: [] });
        if (g('arr_ev_mono')) arrEsf.push({ type: 'EV', freq: 'aisladas', morf: 'monomorfas', pats: [] });
        if (g('arr_ev_poli')) arrEsf.push({ type: 'EV', freq: 'aisladas', morf: 'polimorfas', pats: [] });
        if (g('arr_bigeminia')) arrEsf.push({ type: 'EV', freq: 'aisladas', morf: 'monomorfas', pats: ['bigeminia'] });
        if (g('arr_dupletas')) arrEsf.push({ type: 'EV', freq: 'aisladas', morf: 'monomorfas', pats: ['duplas'] });
        if (g('arr_tvns')) arrEsf.push({ type: 'TVNS', morf: 'monomorfa' });
        if (g('arr_fa_tsv')) arrEsf.push({ type: 'FA', fa: 'fibrilación auricular' });
        return {
            ritmo: g('ecg_ritmo') || 'sinusal', ritmoOtro: g('ecg_ritmo_otro'),
            conduccion, condOtra: '', stBasal, stBasalNoInterp, q: [], arrBasal: [], stEsf,
            arrEsf, otrosBasal: g('ecg_otros_basal'), sintomatica: g('arr_sintomas') === 'sintomatica', libre: g('ecg_arritmias')
        };
    }
    function tocado() {
        if (!built) return false;
        const ritmo = $('ecg_ritmo');
        if (ritmo && ritmo.value !== 'sinusal') return true;
        return !!(COND.abnormal().length || STB.abnormal().length || QS.abnormal().length || STE.abnormal().length ||
            readEvents('Reposo').length || readEvents('Esfuerzo').length);
    }
    function canonico() { return tocado() ? estadoVivo() : estadoLegacy(); }

    // ══ Selector de derivaciones (teclado + ratón) ══
    function makeCombo(label, leads, sel) {
        const w = el('div', '', `<label>${label}</label><div class="ecg-lead-combo"><button type="button" class="ecg-lead-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="${label}"><span class="ecg-lead-summary">Seleccionar…</span><span class="ecg-caret">▾</span></button><div class="ecg-lead-popup hidden-ecg" role="listbox" aria-multiselectable="true">${leads.map(l => `<button type="button" class="ecg-lead-option" role="option" aria-selected="false" tabindex="-1">${l}</button>`).join('')}</div></div>`);
        const box = w.querySelector('.ecg-lead-combo'), trig = w.querySelector('.ecg-lead-trigger'), pop = w.querySelector('.ecg-lead-popup'), sum = w.querySelector('.ecg-lead-summary'), opts = [...w.querySelectorAll('.ecg-lead-option')];
        const stt = { open: false, active: 0 };
        function paint() { pop.classList.toggle('hidden-ecg', !stt.open); trig.setAttribute('aria-expanded', String(stt.open)); const ch = leads.filter(l => sel.has(l)); sum.textContent = ch.length ? ch.join(' · ') : 'Seleccionar…'; opts.forEach((o, i) => { o.classList.toggle('is-active', stt.open && i === stt.active); o.setAttribute('aria-selected', String(sel.has(leads[i]))); }); if (stt.open) try { opts[stt.active].scrollIntoView({ block: 'nearest' }); } catch (e) { } }
        function setOpen(v) { if (v) combos.forEach(c => c !== api && c.close()); stt.open = v; paint(); }
        function toggle(i) { const l = leads[i]; sel.has(l) ? sel.delete(l) : sel.add(l); paint(); onChange(); }
        trig.addEventListener('click', () => setOpen(!stt.open));
        trig.addEventListener('keydown', ev => {
            if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (!stt.open) { setOpen(true); stt.active = ev.key === 'ArrowDown' ? 0 : leads.length - 1; } else stt.active = (stt.active + (ev.key === 'ArrowDown' ? 1 : -1) + leads.length) % leads.length; paint(); return; }
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (!stt.open) setOpen(true); else toggle(stt.active); return; }
            if (ev.key === 'Escape' && stt.open) { ev.preventDefault(); setOpen(false); }
            if (ev.key === 'Tab' && stt.open) setOpen(false);
        });
        opts.forEach((o, i) => o.addEventListener('click', ev => { ev.preventDefault(); stt.active = i; toggle(i); trig.focus(); }));
        const api = { box, close() { if (stt.open) { stt.open = false; paint(); } }, paint, gone: () => !d.body.contains(box) };
        combos.push(api); paint(); return { w, api };
    }
    function leadPicker(host) {
        const sel = new Set(), g = el('div', 'ecg-leads-grid');
        const a = makeCombo('Derivaciones de miembros', LIMB, sel), b = makeCombo('Derivaciones precordiales', CHEST, sel);
        g.append(a.w, b.w); host.append(g);
        return { get: () => ORDER.filter(l => sel.has(l)), set: arr => { sel.clear(); (arr || []).forEach(l => sel.add(l)); a.api.paint(); b.api.paint(); } };
    }

    // ══ Campos de detalle de cada hallazgo ══
    function fieldSel(label, opts, def) { const w = el('div', '', `<label>${label}</label><select>${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`); const s = w.querySelector('select'); if (def !== undefined) s.value = def; return { w, s, lab: w.querySelector('label') }; }
    function fieldTxt(label, ph) { const w = el('div', 'ecg-span2', `<label>${label}</label><input type="text" placeholder="${ph || ''}"></div>`); return { w, i: w.querySelector('input') }; }
    function builder(cfg) {
        return box => {
            const g = el('div', 'ecg-det-grid'); box.append(g); const ui = { _f: {} };
            if (cfg.text) { const f = fieldTxt(cfg.text, cfg.ph); g.append(f.w); ui._f.t = f; }
            if (cfg.morph) { const f = fieldSel('Morfología', MORPH, 'horizontal'); g.append(f.w); ui._f.morph = f; }
            if (cfg.mm) { const f = fieldSel('Magnitud (mm)', MM, cfg.mm); g.append(f.w); ui._f.mm = f; }
            if (cfg.apar) { const f = fieldSel('Aparición', APAR, ''); g.append(f.w); ui._f.apar = f; }
            if (cfg.recup) { const f = fieldSel('Recuperación del ST', RECUP, ''); g.append(f.w); ui._f.recup = f; }
            if (cfg.leads) { const h = el('div', 'ecg-span2'); g.append(h); ui.lp = leadPicker(h); }
            ui.has = k => k === 'leads' ? !!ui.lp : !!ui._f[k];
            ui.v = k => ui._f[k] ? (ui._f[k].s ? ui._f[k].s.value : ui._f[k].i.value.trim()) : '';
            ui.set = (k, val) => { const f = ui._f[k]; if (!f) return; if (f.s) f.s.value = String(val); else f.i.value = val; };
            ui.leads = () => ui.lp ? ui.lp.get() : [];
            ui.mmLabel = () => ui._f.mm ? ui._f.mm.lab : null;
            return ui;
        };
    }

    // ══ Lista de hallazgos: un desplegable por fila + «Agregar» ══
    function findingList(host, defs) {
        const byId = Object.fromEntries(defs.map(dd => [dd.id, dd])), def0 = defs.find(dd => dd.isDefault);
        const rowsBox = el('div', 'ecg-frows'), addBtn = el('button', 'ecg-addrow', '+ Agregar'); addBtn.type = 'button';
        host.append(rowsBox, addBtn);
        const rows = [];
        const optsHTML = '<option value="">— elegir —</option>' + defs.map(dd => `<option value="${dd.id}">${dd.label}</option>`).join('');
        function makeRow(val) {
            const r = { el: el('div', 'ecg-frow') };
            r.sel = el('select', 'ecg-fsel', optsHTML); r.det = el('div', 'ecg-fdet hidden-ecg');
            r.del = el('button', 'ecg-fdel', '×'); r.del.type = 'button'; r.del.tabIndex = -1; r.del.title = 'Quitar'; r.del.setAttribute('aria-label', 'Quitar hallazgo');
            r.el.append(r.sel, r.det, r.del); rowsBox.append(r.el); rows.push(r);
            r.sel.value = val; apply(r);
            r.sel.addEventListener('change', () => { apply(r); onChange(); });
            r.del.addEventListener('click', () => { remove(r); onChange(); });
            return r;
        }
        function apply(r) {
            const dd = byId[r.sel.value] || null; r.d = dd; r.det.replaceChildren(); r.ui = null;
            if (dd && dd.build) r.ui = dd.build(r.det);
            r.det.classList.toggle('hidden-ecg', !r.ui);
            if (dd) rows.filter(o => o !== r && o.d && (dd.exclusive || o.d.exclusive)).forEach(o => remove(o));
            paintDel();
        }
        function remove(r) { if (rows.length === 1) { r.sel.value = def0 ? def0.id : ''; apply(r); return; } r.el.remove(); rows.splice(rows.indexOf(r), 1); paintDel(); }
        function paintDel() { rows.forEach(r => r.del.classList.toggle('hidden-ecg', rows.length === 1 && (!r.d || r.d === def0))); }
        addBtn.addEventListener('click', () => { const r = makeRow(''); r.sel.focus(); onChange(); });
        makeRow(def0 ? def0.id : '');
        const active = () => rows.filter(r => r.d);
        function readOne(r) {
            const o = { id: r.d.id };
            if (r.ui) { ['mm', 'morph', 'apar', 'recup'].forEach(k => { if (r.ui.has(k)) o[k] = r.ui.v(k); }); if (r.ui.has('t')) o.texto = r.ui.v('t'); if (r.ui.lp) o.leads = r.ui.leads(); }
            return o;
        }
        return {
            host, active,
            abnormal: () => active().filter(r => !r.d.isDefault),
            readState() { return this.abnormal().map(readOne); },
            setState(items) {
                while (rows.length > 1) { rows[rows.length - 1].el.remove(); rows.pop(); }
                rows[0].sel.value = def0 ? def0.id : ''; apply(rows[0]);
                (items || []).forEach((it, i) => {
                    const r = i === 0 ? rows[0] : makeRow('');
                    r.sel.value = it.id; apply(r);
                    if (r.ui) {
                        ['mm', 'morph', 'apar', 'recup'].forEach(k => { if (it[k] != null) r.ui.set(k, it[k]); });
                        if (it.texto != null) r.ui.set('t', it.texto);
                        if (it.leads && r.ui.lp) r.ui.lp.set(it.leads);
                    }
                });
                paintDel();
            },
            reset() { this.setState([]); }
        };
    }

    // ══ Eventos de arritmia ══
    function selHTML(cls, label, opts) { return `<div><label>${label}</label><select class="${cls}">${opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`; }
    function addEvent(type, phase, data) {
        const host = $(phase === 'Reposo' ? 'ecgx_eventosBasal' : 'ecgx_eventos');
        if (!host) return null;
        const e = el('div', 'ecg-event'); e.dataset.type = type; e.dataset.phase = phase;
        let f = '';
        if (type === 'EV' || type === 'ESV') f += selHTML('arrfreq', 'Frecuencia', [['aisladas', 'Aisladas'], ['frecuentes', 'Frecuentes']]);
        if (type === 'EV' || type === 'TVNS' || type === 'TVS') f += selHTML('arrmorf', 'Morfología', type === 'EV' ? [['monomorfas', 'Monomorfas'], ['polimorfas', 'Polimorfas']] : [['monomorfa', 'Monomorfa'], ['polimorfa', 'Polimorfa']]);
        if (type === 'TVNS') f += selHTML('arrlat', 'Duración', [['', 'Sin dato'], ['de 3 a 5 latidos', '3 a 5 latidos'], ['de 6 a 10 latidos', '6 a 10 latidos'], ['de más de 10 latidos', 'Más de 10 latidos']]);
        if (type === 'FA') f += selHTML('arrfa', 'Tipo', [['fibrilación auricular', 'Fibrilación auricular'], ['aleteo auricular', 'Aleteo auricular']]);
        if (type === 'BCRI') f += `<div><label>FC de aparición (lpm, opcional)</label><input type="number" class="arrfc" min="40" max="250" placeholder="Ej.: 140"></div>`;
        if (PAT[type]) f += `<div class="ecg-span2"><label>Patrones asociados (combinables; flechas ← →, Enter)</label><div class="ecg-arrchips pats">${PAT[type].map(([id, l]) => `<button type="button" class="ecg-arrchip" data-p="${id}" aria-pressed="false">${l}</button>`).join('')}</div></div>`;
        // Qué hicieron las basales con el esfuerzo se carga en la sección de esfuerzo,
        // que es cuando se mira (Lucas, 11/11/2026): ver evolHost() más abajo.
        if (phase === 'Reposo') { /* sin campos de esfuerzo acá */ }
        else if (type !== 'BCRI') f += selHTML('arrplace', 'Momento', [['esfuerzo', 'Solo esfuerzo'], ['ambos', 'Esfuerzo y recuperación'], ['recuperacion', 'Solo recuperación']]) + selHTML('arrstage', 'Etapa (opcional)', [['', 'Sin dato'], ['I', 'I'], ['II', 'II'], ['III', 'III'], ['IV', 'IV'], ['V', 'V'], ['VI', 'VI'], ['VII', 'VII'], ['max', 'Máximo esfuerzo']]);
        e.innerHTML = `<div class="ecg-event-row"><span class="ecg-event-title">${TITLE[type]}<span class="ecg-arr-context">${phase === 'Reposo' ? 'Basal' : 'Esfuerzo / recuperación'}</span></span><button type="button" class="ecg-remove" tabindex="-1">Quitar</button></div><div class="ecg-det-grid" style="margin-top:0.6rem">${f}</div>`;
        if (phase === 'Reposo') {
            const hostEvol = $('ecgx_evolBasal');
            if (hostEvol) {
                const wrap = el('div', 'ecg-evol-item');
                wrap.innerHTML = selHTML('arrevol', `${TITLE[type]} basales, con el esfuerzo`,
                    [['', 'Sin dato'], ['desaparecen', 'Desaparecen'], ['persisten', 'Persisten'], ['aumentan', 'Aumentan']]);
                hostEvol.append(wrap);
                e._evol = wrap;
                pintarEvolBasal();
            }
        }
        e.querySelector('.ecg-remove').addEventListener('click', () => {
            if (e._evol) e._evol.remove();
            e.remove(); pintarEvolBasal(); onChange();
        });
        const chips = e.querySelector('.pats');
        if (chips) {
            chips.addEventListener('click', ev => { const b = ev.target.closest('.ecg-arrchip'); if (!b) return; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); onChange(); });
            chips.addEventListener('keydown', ev => { if (!['ArrowLeft', 'ArrowRight'].includes(ev.key)) return; const b = [...chips.querySelectorAll('.ecg-arrchip')], i = b.indexOf(d.activeElement); if (i < 0) return; ev.preventDefault(); b[(i + (ev.key === 'ArrowLeft' ? -1 : 1) + b.length) % b.length].focus(); });
        }
        host.append(e);
        if (data) {
            const set = (cls, val) => { const x = e.querySelector('.' + cls); if (x && val != null) x.value = val; };
            set('arrfreq', data.freq); set('arrmorf', data.morf); set('arrlat', data.lat); set('arrfa', data.fa);
            set('arrfc', data.fc); set('arrplace', data.place); set('arrstage', data.stage);
            if (e._evol && data.evol != null) e._evol.querySelector('.arrevol').value = data.evol;
            (data.pats || []).forEach(p => { const b = e.querySelector('.pats .ecg-arrchip[data-p="' + p + '"]'); if (b) b.setAttribute('aria-pressed', 'true'); });
        }
        return e;
    }
    // El bloque "Las basales con el esfuerzo" sólo se ve si hay arritmias basales.
    function pintarEvolBasal() {
        const host = $('ecgx_evolBasal');
        const caja = $('ecgx_evolBasalCaja');
        if (caja && host) caja.hidden = !host.children.length;
    }
    function readEvents(phase) {
        const host = $(phase === 'Reposo' ? 'ecgx_eventosBasal' : 'ecgx_eventos');
        if (!host) return [];
        const q = (e, c) => { const x = e.querySelector('.' + c); return x ? x.value.trim() : ''; };
        return [...host.querySelectorAll('.ecg-event')].map(e => {
            const t = e.dataset.type;
            const ev = { type: t };
            if (t === 'EV' || t === 'ESV') ev.freq = q(e, 'arrfreq');
            if (t === 'EV' || t === 'TVNS' || t === 'TVS') ev.morf = q(e, 'arrmorf');
            if (t === 'TVNS') ev.lat = q(e, 'arrlat');
            if (t === 'FA') ev.fa = q(e, 'arrfa');
            if (t === 'BCRI') ev.fc = q(e, 'arrfc');
            if (PAT[t]) ev.pats = [...e.querySelectorAll('.pats .ecg-arrchip[aria-pressed="true"]')].map(b => b.dataset.p);
            if (phase === 'Reposo') ev.evol = e._evol ? e._evol.querySelector('.arrevol').value.trim() : '';
            else if (t !== 'BCRI') { ev.place = q(e, 'arrplace'); ev.stage = q(e, 'arrstage'); }
            return ev;
        });
    }

    // ══ Definiciones de los apartados ══
    function defineLists() {
        COND = findingList($('ecgx_condList'), [
            { id: 'sin', label: 'Sin trastornos de conducción', isDefault: true, exclusive: true },
            { id: 'bav1', label: 'BAV 1° grado' }, { id: 'bcrd', label: 'BCRD' }, { id: 'bird', label: 'BIRD' },
            { id: 'bcri', label: 'BCRI' }, { id: 'hbai', label: 'HBAI' }, { id: 'hbpi', label: 'HBPI' },
            { id: 'wpw', label: 'Preexcitación (WPW)' }, { id: 'inesp', label: 'Trastorno inespecífico' },
            { id: 'otra', label: 'Otra', build: builder({ text: '¿Cuál?', ph: 'Ej.: bloqueo AV 2° grado Mobitz I' }) }
        ]);
        STB = findingList($('ecgx_stbList'), [
            { id: 'sinalt', label: 'Sin alteraciones significativas', isDefault: true, exclusive: true },
            { id: 'infra', label: 'Infradesnivel del ST', build: builder({ mm: '1', leads: true }), needLeads: true },
            { id: 'supra', label: 'Supradesnivel del ST', build: builder({ mm: '1', leads: true }), needLeads: true },
            { id: 'tneg', label: 'Ondas T negativas', build: builder({ leads: true }), needLeads: true },
            { id: 'tbif', label: 'Ondas T bifásicas (+/−)', build: builder({ leads: true }), needLeads: true },
            { id: 'tapl', label: 'Ondas T aplanadas', build: builder({ leads: true }), needLeads: true },
            { id: 'rect', label: 'Rectificación del ST', build: builder({ leads: true }), needLeads: true },
            { id: 'repol', label: 'Alteraciones inespecíficas de la repolarización' },
            { id: 'hvi', label: 'HVI con sobrecarga sistólica' },
            { id: 'dig', label: 'Efecto digitálico' },
            { id: 'rp', label: 'Repolarización precoz', build: builder({ leads: true }) }
        ]);
        QS = findingList($('ecgx_qList'), [
            { id: 'none', label: 'Sin hallazgos', isDefault: true, exclusive: true },
            { id: 'q', label: 'Ondas Q patológicas', build: builder({ leads: true }), needLeads: true },
            { id: 'qs', label: 'Complejos QS', build: builder({ leads: true }), needLeads: true },
            { id: 'sec', label: 'Imagen sugestiva de secuela eléctrica', build: builder({ leads: true }), needLeads: true },
            { id: 'r', label: 'Pobre progresión de onda R', build: builder({ leads: true }) }
        ]);
        STE = findingList($('ecgx_steList'), [
            { id: 'sin', label: 'Sin cambios significativos respecto del basal', isDefault: true, exclusive: true },
            { id: 'infra', label: 'Infradesnivel del ST', build: builder({ morph: true, mm: '2', apar: true, recup: true, leads: true }), needLeads: true },
            { id: 'supra', label: 'Supradesnivel del ST', build: builder({ mm: '2', apar: true, recup: true, leads: true }), needLeads: true },
            { id: 'avr', label: 'Supradesnivel en aVR', build: builder({ mm: '1' }) },
            { id: 'pseudo', label: 'Pseudonormalización de ondas T', build: builder({ leads: true }), needLeads: true },
            { id: 'basal', label: 'Persisten cambios basales sin modificación', exclusive: true },
            { id: 'otro', label: 'Otros cambios', build: builder({ text: 'Describir', ph: 'Ej.: ondas T picudas en precordiales', leads: true }) },
            { id: 'art', label: 'No interpretable por artefactos', exclusive: true }
        ]);
    }

    // ══ Espejo hacia los campos del modelo anterior ══
    function setV(id, val) {
        const e = $(id); if (!e) return;
        if (e.type === 'checkbox') { e.checked = !!val; }
        else if (e.value !== String(val)) { e.value = String(val); }
    }
    function syncLegacy() {
        if (!built) return;
        sincronizando = true;
        const E = estadoVivo();
        let cond = 'ninguno';
        if ($('ecg_ritmo') && $('ecg_ritmo').value === 'marcapasos') cond = 'marcapasos';
        else if (E.conduccion.includes('bcri')) cond = 'bcri';
        else if (E.conduccion.includes('wpw')) cond = 'preexcitacion';
        else if (E.conduccion.includes('bcrd') && E.conduccion.includes('hbai')) cond = 'bcrd_hbai';
        else if (E.conduccion.includes('bcrd')) cond = 'bcrd';
        else if (E.conduccion.includes('hbai')) cond = 'hbai';
        else if (E.conduccion.includes('hbpi')) cond = 'hbpi';
        const condEl = $('ecg_conduccion');
        if (condEl && condEl.value !== cond) { condEl.value = cond; condEl.dispatchEvent(new Event('change', { bubbles: true })); }
        let sb = 'normal';
        if (E.stBasalNoInterp) sb = 'no_interpretable';
        else if (E.stBasal.some(x => x.id === 'hvi')) sb = 'hvi';
        else if (E.stBasal.some(x => x.id === 'infra')) sb = 'infra_basal';
        else if (E.stBasal.length) sb = 'repol';
        setV('ecg_st_basal', sb);
        const main = E.stEsf.find(x => x.id === 'infra') || E.stEsf.find(x => x.id === 'supra') || null;
        if (main && main.id === 'infra') { setV('ecg_st_tipo', 'infra'); setV('ecg_st_morfologia', main.morph || 'horizontal'); setV('ecg_st_mm', main.morph === 'ascendente_rapido' ? '' : (main.mm || '')); setV('ecg_st_deriv', (main.leads || []).join(', ')); }
        else if (main && main.id === 'supra') { setV('ecg_st_tipo', 'supra'); setV('ecg_st_morfologia', ''); setV('ecg_st_mm', main.mm || ''); setV('ecg_st_deriv', (main.leads || []).join(', ')); }
        else { setV('ecg_st_tipo', ''); setV('ecg_st_morfologia', ''); setV('ecg_st_mm', ''); setV('ecg_st_deriv', ''); }
        setV('ecg_st_aparicion', main ? (APARL[main.apar] || '') : '');
        setV('ecg_st_resolucion', main ? (RECUPL[main.recup] || '') : '');
        const flags = { arr_esv: false, arr_ev_mono: false, arr_ev_poli: false, arr_bigeminia: false, arr_dupletas: false, arr_tvns: false, arr_fa_tsv: false, arr_aumenta: false };
        E.arrEsf.forEach(ev => {
            if (ev.type === 'ESV') flags.arr_esv = true;
            if (ev.type === 'EV') { if (ev.morf === 'polimorfas') flags.arr_ev_poli = true; else flags.arr_ev_mono = true; if ((ev.pats || []).some(p => p === 'bigeminia' || p === 'trigeminia')) flags.arr_bigeminia = true; if ((ev.pats || []).some(p => p === 'duplas' || p === 'tripletas')) flags.arr_dupletas = true; }
            if (ev.type === 'TVNS' || ev.type === 'TVS') flags.arr_tvns = true;
            if (ev.type === 'FA' || ev.type === 'TSV') flags.arr_fa_tsv = true;
        });
        E.arrBasal.forEach(ev => { if (ev.evol === 'aumentan') flags.arr_aumenta = true; });
        Object.entries(flags).forEach(([id, val]) => setV(id, val));
        const place = (E.arrEsf.find(ev => ev.place) || {}).place || '';
        setV('arr_momento', place === 'recuperacion' ? 'recuperacion' : place === 'ambos' ? 'ambos' : place ? 'esfuerzo' : '');
        sincronizando = false;
    }

    function onChange() {
        if (!built) return;
        const ritmo = $('ecg_ritmo');
        if (ritmo) { const box = $('ecg_ritmo_otro_box'); if (box) box.classList.toggle('hidden-ecg', ritmo.value !== 'otro'); }
        const stbInfra = STB.abnormal().some(r => r.d.id === 'infra');
        STE.active().forEach(r => {
            if (r.d && r.d.id === 'infra' && r.ui && r.ui._f && r.ui._f.mm) {
                // El rápidamente ascendente no pide magnitud (respuesta fisiológica).
                const rapido = r.ui.v('morph') === 'ascendente_rapido';
                r.ui._f.mm.w.classList.toggle('hidden-ecg', rapido);
                if (r.ui.mmLabel()) r.ui.mmLabel().textContent = stbInfra ? 'Magnitud adicional respecto del basal (mm)' : 'Magnitud (mm)';
            }
        });
        if (silencioso) return;
        syncLegacy();
        if (typeof avisarArritmias === 'function') avisarArritmias();
        if (typeof refrescarDeducidos === 'function') refrescarDeducidos();
    }

    // ══ Serialización para el borrador ══
    function serialize() { return built ? estadoVivo() : null; }
    function aplicar(E) {
        if (!built || !E) return;
        silencioso = true;
        setV('ecg_ritmo', E.ritmo || 'sinusal'); setV('ecg_ritmo_otro', E.ritmoOtro || '');
        COND.setState((E.conduccion || []).map(id => id === 'otra' ? { id, texto: E.condOtra } : { id }));
        STB.setState(E.stBasal || []); QS.setState(E.q || []); STE.setState(E.stEsf || []);
        const eb = $('ecgx_eventosBasal'); if (eb) eb.replaceChildren();
        const ee = $('ecgx_eventos'); if (ee) ee.replaceChildren();
        const ev0 = $('ecgx_evolBasal'); if (ev0) ev0.replaceChildren();
        pintarEvolBasal();
        (E.arrBasal || []).forEach(ev => addEvent(ev.type, 'Reposo', ev));
        (E.arrEsf || []).forEach(ev => addEvent(ev.type, 'Esfuerzo', ev));
        setV('ecg_otros_basal', E.otrosBasal || ''); setV('ecg_arritmias', E.libre || '');
        setV('arr_sintomas', E.sintomatica ? 'sintomatica' : 'asintomatica');
        silencioso = false;
        onChange();
    }
    function reset() {
        if (!built) return;
        silencioso = true;
        setV('ecg_ritmo', 'sinusal'); setV('ecg_ritmo_otro', '');
        COND.reset(); STB.reset(); QS.reset(); STE.reset();
        const eb = $('ecgx_eventosBasal'); if (eb) eb.replaceChildren();
        const ee = $('ecgx_eventos'); if (ee) ee.replaceChildren();
        const ev0 = $('ecgx_evolBasal'); if (ev0) ev0.replaceChildren();
        pintarEvolBasal();
        // Las tarjetas de ECG vuelven a quedar desplegadas (las usa el médico, no la técnica).
        [$('ecgx_condList'), $('ecgx_steList')].forEach(c => { const dt = c && c.closest('details'); if (dt) dt.open = true; });
        silencioso = false;
        onChange();
    }

    // Cuando una casilla de antecedente cambia ecg_conduccion/ecg_ritmo, el bloque
    // visible lo adopta para no quedar desfasado. Guardado contra bucles con el espejo.
    function adoptarConduccion() {
        if (!built || sincronizando) return;
        const v = ($('ecg_conduccion') || {}).value || 'ninguno';
        const map = { bcri: ['bcri'], preexcitacion: ['wpw'], bcrd: ['bcrd'], hbai: ['hbai'], hbpi: ['hbpi'], bcrd_hbai: ['bcrd', 'hbai'], marcapasos: [], ninguno: [] };
        silencioso = true;
        COND.setState((map[v] || []).map(id => ({ id })));
        silencioso = false;
    }

    function init() {
        if (built || !$('ecgx_condList')) return;
        defineLists();
        built = true;
        d.querySelectorAll('[data-ecg-add]').forEach(b => b.addEventListener('click', () => { const e = addEvent(b.dataset.ecgAdd, b.dataset.ecgPhase); onChange(); if (e) { const first = e.querySelector('select,input') || e.querySelector('.ecg-remove'); if (first) try { first.focus(); } catch (x) { } } }));
        ['ecg_ritmo', 'ecg_ritmo_otro', 'arr_sintomas', 'ecg_arritmias', 'ecg_otros_basal'].forEach(id => { const e = $(id); if (e) ['change', 'input'].forEach(ev => e.addEventListener(ev, onChange)); });
        // Listener delegado en cada apartado: los controles de detalle (morfología, mm,
        // aparición, recuperación, y los selects de cada evento de arritmia) se crean al
        // vuelo y no tienen listener propio; así cualquier cambio dispara onChange, que
        // sincroniza los campos del modelo anterior y actualiza la pantalla.
        ['ecgx_condList', 'ecgx_stbList', 'ecgx_qList', 'ecgx_steList', 'ecgx_eventosBasal', 'ecgx_eventos', 'ecgx_evolBasal']
            .forEach(id => { const host = $(id); if (host) ['change', 'input'].forEach(ev => host.addEventListener(ev, onChange)); });
        const condEl = $('ecg_conduccion'); if (condEl) condEl.addEventListener('change', adoptarConduccion);
        d.addEventListener('click', e => combos.forEach(c => { if (!c.box.contains(e.target)) c.close(); }));
        onChange();
    }

    return {
        init, canonico, tocado, clasificar, reposoBody, esfuerzoBody, esfuerzoArritmias,
        columnas, serialize, aplicar, reset, estadoVivo, estadoLegacy,
        avisos: E => { const c = clasificar(E, {}); return c.A; }
    };
})();
if (typeof window !== 'undefined') window.ECGmod = ECGmod;

// ── Capa 1: recolector de hechos ──────────────
// Devuelve un objeto plano, sin una sola palabra de informe.
function recolectarHallazgos() {
    const H = {};
    const edad = parseInt(v('edad')) || 0;

    H.edad = edad;
    H.sexo = document.getElementById('sexo').value;
    H.carga = v('ej_carga');
    H.duracion = v('ej_duracion');
    H.causaDetencion = document.getElementById('ej_causa_detencion').value;
    H.causaDetencionTxt = CAUSA_PROSA[H.causaDetencion] || 'criterio médico';
    H.ventana = document.getElementById('ventana').value;
    H.ventanaTxt = textoSelect('ventana').toLowerCase();
    H.betabloqueante = document.getElementById('ant_betabloq').checked;
    // Diltiazem, verapamilo o ivabradina: frenan la FC igual que el betabloqueo. La
    // planilla sigue leyendo sólo el betabloqueo; la lógica mira `frenoFC`.
    H.cronoNegativo = !!(document.getElementById('ant_crononeg') || {}).checked;
    H.frenoFC = H.betabloqueante || H.cronoNegativo;
    H.frenoFCTxt = H.betabloqueante && H.cronoNegativo ? 'betabloqueante y cronotrópico negativo'
        : H.cronoNegativo ? 'cronotrópico negativo' : 'betabloqueante';
    H.digoxina = !!(document.getElementById('ant_digoxina') || {}).checked;
    H.fibrilacionAuricular = enFibrilacionAuricular();

    // ── Antecedentes ──
    // No llegaban al informe: se cargaban y el que lee no sabía en qué contexto estaba
    // interpretando el estudio. Los vasos tratados importan especialmente: isquemia en
    // un territorio ya revascularizado se lee como reestenosis, no como lesión nueva.
    H.antecedentes = ANTECEDENTES_PROSA.filter(a => {
        const el = document.getElementById(a.id);
        return el && el.checked;
    }).map(a => a.txt);
    H.antHta = document.getElementById('ant_hta').checked;
    H.atcVasos = [
        { id: 'atc_da', t: 'DA' }, { id: 'atc_cd', t: 'CD' }, { id: 'atc_cx', t: 'Cx' }
    ].filter(v => { const el = document.getElementById(v.id); return el && el.checked; }).map(v => v.t);
    H.atcAnio = v('atc_anio');
    H.crmAnio = v('crm_anio');
    H.antOtros = normalizarTexto(v('ant_otros'));

    H.indicacion = document.getElementById('indicacion').value;
    H.indicacionTxt = H.indicacion ? textoSelect('indicacion') : '';
    H.indicacionAclaracion = normalizarTexto((v('indicacion_aclaracion') || '').replace(/\s+/g, ' ').trim());
    H.indicacionLibre = normalizarTexto(v('indicacion_libre'));
    H.contraste = document.getElementById('contraste_usado').value;
    H.conclusionLibre = '';   // conclusión libre retirada (18/11/2026): sólo desarrollo automático

    // Hemodinamia
    H.fcBasal = num('esf_basal_fc');
    H.fcPico  = num('esf_max_fc');
    H.fcRec   = num('esf_rec_fc');
    H.tasBasal = num('esf_basal_tas');
    H.tadBasal = num('esf_basal_tad');
    H.tasPico  = num('esf_max_tas');
    // 140/90 ya es hipertensión: el dato es del paciente, no sólo de la prueba
    H.basalElevada = H.tasBasal >= 140 || H.tadBasal >= 90;
    H.taBasal = taFila('basal');
    H.taPico  = taFila('max');
    H.dobleProducto = (H.fcPico > 0 && H.tasPico > 0) ? H.fcPico * H.tasPico : 0;
    H.fcMaxPredicha = edad > 0 ? 220 - edad : 0;
    H.pctFCmax = (H.fcMaxPredicha > 0 && H.fcPico > 0) ? Math.round(H.fcPico / H.fcMaxPredicha * 100) : 0;
    H.fcSuboptima = H.pctFCmax > 0 && H.pctFCmax < 85;
    H.hrr1 = (H.fcPico > 0 && H.fcRec > 0) ? H.fcPico - H.fcRec : null;
    H.indiceCronotropico = (H.fcBasal > 0 && H.fcMaxPredicha > H.fcBasal && H.fcPico > 0)
        ? (H.fcPico - H.fcBasal) / (H.fcMaxPredicha - H.fcBasal) : null;
    H.reservaFC = (H.fcBasal > 0 && H.fcPico > 0) ? H.fcPico / H.fcBasal : null;
    H.hrr1Lenta = H.hrr1 !== null && H.hrr1 >= 0 && H.hrr1 <= 12;
    H.recuperacion = valorRecuperacion();

    const deltaTAS = (H.tasBasal > 0 && H.tasPico > 0) ? H.tasPico - H.tasBasal : null;
    H.hipotension  = deltaTAS !== null && deltaTAS <= -10;
    H.hipertension = H.tasPico >= 210 && !H.hipotension;

    // Adquisición post-esfuerzo
    H.segImagen = num('ej_seg_img');
    H.fcImagen  = num('ej_fc_img');
    H.pctFCadq  = (H.fcPico > 0 && H.fcImagen > 0) ? Math.round(H.fcImagen / H.fcPico * 100) : 0;
    H.adquisicionTardia = H.pctFCadq > 0 && H.pctFCadq < 85;

    // Capacidad funcional
    H.mets = num('ej_mets');
    H.capacidadFuncional = categoriaMETs(H.mets);
    const metsPred = metsPredichos(edad, H.sexo);
    H.pctMets = (H.mets > 0 && metsPred) ? Math.round((H.mets / metsPred) * 100) : null;
    // Respuesta al esfuerzo alterada (Lucas, 02/12/2026): se califica el dato en
    // Esfuerzo y la conclusión dice qué significa, sin pronóstico.
    H.capacidadReducida = H.mets > 0 && (H.mets < 5 || (H.pctMets !== null && H.pctMets < 85));

    // Función ventricular
    H.feyReposo = num('fevi_reposo');
    H.feyEstres = num('fevi_pico');
    H.caidaFey = H.feyReposo > 0 && H.feyEstres > 0 && H.feyEstres < H.feyReposo;

    // Diastólico
    // Grado de función diastólica en reposo. Se lee del CAMPO y no del algoritmo, así
    // una corrección manual pesa igual que la deducción.
    H.diastGrado = document.getElementById('diast_grado').value;
    H.geometriaVI = document.getElementById('geometria_vi').value;
    // EAo severa asintomática: sólo se arma el bloque si el módulo está en uso
    // ── Valvulopatía de base, estructurada ──
    // Estructurada y no en texto libre: con texto libre no hay forma de contar
    // cuántas EAo bicúspides se hicieron en el año.
    H.valvTipo = v('valv_tipo');
    H.valvTipoTxt = H.valvTipo ? textoSelect('valv_tipo') : '';
    H.valvSeveridad = v('valv_severidad');
    H.valvSeveridadTxt = H.valvSeveridad ? textoSelect('valv_severidad').toLowerCase() : '';
    // La casilla manda; el selector viejo sólo sostiene lo guardado antes del cambio.
    H.valvBicuspide = (document.getElementById('ant_bicuspide') || {}).checked
        ? 'si' : v('valv_bicuspide');

    H.eaoEj = datosEAoEjercicio();
    H.eaoEjVeredicto = document.getElementById('eaoej_veredicto').value;
    H.eaoEjEnUso = moduloEAoEnUso();
    // La EAo moderada es otro escenario: los cortes validados —el salto del
    // gradiente, sobre todo— salen de series de EAo SEVERA asintomática. Se señala
    // para no aplicarlos como si valieran igual.
    H.eaoModerada = H.indicacion === 'eao_moderada' || H.valvSeveridad === 'moderada';

    // ── Progresión respecto del estudio previo ──
    H.progresion = datosProgresion();

    // ── Notas privadas: NO van al informe ni a la planilla ──
    // Se leen sólo para dejar constancia de que existen; su contenido no se usa.
    H.hayNotasPrivadas = !!normalizarTexto(v('notas_privadas'));
    // Viabilidad
    H.viabEnUso = moduloViabilidadEnUso();
    H.viabRespuesta = document.getElementById('viab_respuesta').value;
    H.viabSegDisfunc = num('viab_seg_disfunc') || null;
    H.viabSegMejora = num('viab_seg_mejora') || null;
    H.viabGrosor = num('viab_grosor_mm') || null;
    const G = medidasVI();
    H.imvi = G.imvi;
    H.rwt = G.rwt;
    // Dimensiones, espesores y presión pulmonar: el cuadro de Reposo del formulario
    // de OSECAC los pide con su número, no sólo clasificados en "geometría normal".
    H.ddvi = G.ddvi || null;
    H.sivD = G.siv || null;
    H.ppD = G.pp || null;
    H.volAI = num('volvi_reposo') || null;
    H.lavi = v('lavi_reposo');
    H.psapReposo = num('pp_reposo') || null;
    // Volúmenes ventriculares: opcionales. Si se cargan salen en el bloque que les
    // toca; si no, no se nombran. Ningún criterio de positividad los mira.
    H.vtdReposo = num('vtd_reposo') || null;
    H.vtsReposo = num('vts_reposo') || null;
    H.vtdEstres = num('vtd_pico') || null;
    H.vtsEstres = num('vts_pico') || null;
    // Los E/e' se calculan de sus componentes, NO se leen del campo de pantalla. Ese
    // ida y vuelta por el DOM era una trampa esperando: al formatear el campo con coma
    // decimal, parseFloat("14,5") devuelve 14 y el criterio de >14 se da vuelta solo.
    const eeDe = (fase) => {
        const E = num('e_onda_' + fase);
        const sep = num('e_prima_' + fase), lat = num('e_prima_lat_' + fase);
        const ep = (sep > 0 && lat > 0) ? (sep + lat) / 2 : (sep > 0 ? sep : lat);
        return (E > 0 && ep > 0) ? E / ep : null;
    };
    H.eeReposoNum = eeDe('rep');
    H.eeEstresNum = eeDe('est');
    H.eeReposo = H.eeReposoNum === null ? '' : H.eeReposoNum.toFixed(1);
    H.eeEstres = H.eeEstresNum === null ? '' : H.eeEstresNum.toFixed(1);
    H.vrtReposo = v('vrt_rep');
    H.vrtEstres = v('vrt_est');
    // Resultado CALCULADO del estudio diastólico, a partir de los números.
    const dEsf = evaluarDiastolicoEsfuerzo();
    H.diastEsfuerzo = dEsf;
    H.diastolicoCalculado = dEsf.clave === 'positivo';
    H.diastInsuficiente = dEsf.clave === 'insuficiente';

    // ECG
    H.stTipo = document.getElementById('ecg_st_tipo').value;
    H.stMm = v('ecg_st_mm');
    H.stDeriv = v('ecg_st_deriv');
    H.stAparicion = v('ecg_st_aparicion');
    H.stResolucion = v('ecg_st_resolucion');
    H.stMorfologia = document.getElementById('ecg_st_morfologia').value;
    H.stMorfologiaTxt = H.stMorfologia ? textoSelect('ecg_st_morfologia').toLowerCase() : '';

    // El infradesnivel ascendente rápido es respuesta fisiológica al esfuerzo:
    // describirlo como isquémico inventaría una discordancia que no existe.
    const mm = parseFloat(H.stMm) || 0;
    // El CAMBIO observado del ST: existe, se describe y se informa siempre.
    H.stCambio = H.stTipo === 'supra' ||
        (H.stTipo === 'infra' && H.stMorfologia !== 'ascendente_rapido' && mm >= 1);

    // Trastorno de conducción
    // Las casillas de antecedentes mandan: son las que el operador tilda al cargar el
    // estudio. El selector del bloque de ECG queda para el resto (BCRD, hemibloqueos,
    // preexcitación) y se mantiene sincronizado.
    H.antBcri = !!(document.getElementById('ant_bcri') || {}).checked;
    H.antMarcapasos = !!(document.getElementById('ant_marcapasos') || {}).checked;
    H.conduccion = H.antBcri ? 'bcri'
                 : H.antMarcapasos ? 'marcapasos'
                 : document.getElementById('ecg_conduccion').value;

    // Cirugía cardíaca previa: ya no saca el septum del análisis (Lucas, 11/11/2026).
    // Sólo explica una hipoquinesia septal leve que no cambia (ver cirugiaSeptalPrevia).
    H.antCrm = !!(document.getElementById('ant_crm') || {}).checked;
    H.antRva = !!(document.getElementById('ant_rva') || {}).checked;
    H.antRvm = !!(document.getElementById('ant_rvm') || {}).checked;
    H.cirugiaPrevia = H.antCrm || H.antRva || H.antRvm;
    // Estudio guardado cuando la casilla era "CRM / ATC": no se convierte en cirugía.
    H.crmAmbiguo = H.antCrm && CRM_AMBIGUO;
    // BCRD y hemibloqueos se informan, pero no generan movimiento septal paradójico:
    // no disparan el modificador ni excluyen segmentos del WMSI.
    H.cirugiasSeptales = cirugiaSeptalPrevia();
    // El septum queda fuera del análisis sólo por conducción.
    H.conduccionLimita = CONDUCCION_LIMITA_SEPTUM.includes(H.conduccion);
    H.hayConduccion = H.conduccionLimita;
    H.causaSeptal = H.conduccionLimita ? H.conduccion : null;
    H.conduccionProsa = H.causaSeptal ? CONDUCCION_PROSA[H.causaSeptal] : null;

    // ECG en reposo
    H.ritmo = document.getElementById('ecg_ritmo').value;
    H.ritmoTxt = textoSelect('ecg_ritmo');
    H.conduccionTxt = H.conduccion === 'ninguno' ? '' : (CONDUCCION_SIGLA[H.conduccion] || textoSelect('ecg_conduccion'));
    H.stBasal = document.getElementById('ecg_st_basal').value;
    H.stBasalTxt = textoSelect('ecg_st_basal');

    // ── Clasificación del ECG según el Documento de posición SAC 2026 ──
    // El estado canónico sale del bloque visible nuevo; cae a los campos del modelo
    // anterior cuando el bloque no se tocó (estudios guardados con el diseño viejo y
    // tests que pueblan esos campos a mano).
    H.ecgEstado = ECGmod.canonico();
    // Causas de no-interpretabilidad que viven FUERA del bloque de ECG y se le pasan al
    // clasificador: la digoxina y el ST basal declarado ilegible.
    H.ecgCls = ECGmod.clasificar(H.ecgEstado, {
        digoxina: H.digoxina,
        stBasalNoInterp: H.stBasal === 'no_interpretable'
    });
    H.ecgResultado = H.ecgCls.res;   // Positivo · Negativo · No concluyente · No interpretable

    // Un trazado interpretable es el que no tiene NINGUNA causa de no-interpretabilidad.
    // Se conservan las de siempre —conducción que limita el septum, ST basal ilegible y
    // digoxina— y se suman las de la SAC que trae el clasificador (FA, aleteo, HVI con
    // sobrecarga, infra basal ≥1 mm, extrasistolia ventricular frecuente en reposo,
    // artefactos). Que esas últimas invaliden el ST NO cambia el manejo del septum ni de
    // la motilidad: eso sigue mirando sólo `conduccionLimita`.
    // La cirugía previa no invalida el ST (mira `conduccionLimita`, no `hayConduccion`).
    H.stInterpretable = !H.conduccionLimita && H.stBasal !== 'no_interpretable' && !H.digoxina &&
        H.ecgResultado !== 'No interpretable';
    // Isquémico = la clasificación dio POSITIVO y el trazado era legible. El infradesnivel
    // lentamente ascendente ya no cuenta como isquémico (queda no concluyente); el rápido
    // sigue siendo respuesta fisiológica.
    H.stIsquemico = H.ecgResultado === 'Positivo' && H.stInterpretable;
    H.otrosBasal = v('ecg_otros_basal');

    // Campos del rediseño para la planilla y el informe.
    const ecgCols = ECGmod.columnas(H.ecgEstado);
    H.ecgInterpretable = H.ecgCls.reasons.length ? 'No' : 'Sí';
    H.ecgNoInterpretableMotivo = H.ecgCls.reasons.join(', ');
    H.ecgQSecuela = ecgCols.q;
    H.ecgArritmiasBasales = ecgCols.arrBasal;
    H.ecgArritmiasEsfuerzoTxt = ecgCols.arrEsf;
    H.ecgStAparicionTxt = ecgCols.aparicion;
    H.ecgStRecuperacionTxt = ecgCols.recuperacion;
    H.ecgTextoReposo = ECGmod.reposoBody(H.ecgEstado);
    H.ecgTextoEsfuerzo = ECGmod.esfuerzoBody(H.ecgEstado);

    // Arritmias
    H.arritmias = ARRITMIAS.filter(a => document.getElementById(a.id).checked);
    H.arritmiasRelevantes = H.arritmias.filter(a => a.relevante);
    H.arrMomento = document.getElementById('arr_momento').value;
    H.arrMomentoTxt = textoSelect('arr_momento').toLowerCase();
    H.arrSintomatica = document.getElementById('arr_sintomas').value === 'sintomatica';
    H.arrLibre = normalizarTexto(v('ecg_arritmias'));
    // Una arritmia sintomática pesa aunque su morfología sea benigna
    H.hayArritmiaRelevante = H.arritmiasRelevantes.length > 0 || (H.arritmias.length > 0 && H.arrSintomatica);

    // Esfuerzo: protocolo, carga y etapa
    H.protocolo = document.getElementById('ej_protocolo').value;
    H.protocoloTxt = textoSelect('ej_protocolo');
    H.cargaKgm = num('ej_carga');
    H.etapa = num('ej_etapa');

    // Estudio diastólico (lo que va al informe)
    H.diastResultado = document.getElementById('diast_resultado').value;

    // Patrón de la alteración y ventrículo derecho
    H.patronGlobal = document.getElementById('patron_motilidad').value === 'global';
    H.vd = document.getElementById('vd_funcion').value;
    H.vdProsa = VD_PROSA[H.vd] || '';

    // Texto libre del bloque de reposo: reemplaza la REDACCIÓN, no los datos
    H.reposoLibre = normalizarTexto(v('reposo_libre'));

    // Reserva contráctil GLOBAL: ΔFEy ≥5 puntos. Es independiente de la regional.
    H.deltaFey = (H.feyReposo > 0 && H.feyEstres > 0) ? H.feyEstres - H.feyReposo : null;
    H.reservaGlobal = H.deltaFey !== null && H.deltaFey >= 5;

    // Estímulo insuficiente: el DP es la carga real sobre el miocardio.
    H.estimuloInsuficiente = H.dobleProducto > 0 && H.dobleProducto < 20000;
    H.dpEnElBorde = H.dobleProducto >= 18000 && H.dobleProducto < 20000;


    // Síntomas del máximo esfuerzo
    H.sintomasEsfuerzo = v('esf_max_sint');

    // ── Motilidad ──
    // Con trastorno de conducción los segmentos septales se apartan ANTES de clasificar:
    // su alteración es eléctrica, no isquémica ni necrótica. Al quedar fuera de `secuelas`
    // e `isquemicos`, la rama de secuela se vuelve inalcanzable por construcción y no se
    // les atribuye ningún territorio coronario.
    const M = clasificarMotilidad(H.hayConduccion, H.cirugiasSeptales.length > 0);
    const { isquemicos, secuelas, septales, anormalesReposo, recuperaron, sinParReposo } = M;
    H.septalesConduccion = septales;
    H.septalesPostquirurgicos = M.postquirurgicos;

    H.isquemicos = isquemicos;
    // Un único segmento nuevo en todo el estudio: se describe, no hace positivo.
    H.aislados = M.aislados;
    H.progresaron = M.progresaron;
    H.secuelas = secuelas;
    H.anormalesReposo = anormalesReposo;
    H.recuperaron = recuperaron;
    H.sinParReposo = sinParReposo;
    // "En relación con evento previo" sólo se afirma con el infarto cargado.
    H.infartoPrevio = !!(document.getElementById('ant_iam') || {}).checked;
    H.territoriosIsquemia = territoriosDe(isquemicos);
    H.territoriosSecuela = territoriosDe(secuelas);
    H.territoriosReposo = territoriosDe(anormalesReposo);
    H.patronApical = esPatronApical(isquemicos);
    H.patronApicalSecuela = esPatronApical(secuelas);
    H.patronApicalReposo = esPatronApical(anormalesReposo);
    // Sólo se puede atribuir el reposo a un evento previo si TODOS los segmentos
    // basales anormales quedaron sin cambio con el esfuerzo. Si alguno mejoró o
    // quedó sin par, el reposo describe y no interpreta.
    // Qué motor escribe la motilidad de reposo. Por estudio, no global: si el texto
    // de Doppler no convence en un caso, se vuelve al propio con un clic.
    // Queda un solo motor de texto: el de la app de eco Doppler, para reposo y esfuerzo.
    H.motorTexto = 'doppler';

    H.reposoTodoSecuela = anormalesReposo.length > 0 &&
                          anormalesReposo.every(s => s.respuesta === 'cicatriz');

    const cnt = contarMotilidad();
    // Pares reales: el mínimo de los dos conteos afirmaba que había algo que
    // comparar cuando los segmentos puntuados no eran los mismos en las dos fases.
    H.segEvaluados = contarPares();
    const ev = evaluabilidadPorTerritorio();
    H.territoriosEvaluables = ev.evaluables;
    H.territoriosNoEvaluables = ev.noEvaluables;
    // Nadie tocó el bull's eye: los puntajes son el valor inicial, no una lectura.
    H.motilidadSinConfirmar = !MOTILIDAD_TOCADA;
    H.motilidadNoValorable = ev.ningunoEvaluable || H.motilidadSinConfirmar;
    // Reposo sin leer: ni "normal" ni nada (auditoría 26/12/2026). Antes el bull's eye
    // sin tocar daba "Motilidad parietal normal" con una conclusión no concluyente.
    H.reposoNoConsignado = H.motilidadSinConfirmar || M.evalRep === 0;
    H.evaluabilidad = ev.estado;
    // Con trastorno de conducción el septum no es valorable, esté normal o alterado:
    // queda fuera del índice y así se aclara en el informe.
    const excluirDelWMSI = H.hayConduccion ? SEGMENTOS_SEPTALES : null;
    H.wmsiReposo = calcWMSI('reposo', excluirDelWMSI);
    H.wmsiEstres = calcWMSI('estres', excluirDelWMSI);
    H.wmsiExcluyeSeptales = H.hayConduccion;
    // Se calcula acá y no antes: depende de los dos WMSI recién asignados
    H.deltaWMSI = (H.wmsiReposo !== null && H.wmsiEstres !== null)
        ? (parseFloat(H.wmsiEstres) - parseFloat(H.wmsiReposo)) : null;
    H.wmsiSubio = H.wmsiReposo !== null && H.wmsiEstres !== null &&
                  parseFloat(H.wmsiEstres) > parseFloat(H.wmsiReposo);

    // Resultado EFECTIVO: el del selector si el operador lo corrigió, el calculado
    // si no. Antes la conclusión usaba el calculado y el cuerpo el selector, así que
    // corregir el diastólico a negativo dejaba un informe que decía "Negativo" en el
    // cuerpo y hablaba de ICFEp en la conclusión. Un solo resultado por campo, leído
    // por el informe, la conclusión, la categoría y la planilla.
    H.diastolicoManual = fueCorregido('diast_resultado');
    H.diastolicoPositivo = H.diastolicoManual
        ? H.diastResultado === 'positivo'
        : H.diastolicoCalculado;

    H.categorizacion = document.getElementById('categorizacion').value
        ? textoSelect('categorizacion').toLowerCase() : '';

    return H;
}

function gradoFeyEnProsa(fey) {
    if (!(fey > 0)) return 'no evaluada';
    return (FEY_PROSA.find(g => fey <= g.max) || { txt: 'conservada' }).txt;
}

// El ápex (17) tiene irrigación variable: sólo se le asigna vaso si viene
// acompañado de otros segmentos del mismo territorio.
// Los cuatro segmentos apicales pertenecen a tres territorios distintos (13 y 14 a la
// DA, 15 a la CD, 16 a la Cx). Repartir por vaso un ápex comprometido en bloque lo hace
// leer como enfermedad de tres vasos, que es justo lo que NO es: es un patrón apical
// —aneurisma, Takotsubo, MCH apical, DA envolvente— y así hay que decirlo.
// ══════════════════════════════════════════════
//  EVALUABILIDAD POR TERRITORIO
//
//  "No evaluado" no es "normal". Con los 17 segmentos en 0 el informe salía
//  "ecocardiográficamente negativa para isquemia" con riesgo menor al 1 % anual:
//  afirmaba un eco negativo sin que se hubiera puntuado un solo segmento.
//
//  El corte es POR TERRITORIO y no global: un total global deja pasar un estudio
//  con la circunfleja entera sin par —cuatro segmentos— si los otros dos
//  territorios están completos. Ese informe saldría negativo sin haber mirado Cx.
//
//  CRITERIO PROPIO DE ESTA APP, no de guía. El umbral de dos segmentos sin par
//  por territorio es una convención razonable que todavía no verificamos contra
//  una recomendación puntual de ASE; mientras tanto se declara como criterio de
//  la app, igual que el DP <20.000 y el HRR₁ ≤6.
// ══════════════════════════════════════════════
const SIN_PAR_MAX_POR_TERRITORIO = 2;

// El ápex no cuenta para ningún territorio: no tiene vaso asignado y ya está
// fuera del WMSI y de territoriosDe().
// Con los segmentos arrancando en verde, "todo normal" ya no distingue un estudio
// mirado de uno que nadie tocó. Este flag sí: se enciende con el primer gesto sobre
// el bull's eye. Mientras esté apagado, el informe no afirma un eco negativo, igual
// que cuando los segmentos arrancaban en cero.
let MOTILIDAD_TOCADA = false;
function marcarMotilidadTocada() { MOTILIDAD_TOCADA = true; }

function evaluabilidadPorTerritorio() {
    const terr = { DA: [], CD: [], Cx: [] };
    SEGMENTS.forEach(s => {
        if (s.id === SEGMENTO_APEX) return;
        if (terr[s.territory]) terr[s.territory].push(s.id);
    });
    const estado = {}, evaluables = [], noEvaluables = [];
    Object.keys(terr).forEach(t => {
        // Par = el segmento tiene puntaje en LAS DOS fases.
        const sinPar = terr[t].filter(id => !(WM.reposo[id] > 0 && WM.estres[id] > 0));
        const ok = sinPar.length < SIN_PAR_MAX_POR_TERRITORIO;
        estado[t] = { sinPar, evaluable: ok, total: terr[t].length };
        (ok ? evaluables : noEvaluables).push(t);
    });
    return { estado, evaluables, noEvaluables, ningunoEvaluable: evaluables.length === 0 };
}

// Pares reales, no el mínimo de dos conteos: con seis segmentos puntuados sólo en
// reposo y otros seis sólo en esfuerzo, el mínimo daba 6 y los pares eran 0.
function contarPares() {
    let n = 0;
    SEGMENTS.forEach(s => { if (WM.reposo[s.id] > 0 && WM.estres[s.id] > 0) n++; });
    return n;
}

const SEGMENTOS_APICALES = [13, 14, 15, 16, 17];

function esPatronApical(segs) {
    return segs.length >= 3 && segs.every(s => SEGMENTOS_APICALES.includes(s.id));
}

// CRITERIO PROPIO: un territorio cuenta sólo con ≥2 segmentos alterados suyos
// (SEGMENTOS_POR_TERRITORIO_MIN). El ápex (17) no tiene vaso asignado y no cuenta.
// CRITERIO PROPIO (Lucas, 02/12/2026), declarado en pantalla: el septum inferior
// (3, 9) cuenta para la CD sólo si también está comprometida la pared inferior (4 o
// 10). Contiguo al anteroseptal (2, 8, 14) y sin la pared inferior, se atribuye a la
// DA, que suele irrigarlo por las perforantes septales. Solo, sigue en la CD.
const INFEROSEPTALES = [3, 9], INFERIORES = [4, 10], ANTEROSEPTALES = [2, 8, 14];
function territorioAtribuido(s, segs) {
    if (!INFEROSEPTALES.includes(s.id)) return s.territory;
    const ids = segs.map(x => x.id);
    if (INFERIORES.some(i => ids.includes(i))) return 'CD';
    if (ANTEROSEPTALES.some(i => ids.includes(i))) return 'DA';
    return s.territory;
}

function territoriosDe(segs) {
    const n = {};
    segs.forEach(s => {
        if (s.id === SEGMENTO_APEX) return;
        const t = territorioAtribuido(s, segs);
        n[t] = (n[t] || 0) + 1;
    });
    return ['DA', 'CD', 'Cx'].filter(t => (n[t] || 0) >= SEGMENTOS_POR_TERRITORIO_MIN);
}

// ── Capa 2: selector de rama ──────────────────
function elegirRama(H) {
    // Sin ningún territorio evaluable no se puede afirmar nada sobre la motilidad:
    // "no evaluado" no es "normal". Va antes que todo lo demás.
    if (H.motilidadNoValorable) return 'noConcluyente';
    if (H.ventana === 'limitada') return 'noConcluyente';
    // Estímulo insuficiente: por debajo de ese DP no se puede descartar isquemia.
    // No aplica si el estudio YA dio resultado, por imagen o por ECG.
    if (H.estimuloInsuficiente && !H.isquemicos.length && !H.stIsquemico) return 'noConcluyente';
    if (H.isquemicos.length && H.hipotension) return 'hipotensiva';
    // Un patrón apical toca tres territorios por anatomía, no por enfermedad de tres
    // vasos: no puede salir por la rama multiterritorial.
    if (H.isquemicos.length)
        return (H.territoriosIsquemia.length > 1 && !H.patronApical) ? 'positivaMulti' : 'positivaUnico';
    // Hipoquinesia global: no es secuela segmentaria y no tiene territorio coronario
    if (H.patronGlobal) return 'dilatada';
    if (H.secuelas.length) return 'secuela';
    // Una única alteración nueva de un segmento: ni positivo ni negativo pleno.
    if (H.aislados.length) return 'aislado';
    // ECG positivo con eco negativo. Requiere que el ST sea valorable: con BCRI,
    // marcapasos o preexcitación ya declaramos ilegible el ST y no hay discordancia.
    if (H.stIsquemico && !H.hayConduccion) return 'discordancia';
    if (H.diastolicoPositivo) return 'diastolico';
    return 'negativa';
}

// Cómo se nombra el hallazgo eléctrico dentro de la conclusión
function descripcionSTEnProsa(H) {
    if (!H.stIsquemico) return '';
    const tipo = H.stTipo === 'supra' ? 'supradesnivel del ST' : 'infradesnivel del ST';
    return tipo + (H.stMm ? ` de ${nProsa(H.stMm)} mm` : '') +
        (H.stMorfologiaTxt ? `, ${H.stMorfologiaTxt}` : '') +
        (H.stDeriv ? ` en ${H.stDeriv}` : '');
}

// ── Utilidades de prosa ───────────────────────
// En un informe en castellano el decimal va con coma. Sin esto el mismo párrafo
// mezclaba "doble producto 27.000" con "WMSI 1.00" y "4.2 METs": el mismo separador
// para miles y para decimales, y el que lee tiene que adivinar por la magnitud.
// Devuelve el valor tal cual si no es un número, para no romper los `|| nada`.
function nProsa(x, decimales) {
    if (x === null || x === undefined || x === '') return x;
    const n = typeof x === 'number' ? x : parseFloat(String(x).replace(',', '.'));
    if (!Number.isFinite(n)) return x;
    return n.toLocaleString('es-AR', decimales != null
        ? { minimumFractionDigits: decimales, maximumFractionDigits: decimales }
        : { maximumFractionDigits: 2 });
}

function listarEnProsa(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0];
    return items.slice(0, -1).join(', ') + ' y ' + items[items.length - 1];
}

/** Septales apartados por el trastorno de conducción cuyo grado subió con el esfuerzo. */
function septalesQueEmpeoran(H) {
    return (H.septalesConduccion || []).filter(x => x.scoreReposo > 0 && x.scoreEstres > x.scoreReposo);
}

function segmentosEnProsa(segs) {
    return listarEnProsa(segs.map(s => SEG_PROSA[s.id] || s.name.toLowerCase()));
}

function territoriosEnProsa(terrs) {
    return listarEnProsa(terrs.map(t => TERRITORIO_PROSA[t] || t));
}

// "de los segmentos X, Y" / "del segmento X", según cuántos sean
function deSegmentos(segs) {
    if (!segs.length) return '';
    return (segs.length === 1 ? 'del segmento ' : 'de los segmentos ') + segmentosEnProsa(segs);
}

// El territorio, con sigla y UNA sola vez (en la conclusión): "territorio DA",
// "territorios CD y Cx". Reposo y Esfuerzo describen la motilidad, no el vaso.
function siglaTerritorios(terrs) {
    return (terrs.length === 1 ? 'territorio ' : 'territorios ') + listarEnProsa(terrs);
}
// Dónde está un grupo de segmentos, para la conclusión. Con patrón apical no se
// nombra ningún vaso; con segmentos que no llegan a dos por territorio, tampoco.
function fraseTerritorioDe(segs) {
    if (esPatronApical(segs)) return 'el casquete apical';
    const terrs = territoriosDe(segs);
    if (terrs.length) return siglaTerritorios(terrs);
    return segs.length === 1 ? 'un segmento aislado' : 'segmentos aislados, sin distribución coronaria definida';
}
function fraseTerritorioIsquemia(H) { return fraseTerritorioDe(H.isquemicos); }
function fraseTerritorioSecuela(H) { return fraseTerritorioDe(H.secuelas); }

// ── La motilidad en palabras: un solo motor, el de la app de eco Doppler ──
// Agrupa por pared ("de las paredes anterior y anteroseptal, a nivel basal y medio")
// en vez de enumerar segmentos. Si los motores no cargaron, cae al texto por grados.
function mapaDeSegmentos(segs, campo) {
    const wm = {};
    for (let id = 1; id <= 17; id++) wm[id] = 1;
    segs.forEach(sg => { wm[sg.id] = sg[campo]; });
    return wm;
}
const minuscula = t => t ? t.charAt(0).toLowerCase() + t.slice(1) : t;
function describirSegmentos(segs, campo) {
    if (!segs.length) return '';
    if (typeof MotilidadDoppler !== 'undefined') {
        try {
            return minuscula(MotilidadDoppler.describirFase(mapaDeSegmentos(segs, campo), null).texto)
                .replace(/\.\s*$/, '');
        } catch (e) { /* cae al texto por grados */ }
    }
    return motilidadPorGrados(segs, campo);
}
function ubicacionSegmentos(segs) {
    if (!segs.length) return '';
    if (typeof MotilidadDoppler !== 'undefined' && MotilidadDoppler.ubicacion) {
        try { return MotilidadDoppler.ubicacion(segs.map(x => x.id)); } catch (e) { /* abajo */ }
    }
    return deSegmentos(segs);
}

// Lo NUEVO del esfuerzo: alteraciones sobre segmentos normales ("nueva …") y
// progresiones sobre segmentos ya alterados ("progresión de hipoquinesia a aquinesia
// …"), que no son "nuevas". Vale para la isquemia y para el hallazgo aislado.
function nuevasEnProsa(H) {
    const todos = H.isquemicos.length ? H.isquemicos : (H.aislados || []);
    const puros = todos.filter(x => x.scoreReposo === 1);
    const progresan = todos.filter(x => x.scoreReposo > 1);
    const partes = [];
    if (puros.length) partes.push(describirSegmentos(puros, 'scoreEstres'));
    const grupos = {};
    progresan.forEach(x => {
        const k = `${GRADO_PROSA[x.scoreReposo]}→${GRADO_PROSA[x.scoreEstres]}`;
        (grupos[k] = grupos[k] || []).push(x);
    });
    const progresiones = Object.keys(grupos).map(k => {
        const [de, a] = k.split('→');
        return `progresión de ${de} a ${a} ${ubicacionSegmentos(grupos[k])}`;
    });
    const lista = [...partes, ...progresiones];
    const cuerpo = lista.length > 1
        ? lista.slice(0, -1).join(', ') + ', y ' + lista[lista.length - 1]
        : (lista[0] || 'alteración de la motilidad');
    // "nueva" sólo califica a lo que apareció sobre un segmento normal.
    const conNueva = puros.length ? 'nueva ' + cuerpo : cuerpo;
    return { min: conNueva, may: mayuscula(conNueva), soloCuerpo: cuerpo };
}

// "+1 punto", "+8 puntos"
const puntosTxt = n => Math.abs(n) === 1 ? 'punto' : 'puntos';

// Cómo se dice el cambio del WMSI, con el verbo que corresponde al signo del delta.
function fraseWMSIEnProsa(H) {
    const rep = nProsa(H.wmsiReposo, 2), est = nProsa(H.wmsiEstres, 2);
    if (!rep || !est) return 'no pudo calcularse';
    const d = H.deltaWMSI;
    if (d === null) return `fue de ${rep} en reposo`;
    if (d === 0) return `se mantuvo en ${rep}, sin cambio con el esfuerzo`;
    return `${d > 0 ? 'ascendió' : 'descendió'} de ${rep} en reposo a ${est} post-esfuerzo`;
}

// Concordancia de número. Las frases que enumeran segmentos traían el artículo y el
// verbo escritos en plural: con un solo segmento salía "El segmento ... no modificaron".
function conc(segs, singular, plural) {
    return (segs || []).length === 1 ? singular : plural;
}

// Cada grupo conserva su puntaje: el peor grado no describe a los demás.
// Es sólo redacción; no cambia las listas de respuesta, territorios ni WMSI.
function motilidadPorGrados(segs, campo) {
    if (!segs.length) return 'alteración de la motilidad';
    const nombres = {
        2: 'hipoquinesia leve', 3: 'hipoquinesia moderada',
        4: 'aquinesia', 5: 'disquinesia'
    };
    const grupos = [5, 4, 3, 2].map(grado => {
        const miembros = segs.filter(s => s[campo] === grado);
        return miembros.length ? `${nombres[grado]} ${deSegmentos(miembros)}` : '';
    }).filter(Boolean);
    return listarEnProsa(grupos).replace(/ y hipoquinesia/g, ' e hipoquinesia');
}

// Frase de acompañamiento: cambios del ST y/o síntomas.
// Si no hubo nada, se dice explícitamente: en un positivo por imagen, que el ECG
// haya sido mudo es información clínica y no debe quedar omitida.
function acompanamientoEnProsa(H) {
    const T = NARRATIVA;
    // El ST y las arritmias ya tienen sus propias líneas de ECG: acá van sólo los síntomas.
    if (!H.sintomasEsfuerzo) return T.acompanamientoSinHallazgos;
    return rellenar(T.acompanamiento, { lista: H.sintomasEsfuerzo.toLowerCase() });
}

// Línea "ECG reposo:" — ritmo, conducción, ST-T basal, ondas Q, otros hallazgos y
// arritmias basales, redactados por el módulo ECG (modelo canónico del rediseño V9).
function ecgReposoEnProsa(H) {
    return ECGmod.reposoBody(H.ecgEstado);
}

// Línea "ECG post-esfuerzo:" — cambios del ST y arritmias inducidas.
// Con un trastorno de conducción que limita el septum, el ST no es valorable y se dice
// así, en lugar de describir cambios que el trazado no permite leer. La digoxina agrega
// su propia aclaración.
function ecgEsfuerzoEnProsa(H) {
    const E = H.ecgEstado;
    if (H.conduccionLimita) {
        return 'Análisis del ST no valorable por el trastorno de conducción. ' + ECGmod.esfuerzoArritmias(E);
    }
    let body = ECGmod.esfuerzoBody(E);
    if (H.digoxina) body += ' No valorable para isquemia por el tratamiento con digoxina.';
    return body;
}

// Los textos libres vienen de otra app o de un teclado con la tilde invertida.
// Se normalizan al generar, sin tocar lo que quedó escrito en pantalla.
const TILDES_INVERTIDAS = { 'à':'á', 'è':'é', 'ì':'í', 'ò':'ó', 'ù':'ú',
                            'À':'Á', 'È':'É', 'Ì':'Í', 'Ò':'Ó', 'Ù':'Ú' };

function normalizarTexto(t) {
    if (!t) return t;
    return t
        .replace(/[àèìòùÀÈÌÒÙ]/g, c => TILDES_INVERTIDAS[c] || c)
        .replace(/bigemine[ao]/gi, m => m[0] === 'B' ? 'Bigeminia' : 'bigeminia')
        .replace(/trigemine[ao]/gi, m => m[0] === 'T' ? 'Trigeminia' : 'trigeminia')
        // Letras faltantes frecuentes al tipear rápido
        .replace(/asintm(á|a)tic/gi, m => (m[0] === 'A' ? 'A' : 'a') + 'sintomátic')
        .replace(/sintom(á|a)tica?mente/gi, m => (m[0] === 'S' ? 'S' : 's') + 'intomáticamente');
}

// Rellena {{marcadores}} y borra los que quedaron vacíos
function rellenar(plantilla, datos) {
    return plantilla.replace(/\{\{(\w+)\}\}/g, (_, k) => (datos[k] !== undefined && datos[k] !== null) ? String(datos[k]) : '');
}

// ── Capa 3: armado del informe ────────────────
// ══════════════════════════════════════════════
//  HALLAZGOS DE VALOR PRONÓSTICO EN LA CONCLUSIÓN
//  El filtro NO es el del panel de pantalla. Acá la pregunta es otra: ¿esto cambia
//  lo que va a hacer el clínico que lee el informe? El que pide el estudio no ve la
//  pantalla del operador, y estos datos le cambian la conducta.
//  Queda afuera el control de calidad de la adquisición —imagen tardía, doble
//  producto en el borde, WMSI inflado por conducción—: eso es del operador.
//  Salen todos en UNA oración ordenada por relevancia, no apilados como alertas.
// ══════════════════════════════════════════════
// ══════════════════════════════════════════════
//  TABLA ÚNICA DE HALLAZGOS
//  Había TRES reglamentos para decidir qué es significativo —el párrafo pronóstico, la
//  categorización y el panel de avisos— con cortes y listas distintos, y no coincidían:
//  un HRR₁ de 0 no movía la categoría, la bigeminia pesaba en el informe y no en la
//  categoría, y unos METs bajos por fatiga contaban en uno y no en el otro. Ahora hay
//  una sola tabla y los tres leen de acá, en este orden, que es el de cuánto cambian
//  la conducta del que recibe el informe.
//
//  peso    → 'alto' | 'intermedio' | null (se menciona pero no mueve la categoría)
//  informe → la proposición en minúscula, o null si el hallazgo ya está dicho en el
//            cuerpo del informe y repetirlo sería apilarlo
//  motivo  → la frase corta que ve el operador en el panel de categorización
// ══════════════════════════════════════════════
const HALLAZGOS = [
    {
        id: 'hipotension',
        conducta: () => 'Considerar evaluación de la anatomía coronaria sin demora.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.hipotension,
        // En su propia rama ya es el núcleo de la conclusión; en EAo asintomática la
        // oración de cierre la informa con más peso.
        informe: (H, rama) => (rama === 'hipotensiva' || taLaDiceEAo(H)) ? null : NARRATIVA.pronostico.hipotension,
        dato: (H, rama) => (rama === 'hipotensiva' || taLaDiceEAo(H)) ? null : NARRATIVA.pronostico.datoHipotension,
        motivo: () => 'respuesta hipotensiva al esfuerzo'
    },
    {
        id: 'caidaFey',
        conducta: () => 'Considerar evaluación de la anatomía coronaria.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.caidaFey,
        informe: (H, rama) => (rama === 'positivaMulti' || rama === 'hipotensiva') ? null
            : rellenar(NARRATIVA.pronostico.caidaFey, { feyReposo: H.feyReposo, feyEstres: H.feyEstres }),
        dato: (H, rama) => (rama === 'positivaMulti' || rama === 'hipotensiva') ? null
            : rellenar(NARRATIVA.pronostico.datoCaidaFey, { feyReposo: H.feyReposo, feyEstres: H.feyEstres }),
        motivo: H => `la FEy cae de ${H.feyReposo} % a ${H.feyEstres} % con el esfuerzo: sugiere isquemia extensa`
    },
    {
        id: 'umbralBajo',
        conducta: () => 'Considerar evaluación coronaria a la brevedad.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.isquemicos.length && H.dobleProducto > 0 && H.dobleProducto < 20000,
        informe: H => rellenar(NARRATIVA.pronostico.umbralBajo, { dp: H.dobleProducto.toLocaleString('es-AR') }),
        dato: H => rellenar(NARRATIVA.pronostico.datoUmbralBajo, { dp: H.dobleProducto.toLocaleString('es-AR') }),
        motivo: H => `isquemia con doble producto ${H.dobleProducto.toLocaleString('es-AR')}: umbral isquémico bajo`
    },
    {
        id: 'isquemiaExtensa',
        conducta: () => 'Considerar cinecoronariografía: es el estrato donde revascularizar tiene beneficio pronóstico.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.isquemicos.length >= 5,
        // El cuerpo enumera los segmentos; acá va lo que esa extensión significa.
        informe: H => rellenar(NARRATIVA.pronostico.isquemiaExtensa, { n: H.isquemicos.length }),
        dato: H => rellenar(NARRATIVA.pronostico.datoIsquemiaExtensa, { n: H.isquemicos.length }),
        motivo: H => `isquemia inducible en ${H.isquemicos.length} segmentos (≥5): extensa`
    },
    {
        id: 'multiterritorial',
        conducta: () => 'Considerar cinecoronariografía.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.territoriosIsquemia.length > 1 && !H.patronApical,
        // La rama multiterritorial ya cierra con el marcador de alto riesgo.
        informe: (H, rama) => rama === 'positivaMulti' ? null
            : rellenar(NARRATIVA.pronostico.multiterritorial,
                       { territorios: territoriosEnProsa(H.territoriosIsquemia) }),
        motivo: H => `isquemia en ${H.territoriosIsquemia.length} territorios coronarios`
    },
    {
        id: 'wmsiAlto',
        conducta: () => 'Considerar cinecoronariografía.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.wmsiEstres !== null && parseFloat(H.wmsiEstres) > 1.7,
        informe: H => rellenar(NARRATIVA.pronostico.wmsiAlto, { wmsi: nProsa(H.wmsiEstres, 2) }),
        motivo: H => `WMSI pico ${nProsa(H.wmsiEstres, 2)} (>1,7): ~5 % de eventos cardíacos por año`
    },
    {
        id: 'feyReposoBaja',
        conducta: () => 'Seguimiento de la función ventricular y optimización del tratamiento médico.',
        nivel: 'segunda',
        peso: 'alto',
        activo: H => H.feyReposo > 0 && H.feyReposo <= 45,
        // El bloque de reposo informa el número; acá va lo que implica.
        informe: H => rellenar(NARRATIVA.pronostico.feyReposoBaja, { fey: H.feyReposo }),
        motivo: H => `FEy en reposo ${H.feyReposo} % (≤45 %): marcador independiente de riesgo`
    },
    {
        id: 'arritmiaCompleja',
        conducta: () => 'Considerar monitoreo ambulatorio para definir su carga.',
        nivel: 'critico',
        // Una sola definición de "compleja": la que ya usa el informe. Antes la
        // categorización miraba tres tipos y el informe seis.
        peso: 'alto',
        activo: H => H.hayArritmiaRelevante,
        informe: H => rellenar(NARRATIVA.pronostico.arritmia, {
            arritmias: listarEnProsa((H.arritmiasRelevantes.length ? H.arritmiasRelevantes : H.arritmias).map(a => a.txt)),
            momento: (H.arrMomentoTxt && H.arrMomentoTxt !== '—') ? ' ' + H.arrMomentoTxt : '',
            sintomas: H.arrSintomatica ? ' (con síntomas asociados)' : ''
        }),
        motivo: () => 'arritmia ventricular compleja durante el estudio'
    },
    {
        id: 'metsBajos',
        conducta: () => 'Considerar rehabilitación cardiovascular supervisada.',
        nivel: 'critico',
        peso: 'alto',
        activo: H => H.mets > 0 && H.mets < 5,
        informe: H => {
            // Sólo "otro" queda como límite indefinido: la fatiga a menos de 5 METs es,
            // en la mayoría de los casos, la manifestación del límite cardiovascular.
            const P = NARRATIVA.pronostico;
            const limiteNoCV = H.causaDetencion === 'otro';
            return rellenar(limiteNoCV ? P.metsLimiteNoCV : P.mets, {
                grado: H.mets < 4 ? 'severamente reducida' : 'reducida',
                mets: nProsa(H.mets),
                pct: H.pctMets ? rellenar(P.metsPct, { pct: H.pctMets }) : '',
                causa: H.causaDetencionTxt
            });
        },
        // La dice respuestaEsfuerzoEnProsa(), junto con la cronotrópica y el HRR₁.
        dato: () => null,
        motivo: H => `capacidad funcional ${nProsa(H.mets)} METs (<5): predictor independiente de mortalidad`
    },
    {
        id: 'hrr1',
        conducta: () => 'Marcador autonómico: refuerza la indicación de rehabilitación supervisada.',
        nivel: H => H.hrr1 <= 6 ? 'segunda' : 'pantalla',
        // Un HRR₁ de 0 no es lo mismo que uno de 12. Antes no movía la categoría en
        // absoluto: un paciente sin ninguna recuperación de la FC salía "riesgo bajo".
        peso: H => H.hrr1 <= 6 ? 'alto' : 'intermedio',
        activo: H => H.hrr1 !== null && H.hrr1 >= 0 && H.hrr1 <= 12,
        informe: H => rellenar(NARRATIVA.pronostico.hrr1, {
            hrr1: H.hrr1,
            matiz: H.hrr1 === 12 ? NARRATIVA.pronostico.hrr1Limite
                 : H.hrr1 <= 6 ? NARRATIVA.pronostico.hrr1MuyBajo
                 : NARRATIVA.pronostico.hrr1Bajo
        }),
        // El corte validado es ≤12 para "anormal". Partirlo en dos niveles para que un
        // 0 pese distinto que un 12 es criterio propio, y el panel lo dice: no hay que
        // confundirlo con evidencia de guía.
        motivo: H => `recuperación de la FC al primer minuto ${H.hrr1} lpm (≤12): disfunción autonómica` +
            (H.hrr1 <= 6 ? ' — el salto a riesgo alto por debajo de 6 lpm es criterio propio, no de guía' : '')
    },
    {
        id: 'sinReservaContractil',
        conducta: () => 'Seguimiento de la función ventricular.',
        nivel: 'pantalla',
        peso: 'intermedio',
        activo: H => H.deltaFey !== null && !H.reservaGlobal && !H.caidaFey && H.feyReposo > 0,
        informe: H => rellenar(NARRATIVA.pronostico.sinReserva, { feyReposo: H.feyReposo, feyEstres: H.feyEstres }),
        motivo: H => `sin reserva contráctil global (FEy ${H.feyReposo} % → ${H.feyEstres} %)`
    },
    {
        id: 'hipertensiva',
        conducta: () => 'Considerar MAPA o ajuste del tratamiento antihipertensivo.',
        nivel: 'segunda',
        requiereSinCriticos: true,
        peso: 'intermedio',
        activo: H => H.hipertension,
        // Tres lecturas distintas según la basal y el antecedente: con basal normal,
        // "control tensional subóptimo" es una afirmación que los datos no sostienen.
        informe: (H, rama) => {
            if (rama === 'noConcluyente' || taLaDiceEAo(H)) return null;
            const P = NARRATIVA.pronostico;
            const clave = H.basalElevada ? 'hipertensionBasalAlta'
                        : H.antHta ? 'hipertensionBasalNormalConHta'
                        : 'hipertensionBasalNormalSinHta';
            return rellenar(P[clave], { taPico: H.taPico || '—', taBasal: H.taBasal || '—' });
        },
        motivo: H => `respuesta hipertensiva al esfuerzo (${H.taPico || '—'} mmHg)`
    },
    {
        id: 'capacidadReducidaPct',
        conducta: () => 'Considerar actividad física programada.',
        nivel: 'pantalla',
        // Un joven con 6 METs está mal aunque supere el corte absoluto. Se menciona,
        // pero no mueve la categoría: para eso está el corte de 5 METs.
        peso: null,
        activo: H => H.mets >= 5 && H.pctMets !== null && H.pctMets < 85,
        informe: H => rellenar(NARRATIVA.pronostico.capacidadPct, { mets: nProsa(H.mets), pct: H.pctMets }),
        motivo: () => null
    },
    {
        id: 'wmsiIntermedio',
        conducta: () => 'Seguimiento clínico; la conducta la define el resto del cuadro.',
        nivel: 'pantalla',
        peso: 'intermedio',
        activo: H => H.wmsiEstres !== null && parseFloat(H.wmsiEstres) > 1.0 && parseFloat(H.wmsiEstres) <= 1.7,
        informe: H => rellenar(NARRATIVA.pronostico.wmsiIntermedio, { wmsi: nProsa(H.wmsiEstres, 2) }),
        motivo: H => `WMSI pico ${nProsa(H.wmsiEstres, 2)} (1,1-1,7): ~3 % de eventos por año`
    },
    {
        id: 'patronApical',
        conducta: () => 'Descartar Takotsubo, miocardiopatía hipertrófica apical, aneurisma o descendente anterior envolvente.',
        nivel: 'segunda',
        // Exento del tope. Su valor no es pronóstico sino de INTERPRETACIÓN: es la
        // frase que impide que un ápex comprometido se lea como enfermedad de tres
        // vasos. Ordenarlo por peso pronóstico lo hacía caer en un informe cargado,
        // que es justo cuando más falta hace.
        exentoDelTope: true,
        peso: 'intermedio',
        activo: H => H.patronApical,
        informe: () => NARRATIVA.pronostico.patronApicalPron,
        // Interpretación, no pronóstico: sigue en el informe.
        dato: () => NARRATIVA.pronostico.patronApicalPron,
        motivo: H => `compromiso apical extenso (${H.isquemicos.length} segmentos), sin distribución por territorio coronario`
    },
    {
        id: 'isquemiaUnTerritorio',
        conducta: () => 'La conducta puede guiarse por los síntomas y la respuesta al tratamiento médico.',
        nivel: 'pantalla',
        peso: 'intermedio',
        activo: H => H.isquemicos.length && H.isquemicos.length < 5 && H.territoriosIsquemia.length <= 1 && !H.patronApical,
        // El WMSI dice lo mismo con un número publicado: si está, esta frase sobra.
        cubiertoPor: ['wmsiAlto', 'wmsiIntermedio'],
        informe: H => rellenar(NARRATIVA.pronostico.isquemiaUnTerritorio, {
            n: H.isquemicos.length, plural: H.isquemicos.length === 1 ? 'segmento' : 'segmentos' }),
        motivo: H => `isquemia inducible en ${H.isquemicos.length} ` +
            `${H.isquemicos.length === 1 ? 'segmento' : 'segmentos'} de un solo territorio`
    },
    {
        id: 'secuela',
        conducta: () => 'El esfuerzo NO evalúa viabilidad. Si se plantea revascularizar ese territorio, confirmarla con dobutamina a dosis baja o resonancia con realce tardío.',
        // Fuera del párrafo pronóstico: la frase va como oración propia de la
        // conclusión (reposoEnConclusion). Sigue en el panel y en la categoría.
        nivel: 'pantalla',
        peso: 'intermedio',
        activo: H => H.secuelas.length > 0,
        informe: () => NARRATIVA.pronostico.secuelaPron,
        motivo: () => 'secuela sin reserva contráctil regional'
    },
    {
        id: 'diastolicoPositivo',
        conducta: () => 'Considerar tratamiento dirigido a la congestión y control de la presión arterial.',
        nivel: 'segunda',
        peso: 'intermedio',
        activo: H => H.diastResultado === 'positivo',
        // El modificador de la conclusión dice QUE fue positivo; acá va qué significa.
        // En su propia rama la implicancia ya es el núcleo del veredicto.
        // La lectura clínica (ICFEp) queda en pantalla, para el operador: el informe
        // dice el hallazgo —aumento de las presiones de llenado— y no el diagnóstico
        // (Lucas, 02/12/2026).
        informe: () => NARRATIVA.pronostico.diastolicoPron,
        dato: () => null,
        motivo: () => 'test diastólico de esfuerzo positivo'
    },
    {
        id: 'incompetenciaCronotropica',
        conducta: () => 'Considerar rehabilitación supervisada; revisar betabloqueo si lo hubiera.',
        nivel: 'pantalla',
        peso: 'intermedio',
        // Mismo criterio que el panel de pantalla. Antes la tabla miraba el %FCMT
        // crudo —que en bici da falsos positivos, y por eso el panel no lo usa— y el
        // panel miraba el índice cronotrópico: dos reglas distintas para el mismo
        // hallazgo, en la misma app.
        activo: H => cronotropicaReducida(H),
        informe: H => rellenar(NARRATIVA.pronostico.incompetenciaCronotropica, {
            indice: nProsa(H.indiceCronotropico, 2), reserva: nProsa(H.reservaFC, 2),
            contexto: H.frenoFC ? NARRATIVA.pronostico.cronoConBB : NARRATIVA.pronostico.cronoSinBB }),
        motivo: H => `índice cronotrópico ${nProsa(H.indiceCronotropico, 2)} (<${H.frenoFC ? '0,62 con betabloqueo' : '0,80'}) ` +
            `y reserva de FC ${nProsa(H.reservaFC, 2)} (<1,80): incompetencia cronotrópica`
    }
];

// En un estudio de EAo asintomática la oración de cierre ya informa la respuesta
// tensional, y con más peso: es lo que mueve la indicación quirúrgica.
function taLaDiceEAo(H) {
    return !!(H.eaoEjEnUso && H.eaoEjVeredicto === 'no_asintomatico' &&
              H.eaoEj && H.eaoEj.ta && H.eaoEj.ta.anormal);
}

function hallazgosActivos(H) {
    return HALLAZGOS.filter(h => {
        try { return !!h.activo(H); } catch (e) { return false; }
    });
}

const pesoDe = (h, H) => (typeof h.peso === 'function' ? h.peso(H) : h.peso);

// ── El párrafo pronóstico de la conclusión ──
// Isquemia extensa, multiterritorial y WMSI alto se disparan casi siempre juntos y
// dicen lo mismo con tres números distintos. Cuando coinciden dos o más, sale una sola
// frase de extensión con los números que correspondan.
const HALLAZGOS_EXTENSION = ['isquemiaExtensa', 'multiterritorial', 'wmsiAlto'];

// Las ramas cuyo veredicto ya afirma el riesgo y sugiere la cinecoronariografía.
const RAMAS_POSITIVAS = ['positivaUnico', 'positivaMulti', 'hipotensiva'];

function fraseExtensionIsquemia(H, ids, rama, paraInforme) {
    const presentes = HALLAZGOS_EXTENSION.filter(id => ids.has(id));
    if (presentes.length < 2) return null;
    const detalle = [];
    if (ids.has('isquemiaExtensa')) detalle.push(`${H.isquemicos.length} segmentos`);
    // Sin enumerar los vasos: el bloque de Esfuerzo y el veredicto ya los nombran.
    if (ids.has('multiterritorial'))
        detalle.push(`${H.territoriosIsquemia.length} territorios coronarios`);
    if (ids.has('wmsiAlto')) detalle.push(`un WMSI post-esfuerzo de ${nProsa(H.wmsiEstres, 2)}`);
    // En una rama positiva el juicio y la conducta ya están en el veredicto, dos
    // oraciones antes: queda sólo lo que el veredicto no da, que son los números.
    const P = NARRATIVA.pronostico;
    // Al informe va sólo la cuantificación; el juicio ("alto riesgo", "beneficio de
    // revascularizar") queda en pantalla.
    // El WMSI ya está en la línea de Motilidad del cuerpo: acá sólo segmentos y
    // territorios, en una frase que se lea ("8 segmentos de 2 territorios coronarios").
    if (paraInforme) {
        const segs = ids.has('isquemiaExtensa') || H.isquemicos.length ? `${H.isquemicos.length} segmentos` : '';
        const terr = ids.has('multiterritorial') ? `${H.territoriosIsquemia.length} territorios coronarios` : '';
        if (!segs && !terr) return null;
        return rellenar(P.datoExtension, { detalle: segs && terr ? `${segs} de ${terr}` : (segs || terr) });
    }
    return rellenar(RAMAS_POSITIVAS.includes(rama) ? P.extensionIsquemiaCuantifica
                                                   : P.extensionIsquemia,
                    { detalle: listarEnProsa(detalle) });
}

// Cuántos hallazgos entran al párrafo. Los críticos no tienen tope: si un paciente
// tiene cinco cosas que cambian la conducta, recortar una para respetar un número
// sería volver a omitir en silencio. El tope se aplica sobre los de segunda línea.
const CUPO_PRONOSTICO = 4;

// Qué quedó fuera por el tope. Lo lee el panel de pantalla: nada se recorta sin que
// el operador pueda verlo.
let PRONOSTICO_RECORTADO = [];

// `paraInforme` (por defecto): arma lo que va a la conclusión, con el `dato` de cada
// hallazgo —el hallazgo descriptivo, sin cifras de eventos ni juicio de riesgo—.
// Sin él (false): arma las frases pronósticas completas, que sólo se ven en pantalla.
function oracionPronostica(H, rama, paraInforme = true) {
    const P = NARRATIVA.pronostico;
    const activos = hallazgosActivos(H);
    const ids = new Set(activos.map(h => h.id));
    const nivelDe = h => (typeof h.nivel === 'function' ? h.nivel(H) : h.nivel) || 'pantalla';
    const hayCritico = activos.some(h => nivelDe(h) === 'critico');

    // Por relevancia: primero lo que mueve a riesgo alto, después lo intermedio, y
    // último lo que se menciona sin categorizar.
    const ORDEN = { alto: 0, intermedio: 1 };
    const candidatos = activos
        // `cubiertoPor` calla al hallazgo cuyo mensaje ya trae otro activo: con un solo
        // segmento isquémico se activaban a la vez el WMSI y la isquemia de un
        // territorio, y el párrafo decía "~3 % de eventos por año" y "menor riesgo de
        // eventos" como si fueran dos cosas.
        .filter(h => !(h.cubiertoPor || []).some(id => ids.has(id)))
        // Fuera del informe: siguen en el panel y siguen moviendo la categoría.
        .filter(h => !paraInforme || nivelDe(h) !== 'pantalla')
        // La hipertensiva es el hallazgo de un estudio limpio y ruido al lado de uno
        // crítico.
        .filter(h => !(h.requiereSinCriticos && hayCritico))
        .map((h, i) => ({ h, i, nivel: nivelDe(h), orden: ORDEN[pesoDe(h, H)] ?? 2 }))
        .sort((a, b) => a.orden - b.orden || a.i - b.i);

    // La frase única de extensión reemplaza a los dos o tres que la componen, en la
    // posición del primero.
    const extension = fraseExtensionIsquemia(H, ids, rama, paraInforme);
    let vistoExtension = false;
    const conTexto = [];
    candidatos.forEach(c => {
        if (extension && HALLAZGOS_EXTENSION.includes(c.h.id)) {
            if (vistoExtension) return;
            vistoExtension = true;
            conTexto.push({ ...c, texto: extension });
            return;
        }
        let texto = null;
        const fuente = paraInforme ? c.h.dato : c.h.informe;
        try { texto = fuente ? fuente(H, rama) : null; } catch (e) { texto = null; }
        if (texto) conTexto.push({ ...c, texto });
    });

    // Los críticos entran todos; los de segunda línea, hasta completar el cupo.
    // `exentoDelTope` saca del cupo a los que valen por interpretación y no por peso.
    const sinTope = c => c.nivel === 'critico' || c.h.exentoDelTope;
    const fijos  = conTexto.filter(sinTope);
    const segunda = conTexto.filter(c => !sinTope(c));
    const cupo = Math.max(0, CUPO_PRONOSTICO - fijos.length);
    if (paraInforme) PRONOSTICO_RECORTADO = segunda.slice(cupo).map(c => c.h.id);
    // Se reordena todo junto: el exento no se va al frente por estar exento.
    const items = [...fijos, ...segunda.slice(0, cupo)]
        .sort((a, b) => a.orden - b.orden || a.i - b.i)
        .map(c => c.texto);

    if (!items.length) return '';

    const mayusI = t => t.charAt(0).toUpperCase() + t.slice(1);
    // Al informe: cada hallazgo es una oración propia de la conclusión, sin bisagra
    // ("Merecen señalarse… con valor pronóstico propio") ni párrafo aparte.
    if (paraInforme) return ' ' + items.map(mayusI).join('. ') + '.';

    // Un solo hallazgo va integrado; dos o más abren párrafo propio, porque tres
    // proposiciones con su implicancia dentro de una sola oración son ilegibles.
    if (items.length === 1) return rellenar(P.integrada, { hallazgo: items[0] });

    const bisagra = rellenar(
        H.negativoBajoRiesgo ? P.bisagraNegativa
        : RAMAS_POSITIVAS.includes(rama) ? P.bisagraPositiva
        : P.bisagraGeneral,
        { n: enPalabras(items.length) });
    const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);
    return '\n\n' + bisagra + ' ' + items.map(mayus).join('. ') + '.';
}

const NUMEROS_PROSA = { 2: 'dos', 3: 'tres', 4: 'cuatro', 5: 'cinco', 6: 'seis', 7: 'siete', 8: 'ocho' };
function enPalabras(n) { return NUMEROS_PROSA[n] || String(n); }

function bloqueViabilidad(H) {
    const T = NARRATIVA;
    if (!H.viabRespuesta && !H.viabGrosor) return '';

    const partes = [];
    if (H.viabSegDisfunc) partes.push(rellenar(T.viabDisfuncion, {
        n: H.viabSegDisfunc, plural: H.viabSegDisfunc === 1 ? 'segmento' : 'segmentos' }));
    if (H.viabRespuesta) partes.push(rellenar(T.viabRespuesta, {
        respuesta: VIAB_PROSA[H.viabRespuesta] || '' }));
    if (H.viabGrosor) partes.push(rellenar(
        H.viabGrosor >= GROSOR_VIABLE_MM ? T.viabGrosorPreservado : T.viabGrosorFino,
        { mm: nProsa(H.viabGrosor) }));
    if (!partes.length) return '';

    // La implicancia: es lo que decide si conviene revascularizar
    const cierre = { bifasica: T.viabImplicaBifasica, sostenida: T.viabImplicaSostenida,
                     sin_cambio: T.viabImplicaCicatriz }[H.viabRespuesta] || '';
    return (T.viabEncabezado + ' ' + partes.join(' ') + cierre).replace(/\s{2,}/g, ' ').trim();
}

// Bloque descriptivo del módulo de EAo severa asintomática. Cada frase se omite
// entera si le faltan datos: un informe con rayitas se lee como algo a medio hacer.
function bloqueEAoEjercicio(H) {
    const T = NARRATIVA, E = H.eaoEj;

    const severidad = E.ava ? rellenar(T.eaoEjSeveridad, { ava: nProsa(E.ava, 2) }) : '';

    let gradiente = '';
    if (E.gradRep && E.gradPost) {
        gradiente = rellenar(T.eaoEjGradiente, {
            gradRep: nProsa(E.gradRep, 0), gradPost: nProsa(E.gradPost, 0),
            delta: (E.deltaGrad >= 0 ? '+' : '') + nProsa(E.deltaGrad, 0),
            segundos: E.segDoppler ? rellenar(T.eaoEjSegundos, { seg: E.segDoppler }) : ''
        });
    } else if (E.gradRep) {
        gradiente = rellenar(T.eaoEjGradienteSolo, { gradRep: nProsa(E.gradRep, 0) });
    }

    // Vmax: el otro eje de la severidad, y el que mejor sigue la progresión.
    let vmax = '';
    if (E.vmaxRep && E.vmaxPost) {
        vmax = rellenar(T.eaoEjVmax, {
            vmaxRep: nProsa(E.vmaxRep, 1), vmaxPost: nProsa(E.vmaxPost, 1),
            delta: (E.deltaVmax >= 0 ? '+' : '') + nProsa(E.deltaVmax, 1) });
    } else if (E.vmaxRep) {
        vmax = rellenar(T.eaoEjVmaxSolo, { vmaxRep: nProsa(E.vmaxRep, 1) });
    }

    const vsi = E.vsi ? rellenar(E.vsi < 35 ? T.eaoEjVsiBajo : T.eaoEjVsi, { vsi: E.vsi }) : '';
    const ia = (E.ia && E.ia !== 'ninguna') ? rellenar(T.eaoEjIA, { ia: E.iaTxt }) : '';
    const aorta = E.aorta ? rellenar(T.eaoEjAorta, { mm: E.aorta }) : '';
    // Los dos caen rápido después de pedalear: cuál se priorizó cambia cómo se lee el
    // otro, y sin eso el informe no deja constancia de la secuencia.
    const adquisicion = E.primero
        ? rellenar(T.eaoEjAdquisicion, {
            primero: E.primeroTxt,
            segundos: E.segMotilidad
                ? rellenar(T.eaoEjAdquisicionSeg, { doppler: E.segDoppler || '—', motil: E.segMotilidad })
                : '' })
        : '';

    let psap = '';
    if (E.psapReposo && E.psapPost) psap = rellenar(T.eaoEjPsap, { psapRep: E.psapReposo, psapPost: E.psapPost });
    else if (E.psapPost) psap = rellenar(T.eaoEjPsapPost, { psapPost: E.psapPost });

    const sintomas = E.sintomas.length
        ? rellenar(T.eaoEjSintomas, {
            sintomas: listarEnProsa(E.sintomas.map(x => x.txt)),
            momento: E.momento ? ` (${E.momento})` : '' })
        : T.eaoEjSinSintomas;

    // La respuesta tensional NO se repite acá: el párrafo del método ya la describe y
    // la oración de cierre la usa como criterio. Decirla tres veces es apilarla.
    const tension = '';
    // adjetivoMETs y no capacidadFuncional: esta última trae la frase entera y saldría
    // "la capacidad funcional alcanzada fue buena capacidad funcional".
    const capacidad = H.mets
        ? rellenar(T.eaoEjCapacidad, { capacidad: adjetivoMETs(H.mets) }) : '';

    // Sin gradiente ni síntomas cargados el bloque no aporta nada
    if (!gradiente && !E.sintomas.length && !tension) return '';

    return rellenar(T.eaoEjBloque, {
        encabezado: H.eaoModerada ? T.eaoEjEncabezadoModerada : T.eaoEjEncabezadoSevera,
        severidadBasal: severidad, vmax, gradiente, vsi, ia, aorta, psap,
        sintomas, tension, capacidad, adquisicion })
        .replace(/\s{2,}/g, ' ').trim();
}

// El veredicto: lo único de este módulo que cambia una conducta.
function cierreEAoEjercicio(H, rama) {
    const T = NARRATIVA, E = H.eaoEj;
    // El veredicto lo puede corregir el operador, pero el informe no puede afirmar
    // "sin síntomas y con respuesta tensional normal" cuando hay síntomas tildados o
    // la TA fue anormal: sería falso. Ahí se dice que es SU criterio, sin negar los datos.
    if (H.eaoEjVeredicto === 'asintomatico') {
        // Síntomas tildados o caída >20 mmHg contradicen el veredicto: se informa que
        // es criterio del operador, sin negar los datos.
        if (E.sintomas.length > 0 || !!(E.ta && E.ta.fuerte)) return T.eaoEjAsintomaticoPeseA;
        // Respuesta tensional anormal pero sin criterio fuerte: se describe tal cual.
        if (E.ta && E.ta.anormal)
            return rellenar(T.eaoEjSinSintomasTaAnormal, { tension: E.ta.txt });
        return T.eaoEjAsintomatico;
    }
    if (H.eaoEjVeredicto !== 'no_asintomatico') return '';

    // En la rama hipotensiva la conclusión ya abre diciendo la caída tensional y su
    // peso pronóstico. Repetirla acá la pondría dos veces en el mismo párrafo.
    const taYaDicha = rama === 'hipotensiva';
    const taEsCriterio = !!(E.ta && E.ta.anormal);

    const motivos = [];
    if (E.sintomas.length) motivos.push(rellenar(T.eaoEjMotivoSintomas,
        { sintomas: listarEnProsa(E.sintomas.map(x => x.txt)) }));
    if (taEsCriterio && !taYaDicha) motivos.push(rellenar(T.eaoEjMotivoTension, { detalle: E.ta.corto }));

    if (!motivos.length) {
        // El único criterio era la tensional y ya quedó dicha: se la referencia.
        if (taYaDicha && taEsCriterio) return T.eaoEjNoAsintomaticoTaYaDicha;
        motivos.push('hallazgos con el esfuerzo');
    }
    return rellenar(T.eaoEjNoAsintomatico, { motivos: listarEnProsa(motivos) });
}

const mayuscula = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;

// Une oraciones sueltas en un párrafo. Algunas plantillas ya traen su punto final:
// sin esto quedaban dos ("…de la ASE.. Geometría no consignada.").
function unirOraciones(partes) {
    return partes
        .filter(Boolean)
        .map(x => mayuscula(String(x).trim().replace(/\.+$/, '')))
        .join('. ') + '.';
}

// La línea de antecedentes. No llegaba al informe: el que lee no sabía en qué contexto
// estaba interpretando el estudio.
function antecedentesEnProsa(H) {
    const T = NARRATIVA;
    const partes = [...H.antecedentes];
    if (H.atcVasos.length) partes.push(rellenar(T.antecedentesATC, {
        vasos: listarEnProsa(H.atcVasos),
        anio: H.atcAnio ? ` (${H.atcAnio})` : ''
    }));
    if (H.crmAmbiguo) partes.push(rellenar(T.antecedentesCrmAmbiguo, {
        anio: H.crmAnio ? ` (${H.crmAnio})` : '' }));
    else if (H.crmAnio || H.antCrm) partes.push(rellenar(T.antecedentesCRM, {
        anio: H.crmAnio ? ` (${H.crmAnio})` : ''
    }));
    // Valvulopatía de base, estructurada: entra antes del texto libre porque es el
    // dato duro.
    if (H.valvTipo) {
        partes.push(rellenar(T.antecedentesValvulopatia, {
            tipo: H.valvTipoTxt.toLowerCase(),
            severidad: H.valvSeveridadTxt ? ' ' + H.valvSeveridadTxt : '',
            bicuspide: H.valvBicuspide === 'si' ? ', sobre válvula bicúspide' : ''
        }));
    } else if (H.valvBicuspide === 'si') {
        partes.push('válvula aórtica bicúspide');
    }
    // El texto libre va al final y como ORACIÓN APARTE, no enganchado con "y": es el
    // relato del operador y suele traer su propia puntuación. Antes salía
    // "sobre válvula bicúspide y Seguimiento anual por bicúspide. Hermano operado..",
    // con el "y" fuera de lugar y el punto doblado.
    let txt = partes.length ? mayuscula(listarEnProsa(partes)) + '.' : T.sinAntecedentes + '.';
    if (H.antOtros) {
        const libre = H.antOtros.trim().replace(/\s*\.+\s*$/, '');
        if (libre) txt += ' ' + mayuscula(libre) + '.';
    }
    if (H.frenoFC) txt += ' ' + textoFrenoFC(H, T.antecedentesBB);
    const prog = progresionEnProsa(H);
    if (prog) txt += ' ' + prog;
    return txt;
}

// La progresión respecto del estudio previo, en una línea. Describe el cambio; lo
// que ese cambio implica para el seguimiento va al panel, no al informe.
function progresionEnProsa(H) {
    const r = H.progresion;
    if (!r || r.muyCorto || !r.hayAlgo) return '';
    const T = NARRATIVA;
    const partes = [];
    const dec = (txt, val, d, uni) => { if (val !== null)
        partes.push(`${txt} ${val >= 0 ? '+' : ''}${nProsa(val, d)} ${uni} por año`); };
    dec('la Vmax', r.vmax, 2, 'm/s');
    dec('el gradiente medio', r.grad, 1, 'mmHg');
    dec('el área valvular', r.ava, 2, 'cm²');
    dec('la aorta ascendente', r.aorta, 1, 'mm');
    if (!partes.length) return '';
    return rellenar(T.antecedentesProgresion, {
        anios: nProsa(r.anios, 1),
        cambios: listarEnProsa(partes)
    });
}

// El método, en prosa. Encabeza el bloque de reposo porque ese bloque se recorta solo
// para pegarlo en el formulario de la institución: sin esta oración, el recorte sale
// sin decir cómo se hizo el estudio. Las líneas rotuladas de Protocolo y Hemodinamia
// quedan igual arriba — es redundancia a propósito, preferible a perder el contexto.
function metodoEnProsa(H) {
    const T = NARRATIVA, ND = T.sinDato, NDF = T.sinDatoF;
    if (!T.metodoSetup) return '';

    // Cómo se hizo
    const partes = [rellenar(T.metodoSetup, {
        protocolo: H.protocoloTxt ? ' con protocolo de ' + H.protocoloTxt : '',
        carga: H.cargaKgm ? rellenar(T.metodoCarga, { carga: H.cargaKgm }) : '',
        etapa: H.etapa ? rellenar(T.metodoEtapa, { etapa: H.etapa }) : '',
        duracion: H.duracion ? rellenar(T.metodoDuracion, { duracion: H.duracion }) : ''
    })];

    // Los números del esfuerzo. Van siempre, con "no consignado" donde falte: son los
    // que antes garantizaba la línea de Hemodinamia, que ya no existe.
    partes.push(rellenar(T.metodoHemo, {
        fcBasal: H.fcBasal || ND,
        fcPico: H.fcPico || ND,
        pctFCmax: H.pctFCmax || ND,
        betabloqueo: H.frenoFC ? textoFrenoFC(H, T.metodoBetabloqueo) : '',
        taBasal: H.taBasal || ND,
        taPico: H.taPico || ND,
        dobleProducto: H.dobleProducto ? H.dobleProducto.toLocaleString('es-AR') : ND,
        metsMetodo: !H.mets ? '' : `, con ${nProsa(H.mets)} METs` + (
            H.pctMets ? ` (${H.pctMets} % del predicho para edad y sexo${H.capacidadReducida ? ', capacidad reducida para la edad' : ''})`
            : H.capacidadReducida ? ' (capacidad funcional reducida)' : ''),
        cronotropico: cronotropicaReducida(H)
            ? rellenar(T.metodoCronotropico, { indice: nProsa(H.indiceCronotropico, 2) }) : '',
        hrr1Oracion: (H.hrr1 !== null && H.hrr1 >= 0)
            ? rellenar(T.metodoHrr1Oracion, { hrr1: rellenar(T.metodoHrr1, { hrr1: H.hrr1 }) +
                (H.hrr1Lenta ? ' (lenta)' : ''),
                metodo: H.recuperacion === 'activa' ? T.metodoRecActiva : T.metodoRecPasiva })
            : T.metodoHrr1SinDato,
        causaDetencion: H.causaDetencionTxt || NDF
    }));

    // Una sola frase de respuesta hemodinámica, en orden de gravedad. Sin números:
    // los dio la oración anterior.
    if (H.hipotension) partes.push(T.respuestaHipotensiva);
    else if (H.hipertension)
        partes.push(H.basalElevada ? T.respuestaHipertensivaBasalAlta : T.respuestaHipertensiva);
    else if (H.fcSuboptima)
        partes.push(rellenar(T.respuestaFCSuboptima, {
            betabloqueante: H.frenoFC ? `, bajo tratamiento ${H.frenoFCTxt}` : ''
        }));
    else if (H.pctFCmax >= 85) partes.push(T.respuestaNormal);

    return partes.join(' ');
}

// Vista previa en vivo: los dos textos de motilidad de reposo, lado a lado, con el
// que va al informe marcado. Se mira mientras se carga el bull's eye.
// Quedó un solo motor: la comparación de textos ya no existe. La función se conserva
// vacía porque la llama el refresco de pantalla.
function renderComparacionMotilidad() {}

function datosReposoDe(H) {
    return { motilidadReposo: describirSegmentos(H.anormalesReposo, 'scoreReposo') };
}

// La motilidad de reposo: sólo los trastornos, por pared, sin territorio.
function motilidadReposoEnProsa(H, datosReposo) {
    const T = NARRATIVA;
    const pq = postquirurgicoEnProsa(H);
    if (!H.anormalesReposo.length) return pq ? pq + '; ' + T.reposoRestoNormal
        : (H.reposoNoConsignado ? T.reposoMotilidadNoConsignada : T.reposoMotilidadNormal);
    // "En relación con evento previo" exige las dos cosas: que nada haya cambiado
    // con el esfuerzo Y que el infarto esté cargado como antecedente.
    const base = rellenar(H.reposoTodoSecuela && H.infartoPrevio ? T.reposoMotilidadSecuela
                                                                : T.reposoMotilidadAlterada, datosReposo);
    return pq ? base.replace(/\.$/, '') + '; ' + pq : base;
}

// Hipoquinesia septal leve con cirugía previa: se describe con su causa, sin vaso.
function postquirurgicoEnProsa(H) {
    const segs = H.septalesPostquirurgicos || [];
    if (!segs.length) return '';
    return rellenar(NARRATIVA.reposoSeptalPostquirurgico, {
        descripcion: describirSegmentos(segs, 'scoreReposo'),
        cirugia: listarEnProsa(H.cirugiasSeptales)
    });
}

// El bloque de reposo, con forma estable: motilidad, FEy, llenado, geometría.
function bloqueReposo(H, datosReposo, datosConduccion, hayAsincronia) {
    const T = NARRATIVA, nada = '—';
    const partes = [];

    // Motilidad en reposo: se lee de los puntajes de reposo del bull's eye y de
    // ninguna otra clasificación. La hipoquinesia global es una declaración explícita
    // del operador y manda sobre la descripción segmentaria, igual que en elegirRama().
    if (H.patronGlobal) partes.push(T.reposoMotilidadGlobal);
    else partes.push(motilidadReposoEnProsa(H, datosReposo));
    if (hayAsincronia) partes.push(rellenar(T.asincroniaSeptalSuelta, datosConduccion).trim());

    // Función sistólica: siempre, con su número. La diastólica se fue a párrafo
    // propio: iba enganchada al final de esta frase y se perdía al leer.
    // Sin FEy se dice que no está, no "FEy — %" (auditoría 26/12/2026).
    partes.push(H.feyReposo > 0 ? `FEy ${H.feyReposo} %` : `FEy ${T.sinDatoF}`);

    // Geometría: siempre que esté medida
    if (['remodelado', 'hvi_concentrica', 'hvi_excentrica'].includes(H.geometriaVI))
        partes.push(rellenar(fueCorregido('geometria_vi') ? T.geometriaVIManual : T.geometriaVI, {
            geometria: GEOMETRIA_PROSA[H.geometriaVI], imvi: nProsa(H.imvi, 0), rwt: nProsa(H.rwt, 2)
        }).replace(/^El ventrículo izquierdo presenta /, 'geometría: '));
    else if (H.geometriaVI === 'normal') partes.push('geometría ventricular normal');
    else partes.push('geometría ' + NARRATIVA.sinDatoF);

    if (H.vdProsa) partes.push(H.vdProsa.replace(/^con /, ''));
    return unirOraciones(partes);
}

// La función diastólica, en su propio párrafo y con su rótulo.
function bloqueDiastolicaReposo(H) {
    const T = NARRATIVA, nada = '—';
    // Sin E/e' cargado no se afirma nada sobre las presiones: "relación E/e' —, sin
    // datos de aumento de las presiones de llenado" leía como una conclusión negativa
    // sobre un dato que no se midió.
    const hayEE = !!nProsa(H.eeReposo);
    if (H.fibrilacionAuricular)
        return unirOraciones([`relación E/e' ${hayEE ? nProsa(H.eeReposo) : NARRATIVA.sinDatoF}; ` +
            'en fibrilación auricular el algoritmo diastólico estándar no se aplica']);
    const partes = [hayEE
        ? `relación E/e' ${nProsa(H.eeReposo)}${presionesLlenadoEnProsa(H.diastGrado)}`
        : `relación E/e' ${NARRATIVA.sinDatoF}`];
    if (['g1', 'g2', 'g3'].includes(H.diastGrado))
        partes.push(rellenar(fueCorregido('diast_grado') ? T.diastolicaGradoManual : T.diastolicaGrado,
            { grado: DIAST_GRADO_PROSA[H.diastGrado] }).replace(/^La función/, 'función'));
    return unirOraciones(partes);
}

// Qué segmentos quedaron fuera del índice: el ápex siempre, los septales cuando el
// trastorno de conducción los vuelve no valorables.
function aclaracionWMSIDe(H) {
    const T = NARRATIVA;
    return H.wmsiExcluyeSeptales ? T.aclaracionWMSIAmbos : T.aclaracionWMSI;
}

// La línea cuantitativa de motilidad, siempre presente.
function lineaMotilidadEnProsa(H) {
    const T = NARRATIVA;
    if (H.wmsiReposo === null || H.wmsiEstres === null) return T.sinDatoF;
    const d = H.deltaWMSI;
    // Comprometido = anormal en reposo o en esfuerzo. Antes sólo contaba isquémicos y
    // secuelas, así que un WMSI de reposo de 1,12 convivía con "sin segmentos
    // comprometidos" en la misma línea.
    const ids = new Set();
    [H.isquemicos, H.aislados, H.anormalesReposo].forEach(g => (g || []).forEach(s => ids.add(s.id)));
    const comprometidos = ids.size;
    const detalle = [];
    if (H.isquemicos.length) detalle.push(`${H.isquemicos.length} con isquemia inducible`);
    if ((H.aislados || []).length) detalle.push('1 nuevo aislado');
    if (H.secuelas.length) detalle.push(`${H.secuelas.length} sin cambio significativo`);
    if (H.recuperaron.length) detalle.push(`${H.recuperaron.length} con mejoría`);
    if (H.sinParReposo.length) detalle.push(`${H.sinParReposo.length} sin par reposo/esfuerzo`);
    const segs = comprometidos === 0 ? 'sin segmentos comprometidos'
        : comprometidos === 1 ? `1 segmento comprometido (${detalle.join(', ')})`
        : `${comprometidos} segmentos comprometidos (${detalle.join(', ')})`;
    return `WMSI ${nProsa(H.wmsiReposo, 2)} → ${nProsa(H.wmsiEstres, 2)} ` +
           `(Δ ${(d > 0 ? '+' : '') + nProsa(d, 2)})${aclaracionWMSIDe(H)}; ${segs}.`;
}

// La isquemia en un vaso ya tratado se lee distinto. Sin el vaso de la angioplastia
// cargado como dato, el informe no puede decirlo.
function oracionRevascularizacion(H) {
    const T = NARRATIVA;
    if (!H.isquemicos.length) return '';
    const terr = H.patronApical ? [] : H.territoriosIsquemia;
    const partes = [];

    if (H.atcVasos.length && terr.length) {
        const tratados = terr.filter(t => H.atcVasos.includes(t));
        const anio = H.atcAnio ? ` (${H.atcAnio})` : '';
        if (tratados.length) {
            partes.push(rellenar(T.reestenosis, { territorio: territoriosEnProsa(tratados), anio }));
        } else {
            partes.push(rellenar(T.isquemiaOtroVaso, { territorio: territoriosEnProsa(terr), anio }));
        }
    }
    if (H.crmAnio || H.antCrm) {
        partes.push(rellenar(T.injertos, { anio: H.crmAnio ? ` (${H.crmAnio})` : '' }));
    }
    return partes.join('');
}

// La única fórmula de cierre permitida. El informe describe el hallazgo y su
// significado; el que prescribe es el clínico que deriva.
const CIERRE_INFORME = 'Se sugiere correlación clínica.';

// La deja una sola vez y como última oración. Las plantillas la traen en el medio
// —el párrafo pronóstico y la categorización se agregan después— y en varias ramas
// no la traían en absoluto.
function cerrarConFormula(texto) {
    return texto
        .replace(/\s*Se sugiere correlación clínica\.?/g, '')
        .replace(/\s+$/, '') + ' ' + CIERRE_INFORME;
}

// La FEy post-esfuerzo con su delta. Sale en el bloque de esfuerzo de las dos
// salidas; se escribe en un solo lugar para que digan el mismo número igual.
function feyEstresEnProsa(H) {
    if (!(H.feyEstres > 0)) return '';
    return `FEy post-esfuerzo ${H.feyEstres} %` +
        (H.deltaFey !== null ? ` (Δ ${H.deltaFey >= 0 ? '+' : ''}${H.deltaFey} ${puntosTxt(H.deltaFey)})` : '') + '.';
}

// Volúmenes ventriculares, cuando están cargados. Son opcionales: si no se miden,
// no se nombran. No intervienen en ningún criterio de positividad.
function volumenesEnProsa(vtd, vts, sufijo) {
    const s = sufijo ? ' ' + sufijo : '';
    const partes = [];
    if (vtd > 0) partes.push(`VTD${s} ${nProsa(vtd)} mL`);
    if (vts > 0) partes.push(`VTS${s} ${nProsa(vts)} mL`);
    return partes.length ? mayuscula(listarEnProsa(partes)) + '.' : '';
}

function fijaVerboDe(H) {
    return H.secuelas.every(x => x.scoreEstres === x.scoreReposo)
        ? 'no se modificó' : 'no mostró cambios significativos';
}

// Qué pasó con la alteración de reposo, dicho en la conclusión y con su territorio.
// La rama de secuela ya la nombra en el veredicto; la dilatada no tiene territorio.
function reposoEnConclusion(H, rama) {
    if (rama === 'dilatada' || H.patronGlobal) return '';
    const partes = [];
    const causa = H.infartoPrevio ? ', en relación con secuela de infarto previo' : '';
    if (H.secuelas.length) {
        if (rama !== 'secuela')
            partes.push(` Alteración basal en ${fraseTerritorioDe(H.secuelas)} sin cambios ` +
                `${fijaVerboDe(H) === 'no se modificó' ? '' : 'significativos '}con el esfuerzo${causa}.`);
        // El eco de esfuerzo no evalúa viabilidad: una sola frase, siempre la misma.
        partes.push(' ' + mayuscula(NARRATIVA.pronostico.secuelaPron) + '.');
    }
    if (H.recuperaron.length)
        partes.push(` La alteración basal en ${fraseTerritorioDe(H.recuperaron)} ` +
            `${H.recuperaron.every(x => x.scoreEstres === 1) ? 'se normalizó' : 'mejoró'} con el esfuerzo.`);
    return partes.join('');
}

function construirNarrativa(H) {
    const T = NARRATIVA;
    const rama = elegirRama(H);
    const nada = '—';
    const parrafos = [];
    // Las piezas sueltas del informe, antes de rotularlas y pegarlas. La salida para
    // el formulario de OSECAC las vuelve a ordenar en tres cuadros. Una sola redacción
    // para las dos salidas: si se escribieran dos veces, se separarían.
    const piezas = {};

    // El cuerpo es un esqueleto fijo de líneas rotuladas. Ver la nota en
    // report-templates.js: antes cambiaba de forma según qué campos había cargados.
    const ND = T.sinDato, NDF = T.sinDatoF;
    const linea = (plantilla, contenido) => parrafos.push(rellenar(plantilla, { contenido }));

    // ── INDICACIÓN ──
    let indic = [H.indicacionTxt, H.indicacionLibre].filter(Boolean).join('. ');
    if (H.indicacionAclaracion) indic = indic
        ? `${indic.replace(/\.*$/, '')} (${H.indicacionAclaracion.replace(/\.*$/, '')})`
        : H.indicacionAclaracion;
    linea(T.lineaIndicacion, indic || NDF);

    // ── ANTECEDENTES ──
    linea(T.lineaAntecedentes, antecedentesEnProsa(H));

    // Protocolo y Hemodinamia ya no tienen línea propia: decían exactamente lo mismo
    // que el párrafo de método del bloque de reposo, que es el que se recorta para el
    // formulario de la institución. Todos sus números viven ahora en metodoEnProsa().

    // ── CALIDAD ──
    const cal = [];
    cal.push(`ventana acústica ${H.ventanaTxt}`);
    cal.push(H.contraste === 'si' ? 'con contraste ecocardiográfico' : 'sin contraste');
    cal.push(`${H.segEvaluados} de 17 segmentos evaluables`);
    cal.push(H.fcImagen > 0
        ? `primera imagen post-esfuerzo a los ${H.segImagen || ND} segundos, con FC de ${H.fcImagen} lpm ` +
          `(${H.pctFCadq || ND} % de la FC pico)${H.adquisicionTardia ? ', por debajo del rango óptimo' : ''}`
        : (H.segImagen > 0
            ? `primera imagen post-esfuerzo a los ${H.segImagen} segundos, FC al adquirir ${NDF}`
            : `adquisición post-esfuerzo ${NDF}`));
    linea(T.lineaCalidad, unirOraciones(cal));

    // ── Datos del trastorno de conducción, comunes a los bloques ──
    const cond = H.conduccionProsa || {};
    const datosConduccion = {
        trastorno: cond.trastorno || '',
        alTrastorno: cond.alTrastorno || '',
        hallazgoSeptal: cond.hallazgoSeptal || '',
        noSecuela: H.infartoPrevio ? '' : ' y no a secuela isquémica',
        segmentosSeptales: segmentosEnProsa(H.septalesConduccion || []),
        ubicacionSeptal: ubicacionSegmentos(H.septalesConduccion || []),
        // Los septales apartados que empeoraron con el esfuerzo: no hacen positivo,
        // pero tampoco se callan (auditoría 26/12/2026).
        ubicacionSeptalEmpeora: ubicacionSegmentos(septalesQueEmpeoran(H))
    };
    const hayAsincronia = H.hayConduccion && (H.septalesConduccion || []).length > 0;

    const datosReposo = {
        fey: H.feyReposo || nada,
        ee: nProsa(H.eeReposo) || nada,
        vrt: nProsa(H.vrtReposo) || nada,
        segmentosSecuela: segmentosEnProsa(H.secuelas),
        deSegmentosSecuela: deSegmentos(H.secuelas),
        segmentosSecuelaArt: conc(H.secuelas, 'El segmento', 'Los segmentos'),
        verboSecuela: conc(H.secuelas, 'no modificó', 'no modificaron'),
        territorioSecuela: territoriosEnProsa(H.territoriosSecuela),
        territorioSecuelaFrase: fraseTerritorioSecuela(H),
        // Motilidad basal: describe TODO lo anormal en reposo, cualquiera haya sido
        // su respuesta al esfuerzo.
        motilidadReposo: describirSegmentos(H.anormalesReposo, 'scoreReposo'),
        // Si TODO lo basal quedó igual (o todo mejoró, o todo quedó sin par) alcanza con
        // "la alteración basal": el reposo ya la describió. Si fue sólo una parte, se
        // dice cuál.
        fijaSujeto: H.secuelas.length === H.anormalesReposo.length ? 'La alteración basal'
            // ", presente en reposo," y no " basal": "del segmento anterior basal basal"
            : mayuscula('la ' + describirSegmentos(H.secuelas, 'scoreReposo')) + ', presente en reposo,',
        // "No se modificó" sólo si el puntaje quedó igual. De leve a moderada, o de
        // disquinesia a aquinesia, el grado cambió pero no de forma significativa.
        fijaVerbo: fijaVerboDe(H),
        // Siempre dice cuál (Lucas, 11/11/2026): el cuadro de Esfuerzo se pega en un
        // formulario aparte y "la alteración basal" obligaba a volver al de Reposo.
        recuperaronSujeto: mayuscula('la ' + describirSegmentos(H.recuperaron, 'scoreReposo')),
        sinParSujeto: H.sinParReposo.length === H.anormalesReposo.length ? 'La alteración basal'
            : mayuscula('la ' + describirSegmentos(H.sinParReposo, 'scoreReposo')) + ', presente en reposo,',
        // Los segmentos basales anormales que mejoraron o que quedaron sin par:
        // antes se perdían del informe por completo.
        segmentosRecuperaron: segmentosEnProsa(H.recuperaron),
        recuperaronArt: conc(H.recuperaron, 'El segmento', 'Los segmentos'),
        verboRecuperaron: H.recuperaron.every(x => x.scoreEstres === 1) ? 'se normalizó' : 'mejoró',
        segmentosSinPar: segmentosEnProsa(H.sinParReposo),
        sinParArt: conc(H.sinParReposo, 'El segmento', 'Los segmentos'),
        sinParValorable: conc(H.sinParReposo, 'no resultó valorable', 'no resultaron valorables'),
        gradoFey: gradoFeyEnProsa(H.feyReposo),
        presionesLlenado: presionesLlenadoEnProsa(H.diastGrado),
        vd: H.vdProsa ? ', ' + H.vdProsa : ''
    };

    // ── REPOSO ──
    // Tres párrafos dentro del mismo bloque, separados por una línea en blanco: el
    // método, el eco de reposo y la función diastólica. Antes iban pegados en una
    // sola masa de texto y la diastólica se perdía al final de la frase de motilidad.
    // El texto libre reemplaza la descripción del reposo, no el método ni la
    // diastólica, que tienen sus propios datos.
    // Las tres piezas se guardan por separado: la salida para OSECAC las reparte en
    // cuadros distintos —el método es hemodinamia y va a Esfuerzo— y no puede
    // redactarlas por su cuenta sin que los dos informes se separen con el tiempo.
    piezas.metodo = metodoEnProsa(H);
    piezas.reposoEco = H.reposoLibre || bloqueReposo(H, datosReposo, datosConduccion, hayAsincronia);
    // Volúmenes de reposo: opcionales, y si se cargaron tienen que salir.
    piezas.volumenesReposo = volumenesEnProsa(H.vtdReposo, H.vtsReposo, '');
    if (piezas.volumenesReposo) piezas.reposoEco += ' ' + piezas.volumenesReposo;
    piezas.reposoDiastolica = bloqueDiastolicaReposo(H);
    piezas.reposoOsecac = reposoOsecacEnProsa(H, datosReposo, datosConduccion, hayAsincronia);
    // La hemodinamia es del esfuerzo: va a la línea de Esfuerzo, como en OSECAC.
    linea(T.lineaReposo, [
        piezas.reposoEco,
        rellenar(T.reposoDiastolica, { contenido: piezas.reposoDiastolica })
    ].filter(Boolean).join('\n\n'));

    // ── ESFUERZO ──
    // Sólo motilidad y respuesta contráctil. Lo hemodinámico vive en su línea y el
    // ST-T en las del ECG: antes la redacción de esta línea cambiaba según la TA.
    const acompanamiento = acompanamientoEnProsa(H);
    const datosEsfuerzo = {
        nuevas: nuevasEnProsa(H).may,
        nuevasMin: nuevasEnProsa(H).min,
        nuevasCuerpo: nuevasEnProsa(H).soloCuerpo,
        fijaSujeto: datosReposo.fijaSujeto,
        fijaVerbo: datosReposo.fijaVerbo,
        // Con un segmento nuevo aislado no se puede decir "sin nuevas alteraciones".
        sinNuevas: H.aislados.length ? '' : ', sin nuevas alteraciones',
        segmentos: segmentosEnProsa(H.isquemicos),
        deSegmentos: deSegmentos(H.isquemicos),
        territorio: territoriosEnProsa(H.territoriosIsquemia),
        territorioFrase: fraseTerritorioIsquemia(H),
        territorios: territoriosEnProsa(H.territoriosIsquemia),
        wmsiReposo: nProsa(H.wmsiReposo, 2) || nada,
        wmsiEstres: nProsa(H.wmsiEstres, 2) || nada,
        // El índice global puede BAJAR con isquemia nueva si otros segmentos mejoraron:
        // la plantilla decía "ascendió de X a Y" siempre y afirmaba lo contrario del
        // número que ella misma imprimía.
        frasewmsi: fraseWMSIEnProsa(H),
        acompanamiento: acompanamiento,
        caidaFey: H.caidaFey ? `, con caída de la FEy de ${H.feyReposo} % a ${H.feyEstres} % post-esfuerzo` : '',
        hallazgos: H.isquemicos.length
            ? `nuevas alteraciones de la motilidad: ${nuevasEnProsa(H).soloCuerpo}`
            : 'los hallazgos descritos',
        feyReposo: H.feyReposo || nada,
        feyEstres: H.feyEstres || nada,
        eeEstres: nProsa(H.eeEstres) || nada,
        vrtEstres: nProsa(H.vrtEstres) || nada,
        // Sin IT no hay VRT: "con VRT de — m/s" decía un número que no existe.
        vrtEstresFrase: nProsa(H.vrtEstres) ? `, con VRT de ${nProsa(H.vrtEstres)} m/s` : ', sin VRT medible',
        reservaGlobal: H.deltaFey === null ? '' : rellenar(
            H.reservaGlobal ? T.reservaGlobalConservada : T.reservaGlobalAusente,
            { feyReposo: H.feyReposo, feyEstres: H.feyEstres,
              deltaFey: H.reservaGlobal ? H.deltaFey : (H.deltaFey >= 0 ? '+' + H.deltaFey : H.deltaFey),
              puntos: puntosTxt(H.deltaFey) })
    };
    const plantillaEsfuerzo = {
        discordancia:  T.esfuerzoDiscordancia,
        dilatada:      T.esfuerzoDilatada,
        // Sin motilidad registrada no se puede decir que no hubo alteraciones nuevas:
        // los 17 segmentos están en el valor inicial, no en uno observado.
        noConcluyente: H.motilidadSinConfirmar ? T.esfuerzoSinMotilidad : T.esfuerzoNoConcluyente,
        hipotensiva:   T.esfuerzoHipotensiva,
        positivaMulti: T.esfuerzoPositivoMulti,
        positivaUnico: T.esfuerzoPositivoUnico,
        secuela:       T.esfuerzoSecuela,
        aislado:       T.esfuerzoAislado,
        diastolico:    T.esfuerzoDiastolico,
        // Una sola forma para la rama negativa: la asincronía septal es lo único que
        // cambia lo que se puede afirmar sobre la MOTILIDAD.
        negativa:      hayAsincronia ? T.esfuerzoConduccion : T.esfuerzoNegativo
    }[rama];
    // Sin línea diastólica propia, los valores se dicen acá: no pueden perderse.
    const plantillaFinal = (rama === 'diastolico' && !diastolicoEsfuerzoEnProsa(H).completo)
        ? T.esfuerzoDiastolicoConDatos : plantillaEsfuerzo;
    let textoEsfuerzo = rellenar(plantillaFinal, datosEsfuerzo);
    if (hayAsincronia && rama !== 'negativa') textoEsfuerzo += ' ' + T.limitacionSeptalEsfuerzo;
    if (H.hayConduccion && septalesQueEmpeoran(H).length)
        textoEsfuerzo += ' ' + rellenar(T.septalEmpeoraConduccion, datosConduccion);
    if (H.secuelas.length && H.isquemicos.length)
        textoEsfuerzo += ' ' + rellenar(T.parrafoSecuelaAgregado, datosReposo);
    // El segmento nuevo aislado se describe siempre, cualquiera sea la rama.
    if (H.aislados.length && rama !== 'aislado')
        textoEsfuerzo += ' ' + rellenar(T.aisladoAgregado, datosEsfuerzo);
    // Lo que le pasó con el esfuerzo a cada segmento basal anormal tiene que decirse
    // en alguna línea. Las ramas describen la isquemia nueva y la secuela; la mejoría
    // y el par faltante no los cubre ninguna.
    if (H.recuperaron.length)
        textoEsfuerzo += ' ' + rellenar(T.parrafoReservaRegional, datosReposo);
    if (H.sinParReposo.length)
        textoEsfuerzo += ' ' + rellenar(T.parrafoSinParReposo, datosReposo);
    // La FEy de esfuerzo se informa siempre, no sólo en las ramas que la nombraban
    if (H.feyEstres > 0 && !/FEy/.test(textoEsfuerzo))
        textoEsfuerzo += ' ' + feyEstresEnProsa(H);
    // Volúmenes post-esfuerzo: opcionales, como los de reposo.
    piezas.volumenEstres = volumenesEnProsa(H.vtdEstres, H.vtsEstres, 'post-esfuerzo');
    if (piezas.volumenEstres) textoEsfuerzo += ' ' + piezas.volumenEstres;
    // La oración del WMSI, tal como quedó armada: el cuadro de OSECAC la saca para no
    // decir el índice dos veces, y necesita el texto exacto para sacarlo entero. Son
    // dos formas porque sólo la plantilla de isquemia multiterritorial le engancha la
    // caída de la FEy; reconstruir una sola dejaba la oración puesta en la otra rama.
    piezas.oracionesWmsi = [
        `El WMSI ${datosEsfuerzo.frasewmsi}${datosEsfuerzo.caidaFey}.`,
        `El WMSI ${datosEsfuerzo.frasewmsi}.`
    ];
    piezas.esfuerzo = textoEsfuerzo;
    linea(T.lineaEsfuerzo, [piezas.metodo, textoEsfuerzo].filter(Boolean).join('\n\n'));

    // ── MOTILIDAD: la línea cuantitativa, siempre ──
    piezas.motilidad = lineaMotilidadEnProsa(H);
    linea(T.lineaMotilidad, piezas.motilidad);

    // ── ECG ──
    parrafos.push(rellenar(T.ecgReposo, { contenido: ecgReposoEnProsa(H) }));
    parrafos.push(rellenar(T.ecgPostEsfuerzo, { contenido: ecgEsfuerzoEnProsa(H) }));

    // ── ESTUDIO DIASTÓLICO ──
    const diast = diastolicoEsfuerzoEnProsa(H);
    piezas.diastolicoEsfuerzo = diast.completo;
    piezas.diastolicoDatos = diast.datos;
    // Si la conclusión nombra el diastólico, esta línea queda sólo con los datos: el
    // significado se dice una vez. Se ajusta después de armar la conclusión.
    const idxDiastolico = piezas.diastolicoEsfuerzo ? parrafos.push(piezas.diastolicoEsfuerzo) - 1 : -1;

    // ── MÓDULOS OPCIONALES ──
    piezas.modulos = [];
    if (H.viabEnUso) { const b = bloqueViabilidad(H); if (b) { piezas.modulos.push(rellenar(T.lineaViabilidad, { contenido: b })); linea(T.lineaViabilidad, b); } }
    if (H.eaoEjEnUso) { const b = bloqueEAoEjercicio(H); if (b) { piezas.modulos.push(rellenar(T.lineaValvular, { contenido: b })); linea(T.lineaValvular, b); } }

    // ── CONCLUSIÓN ──
    // Con FC subóptima la conclusión negativa arranca corta: la limitación es el foco
    let claveConclusion = rama;
    // Con METs bajos la capacidad funcional se informa en el párrafo pronóstico, con su
    // implicancia y su sugerencia: nombrarla también en el veredicto la dice dos veces.
    // Con la capacidad reducida para la edad la dice la oración de respuesta al esfuerzo.
    const cfVaAlParrafo = H.capacidadReducida;
    // Ídem la reserva contráctil: si no la hubo, el veredicto no puede afirmarla.
    const reservaVaAlParrafo = H.deltaFey !== null && !H.reservaGlobal && !H.caidaFey && H.feyReposo > 0;
    // Sin las dos FEy no hay reserva que afirmar (auditoría 26/12/2026): antes un
    // estudio sin FEy cerraba con "adecuada reserva contráctil".
    const sinReserva = reservaVaAlParrafo || H.deltaFey === null;
    if (rama === 'negativa' && H.hayConduccion) claveConclusion = 'negativaConduccion';
    else if (rama === 'negativa' && H.fcSuboptima) claveConclusion = 'negativaCorta';
    else if (rama === 'noConcluyente' && soloFaltoEstimulo(H)) claveConclusion = 'noConcluyenteEstimulo';
    const cf = H.capacidadFuncional || 'adecuada tolerancia al esfuerzo';
    const colaNegativa = cfVaAlParrafo
        ? (sinReserva ? '' : T.conclusiones.colaNegativaSoloRes)
        : rellenar(sinReserva ? T.conclusiones.colaNegativaSoloCF
                                      : T.conclusiones.colaNegativaAmbas, { capacidadFuncional: cf });

    let conclusion = rellenar(T.conclusiones[claveConclusion], {
        ...datosConduccion,
        colaNegativa,
        capacidadFuncional: cf,
        gradoFey: gradoFeyEnProsa(H.feyReposo),
        vdConcl: H.vdProsa ? ', ' + H.vdProsa : '',
        descripcionST: descripcionSTEnProsa(H),
        capacidadDilatada: (H.mets && !H.capacidadReducida) ? ` La capacidad funcional fue ${adjetivoMETs(H.mets)}.` : '',
        territorioFrase: fraseTerritorioIsquemia(H),
        territorioSecuelaFrase: fraseTerritorioSecuela(H),
        // Isquemia sobre un segmento ya alterado: se dice que el territorio tenía
        // alteración basal, no "nueva".
        sobreBasal: !H.progresaron.length ? ''
            : H.progresaron.length === H.isquemicos.length ? ' con alteración basal'
            : ', en parte sobre segmentos con alteración basal',
        secuelaCausa: H.infartoPrevio ? ', en relación con secuela de infarto previo' : '',
        fijaVerbo: fijaVerboDe(H),
        nuevasMin: nuevasEnProsa(H).min,
        motivoNoConcluyente: motivoNoConcluyente(H),
        vistoAlNivel: vistoAlNivelEnProsa(H)
    });

    // Modificadores: se insertan antes del punto final
    const extras = [];            // coletillas: se enganchan antes del punto final
    const oracionesFinales = [];  // oraciones completas: van después
    // Qué territorios se pudieron valorar. Va en todas las ramas salvo la no
    // concluyente, donde el motivo ya lo dice.
    if (H.territoriosNoEvaluables.length && rama !== 'noConcluyente') {
        const n = H.territoriosNoEvaluables.length;
        extras.push(rellenar(T.modificadores.territoriosNoEvaluables, {
            evaluables: territoriosEnProsa(H.territoriosEvaluables),
            noEvaluables: territoriosEnProsa(H.territoriosNoEvaluables),
            plural: n === 1 ? '' : 'ieron'
        }));
    }
    if (H.fcSuboptima && rama === 'negativa') extras.push(T.modificadores.fcSuboptima);
    // En un positivo la isquemia ya quedó demostrada y la FC insuficiente no lo invalida;
    // en un estudio sin isquemia, sí: no es un negativo pleno.
    const sinIsquemiaDemostrada = ['secuela', 'diastolico', 'dilatada'].includes(rama);
    if (H.fcSuboptima && sinIsquemiaDemostrada) oracionesFinales.push(T.modificadores.fcSuboptimaOracion);
    // La adquisición tardía ya no se cuela en la conclusión: es control de calidad del
    // operador, sale en el panel de pantalla, y el párrafo de calidad informa igual los
    // segundos y la FC de adquisición. La caída de la FEy, la hipertensiva, la
    // hipotensiva, la arritmia, los METs bajos y el HRR₁ salen juntos más abajo.
    // La conclusión no puede negar lo que el bloque de ECG describe
    if (H.stIsquemico && !H.hayConduccion && ['secuela', 'dilatada'].includes(rama))
        extras.push(rellenar(T.modificadores.discordancia, { descripcionST: descripcionSTEnProsa(H) }));
    // En la rama de HFpEF ya está en el núcleo de la conclusión: no se repite
    if (H.diastResultado === 'positivo' && rama !== 'diastolico')
        extras.push(T.modificadores.diastolicoPositivo);
    if (H.hayConduccion && rama !== 'negativa') {
        // Si ya se demostró isquemia en la DA con segmentos valorables, hablar de
        // sensibilidad reducida en ese territorio contradiría el propio hallazgo.
        const clave = H.territoriosIsquemia.includes('DA') ? 'conduccionSeptalAcotado' : 'conduccionSeptal';
        extras.push(rellenar(T.modificadores[clave], datosConduccion));
    }

    // ── El antecedente reencuadra el hallazgo ──
    // Va primero entre las oraciones finales: cambia cómo se lee la isquemia que el
    // veredicto acaba de informar, así que tiene que ir pegada a ella.
    // La conclusión SIEMPRE menciona la alteración de reposo, si la hay. Antes se
    // perdía en un positivo con secuela en otro territorio y en un negativo cuya
    // alteración basal mejoraba.
    const reposoConcl = reposoEnConclusion(H, rama);
    if (reposoConcl) oracionesFinales.push(reposoConcl);
    if (H.aislados.length && rama !== 'aislado')
        oracionesFinales.push(` Se observó además ${nuevasEnProsa(H).min}, hallazgo aislado de significado incierto.`);

    const revasc = oracionRevascularizacion(H);
    if (revasc) oracionesFinales.push(revasc);

    // Un negativo con estímulo suficiente afirma algo, no sólo niega: el bajo riesgo
    // de eventos es la información que el clínico se lleva. Se calcula ANTES del
    // bloque pronóstico porque decide cómo se encabeza el párrafo que lo matiza.
    // La cifra de "<1 % anual" sale de poblaciones con el eco completo: no puede
    // afirmarse con un territorio sin evaluar.
    H.negativoBajoRiesgo = esNegativoBajoRiesgo(H, rama);
    // La cifra ya no va al informe (Lucas, 18/11/2026): queda en el panel de pantalla.

    // Todo lo que le cambia la conducta al clínico: integrado si es uno, en párrafo
    // propio si son dos o más.
    const pronostico = oracionPronostica(H, rama);
    if (pronostico) oracionesFinales.push(pronostico);
    const respuestaEsf = respuestaEsfuerzoEnProsa(H);
    if (respuestaEsf) oracionesFinales.push(respuestaEsf);

    // ECG de esfuerzo no concluyente para isquemia: se dice en la conclusión SÓLO si la
    // motilidad es negativa, y sin interpretarlo más. (El bloque de ECG ya lo describe.)
    if (H.ecgResultado === 'No concluyente' && rama === 'negativa')
        oracionesFinales.push(' El ECG de esfuerzo resultó no concluyente para isquemia.');

    // El veredicto de la EAo asintomática va DESPUÉS: mueve la indicación quirúrgica,
    // que es lo más accionable que puede llevar este informe.
    if (H.eaoEjEnUso) {
        const cierre = cierreEAoEjercicio(H, rama);
        if (cierre) oracionesFinales.push(cierre);
    }

    if (extras.length) conclusion = conclusion.replace(/\.$/, '') + extras.join('') + '.';
    if (oracionesFinales.length) conclusion += oracionesFinales.join('');
    // La conclusión que escribe el operador cierra el informe: antes se cargaba y no
    // aparecía en ninguna parte.


    // El veredicto de suficiencia abre la conclusión, en la misma oración: es un
    // juicio y no un dato, así que no tiene línea propia en el cuerpo.
    // Sin FC pico no hay veredicto que dar: "Test insuficiente (— %)" no informa nada.
    const suf = !H.pctFCmax ? '' : rellenar(T.suficiencia, {
        suficiencia: H.pctFCmax >= 85 ? 'suficiente' : 'insuficiente',
        pctFCmax: H.pctFCmax,
        // El DP bajo es lo que hace no concluyente al estudio: va en la apertura.
        dobleProducto: (rama === 'noConcluyente' && H.estimuloInsuficiente)
            ? rellenar(T.suficienciaDobleProducto, { dp: H.dobleProducto.toLocaleString('es-AR') }) : '',
        betabloqueo: H.frenoFC ? textoFrenoFC(H, T.suficienciaBetabloqueo) : ''
    });
    // Sin FC pico (o sin edad) la suficiencia no se calla ni se da por buena: se dice
    // que no es valorable, y la conclusión sigue arrancando con mayúscula (auditoría
    // 26/12/2026; antes quedaba "Conclusión: prueba de eco estrés…" en minúscula).
    if (!suf) conclusion = conclusion.replace(/^Conclusión: (.)/, (_, c) => 'Conclusión: ' +
        rellenar(T.suficienciaNoValorable, { falta: !(H.fcPico > 0) ? 'FC pico' : 'edad' }) + ' ' + c.toUpperCase());
    // El veredicto abre con punto propio, así que lo que sigue arranca oración nueva.
    if (suf) conclusion = conclusion.replace(/^Conclusión: (.)/,
        (_, c) => 'Conclusión: ' + suf + ' ' + c.toUpperCase());
    // La categorización ya no va al informe (Lucas, 18/11/2026): confundía al que lo
    // recibe. Queda en pantalla, con su motivo, para el operador.
    // La conclusión que escribe el operador cierra el informe: antes se cargaba y no
    // aparecía en ninguna parte.
    if (H.conclusionLibre) conclusion += rellenar(T.conclusionLibre, { texto: H.conclusionLibre });
    // La fórmula de cierre va última, siempre y una sola vez. Varias ramas no la
    // traían —un estudio negativo terminaba en "Categorización: riesgo bajo"— y en
    // las que sí, el párrafo pronóstico y la categorización quedaban después de ella.
    conclusion = cerrarConFormula(conclusion);
    piezas.conclusion = conclusion;
    if (idxDiastolico >= 0 && /diastólico de esfuerzo/i.test(conclusion))
        parrafos[idxDiastolico] = piezas.diastolicoDatos;
    parrafos.push(conclusion);

    const texto = parrafos.join('\n\n');
    INCOHERENCIAS_INFORME = incoherenciasInforme(texto, H);
    return { rama, texto, piezas };
}

// ══════════════════════════════════════════════
//  SALIDA PARA EL FORMULARIO DE OSECAC
//
//  El formulario tiene tres cuadros —Reposo, Esfuerzo y Conclusión— y el informe
//  entra ahí a mano. Esta salida lo entrega ya repartido, en texto plano: sin
//  negritas, viñetas ni estilos, para pegar en el formulario o en un Google Doc sin
//  tener que limpiar nada.
//
//  No redacta: reparte. Las frases son las mismas piezas que arma
//  construirNarrativa(), porque dos redacciones del mismo hallazgo se separan con el
//  tiempo y terminan diciendo cosas distintas del mismo estudio.
//
//  Qué va en cada cuadro:
//    REPOSO      el eco basal (medidas, FEy, motilidad, diastólica, valvulopatía y
//                presión pulmonar) y, al final, el ECG basal.
//    ESFUERZO    primero la hemodinamia, después el eco post-esfuerzo y, al final, el
//                ECG de esfuerzo y recuperación.
//    CONCLUSIÓN  toda la interpretación, y nada de interpretación fuera de acá.
//
//  El ECG descriptivo (reposo y esfuerzo) va en los cuadros desde el rediseño V9. La
//  INTERPRETACIÓN del ECG sigue siendo de la conclusión y una sola vez: cuando el ST
//  no es interpretable (bloqueo de rama, marcapasos, digoxina…), cuando hay
//  discordancia con la motilidad, o —si la motilidad es negativa— cuando el ECG quedó
//  no concluyente.
// ══════════════════════════════════════════════

const OSECAC_BLOQUES = [
    { id: 'reposo',     titulo: 'REPOSO' },
    { id: 'esfuerzo',   titulo: 'ESFUERZO' },
    { id: 'conclusion', titulo: 'CONCLUSIÓN' }
];

// ══════════════════════════════════════════════
//  CUADRO DE REPOSO DE OSECAC (Lucas, 11/11/2026)
//  Se pega tal cual en el formulario. Igual que la conclusión del VI de la app de
//  eco Doppler: no repite las medidas crudas, sólo las que justifican una geometría
//  anormal o una dilatación. La motilidad va enganchada a la frase del ventrículo, la
//  FEy siempre con su número (es la referencia del Δ post-esfuerzo) y el ECG basal en
//  párrafo aparte. Lo que no se midió no se nombra: ni "Presión pulmonar no
//  estimada" ni "Sin valvulopatías significativas" sin ningún dato valvular cargado.
// ══════════════════════════════════════════════

// Diámetro diastólico por encima del normal, ASE 2015 (el mismo corte de eco Doppler).
const DDVI_NORMAL_MAX = { M: 58, F: 52 };   // mm
function viDilatado(H) {
    const lim = DDVI_NORMAL_MAX[H.sexo];
    return !!(lim && H.ddvi > lim);
}

const GEOMETRIA_OSECAC = {
    remodelado: 'remodelado concéntrico',
    hvi_concentrica: 'hipertrofia concéntrica',
    hvi_excentrica: 'hipertrofia excéntrica'
};

// La frase del ventrículo, sin predicado de motilidad. '' si no hay nada que decir.
function ventriculoOsecacEnProsa(H) {
    const dil = viDilatado(H);
    // Corregida a mano, los números pueden contradecir la clasificación elegida.
    const manual = fueCorregido('geometria_vi');
    const valores = [];
    if (dil) valores.push(`diámetro diastólico ${nProsa(H.ddvi)} mm`);
    if (!manual && H.imvi > 0) valores.push(`masa indexada ${nProsa(H.imvi, 0)} g/m²`);
    if (!manual && H.rwt > 0) valores.push(`espesor relativo ${nProsa(H.rwt, 2)}`);
    const par = valores.length ? ` (${valores.join(', ')})` : '';
    const geo = GEOMETRIA_OSECAC[H.geometriaVI];
    if (geo) return `Ventrículo izquierdo con ${geo}${dil ? ' y dilatación ventricular' : ''}${par}`;
    if (H.geometriaVI === 'normal') return dil
        ? `Ventrículo izquierdo dilatado con remodelado excéntrico${par}`
        : 'Ventrículo izquierdo de diámetros y espesores conservados, con geometría ventricular normal';
    return dil ? `Ventrículo izquierdo dilatado (diámetro diastólico ${nProsa(H.ddvi)} mm)` : '';
}

function reposoOsecacEnProsa(H, datosReposo, datosConduccion, hayAsincronia) {
    const T = NARRATIVA;
    const oraciones = [];

    if (H.reposoLibre) {
        // El texto libre del operador reemplaza la descripción del reposo, como en el
        // informe largo.
        oraciones.push(H.reposoLibre);
    } else {
        const vi = ventriculoOsecacEnProsa(H);
        const mot = H.patronGlobal ? T.reposoMotilidadGlobal
            : ((H.anormalesReposo.length || (H.septalesPostquirurgicos || []).length)
                ? motilidadReposoEnProsa(H, datosReposo) : '');
        if (vi && mot) {
            // "y" → "e" delante de i- / hi- (hipoquinesia, inferior…), como en eco Doppler.
            const primera = mot.trim().toLowerCase();
            const conj = /^(i|hi(?!e))/.test(primera) ? 'e' : 'y';
            // "dilatado (…) y aquinesia" une un adjetivo con un sustantivo: ahí va
            // ", con", como en eco Doppler. La conjunción sólo detrás de un complemento.
            const soloAdjetivo = !GEOMETRIA_OSECAC[H.geometriaVI] && H.geometriaVI !== 'normal';
            // Si la motilidad ya trae su propio ", con", dos oraciones: tres "con" seguidos no se leen.
            if (soloAdjetivo && /, con /.test(primera)) { oraciones.push(vi); oraciones.push(mot.trim()); }
            else oraciones.push(soloAdjetivo ? `${vi}, con ${primera}` : `${vi} ${conj} ${primera}`);
        } else {
            if (vi) oraciones.push(vi);
            oraciones.push(mot || (H.reposoNoConsignado ? T.reposoMotilidadNoConsignada : T.reposoMotilidadNormal));
        }
        if (hayAsincronia) oraciones.push(rellenar(T.asincroniaSeptalSuelta, datosConduccion).trim());
        oraciones.push(H.feyReposo > 0
            ? `Función sistólica ${gradoFeyEnProsa(H.feyReposo)} (FEy ${H.feyReposo} %)`
            : `FEy ${T.sinDatoF}`);
        if (H.vdProsa) oraciones.push(H.vdProsa.replace(/^con /, ''));
    }
    const vols = volumenesEnProsa(H.vtdReposo, H.vtsReposo, '');
    if (vols) oraciones.push(vols);

    // Diastólica: el E/e' de referencia y qué dice de las presiones.
    const hayEE = !!nProsa(H.eeReposo);
    if (H.fibrilacionAuricular) {
        oraciones.push(bloqueDiastolicaReposo(H));
    } else if (hayEE) {
        const pres = (H.diastGrado === 'g2' || H.diastGrado === 'g3') ? ', presiones de llenado elevadas'
            : H.diastGrado === 'indeterminada'
                ? ({ normales: ', presiones de llenado normales', elevadas: ', presiones de llenado elevadas' }[presionesIndeterminada()]
                   || T.presionesNoClasificable)
            : ', presiones de llenado normales';
        oraciones.push(`Relación E/e' ${nProsa(H.eeReposo)}${pres}`);
        if (['g1', 'g2', 'g3'].includes(H.diastGrado))
            oraciones.push(rellenar(fueCorregido('diast_grado') ? T.diastolicaGradoManual : T.diastolicaGrado,
                { grado: DIAST_GRADO_PROSA[H.diastGrado] }));
    }

    // Aurícula izquierda: sólo si está dilatada, con el valor que lo justifica.
    const lavi = parseFloat(String(H.lavi || '').replace(',', '.'));
    if (lavi > LAVI_ALTO) oraciones.push(`Aurícula izquierda dilatada (volumen indexado ${nProsa(lavi, 1)} mL/m²)`);

    const valv = valvulopatiaReposoEnProsa(H);
    if (valv !== 'Sin valvulopatías significativas.') oraciones.push(valv);
    if (H.psapReposo) oraciones.push(psapEnProsa(H));

    return unirOraciones(oraciones) + '\nECG basal: ' + ecgReposoEnProsa(H);
}

// ── Estudio diastólico de esfuerzo, con los valores que justifican el resultado ──
// Devuelve dos formas: la completa (resultado, valores e interpretación) y la de datos
// (resultado y valores), que usa el cuadro de Esfuerzo cuando la conclusión ya lo
// interpreta. Sin E/e' post-esfuerzo no hay estudio: no sale ninguna línea, en lugar
// del "No evaluado" de antes, que además salía con el estudio hecho y sin VRT.
function diastolicoEsfuerzoEnProsa(H) {
    if (H.fibrilacionAuricular) {
        const t = 'Estudio diastólico de esfuerzo: no aplicable en fibrilación auricular.';
        return { completo: t, datos: t };
    }
    const T = NARRATIVA;
    const r = H.diastResultado;
    if (!['negativo', 'positivo', 'indeterminado'].includes(r)) return { completo: '', datos: '' };
    const rep = nProsa(H.eeReposo), est = nProsa(H.eeEstres), vrt = nProsa(H.vrtEstres);
    // Corregido a mano sin los números: la frase de siempre, sin valores que inventar.
    if (!est) {
        const t = { negativo: T.diastolicoNegativo, positivo: T.diastolicoPositivo }[r] || '';
        return { completo: t, datos: t.replace(/,[^,]*$/, '.') };
    }
    const ee = rep ? `E/e' ${rep} → ${est}` : `E/e' post-esfuerzo ${est}`;
    const valores = vrt ? `${ee} y VRT ${vrt} m/s` : ee;
    const sinVRT = vrt ? '' : ' (VRT no medible)';
    const interp = {
        negativo: ', sin aumento de las presiones de llenado con el esfuerzo',
        positivo: ', con aumento de las presiones de llenado inducido por el ejercicio',
        indeterminado: ''
    }[r];
    const inicio = `Estudio diastólico de esfuerzo ${r}: ${valores}`;
    return {
        completo: `${inicio}${interp}${sinVRT}.`,
        datos: `${inicio}${sinVRT}.`
    };
}

// Dimensiones, espesores, volumen auricular y presión pulmonar. El cuerpo del
// informe los resume en "geometría ventricular normal"; el cuadro de Reposo los
// pide con su número.
function medidasReposoEnProsa(H) {
    const partes = [];
    if (H.ddvi) partes.push(`diámetro diastólico del ventrículo izquierdo ${nProsa(H.ddvi)} mm`);
    if (H.sivD) partes.push(`septum interventricular ${nProsa(H.sivD)} mm`);
    if (H.ppD) partes.push(`pared posterior ${nProsa(H.ppD)} mm`);
    if (H.volAI) partes.push(`volumen auricular izquierdo ${nProsa(H.volAI)} mL` +
        (H.lavi ? ` (${H.lavi})` : ''));
    return partes.length ? unirOraciones([listarEnProsa(partes)]) : '';
}

// La presión pulmonar se informa siempre: si no se estimó, se dice que no se estimó.
// Un cuadro de reposo sin la línea no distingue "normal" de "no medida".
function psapEnProsa(H) {
    return H.psapReposo
        ? `Presión sistólica pulmonar estimada ${nProsa(H.psapReposo)} mmHg.`
        : 'Presión pulmonar no estimada.';
}

// Valvulopatía de base. Sale de los campos estructurados, los mismos que alimentan
// la línea de antecedentes y la casuística.
function valvulopatiaReposoEnProsa(H) {
    const partes = [];
    if (H.valvTipo) partes.push(H.valvTipoTxt.toLowerCase() +
        (H.valvSeveridadTxt ? ' ' + H.valvSeveridadTxt : ''));
    if (H.valvBicuspide === 'si') partes.push('válvula aórtica bicúspide');
    return partes.length ? unirOraciones([listarEnProsa(partes)]) : 'Sin valvulopatías significativas.';
}

// La INTERPRETACIÓN del ECG en la conclusión (el ECG descriptivo ya va en los cuadros).
// Se agrega sólo si la conclusión no lo dijo ya por su cuenta: una mención, no dos.
function ecgEnConclusionOsecac(H, conclusion, rama) {
    const frases = [];
    const yaLoDice = txt => conclusion.toLowerCase().includes(txt);
    if (!H.stInterpretable && !yaLoDice('segmento st')) {
        const causa = H.conduccionLimita
            ? (H.conduccionProsa && H.conduccionProsa.alTrastorno ? H.conduccionProsa.alTrastorno : 'el trastorno de conducción')
            : (H.digoxina ? 'el tratamiento con digoxina' : 'las alteraciones del ST basal');
        frases.push(`El análisis del segmento ST no resultó interpretable por ${causa}.`);
    }
    // Cambios del ST sin correlato en la motilidad. Los cambios ya se describen en el
    // cuadro de esfuerzo; acá va una frase neutra —sin "isquémicos", "positiva" ni
    // "discordancia"— y una sola vez (si la conclusión de la rama ya lo dijo, no se repite).
    if (H.stIsquemico && !H.isquemicos.length && !yaLoDice('no se acompañaron')) {
        frases.push('Los cambios del segmento ST descritos no se acompañaron de alteraciones de la motilidad.');
    }
    // ECG no concluyente para isquemia: se dice en la conclusión SÓLO si la motilidad
    // es negativa, y sin interpretarlo más allá de eso.
    if (H.ecgResultado === 'No concluyente' && rama === 'negativa' && !yaLoDice('no concluyente para isquemia')) {
        frases.push('El ECG de esfuerzo resultó no concluyente para isquemia.');
    }
    return frases.join(' ');
}

/**
 * Los tres cuadros del formulario, en texto plano.
 * @returns {{reposo: string, esfuerzo: string, conclusion: string, texto: string}}
 */
function informeOsecac(H) {
    const { piezas, rama } = construirNarrativa(H);

    // ── REPOSO: el eco basal y, al final, el ECG basal ──
    const reposo = piezas.reposoOsecac;

    // ── ESFUERZO: la hemodinamia primero, después el eco post-esfuerzo ──
    // Los síntomas van en el renglón de hemodinamia, salvo que la descripción del
    // post-esfuerzo ya los haya nombrado: una vez alcanza.
    let hemodinamia = piezas.metodo;
    const sint = (H.sintomasEsfuerzo || '').trim();
    if (sint && !piezas.esfuerzo.toLowerCase().includes(sint.toLowerCase()))
        hemodinamia += ` Refirió ${sint.toLowerCase()} durante el esfuerzo.`;
    // ── CONCLUSIÓN: toda la interpretación, y sólo acá ──
    let conclusion = mayuscula(piezas.conclusion.replace(/^Conclusión:\s*/, ''));

    // El diastólico de esfuerzo se informa como dato en el cuadro de Esfuerzo y como
    // interpretación en el de Conclusión. Cuando la conclusión ya lo explica, acá
    // queda sólo el resultado: si no, la misma oración sale dos veces casi igual.
    const diastolico = /diastólico de esfuerzo/i.test(conclusion)
        ? piezas.diastolicoDatos
        : piezas.diastolicoEsfuerzo;

    // El WMSI se dice una sola vez, en la línea cuantitativa: ahí además viene con el
    // delta, los segmentos comprometidos y qué quedó excluido del índice. Sale la
    // oración entera, y la caída de la FEy que viajaba pegada a ella vuelve sola.
    let textoEsfuerzo = piezas.esfuerzo;
    const oracionWmsi = (piezas.oracionesWmsi || []).find(o => textoEsfuerzo.includes(o));
    if (oracionWmsi) {
        textoEsfuerzo = textoEsfuerzo
            .replace(' ' + oracionWmsi, '')
            .replace(oracionWmsi, '')
            .trim();
        if (!/FEy/.test(textoEsfuerzo)) {
            const fey = feyEstresEnProsa(H);
            if (fey) textoEsfuerzo += ' ' + fey;
        }
    }

    const esfuerzo = [
        hemodinamia,
        // Sin la línea cuantitativa del WMSI (Lucas, 11/11/2026): en el cuadro no aporta.
        textoEsfuerzo,
        diastolico,
        ...piezas.modulos,
        'ECG de esfuerzo y recuperación: ' + ecgEsfuerzoEnProsa(H)
    ].filter(Boolean).join('\n');
    const ecg = ecgEnConclusionOsecac(H, conclusion, rama);
    // El agregado del ECG entra antes del cierre: la fórmula tiene que seguir siendo
    // la última oración.
    if (ecg) conclusion = cerrarConFormula(conclusion).replace(CIERRE_INFORME, ecg + ' ' + CIERRE_INFORME);

    const bloques = { reposo, esfuerzo, conclusion };
    const texto = OSECAC_BLOQUES
        .map(b => b.titulo + '\n' + bloques[b.id])
        .join('\n\n');
    return { ...bloques, texto };
}

// ── Guarda de coherencia ──────────────────────
// Red de seguridad para el peor error posible: un informe que contradice lo que se
// cargó. La causa original —la línea de Reposo decidiéndose por la clasificación de
// respuesta al esfuerzo— ya está arreglada; esto existe para que, si vuelve a pasar
// por otro camino, se vea en pantalla antes de firmar en vez de pasar inadvertido.
// Nunca altera el informe: sólo lo denuncia.
let INCOHERENCIAS_INFORME = [];

function incoherenciasInforme(texto, H) {
    const malos = [];
    const nAnormales = (H.anormalesReposo || []).length;
    // Los dos motores tienen su propia frase de normalidad: la guarda mira las dos, o
    // dejaría de proteger justo al cambiar de motor.
    const REPOSO_NORMAL = /Reposo:[^]*?(motilidad parietal normal|motilidad parietal global y segmentaria conservada)/i;
    if (nAnormales && REPOSO_NORMAL.test(texto.split('\n\nEsfuerzo:')[0]))
        malos.push(`El informe afirma motilidad parietal normal en reposo, pero hay ` +
            `${nAnormales} segmento${nAnormales === 1 ? '' : 's'} con puntaje anormal en el reposo ` +
            `del bull's eye (${segmentosEnProsa(H.anormalesReposo)}).`);
    if ((nAnormales || H.isquemicos.length) && /sin segmentos comprometidos/.test(texto))
        malos.push('El informe dice "sin segmentos comprometidos" habiendo segmentos alterados cargados.');
    if (!nAnormales && !H.patronGlobal && /Reposo:[^\n]*en relación con evento previo/.test(texto))
        malos.push('El informe atribuye el reposo a un evento previo sin segmentos anormales en reposo.');
    return malos;
}

function motivoNoConcluyente(H) {
    const m = [];
    if (H.motilidadSinConfirmar)
        m.push('no haberse registrado la motilidad segmentaria');
    else if (H.motilidadNoValorable)
        m.push(H.segEvaluados === 0
            ? 'no haberse registrado la motilidad segmentaria'
            : `motilidad no valorable en ninguno de los territorios coronarios ` +
              `(${H.segEvaluados} de 16 segmentos con par reposo/post-esfuerzo)`);
    if (H.ventana === 'limitada') m.push('ventana acústica limitada');
    // El DP, el %FCMT y el betabloqueo ya los dice la apertura "Test insuficiente (…)".
    if (H.estimuloInsuficiente) m.push(H.pctFCmax ? 'estímulo insuficiente'
        : `estímulo insuficiente (doble producto ${H.dobleProducto.toLocaleString('es-AR')})`);
    if (H.adquisicionTardia) m.push('adquisición post-esfuerzo tardía');
    if (H.fcSuboptima && !H.estimuloInsuficiente) m.push('no haberse alcanzado la FC objetivo');
    return listarEnProsa(m) || 'limitaciones técnicas del estudio';
}

// No concluyente sólo por falta de estímulo, con la motilidad vista y la ventana buena:
// se puede decir qué se vio al nivel alcanzado.
// Cortes cronotrópicos (Lucas, 02/12/2026), los mismos en pantalla y en el informe:
//  · Reserva de FC = FC pico ÷ FC reposo, anormal <1,80 (paso E del protocolo ABCDE,
//    ejercicio o dobutamina; Cortigiani, Eur Heart J 2021). Antes la app usaba 1,85.
//  · Índice cronotrópico = (pico − reposo) ÷ (220 − edad − reposo), anormal <0,80;
//    bajo betabloqueo o cronotrópico negativo, <0,62. Los dos cortes se derivaron con
//    220 − edad, que es el denominador que usa la app.
// Se exigen AMBOS por debajo del corte (criterio propio, vigente desde antes).
const CORTE_RESERVA_FC = 1.80;
function corteIndiceCrono(frenoFC) { return frenoFC ? 0.62 : 0.80; }
function cronotropicaReducida(H) {
    return H.indiceCronotropico !== null && H.reservaFC !== null &&
           H.indiceCronotropico < corteIndiceCrono(H.frenoFC) && H.reservaFC < CORTE_RESERVA_FC;
}

// Qué significa la respuesta al esfuerzo alterada, en una oración y sin pronóstico.
// Los números ya están en Esfuerzo.
function respuestaEsfuerzoEnProsa(H) {
    const T = NARRATIVA.conclusiones;
    const items = [];
    if (H.capacidadReducida)
        items.push(H.causaDetencion === 'otro'
            ? rellenar(T.capacidadReducidaNoCV, { causa: H.causaDetencionTxt })
            : (H.mets < 4 ? T.capacidadSeveramenteReducida : T.capacidadReducida));
    if (cronotropicaReducida(H)) items.push(T.cronotropicaReducida);
    if (H.hrr1Lenta) items.push(T.recuperacionLenta);
    return items.length ? ' ' + mayuscula(listarEnProsa(items)) + '.' : '';
}

function soloFaltoEstimulo(H) {
    return H.estimuloInsuficiente && !H.motilidadSinConfirmar && !H.motilidadNoValorable &&
           H.ventana !== 'limitada' && !H.adquisicionTardia;
}

function vistoAlNivelEnProsa(H) {
    const mot = H.aislados.length
        ? 'Sin isquemia demostrable en la motilidad parietal, más allá del hallazgo aislado descrito,'
        : 'Sin nuevas alteraciones de la motilidad parietal';
    // Sólo se niega el ST si se pudo leer.
    if (!H.stInterpretable) return mot.replace(/,$/, '');
    return mot + ' ni cambios isquémicos del ST';
}

// ══════════════════════════════════════════════
//  VERSIÓN DEL INFORME
//
//  El texto del informe y los datos del estudio son UNA SOLA versión. Antes se
//  podía generar el informe, cambiar la FEy post y guardar en la planilla y en el
//  historial con el texto viejo: la fila quedaba con la FEy nueva y la prosa
//  anterior, afirmando una reserva contráctil que los números ya no sostenían.
// ══════════════════════════════════════════════

// Huella de los datos con los que se generó el texto que está en pantalla.
let HUELLA_INFORME = null;

// Campos que NO alimentan el informe: cambiarlos no lo desactualiza.
// La aclaración de la indicación sí sale en el informe desde v2.3: cambiarla lo desactualiza.
const CAMPOS_AJENOS_AL_INFORME = ['categorizacion', 'firma_medico', 'paciente_nombre'];

function huellaDelEstudio() {
    const campos = {};
    document.querySelectorAll('input[id], textarea[id], select[id]').forEach(el => {
        if (CAMPOS_AJENOS_AL_INFORME.includes(el.id)) return;
        campos[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return JSON.stringify({ campos, reposo: WM.reposo, estres: WM.estres });
}

// Texto tal como lo dejó el generador. Si el que está en pantalla difiere, la
// diferencia la escribió el operador a mano y no se pisa sin preguntar.
let TEXTO_GENERADO = '';

function informeFueEditado() {
    const out = document.getElementById('reporte-output');
    if (!out || !TEXTO_GENERADO) return false;
    return out.textContent.trim() !== TEXTO_GENERADO.trim();
}

function marcarInformeEditado() {
    const aviso = document.getElementById('informe-editado');
    if (aviso) aviso.style.display = informeFueEditado() ? 'block' : 'none';
    marcarInformeDesactualizado();
}

function informeEstaAlDia() {
    const out = document.getElementById('reporte-output');
    if (!out || !out.textContent.trim()) return false;
    return HUELLA_INFORME === huellaDelEstudio();
}

// Cartel sobre el informe cuando dejó de corresponder a los datos cargados.
function marcarInformeDesactualizado() {
    const out = document.getElementById('reporte-output');
    const aviso = document.getElementById('informe-desactualizado');
    if (!out || !aviso) return;
    const viejo = out.textContent.trim() && !informeEstaAlDia();
    aviso.style.display = viejo ? 'block' : 'none';
    out.classList.toggle('informe-viejo', !!viejo);
}

// Antes de guardar en cualquier lado: el texto tiene que ser de esta versión.
// Devuelve el informe a guardar, o '' si no hay nada que guardar.
function informeParaGuardar() {
    const out = document.getElementById('reporte-output');
    let texto = out ? out.textContent.trim() : '';
    if (!texto) { generarInforme(); return out ? out.textContent.trim() : ''; }
    if (informeEstaAlDia() && !informeFueEditado()) return texto;

    // Una edición a mano NO se pisa en silencio: la decisión es del operador. Antes
    // de este cambio el informe se regeneraba solo y una corrección escrita a mano
    // se perdía sin aviso.
    if (informeFueEditado()) {
        const regenerar = confirm(
            'Editaste el informe a mano' +
            (informeEstaAlDia() ? '.' : ' y además cambiaste datos después de generarlo.') +
            '\n\nAceptar: regenerar el informe desde los datos actuales. Se PIERDE tu edición.' +
            '\nCancelar: guardar el informe tal como lo escribiste.');
        if (!regenerar) return texto;
    }

    generarInforme();
    texto = out.textContent.trim();
    showNotice('Se regeneró el informe desde los datos actuales.', 'warn');
    return texto;
}

// ── Botón "Generar informe" ───────────────────
function generarInforme() {
    // Si report-templates.js no cargó (caché vieja del index.html, archivo faltante),
    // el botón fallaría mudo. Mejor decirlo.
    if (typeof NARRATIVA === 'undefined') {
        alert('No se cargaron las plantillas del informe (report-templates.js).\n\n' +
              'Suele ser la caché del navegador: recargá con Cmd+Shift+R.\n' +
              'Si sigue igual, verificá que report-templates.js esté en la misma carpeta que index.html.');
        return;
    }
    if (currentProtocol !== 'ejercicio') {
        alert('El informe narrativo está redactado para el protocolo de ejercicio. Para dobutamina o dipiridamol, usá "Planilla de datos".');
        return;
    }
    // La causa de detención no se puede deducir: la sabe el operador y nadie más. Antes
    // venía precargada en "FC objetivo alcanzada", y un estudio detenido al 70 % de la
    // FCMT salía afirmando que se había alcanzado el objetivo en la misma oración que
    // decía lo contrario. Ahora arranca vacía y sin ella no se genera el informe.
    if (!v('ej_causa_detencion')) {
        mostrarValidacion([{ nivel: 'error', txt:
            'Falta la causa de detención de la prueba. Es un dato que sólo sabe quien hizo el estudio: ' +
            'la app no puede deducirlo, y sin él el informe no puede describir cómo terminó el esfuerzo.' }]);
        const campo = document.getElementById('ej_causa_detencion');
        if (campo) { campo.scrollIntoView({ behavior: 'smooth', block: 'center' }); campo.focus(); }
        return;
    }
    // Todo lo derivado se recalcula AHORA, de una sola instantánea: el refresco
    // diferido de 250 ms dejaba la categoría anterior en el primer informe.
    if (deducirTimer) { clearTimeout(deducirTimer); deducirTimer = null; }
    autocompletarInterpretacion();
    const H = recolectarHallazgos();
    const { rama, texto } = construirNarrativa(H);

    const fEst = v('fecha_estudio');
    const fecha = fEst
        ? new Date(fEst + 'T12:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
        : new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });

    const encabezado = [
        'ECOCARDIOGRAMA DE ESTRÉS CON EJERCICIO',
        `${v('paciente_nombre') || v('paciente_id') || 'Paciente s/ identificar'}` +
            `${v('paciente_id') && v('paciente_nombre') ? ' · HC ' + v('paciente_id') : ''}` +
            ` · ${v('edad') || '—'} años · ${document.getElementById('sexo').value === 'M' ? 'masculino' : 'femenino'}` +
            ` · ${fecha}`
    ].join('\n');

    const firma = firmaInforme();
    const informe = `${encabezado}\n\n${texto}\n${firma ? '\n' + firma + '\n' : ''}`;

    aprenderIndicacion();
    validarEstudio(rama);

    const out = document.getElementById('reporte-output');
    out.style.display = 'block';
    out.textContent = informe;
    // La salida para el formulario de OSECAC se arma en el mismo acto: dos botones
    // distintos terminarían mostrando dos versiones del mismo estudio.
    pintarInformeOsecac(H);
    HUELLA_INFORME = huellaDelEstudio();
    TEXTO_GENERADO = informe;
    marcarInformeEditado();
    out.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── VALIDACIÓN DEL ESTUDIO ────────────────────
// No bloquea la generación del informe: avisa qué falta o qué es incoherente.
function validarEstudio(rama) {
    const av = [];   // { nivel: 'error'|'warn'|'info', txt }
    // Lo primero: si el texto recién generado contradice lo cargado, eso va arriba de
    // todo. Es el único aviso que dice "no firmes esto".
    INCOHERENCIAS_INFORME.forEach(txt => av.push({ nivel: 'error',
        txt: 'INCOHERENCIA DEL INFORME — no lo firmes así. ' + txt +
             ' Avisá de este caso: es un error de la app, no de la carga.' }));
    // Nada se recorta del párrafo pronóstico sin que el operador pueda verlo.
    if (PRONOSTICO_RECORTADO.length) {
        const H0 = recolectarHallazgos();
        const nombres = PRONOSTICO_RECORTADO
            .map(id => { const h = HALLAZGOS.find(x => x.id === id);
                         try { return h && h.motivo(H0); } catch (e) { return null; } })
            .filter(Boolean);
        av.push({ nivel: 'info', txt:
            `El párrafo pronóstico se limitó a ${CUPO_PRONOSTICO} hallazgos. Quedó fuera del informe: ` +
            `${listarEnProsa(nombres)}. Sigue contando para la categoría de riesgo.` });
    }
    // METs del ergómetro distintos de los de la fórmula: el informe usa la fórmula.
    {
        const ergo = num('ej_mets_ergo'), formula = metsDeCarga(num('ej_carga'), num('peso'));
        if (ergo > 0 && formula !== null && Math.abs(ergo - formula) >= METS_DIFERENCIA_AVISO)
            av.push({ nivel: 'warn', txt: `El ergómetro informa ${nProsa(ergo)} METs y la fórmula del ACSM ` +
                `da ${nProsa(formula)}: el informe usa ${nProsa(formula)}. Si los dos informes van a la ` +
                'misma historia clínica, van a decir capacidades distintas.' });
    }
    // Medidas del VI implausibles: no se calculó nada, y hay que decir por qué.
    medidasVI().problemas.forEach(txt => av.push({ nivel: 'error',
        txt: txt + ' Mientras siga así, no se calculan la masa ni el espesor relativo, ' +
             'y la geometría queda sin consignar en el informe.' }));
    const cnt = contarMotilidad();
    const edad = parseInt(v('edad')) || 0;
    const fcPico = num('esf_max_fc');
    const resultado = document.getElementById('resultado_estudio').value;

    if (!v('paciente_id') && !v('paciente_nombre')) av.push({ nivel: 'warn', txt: 'Falta el nombre del paciente.' });
    if (!edad) av.push({ nivel: 'error', txt: 'Falta la edad: sin ella no se calcula la FC máxima predicha ni la adecuación del estudio.' });
    if (!document.getElementById('indicacion').value) av.push({ nivel: 'warn', txt: 'Falta la indicación del estudio.' });
    if (!v('fevi_reposo')) av.push({ nivel: 'warn', txt: 'Falta la FEy en reposo.' });

    if (cnt.evalRep === 0 || cnt.evalEst === 0) {
        av.push({ nivel: 'error', txt: 'Motilidad segmentaria incompleta: falta cargar reposo y/o pico. El informe se genera sin análisis segmentario.' });
    } else {
        if (cnt.sinPar > 0) av.push({ nivel: 'error', txt: `${cnt.sinPar} segmento(s) cargado(s) en una sola fase: no se puede definir su respuesta. Completar o dejar ambos en "no evaluado".` });
        if ((17 - cnt.evalEst) > 2 || (17 - cnt.evalRep) > 2) av.push({ nivel: 'warn', txt: 'Más de 2 segmentos no visualizados: estudio subóptimo (ASE). Considerar contraste ecocardiográfico y consignarlo como limitación.' });
    }

    if (currentProtocol === 'ejercicio') {
        if (!fcPico) av.push({ nivel: 'error', txt: 'Falta la FC pico: es el dato que define si el estudio es concluyente.' });
        else if (edad) {
            const pct = Math.round(fcPico / (220 - edad) * 100);
            if (pct < 85 && resultado === 'negativo') {
                av.push({ nivel: 'error', txt: `FC pico ${pct}% de la máxima predicha (<85%) con resultado NEGATIVO: por criterio debe informarse como NO CONCLUYENTE (o negativo submáximo).` });
            }
        }
        if (!num('esf_max_tas')) av.push({ nivel: 'warn', txt: 'Falta la TA sistólica del máximo esfuerzo: sin ella no hay doble producto ni respuesta tensional.' });
        if (!num('esf_rec_fc')) av.push({ nivel: 'info', txt: 'Sin FC al 1.er minuto de recuperación: se pierde el HRR₁, marcador pronóstico independiente.' });
        if (!num('ej_fc_img')) av.push({ nivel: 'error', txt: 'Falta la FC al adquirir la primera imagen post-esfuerzo: sin ese dato no se puede afirmar que la adquisición fue oportuna.' });
        else if (fcPico > 0 && (num('ej_fc_img') / fcPico) < 0.85)
            av.push({ nivel: 'warn', txt: 'Imagen post-esfuerzo adquirida con <85% de la FC pico: la sensibilidad está reducida y debe constar en el informe.' });
        if (!num('ej_carga')) av.push({ nivel: 'info', txt: 'Sin carga alcanzada (Kgm/min).' });
        if (!num('ej_etapa')) av.push({ nivel: 'info', txt: 'Sin etapa alcanzada: la conclusión no va a poder decir en qué etapa se detuvo.' });
    }

    // ── La causa de detención no se deduce, pero SÍ se puede contrastar con los
    //    números. Un motivo que los contradice es casi siempre el valor por defecto
    //    que quedó sin tocar, y termina en el informe como afirmación falsa.
    const causa = v('ej_causa_detencion');
    if (causa && currentProtocol === 'ejercicio') {
        const pct = (edad && fcPico) ? Math.round(fcPico / (220 - edad) * 100) : null;
        const tasB = num('esf_basal_tas'), tasP = num('esf_max_tas');
        const dTAS = (tasB > 0 && tasP > 0) ? tasP - tasB : null;
        const hayArritmia = ARRITMIAS.some(a2 => { const el = document.getElementById(a2.id); return el && el.checked; });
        const contra = {
            fc_objetivo:  pct !== null && pct < 85 &&
                `elegiste "FC objetivo alcanzada" pero se llegó al ${pct} % de la FC máxima predicha`,
            hipotension:  dTAS !== null && dTAS > -10 &&
                `elegiste "Hipotensión" pero la TA sistólica ${dTAS >= 0 ? 'subió ' + dTAS : 'bajó sólo ' + (-dTAS)} mmHg`,
            hipertensiva: tasP > 0 && tasP < 210 &&
                `elegiste "Respuesta hipertensiva" pero la TA sistólica pico fue de ${tasP} mmHg`,
            st_t:         !document.getElementById('ecg_st_tipo').value &&
                'elegiste "Cambios del ST-T" pero no cargaste ningún cambio del ST en el ECG post-esfuerzo',
            arritmia:     !hayArritmia &&
                'elegiste "Arritmia" pero no marcaste ninguna en el bloque de arritmias'
        }[causa];
        if (contra) av.push({ nivel: 'warn', txt:
            `La causa de detención no coincide con los datos: ${contra}. El informe va a decir lo que elegiste.` });
    }

    // El resultado ya no se elige a mano: lo deduce la app. Estas comprobaciones
    // sólo tienen sentido cuando el operador lo corrigió.
    if (fueCorregido('resultado_estudio')) {
        if (resultado === 'positivo' && cnt.isquemicos === 0)
            av.push({ nivel: 'warn', txt: 'Elegiste resultado POSITIVO pero ningún segmento muestra isquemia inducible. Verificá la carga de motilidad.' });
        if (resultado === 'negativo' && cnt.isquemicos > 0)
            av.push({ nivel: 'warn', txt: `Elegiste resultado NEGATIVO pero hay ${cnt.isquemicos} segmento(s) con deterioro en el pico. Revisá.` });
    }

    const terrSel = document.getElementById('territorio_afectado').value;
    if (cnt.territorios.length && terrSel === 'ninguno' && fueCorregido('territorio_afectado'))
        av.push({ nivel: 'info', txt: `El bull's eye muestra compromiso de ${cnt.territorios.join(' + ')} y dejaste el territorio en "Ninguno".` });

    // Misma función que usa el autocompletado: la validación no puede discrepar con
    // la propia sugerencia de la app. Sólo avisa cuando el operador la corrigió.
    if (rama && fueCorregido('resultado_estudio')) {
        const esperado = resultadoSugerido(recolectarHallazgos(), rama);
        if (resultado && esperado && resultado !== esperado)
            av.push({ nivel: 'info', txt: `El informe narrativo sale por la rama "${rama}" (correspondería "${esperado}") y vos elegiste otro resultado. Si fue a propósito, ignorá este aviso.` });
    }

    if (document.getElementById('ventana').value === 'limitada' && cnt.evalRep >= 17 && cnt.evalEst >= 17)
        av.push({ nivel: 'warn', txt: 'Marcaste ventana limitada pero evaluaste los 17 segmentos. El informe sale por la rama NO CONCLUYENTE: verificá si la ventana fue realmente limitada.' });

    // El texto libre de reposo no lo lee el motor: si contradice lo cargado, el informe
    // se contradice a sí mismo (el párrafo dice una FEy y la conclusión razona con otra).
    const libre = v('reposo_libre');
    if (libre) {
        const feyCampo = num('fevi_reposo');
        const m = libre.match(/FEy?\s*:?\s*(\d{1,2})\s*%/i);
        if (m && feyCampo > 0 && Math.abs(parseInt(m[1]) - feyCampo) >= 1)
            av.push({ nivel: 'error', txt: `El texto libre dice FEy ${m[1]} % y el campo tiene ${feyCampo} %. El informe va a mostrar un valor y razonar con el otro.` });
        if (!m && feyCampo > 0)
            av.push({ nivel: 'info', txt: 'El texto libre de reposo no menciona la FEy; el resto del informe la usa igual desde el campo.' });
        const hablaDeAlteracion = /aquinesi|acinesi|hipoquinesi|hipocinesi|disquinesi|discinesi/i.test(libre);
        if (hablaDeAlteracion && cnt.evalRep > 0 && !SEGMENTS.some(sg => WM.reposo[sg.id] > 1))
            av.push({ nivel: 'error', txt: 'El texto libre describe alteraciones de la motilidad en reposo, pero en el bull\'s eye todos los segmentos están normales. La conclusión se arma con el bull\'s eye.' });
    }

    const patronEl = document.getElementById('patron_motilidad');
    if (patronEl.value === 'segmentaria' && detectarPatronGlobal())
        av.push({ nivel: 'warn', txt: 'El patrón cumple criterio de compromiso global (≥12 segmentos, tres territorios, FEy ≤40 %) pero está marcado como segmentario: la conclusión va a atribuir territorios coronarios.' });
    if (patronEl.value === 'global' && !detectarPatronGlobal())
        av.push({ nivel: 'info', txt: 'Marcaste patrón global sin que se cumpla el criterio de referencia (≥12 segmentos, tres territorios, FEy ≤40 %). El informe respeta tu criterio.' });

    const conduccion = document.getElementById('ecg_conduccion').value;
    if (CONDUCCION_LIMITA_SEPTUM.includes(conduccion)) {
        if (document.getElementById('ecg_st_tipo').value)
            av.push({ nivel: 'warn', txt: 'Cargaste cambios del ST con un trastorno de conducción: el informe los describe pero deja constancia de que el análisis del ST no es valorable.' });
        const septalesAlterados = SEGMENTOS_SEPTALES.filter(id => WM.reposo[id] > 1 || WM.estres[id] > 1);
        if (septalesAlterados.length && resultado === 'positivo' && cnt.isquemicos === 0)
            av.push({ nivel: 'error', txt: 'Resultado POSITIVO sostenido sólo por segmentos septales con trastorno de conducción: esa alteración es eléctrica, no isquémica. Revisá el resultado.' });
        if (septalesAlterados.length)
            av.push({ nivel: 'info', txt: `${septalesAlterados.length} segmento(s) septal(es) quedan fuera del análisis isquémico por el trastorno de conducción. El WMSI de la tabla los sigue incluyendo.` });
    }

    return mostrarValidacion(av);
}

// Pinta el panel de validación. Extraído de validarEstudio() para que el bloqueo por
// causa de detención pueda usar el mismo lugar y el mismo formato.
function mostrarValidacion(av) {
    const panel = document.getElementById('validacion-panel');
    if (!panel) return true;
    const resumen = document.getElementById('completud-resumen');
    const detalle = document.getElementById('completud-detalle');
    const errores = av.filter(a => a.nivel === 'error').length;
    const avisos = av.length - errores;
    if (resumen) resumen.textContent = av.length
        ? [errores ? `${errores} ${errores === 1 ? 'error' : 'errores'}` : '',
           avisos ? `${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}` : ''].filter(Boolean).join(' · ')
        : 'Sin observaciones';
    if (detalle) detalle.classList.toggle('con-errores', errores > 0);
    if (!av.length) {
        panel.style.display = 'block';
        panel.className = 'validacion-panel val-ok';
        panel.innerHTML = '<strong>✓ Control de completitud:</strong> sin observaciones.';
        return true;
    }
    const orden = { error: 0, warn: 1, info: 2 };
    av.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
    const icono = { error: '⛔', warn: '⚠️', info: 'ℹ️' };
    panel.style.display = 'block';
    panel.className = 'validacion-panel' + (av.some(a => a.nivel === 'error') ? ' val-error' : ' val-warn');
    panel.innerHTML = '<strong>Control de completitud del informe</strong><ul>' +
        av.map(a => `<li class="val-${a.nivel}">${icono[a.nivel]} ${a.txt}</li>`).join('') + '</ul>';
    return !av.some(a => a.nivel === 'error');
}

// ── CHECKLIST PRE-ESTUDIO ─────────────────────
function updateChecklistBadge() {
    const todos = document.querySelectorAll('.chk-pre');
    const ok = Array.from(todos).filter(c => c.checked).length;
    const badge = document.getElementById('checklist-badge');
    if (!badge) return;
    badge.textContent = `${ok} / ${todos.length}`;
    badge.style.background = ok === todos.length ? 'var(--color-success-bg)' : '';
    badge.style.color = ok === todos.length ? 'var(--color-success)' : '';
}


// ══════════════════════════════════════════════
//  IDENTIFICADOR DEL ESTUDIO
//  Se arma al empezar cada estudio y se mantiene mientras sea el mismo: guardar
//  dos veces manda el MISMO id y el Apps Script REEMPLAZA la fila en vez de
//  duplicarla, así una corrección deja en la planilla la versión final. Cambia
//  al iniciar un estudio nuevo (otro paciente). Viaja en el borrador para que
//  recuperar un estudio en curso conserve su identidad.
// ══════════════════════════════════════════════
let estudioId = null;

function generarEstudioId() {
    const f = v('fecha_estudio') || new Date().toISOString().slice(0, 10);
    // La unicidad y la estabilidad las da el sufijo temporal. NO se arma con la HC:
    // la HC suele cargarse o corregirse DESPUÉS de empezar, y si el id dependiera de
    // ella, corregir la HC crearía una fila nueva en vez de reemplazar la anterior.
    // La HC ya va en su propia columna.
    return 'ee-' + f + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

function nuevoEstudioId() { estudioId = generarEstudioId(); return estudioId; }

// El guardado en la planilla lo hace guardarEstudio() desde la botonera (GUARDAR
// ESTUDIO). Acá sólo queda la configuración de la planilla.

// ── Configuración de la planilla ──
function abrirConfigPlanilla() {
    document.getElementById('modal-planilla')?.remove();
    const m = document.createElement('div');
    m.id = 'modal-planilla';
    m.className = 'modal-fondo';
    m.innerHTML = `
      <div class="modal-caja">
        <h3 class="section-title">Configurar la planilla</h3>
        <p class="firma-nota">Los estudios se agregan a una hoja de Google Sheets mediante un Apps Script.
        Eco estrés tiene <strong>su propia planilla</strong> (Base de Datos Eco Estrés), separada de la de eco Doppler convencional: no se comparte el script.</p>
        <div class="form-group" style="margin-top:0.75rem">
            <label for="cfg_url">URL del Apps Script (termina en /exec)</label>
            <input type="text" id="cfg_url" placeholder="https://script.google.com/macros/s/.../exec" value="${EstresSheets.getUrl()}">
        </div>
        <div class="form-group">
            <label for="cfg_hoja">Nombre de la hoja</label>
            <input type="text" id="cfg_hoja" placeholder="Estrés" value="${EstresSheets.getHoja()}">
        </div>
        <div class="form-group">
            <label for="cfg_sheet">URL del Sheet (opcional, para abrirlo rápido)</label>
            <input type="text" id="cfg_sheet" placeholder="https://docs.google.com/spreadsheets/..." value="${EstresSheets.getSheetUrl()}">
        </div>
        <p class="firma-nota" style="margin-top:0.5rem">El script se copia con <strong>Ver código del script</strong>
            y se pega en la planilla (Extensiones → Apps Script). Al guardar, la app espera la respuesta
            y te confirma si la fila se escribió.</p>
        <div class="report-controls" style="margin-top:1rem">
            <button class="btn btn-primary btn-sm" onclick="guardarConfigPlanilla()">Guardar</button>
            <button class="btn btn-secondary btn-sm" onclick="verCodigoScript()">Ver código del script</button>
            <button class="btn btn-secondary btn-sm" onclick="probarPlanilla()">Probar conexión</button>
            <button class="btn btn-secondary btn-sm" onclick="document.getElementById('modal-planilla').remove()">Cerrar</button>
        </div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', ev => { if (ev.target === m) m.remove(); });
}

function guardarConfigPlanilla() {
    EstresSheets.setUrl(document.getElementById('cfg_url').value);
    EstresSheets.setHoja(document.getElementById('cfg_hoja').value);
    EstresSheets.setSheetUrl(document.getElementById('cfg_sheet').value);
    document.getElementById('modal-planilla').remove();
    refrescarBadgePlanilla();
    showNotice('Configuración guardada.', 'ok');
}

// La insignia del panel de planilla: sólo dice si la planilla está configurada.
function refrescarBadgePlanilla() {
    const badge = document.getElementById('planilla-badge');
    if (badge) badge.textContent = EstresSheets.estaConfigurado() ? 'configurada' : 'sin configurar';
}

function verCodigoScript() {
    const codigo = EstresSheets.codigoScript();
    navigator.clipboard?.writeText(codigo).then(
        () => showNotice('Código del script copiado. Pegalo en Extensiones → Apps Script de tu Sheet.', 'ok'),
        () => descargarTexto(codigo, 'apps-script-eco-estres.gs')
    );
}

function probarPlanilla() {
    const u = EstresSheets.urlDePrueba();
    if (!u) { showNotice('Primero cargá la URL del script.', 'warn'); return; }
    window.open(u, '_blank');
}


function descargarTexto(texto, nombreArchivo) {
    try {
        const blob = new Blob([texto], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nombreArchivo;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
        // Si el navegador bloquea la descarga, al menos que el texto no se pierda
        const w = window.open('', '_blank');
        if (w) { w.document.write('<pre>' + texto.replace(/</g, '&lt;') + '</pre>'); w.document.title = nombreArchivo; }
        else alert('No se pudo descargar el archivo. Copiá los informes desde el historial.');
    }
}


function getResponseText(scRep, scEst) {
    const r = classifyResponse(scRep, scEst);
    return r.key === 'isquemia' ? 'ISQUEMIA INDUCIBLE'
         : r.key === 'viable' && scEst === 1 ? 'VIABILIDAD (normalización)'
         : r.label;
}

function v(id) {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
}

// Texto visible de un <select>. Un select con un valor que ya no existe queda en
// selectedIndex −1: leer options[-1].text tira TypeError y mata al generador de informe.
function textoSelect(id) {
    const el = document.getElementById(id);
    if (!el || el.selectedIndex < 0) return '—';
    return el.options[el.selectedIndex].text;
}

// Imprime siempre sobre un informe generado (evita imprimir una hoja vacía)
function imprimirReporte() {
    const out = document.getElementById('reporte-output');
    if (!out.textContent.trim()) generarReporte();
    setTimeout(() => window.print(), 150);
}

/**
 * Copia texto plano al portapapeles.
 * @param {string} txt   lo que se copia, tal cual se ve en pantalla
 * @param {string} que   cómo nombrarlo en el aviso ("El informe", "El cuadro REPOSO")
 * @param {Element} [elemento] de dónde salió: si no se puede copiar solo, se deja
 *                             seleccionado para copiar con Cmd+C
 */
function copiarTexto(txt, que, elemento) {
    if (!txt || !txt.trim()) { alert('Primero generá el informe.'); return; }

    // navigator.clipboard NO existe si la página se abrió con doble clic (file://):
    // no es un contexto seguro. Sin este respaldo el botón no hacía nada ni avisaba.
    const respaldo = () => {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        if (ok) showNotice(`${que} se copió al portapapeles.`, 'ok');
        else {
            // Última salida: dejarlo seleccionado para que copie con Ctrl/Cmd+C
            seleccionarTexto(elemento || document.getElementById('reporte-output'));
            showNotice(`No se pudo copiar solo. ${que} quedó seleccionado: copiá con Cmd+C.`, 'warn');
        }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt)
            .then(() => showNotice(`${que} se copió al portapapeles.`, 'ok'))
            .catch(respaldo);
    } else {
        respaldo();
    }
}

function copiarReporte() {
    copiarTexto(document.getElementById('reporte-output').textContent, 'El informe');
}

// ── Los tres cuadros de OSECAC ────────────────
// Lo que se copia sale del elemento, no de una regeneración: el botón tiene que
// entregar exactamente lo que el operador está viendo.
function copiarBloqueOsecac(id) {
    const b = OSECAC_BLOQUES.find(x => x.id === id);
    const el = document.getElementById('osecac-' + id);
    if (!b || !el) return;
    copiarTexto(el.textContent, `El cuadro ${b.titulo}`, el);
}

function copiarOsecacTodo() {
    const txt = OSECAC_BLOQUES
        .map(b => {
            const el = document.getElementById('osecac-' + b.id);
            return b.titulo + '\n' + ((el && el.textContent) || '');
        })
        .join('\n\n');
    copiarTexto(txt, 'El informe para OSECAC', document.getElementById('osecac-salida'));
}

// ── Edición a mano de los cuadros ─────────────
// Misma protección que el informe largo: lo que dejó el generador se recuerda, y si
// lo que está en pantalla difiere, la diferencia la escribió el operador y no se
// pisa sin preguntar.
let TEXTO_OSECAC = {};

function osecacFueEditado() {
    return OSECAC_BLOQUES.some(b => {
        const el = document.getElementById('osecac-' + b.id);
        if (!el || TEXTO_OSECAC[b.id] === undefined) return false;
        return el.textContent.trim() !== TEXTO_OSECAC[b.id].trim();
    });
}

function marcarOsecacEditado() {
    const aviso = document.getElementById('osecac-editado');
    if (aviso) aviso.style.display = osecacFueEditado() ? 'block' : 'none';
}

// Pinta los tres cuadros. Se llama desde generarInforme(): una sola acción produce
// el informe largo y la salida para el formulario, así no pueden quedar en
// versiones distintas del mismo estudio.
function pintarInformeOsecac(H) {
    const caja = document.getElementById('osecac-salida');
    if (!caja) return;
    caja.style.display = 'block';

    // Una edición a mano no se pisa en silencio: la decisión es del operador.
    if (osecacFueEditado() && !confirm(
            'Editaste a mano los cuadros para OSECAC.\n\n' +
            'Aceptar: rehacerlos desde los datos actuales. Se PIERDE tu edición.\n' +
            'Cancelar: dejarlos como los escribiste.')) {
        marcarOsecacEditado();
        return;
    }

    const bloques = informeOsecac(H);
    OSECAC_BLOQUES.forEach(b => {
        const el = document.getElementById('osecac-' + b.id);
        if (el) el.textContent = bloques[b.id];
        TEXTO_OSECAC[b.id] = bloques[b.id];
    });
    marcarOsecacEditado();
}

// Lo que hay en los cuadros ahora mismo, con la edición incluida. Se guarda con el
// borrador: cerrar el navegador no puede costar una corrección escrita a mano.
function cuadrosOsecacEnPantalla() {
    const o = {};
    OSECAC_BLOQUES.forEach(b => {
        const el = document.getElementById('osecac-' + b.id);
        if (el && el.textContent.trim()) o[b.id] = el.textContent;
    });
    return o;
}

function restaurarCuadrosOsecac(guardados, generados) {
    const caja = document.getElementById('osecac-salida');
    if (!caja) return;
    TEXTO_OSECAC = (generados && typeof generados === 'object') ? { ...generados } : {};
    const hay = guardados && Object.keys(guardados).length;
    OSECAC_BLOQUES.forEach(b => {
        const el = document.getElementById('osecac-' + b.id);
        if (el) el.textContent = (guardados && guardados[b.id]) || '';
    });
    caja.style.display = hay ? 'block' : 'none';
    marcarOsecacEditado();
}

function seleccionarTexto(el) {
    if (!el) return;
    const rango = document.createRange();
    rango.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(rango);
}

function seleccionarInforme() {
    seleccionarTexto(document.getElementById('reporte-output'));
}

function limpiarFormulario() {
    if (!confirm('¿Confirma iniciar un nuevo estudio? Se borrarán todos los datos.')) return;
    resetFormulario();
}

function resetFormulario() {
    // Las fechas también: la del estudio previo sobrevivía y calculaba la progresión
    // del paciente anterior. La del estudio vuelve a hoy más abajo (setFechaHoy).
    document.querySelectorAll('input[type="text"], input[type="number"], input[type="date"], textarea').forEach(el => {
        if (CAMPOS_NO_ESTUDIO.includes(el.id)) return;   // la firma sobrevive al cambio de paciente
        el.value = '';
    });
    document.querySelectorAll('input[type="checkbox"]').forEach(el => el.checked = false);
    document.querySelectorAll('select').forEach(el => el.selectedIndex = 0);

    // Bloque ECG: borrar las filas y eventos creados al vuelo. Sin esto, los hallazgos
    // y las arritmias del paciente anterior quedaban en pantalla (fuga entre pacientes).
    if (typeof ECGmod !== 'undefined') ECGmod.reset();

    SEGMENTS.forEach(s => { WM.reposo[s.id] = 0; WM.estres[s.id] = 0; });
    reiniciarHerramientasMotilidad();
    renderBullsEye('svg-reposo', 'reposo');
    renderBullsEye('svg-estres', 'estres');
    buildSegmentsTable();
    updateWMSI();

    document.getElementById('reporte-output').style.display = 'none';
    restaurarCuadrosOsecac(null, null);   // paciente nuevo: los cuadros arrancan vacíos
    document.getElementById('resultado-banner').style.display = 'none';
    document.getElementById('validacion-panel').style.display = 'none';
    const completud = document.getElementById('completud-detalle');
    if (completud) { completud.open = false; completud.classList.remove('con-errores'); }
    const resumenCompletud = document.getElementById('completud-resumen');
    if (resumenCompletud) resumenCompletud.textContent = 'Sin comprobar';
    setFechaHoy();
    nuevoEstudioId();   // paciente nuevo: id nuevo, para no reemplazar la fila del anterior
    medicacionActual = [];
    renderMedicacion();
    camposCorregidos = {};   // paciente nuevo: la app vuelve a proponer todo
    calcGeometria(); calcDiastolico(); mostrarDatosBasalesHeredados();
    pintarBloqueValvulopatia();
    ajustarAltos();
    setProtocol('ejercicio');
    setSpecialTab('eao_ejercicio');
    updateChecklistBadge();
    calcEjercicio();
    document.getElementById('aviso-adquisicion').style.display = 'none';
}

// ── PRESETS ───────────────────────────────────
function setVal(id, val) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.tagName === 'SELECT') {
        for (let i = 0; i < el.options.length; i++) {
            if (el.options[i].value === val) { el.selectedIndex = i; break; }
        }
    } else if (el.type === 'checkbox') {
        el.checked = !!val;
    } else {
        el.value = val;
    }
}

function setWM(scores) {
    // scores = { reposo: {segId: score, ...}, estres: {segId: score, ...} }
    // Cargar la motilidad entera cuenta como haberla leído, igual que un estudio
    // recuperado del historial: si no, el preset sale no concluyente por sí mismo.
    marcarMotilidadTocada();
    if (scores.reposo) Object.entries(scores.reposo).forEach(([id, sc]) => { WM.reposo[parseInt(id)] = sc; });
    if (scores.estres) Object.entries(scores.estres).forEach(([id, sc]) => { WM.estres[parseInt(id)] = sc; });
    renderBullsEye('svg-reposo', 'reposo');
    renderBullsEye('svg-estres', 'estres');
    buildSegmentsTable();
    updateWMSI();
}

function allSegments(score) {
    const o = {};
    for (let i = 1; i <= 17; i++) o[i] = score;
    return o;
}

function applyPreset(name) {
    resetFormulario();

    const P = PRESETS[name];
    if (!P) return;

    // Datos del paciente
    if (P.edad) setVal('edad', P.edad);
    if (P.sexo) setVal('sexo', P.sexo);
    if (P.peso) { setVal('peso', P.peso); setVal('dob_peso', P.peso); setVal('dip_peso', P.peso); }
    if (P.altura) setVal('altura', P.altura);
    calcBSA();

    ['esf_basal_tas','esf_basal_tad','esf_basal_fc','esf_max_tas','esf_max_tad','esf_max_fc',
     'esf_rec_tas','esf_rec_tad','esf_rec_fc','esf_max_sint'].forEach(k => { if (P[k]) setVal(k, P[k]); });
    if (P.ventana) setVal('ventana', P.ventana);
    if (P.indicacion) setVal('indicacion', P.indicacion);

    // Antecedentes
    if (P.antecedentes) P.antecedentes.forEach(a => setVal('ant_' + a, true));

    // Protocolo
    if (P.protocolo) {
        setProtocol(P.protocolo);
        if (P.protocolo === 'ejercicio') {
            ['ej_carga','ej_protocolo','ej_etapa','ej_duracion','ej_mets','ej_seg_img','ej_fc_img','ej_causa_detencion']
                .forEach(k => { if (P[k]) setVal(k, P[k]); });
            calcEjercicio();
        } else if (P.protocolo === 'dobutamina') {
            ['dob_fc_reposo','dob_ta_reposo'].forEach(k => { if (P[k]) setVal(k, P[k]); });
            if (P.dob_dosis_max) setVal('dob_dosis_max', P.dob_dosis_max);
            if (P.dob_fc_pico) setVal('dob_fc_pico', P.dob_fc_pico);
            if (P.dob_atropina) setVal('dob_atropina', P.dob_atropina);
            if (P.dob_ta_pico) setVal('dob_ta_pico', P.dob_ta_pico);
            if (P.dob_motivo_fin) setVal('dob_motivo_fin', P.dob_motivo_fin);
            calcDobutamina();
        }
    }

    // FEy
    if (P.fevi_reposo) setVal('fevi_reposo', P.fevi_reposo);
    if (P.fevi_pico) setVal('fevi_pico', P.fevi_pico);
    if (P.fevi_recup) setVal('fevi_recup', P.fevi_recup);
    calcFEVI();

    // Wall motion
    if (P.wm) setWM(P.wm);

    // Eco basal: diastólica y geometría. Antes se aplicaban a mano sólo cuatro de estos
    // campos, así que los presets cargaban a medias: el de "Diastólico (+)" declaraba
    // vrt_est 3,1 pero nunca llegaba al formulario, y sin VRT el criterio ASE no puede
    // dar positivo. El preset no podía cumplir lo que su nombre prometía.
    ['e_onda_rep', 'a_onda_rep', 'e_prima_rep', 'e_prima_lat_rep', 'vrt_rep',
     'e_onda_est', 'e_prima_est', 'e_prima_lat_est', 'vrt_est',
     'volvi_reposo', 'ddvi', 'siv_d', 'pp_d',
     'eaoej_ava', 'eaoej_grad_reposo', 'eaoej_grad_post', 'eaoej_seg_doppler',
     'viab_seg_disfunc', 'viab_seg_mejora', 'viab_grosor_mm']
        .forEach(k => { if (P[k]) setVal(k, P[k]); });
    calcBSA();
    calcGeometria();
    calcDiastolico();

    // Resultado
    if (P.resultado) setVal('resultado_estudio', P.resultado);
    if (P.territorio) setVal('territorio_afectado', P.territorio);
    if (P.extension) setVal('extension_isquemia', P.extension);
    if (P.hallazgos) P.hallazgos.forEach(h => setVal('hal_' + h, true));
    updateResultBanner();

    // MCH fields
    if (P.mch_grad_reposo) setVal('mch_grad_reposo', P.mch_grad_reposo);
    if (P.mch_grad_estres) setVal('mch_grad_estres', P.mch_grad_estres);
    if (P.mch_sam) setVal('mch_sam', P.mch_sam);
    if (P.mch_patologia) setVal('mch_patologia', P.mch_patologia);
    // El panel de MCH está oculto: si el preset lo carga, se abre para que se vea.
    if (P.mch_grad_reposo) { calcMCH(); setSpecialTab('mch'); }

    // EAo fields
    if (P.eao_grad_reposo) setVal('eao_grad_reposo', P.eao_grad_reposo);
    if (P.eao_ava_reposo) setVal('eao_ava_reposo', P.eao_ava_reposo);
    if (P.eao_grad_dob) setVal('eao_grad_dob', P.eao_grad_dob);
    if (P.eao_ava_dob) setVal('eao_ava_dob', P.eao_ava_dob);
    if (P.eao_reserva_flujo) setVal('eao_reserva_flujo', P.eao_reserva_flujo);
    if (P.eao_grad_reposo) calcEAo();

    onEdadChange();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ══════════════════════════════════════════════
//  FOTO DEL ESTUDIO EN PANTALLA
//  Desde el 18/11/2026 no hay autosave ni aviso de recuperación: la app abre
//  siempre en blanco (Lucas). La foto sólo la usa el Deshacer de BORRAR TODO.
// ══════════════════════════════════════════════
// Claves del autosave que se retiró: se borran al abrir la app.
const DRAFT_KEYS_RETIRADAS = ['eco-estres-draft', 'eco-estres-draft-pendiente'];
const DRAFT_VERSION = 3;

// ── Captura de estado ─────────────────────────
const CAMPOS_NO_ESTUDIO = ['firma_informe'];   // configuración del operador, no datos del paciente

function captureFields() {
    const data = {};
    document.querySelectorAll('input[id], textarea[id], select[id]').forEach(el => {
        if (CAMPOS_NO_ESTUDIO.includes(el.id)) return;
        data[el.id] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return data;
}

// Casillas FC/TA/síntomas de la tabla de dobutamina (se crean al vuelo, sin ID).
// Se guardan por posición: una fila por cada <tr>, valores en orden de columna.
function captureDobStages() {
    const tbody = document.getElementById('dob-etapas');
    if (!tbody) return [];
    return Array.from(tbody.querySelectorAll('tr')).map(tr =>
        Array.from(tr.querySelectorAll('input')).map(inp => inp.value)
    );
}

// ── Guardado ──────────────────────────────────
// Foto completa del estudio en pantalla: la usa el autosave y el Deshacer de
// BORRAR TODO, que la devuelve con aplicarEstudio().
function construirBorrador() {
        return {
            version: DRAFT_VERSION,
            savedAt: new Date().toISOString(),
            // Identidad del estudio: el Deshacer de BORRAR TODO la conserva, así
            // reguardar reemplaza la misma fila del Sheet en vez de duplicarla.
            estudioId: estudioId,
            fields: captureFields(),
            wm: { reposo: { ...WM.reposo }, estres: { ...WM.estres } },
            protocol: currentProtocol,
            specialTab: currentSpecialTab,
            dobStages: captureDobStages(),
            // Estado del bloque ECG (listas de hallazgos y eventos de arritmia): sus
            // controles se crean al vuelo y no tienen id, así que captureFields() no los
            // ve. Se guardan aparte, como las etapas de dobutamina. Un borrador viejo sin
            // esta clave se reconstruye desde los campos del modelo anterior.
            ecg: (typeof ECGmod !== 'undefined') ? ECGmod.serialize() : null,
            medicacion: medicacionActual.map(m => ({ ...m })),
            // Qué campos deducidos corrigió el operador. Sin esto el valor corregido
            // se restaura y el primer recálculo lo pisa: la corrección se pierde sola.
            crmSoloCirugia: true,
        corregidos: { ...camposCorregidos },
            // El informe ya redactado también se guarda: si se cierra el navegador
            // después de generarlo, vuelve tal cual y no hay que rehacerlo.
            reporte: document.getElementById('reporte-output').textContent || '',
            // Los cuadros de OSECAC, con la edición a mano si la hubo, y lo que el
            // generador había dejado: sin lo segundo, al volver no se puede saber
            // qué parte del texto la escribió el operador.
            osecac: cuadrosOsecacEnPantalla(),
            osecacGenerado: { ...TEXTO_OSECAC }
        };
}

// ── Restauración ──────────────────────────────
function restoreFields(fields) {
    if (!fields) return;
    Object.entries(fields).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (el.type === 'checkbox') { el.checked = !!val; return; }
        // Un select con un valor que ya no existe queda en selectedIndex −1 (en blanco)
        // y hace explotar al generador de informe. Si el valor no está, se deja el actual.
        if (el.tagName === 'SELECT' && val !== '' &&
            !Array.from(el.options).some(o => o.value === val)) return;
        el.value = val;
    });
}

// ¿Hay algo cargado que valga la pena no pisar?
function formularioTieneDatos() {
    const conTexto = ['paciente_id', 'paciente_nombre', 'edad', 'peso', 'altura'].some(id => v(id));
    const conMotilidad = SEGMENTS.some(s => WM.reposo[s.id] > 0 || WM.estres[s.id] > 0);
    return conTexto || conMotilidad;
}

// Restauración DEFENSIVA de las etapas de dobutamina: solo rellena si la
// estructura guardada coincide con la actual (misma cantidad de filas y de
// casillas por fila). Si no coincide, omite y avisa en vez de meter datos corridos.
function restoreDobStages(saved) {
    if (!Array.isArray(saved) || saved.length === 0) return;
    const tbody = document.getElementById('dob-etapas');
    if (!tbody) return;
    const rows = Array.from(tbody.querySelectorAll('tr'));

    let structuraOk = rows.length === saved.length;
    if (structuraOk) {
        structuraOk = rows.every((tr, ri) =>
            tr.querySelectorAll('input').length === saved[ri].length
        );
    }
    if (!structuraOk) {
        showNotice('No se pudieron restaurar las etapas de dobutamina (la tabla cambió). El resto del estudio sí se recuperó.', 'warn');
        return;
    }
    rows.forEach((tr, ri) => {
        tr.querySelectorAll('input').forEach((inp, ci) => { inp.value = saved[ri][ci]; });
    });
}

// Aplica un estudio completo (la foto de construirBorrador) al formulario
function aplicarEstudio(d) {
    if (!d) return;

    // Identidad del estudio: se conserva la del borrador, así reguardarlo reemplaza
    // su fila en el Sheet. Un borrador viejo sin id recibe uno nuevo.
    estudioId = d.estudioId || generarEstudioId();

    // Las correcciones manuales se restauran ANTES que nada: los recálculos de más
    // abajo consultan esta marca, y si llega después ya pisaron el valor corregido.
    camposCorregidos = (d.corregidos && typeof d.corregidos === 'object') ? { ...d.corregidos } : {};
    // Un estudio guardado ya trae la motilidad leída: no hay que volver a tocarla.
    if (d.wm) marcarMotilidadTocada();

    // Estudio guardado antes de que `ant_crm` pasara a significar sólo cirugía: el
    // dato no distingue CRM de ATC y el informe no puede elegir uno por él.
    CRM_AMBIGUO = !d.crmSoloCirugia;

    // Campo aditivo: un estudio anterior sin esta clave no hereda la aclaración
    // del paciente que estaba en pantalla. No se descartan ni migran borradores.
    restoreFields({ indicacion_aclaracion: '', reposo_libre: '', pp_reposo: '',
        vd_funcion: '', geometria_vi: '', diast_grado: '', ...(d.fields || {}) });
    // El "Resumen de HC" de los estudios viejos pasa a "Otros antecedentes
    // relevantes", que sí sale en el informe.
    migrarResumenHC();
    // El bloque ECG se reconstruye desde su estado guardado; un estudio del diseño viejo
    // (sin `ecg`) se arma desde los campos del modelo anterior que acaban de restaurarse.
    if (typeof ECGmod !== 'undefined') ECGmod.aplicar(d.ecg || ECGmod.estadoLegacy());
    sincronizarCasillasConduccion();
    pintarBloqueValvulopatia();
    renderAntecedentesHeredados();

    // Pestañas activas
    if (d.protocol) setProtocol(d.protocol);
    if (d.specialTab) setSpecialTab(d.specialTab);

    // Bull's eye: recargar puntajes en memoria y redibujar con las funciones de la app
    SEGMENTS.forEach(s => {
        WM.reposo[s.id] = d.wm && d.wm.reposo && d.wm.reposo[s.id] != null ? d.wm.reposo[s.id] : 0;
        WM.estres[s.id] = d.wm && d.wm.estres && d.wm.estres[s.id] != null ? d.wm.estres[s.id] : 0;
    });
    renderBullsEye('svg-reposo', 'reposo');
    renderBullsEye('svg-estres', 'estres');
    buildSegmentsTable();
    updateWMSI();

    // Recalcular todo lo derivado (no se guarda: se regenera)
    calcBSA(); calcEjercicio(); calcDobutamina(); calcDipiridamol();
    calcFEVI(); calcDiastolico(); calcGeometria(); calcCFR(); calcStrain(); calcEAo(); calcEAoEjercicio(); calcViabilidad(); calcMCH();
    updateResultBanner(); updateChecklistBadge();
    // Las notas vuelven a decir si el valor lo puso la app o lo corregiste vos
    refrescarNotasOrigen();
    calcGeometria(); autocompletarDiastolicaReposo();
    mostrarDatosBasalesHeredados();

    medicacionActual = Array.isArray(d.medicacion) ? d.medicacion.map(m => ({ ...m })) : [];
    renderMedicacion();

    // La planilla de dobutamina se restaura DESPUÉS de que calcDobutamina rearmó la tabla
    restoreDobStages(d.dobStages);

    // Informe ya redactado
    const out = document.getElementById('reporte-output');
    if (d.reporte) {
        out.textContent = d.reporte;
        out.style.display = 'block';
    } else {
        out.textContent = '';
        out.style.display = 'none';
    }
    restaurarCuadrosOsecac(d.osecac, d.osecacGenerado);
}


// ── Notificación breve (toast) ────────────────
function showNotice(msg, type) {
    const n = document.createElement('div');
    n.className = 'draft-notice' + (type === 'warn' ? ' draft-notice-warn' : type === 'ok' ? ' draft-notice-ok' : '');
    n.textContent = msg;
    document.body.appendChild(n);
    requestAnimationFrame(() => n.classList.add('show'));
    setTimeout(() => { n.classList.remove('show'); setTimeout(() => n.remove(), 400); }, 4500);
}

// ── Inicio del formulario ─────────────────────
function iniciarFormulario() {
    // Sin autocompletado ni restauración nativa del navegador: nunca aparecen
    // campos del paciente anterior.
    document.querySelectorAll('input, textarea, select').forEach(el => {
        el.setAttribute('autocomplete', 'off');
    });
    document.addEventListener('input', refrescarDeducidos, true);
    document.addEventListener('change', refrescarDeducidos, true);
    // El borrador del autosave retirado no se ofrece ni se aplica: se descarta.
    DRAFT_KEYS_RETIRADAS.forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* noop */ } });
}

const PRESETS = {

    negativo_normal: {
        edad: 52, sexo: 'M', peso: 78, altura: 172,
        ventana: 'buena', indicacion: 'diagnostico_isquemia',
        antecedentes: ['hta', 'dislipemia'],
        protocolo: 'ejercicio',
        esf_basal_tas: '130', esf_basal_tad: '80', esf_basal_fc: '72',
        esf_max_tas: '185', esf_max_tad: '85', esf_max_fc: '156',
        esf_rec_tas: '150', esf_rec_tad: '82', esf_rec_fc: '132',
        ej_carga: '600', ej_protocolo: 'astrand', ej_etapa: '4', ej_duracion: '12:00', ej_mets: '9.5',
        ej_causa_detencion: 'fc_objetivo', ej_seg_img: '45', ej_fc_img: '148',
        fevi_reposo: 62, fevi_pico: 68, fevi_recup: 64,
        e_prima_rep: '9', e_onda_rep: '72', e_prima_est: '12', e_onda_est: '95',
        wm: { reposo: allSegments(1), estres: allSegments(1) },
        resultado: 'negativo', territorio: 'ninguno'
    },

    negativo_submax: {
        edad: 68, sexo: 'F', peso: 65, altura: 158,
        ventana: 'regular', indicacion: 'diagnostico_isquemia',
        antecedentes: ['hta', 'dm', 'betabloq'],
        protocolo: 'ejercicio',
        esf_basal_tas: '145', esf_basal_tad: '88', esf_basal_fc: '64',
        esf_max_tas: '170', esf_max_tad: '92', esf_max_fc: '108',
        esf_rec_tas: '155', esf_rec_tad: '85', esf_rec_fc: '94',
        ej_carga: '300', ej_protocolo: 'astrand', ej_etapa: '2', ej_duracion: '5:40', ej_mets: '5.2',
        ej_causa_detencion: 'fatiga', ej_seg_img: '50', ej_fc_img: '100',
        fevi_reposo: 58, fevi_pico: 62,
        wm: { reposo: allSegments(1), estres: allSegments(1) },
        resultado: 'no_concluyente', territorio: 'ninguno'
    },

    isquemia_da: {
        edad: 58, sexo: 'M', peso: 82, altura: 175,
        ventana: 'buena', indicacion: 'diagnostico_isquemia',
        antecedentes: ['hta', 'tabaquismo', 'dislipemia'],
        protocolo: 'ejercicio',
        esf_basal_tas: '138', esf_basal_tad: '82', esf_basal_fc: '68',
        esf_max_tas: '178', esf_max_tad: '88', esf_max_fc: '148', esf_max_sint: 'Angina típica',
        esf_rec_tas: '160', esf_rec_tad: '85', esf_rec_fc: '141',
        ej_carga: '450', ej_protocolo: 'astrand', ej_etapa: '3', ej_duracion: '8:00', ej_mets: '7.2',
        ej_causa_detencion: 'angina', ej_seg_img: '40', ej_fc_img: '140',
        fevi_reposo: 58, fevi_pico: 52,
        wm: {
            reposo: allSegments(1),
            estres: { ...allSegments(1), 1:3, 2:3, 7:3, 8:2, 13:3, 14:2, 17:2 }
        },
        resultado: 'positivo', territorio: 'da', extension: 'extensa',
        hallazgos: ['angina', 'st_dep']
    },

    isquemia_cd: {
        edad: 63, sexo: 'M', peso: 88, altura: 170, dob_fc_reposo: '74', dob_ta_reposo: '142/86',
        ventana: 'buena', indicacion: 'diagnostico_isquemia',
        antecedentes: ['hta', 'dm', 'isquemia'],
        protocolo: 'dobutamina',
        dob_dosis_max: '40', dob_fc_pico: '142', dob_atropina: '0.5',
        dob_ta_pico: '168/92', dob_motivo_fin: 'isquemia',
        fevi_reposo: 56, fevi_pico: 50,
        wm: {
            reposo: allSegments(1),
            estres: { ...allSegments(1), 3:2, 4:3, 9:2, 10:3, 15:2 }
        },
        resultado: 'positivo', territorio: 'cd', extension: 'moderada',
        hallazgos: ['st_dep']
    },

    isquemia_multi: {
        edad: 66, sexo: 'M', peso: 90, altura: 168, dob_fc_reposo: '76', dob_ta_reposo: '150/92',
        ventana: 'regular', indicacion: 'estratificacion_riesgo',
        antecedentes: ['hta', 'dm', 'tabaquismo', 'dislipemia', 'isquemia'],
        protocolo: 'dobutamina',
        dob_dosis_max: '30', dob_fc_pico: '136', dob_atropina: '1.0',
        dob_ta_pico: '148/88', dob_motivo_fin: 'isquemia',
        fevi_reposo: 50, fevi_pico: 42,
        wm: {
            reposo: { ...allSegments(1), 4:2, 10:2 },
            estres: { ...allSegments(1), 1:3, 2:2, 4:3, 7:2, 8:2, 10:3, 13:2, 15:2, 17:2 }
        },
        resultado: 'positivo', territorio: 'da_cd', extension: 'extensa',
        hallazgos: ['angina', 'st_dep', 'hipotension']
    },

    viabilidad_bifasica: {
        edad: 60, sexo: 'M', peso: 75, altura: 170, dob_fc_reposo: '80', dob_ta_reposo: '118/72',
        ventana: 'buena', indicacion: 'viabilidad',
        antecedentes: ['isquemia', 'iam', 'crm'],
        protocolo: 'dobutamina',
        dob_dosis_max: '40', dob_fc_pico: '130', dob_atropina: 'no',
        dob_ta_pico: '138/78', dob_motivo_fin: 'fc_target',
        fevi_reposo: 35, fevi_pico: 42, fevi_recup: 38,
        wm: {
            reposo: { ...allSegments(1), 1:4, 2:4, 7:3, 8:3, 13:3, 14:3, 17:3 },
            estres: { ...allSegments(1), 1:2, 2:2, 7:3, 8:3, 13:2, 14:2, 17:2 }
        },
        resultado: 'viabilidad_positiva', territorio: 'da', extension: 'extensa'
    },

    cicatriz: {
        edad: 65, sexo: 'M', peso: 80, altura: 172, dob_fc_reposo: '78', dob_ta_reposo: '122/76',
        ventana: 'buena', indicacion: 'viabilidad',
        antecedentes: ['isquemia', 'iam'],
        protocolo: 'dobutamina',
        dob_dosis_max: '40', dob_fc_pico: '135', dob_atropina: '0.5',
        dob_ta_pico: '142/80', dob_motivo_fin: 'fc_target',
        fevi_reposo: 32, fevi_pico: 34, fevi_recup: 32,
        wm: {
            reposo: { ...allSegments(1), 1:4, 2:4, 7:4, 8:4, 13:4, 14:4, 17:4 },
            estres: { ...allSegments(1), 1:4, 2:4, 7:4, 8:4, 13:4, 14:4, 17:4 }
        },
        resultado: 'viabilidad_negativa', territorio: 'da', extension: 'extensa'
    },

    diastolico_pos: {
        edad: 55, sexo: 'F', peso: 68, altura: 160,
        ventana: 'buena', indicacion: 'diastolico',
        antecedentes: ['hta'],
        protocolo: 'ejercicio',
        esf_basal_tas: '140', esf_basal_tad: '88', esf_basal_fc: '70',
        esf_max_tas: '195', esf_max_tad: '95', esf_max_fc: '145', esf_max_sint: 'Disnea',
        esf_rec_tas: '170', esf_rec_tad: '90', esf_rec_fc: '128',
        ej_carga: '300', ej_protocolo: 'astrand', ej_etapa: '2', ej_duracion: '7:00', ej_mets: '6.5',
        ej_causa_detencion: 'fatiga', ej_seg_img: '45', ej_fc_img: '138',
        e_prima_lat_rep: '9', e_prima_lat_est: '8', vrt_rep: '2.4', vrt_est: '3.1',
        fevi_reposo: 60, fevi_pico: 65,
        e_prima_rep: '7', e_onda_rep: '65', a_onda_rep: '60', e_prima_est: '6', e_onda_est: '110',
        volvi_reposo: '72',
        wm: { reposo: allSegments(1), estres: allSegments(1) },
        resultado: 'diastolico_positivo', territorio: 'ninguno',
        hallazgos: ['disnea', 'hipertensiva']
    },

    mch_latente: {
        edad: 42, sexo: 'M', peso: 75, altura: 176,
        ventana: 'buena', indicacion: 'mch',
        protocolo: 'ejercicio',
        esf_basal_tas: '120', esf_basal_tad: '78', esf_basal_fc: '62',
        esf_max_tas: '165', esf_max_tad: '80', esf_max_fc: '162', esf_max_sint: 'Disnea',
        esf_rec_tas: '140', esf_rec_tad: '78', esf_rec_fc: '140',
        ej_carga: '750', ej_protocolo: 'astrand', ej_etapa: '5', ej_duracion: '8:45', ej_mets: '9.5',
        ej_causa_detencion: 'fatiga', ej_seg_img: '40', ej_fc_img: '150',
        fevi_reposo: 68, fevi_pico: 75,
        wm: { reposo: allSegments(1), estres: allSegments(1) },
        mch_grad_reposo: '18', mch_grad_estres: '72', mch_sam: 'inducido', mch_patologia: 'mch',
        resultado: 'positivo', territorio: 'ninguno',
        hallazgos: ['disnea']
    },

    eao_bajo_flujo: {
        edad: 72, sexo: 'M', peso: 70, altura: 166, dob_fc_reposo: '82', dob_ta_reposo: '110/68',
        ventana: 'regular', indicacion: 'estenosis_ao',
        antecedentes: ['hta', 'isquemia', 'valv'],
        protocolo: 'dobutamina',
        dob_dosis_max: '20', dob_fc_pico: '100', dob_atropina: 'no',
        dob_ta_pico: '125/72', dob_motivo_fin: 'criterio_medico',
        fevi_reposo: 30, fevi_pico: 38,
        wm: {
            reposo: { ...allSegments(2), 5:1, 6:1, 11:1, 12:1, 16:1 },
            estres: { ...allSegments(1), 1:2, 7:2 }
        },
        eao_grad_reposo: '22', eao_ava_reposo: '0.75',
        eao_grad_dob: '45', eao_ava_dob: '0.82', eao_reserva_flujo: 'presente',
        resultado: 'positivo', territorio: 'ninguno'
    }
};



// ══════════════════════════════════════════════
//  BOTONERA, PANELES Y NAVEGACIÓN — igual que la app de eco Doppler
//  Sólo presentación: no cambia cálculos, criterios ni texto del informe.
// ══════════════════════════════════════════════


// GENERAR INFORME: el narrativo es de ejercicio; con dobutamina o dipiridamol el
// mismo botón arma la planilla de datos, que es lo que esos protocolos tienen.
function generarDesdeBotonera() {
    if (currentProtocol !== 'ejercicio') { generarReporte(); return; }
    generarInforme();
    const out = document.getElementById('reporte-output');
    if (out && out.style.display === 'block' && out.scrollIntoView)
        out.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// GUARDAR ESTUDIO: exactamente como en la app de eco Doppler (pedido de Lucas,
// 03/11/2026). Manda la fila al Sheet y avisa con un cartel; sin copia local, sin
// historial y sin "Confirmar recepción". Sin la planilla configurada no envía nada
// y lo dice. Lleva el id del estudio: reguardar el mismo estudio reemplaza la fila
// en vez de duplicarla.
async function guardarEstudio() {
    const informe = informeParaGuardar();
    if (!informe) { alert('No se pudo generar el informe: revisá los datos del estudio.'); return; }
    const hc = v('paciente_id') || v('paciente_nombre') || '(sin ID)';
    if (!estudioId) nuevoEstudioId();
    if (!window.EstresSheets || !EstresSheets.estaConfigurado()) {
        showNotice('⚠️ No se envió el estudio: falta la URL de Apps Script. Cargala en ⚙ Sincronizar. ' +
                   'El informe sigue disponible para copiar.', 'warn');
        return;
    }
    let fila;
    try { fila = EstresSheets.construirFila(informe, estudioId); }
    catch (e) { showNotice('❌ Error: ' + e.message, 'warn'); return; }
    const btn = document.getElementById('btn_save_study');
    if (btn) btn.disabled = true;
    try {
        // Igual que eco Doppler convencional: se espera el acuse del script.
        const r = await EstresSheets.enviar(fila) || {};
        if (r.confirmed && r.accion === 'reemplazada') {
            showNotice(`✅ Guardado confirmado en Google Sheets — ${hc}. Reemplazó la fila anterior de este estudio (no se duplicó).`, 'ok');
        } else if (r.confirmed) {
            showNotice(`✅ Guardado confirmado en Google Sheets — ${hc}`, 'ok');
        } else {
            showNotice(`⚠️ Enviado, pero sin confirmación — ${hc}. Mirá la última fila de la planilla.`, 'warn');
        }
    } catch (e) {
        showNotice(`⚠️ Error al guardar: ${e.message}`, 'warn');
    } finally {
        if (btn) btn.disabled = false;
    }
}

// BORRAR TODO: sin preguntar, como en eco Doppler. La página vuelve a como se
// abre (motilidad en verde y sin leer) y unos segundos queda un Deshacer que
// devuelve el estudio tal como estaba.
const DESHACER_SEGUNDOS = 15;
function borrarTodo() {
    const previo = construirBorrador();
    previo.crmSoloCirugia = !CRM_AMBIGUO;
    const motilidadTocada = MOTILIDAD_TOCADA;

    resetFormulario();
    SEGMENTS.forEach(s => { WM.reposo[s.id] = 1; WM.estres[s.id] = 1; });
    MOTILIDAD_TOCADA = false;
    renderBullsEye('svg-reposo', 'reposo');
    renderBullsEye('svg-estres', 'estres');
    buildSegmentsTable();
    updateWMSI();
    if (typeof sincronizarBarraMotilidad === 'function') sincronizarBarraMotilidad();
    if (window.scrollTo) { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { /* jsdom */ } }
    ofrecerDeshacerBorrado(previo, motilidadTocada);
}

function ofrecerDeshacerBorrado(previo, motilidadTocada) {
    const vieja = document.getElementById('undo-reset');
    if (vieja) vieja.remove();
    const barra = document.createElement('div');
    barra.id = 'undo-reset';
    barra.className = 'undo-bar';
    barra.setAttribute('role', 'status');
    barra.innerHTML = '<span>Estudio borrado.</span><button type="button" class="undo-bar__btn">Deshacer</button>';
    let temporizador;
    const cerrar = () => { clearTimeout(temporizador); barra.remove(); };
    barra.querySelector('button').addEventListener('click', () => {
        cerrar();
        aplicarEstudio(previo);
        MOTILIDAD_TOCADA = motilidadTocada;   // aplicarEstudio la da por leída
        updateWMSI();
        showNotice('Estudio recuperado.', 'ok');
    });
    temporizador = setTimeout(cerrar, DESHACER_SEGUNDOS * 1000);
    document.body.appendChild(barra);
}

// ── Paneles laterales: historial, sincronizar, perlas ──
let panelAbierto = null;
function abrirPanel(nombre) {
    cerrarPanel();
    const p = document.getElementById('panel-' + nombre);
    if (!p) return;
    if (nombre === 'perlas' && typeof renderPerlasPanel === 'function') renderPerlasPanel();
    p.hidden = false;
    panelAbierto = p;
    document.body.classList.add('con-panel');
    const cerrarBtn = p.querySelector('.panel-lateral__cerrar');
    if (cerrarBtn) cerrarBtn.focus();
}
function cerrarPanel() {
    if (!panelAbierto) return;
    panelAbierto.hidden = true;
    panelAbierto = null;
    document.body.classList.remove('con-panel');
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') cerrarPanel(); });

// ── Barra de secciones: baja al bloque y deja el cursor en el primer campo vacío ──
function camposDeSeccion(inicio) {
    const nodos = [inicio];
    if (inicio.classList.contains('bloque-sep')) {
        let n = inicio.nextElementSibling;
        while (n && !n.classList.contains('bloque-sep') && !n.classList.contains('action-buttons')) {
            nodos.push(n); n = n.nextElementSibling;
        }
    }
    const visible = el => !!(el.offsetParent || el.getClientRects().length);
    const campos = [];
    nodos.forEach(n => n.querySelectorAll && n.querySelectorAll('input, textarea').forEach(el => {
        if (el.disabled || el.readOnly || el.classList.contains('calculated-value')) return;
        if (['checkbox', 'radio', 'hidden', 'button', 'date', 'search'].includes(el.type)) return;
        if (el.closest('details:not([open])') || !visible(el)) return;
        campos.push(el);
    }));
    return campos;
}

function irASeccion(ev, id) {
    if (ev && ev.preventDefault) ev.preventDefault();
    const destino = document.getElementById(id);
    if (!destino) return false;
    const plegado = destino.querySelector('details');
    if (id === 'sec-especiales' && plegado) plegado.open = true;
    if (destino.scrollIntoView) destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // En pantalla táctil, enfocar abre el teclado encima de lo que se quiere ver.
    const tactil = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (!tactil) {
        const vacio = camposDeSeccion(destino).find(el => !el.value);
        if (vacio) vacio.focus({ preventScroll: true });
    }
    return false;
}

// ── Situaciones especiales: se abre sola cuando el estudio es valvular ──
function abrirModuloValvular() {
    const ind = (document.getElementById('indicacion') || {}).value;
    const bic = (document.getElementById('ant_bicuspide') || {}).checked;
    if (!(ind === 'eao_asintomatica' || ind === 'eao_moderada' || bic)) return;
    if (currentProtocol !== 'ejercicio') return;
    const det = document.getElementById('especiales-detalle');
    if (det) det.open = true;
    if (currentSpecialTab !== 'eao_ejercicio') setSpecialTab('eao_ejercicio');
}
document.addEventListener('DOMContentLoaded', () => {
    ['indicacion', 'ant_bicuspide'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', abrirModuloValvular);
    });
});


// Betabloqueo, cronotrópico negativo o los dos: misma frase, con el fármaco que
// corresponda. Sólo con betabloqueo el texto queda idéntico al de antes.
function textoFrenoFC(H, base) {
    if (!H.cronoNegativo) return base;
    return base.replace('betabloqueante', H.frenoFCTxt);
}


// La aclaración de la indicación crece con el texto: se lee entera sin barra.
function ajustarAltos() {
    document.querySelectorAll('textarea.auto-alto').forEach(t => {
        t.style.height = 'auto';
        t.style.height = (t.scrollHeight + 2) + 'px';
    });
}
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('textarea.auto-alto').forEach(t => t.addEventListener('input', ajustarAltos));
    // Un borrador o estudio restaurado trae valvulopatía o aclaración: se ajusta la vista.
    setTimeout(() => { pintarBloqueValvulopatia(); ajustarAltos(); }, 0);
});
