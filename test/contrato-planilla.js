// Contrato único de columnas: la app y el Apps Script tienen que coincidir.
//
// Existe porque dejaron de coincidir sin que nada avisara: la app pasó a 61 columnas
// el 25/10/2026 y el script siguió con 59, así que desde la columna 39 cada dato caía
// bajo otro rótulo. Nadie lo nota leyendo la hoja.
const fs = require('fs');
const path = require('path');
const { cargarApp } = require('./harness');

const w = cargarApp();
const S = w.EstresSheets;
const gs = fs.readFileSync(path.join(__dirname, '..', 'apps-script-unificado.gs'), 'utf8');

let fallas = 0;
const exigir = (cond, msg) => { if (!cond) { console.log('✗ ' + msg); fallas++; } };

const m = gs.match(/const HEADERS_ESTRES = (\[[\s\S]*?\]);/);
exigir(!!m, 'no se encontró HEADERS_ESTRES en el Apps Script');
if (m) {
    let gsH = null;
    try { gsH = JSON.parse(m[1]); } catch (e) { exigir(false, 'HEADERS_ESTRES no es JSON válido'); }
    if (gsH) {
        exigir(gsH.length === S.HEADERS.length,
            `la app tiene ${S.HEADERS.length} columnas y el script ${gsH.length}`);
        const prim = S.HEADERS.findIndex((h, i) => gsH[i] !== h);
        exigir(prim === -1,
            prim >= 0 ? `divergen en la columna ${prim + 1}: app "${S.HEADERS[prim]}" vs script "${gsH[prim]}"` : '');
    }
}

// La fila construida tiene que medir lo mismo que el encabezado.
const { casoBase, todoNormal, informe } = require('./harness');
casoBase(w); todoNormal(w);
const fila = S.construirFila(informe(w).texto);
exigir(fila.length === S.HEADERS.length,
    `construirFila devuelve ${fila.length} valores y el encabezado tiene ${S.HEADERS.length}`);

// Los índices de formato numérico tienen que apuntar a las columnas que son ratios.
const mn = gs.match(/const NUM_ESTRES\s*=\s*(\[[^\]]*\]);/);
exigir(!!mn, 'no se encontró NUM_ESTRES');
if (mn) {
    const gsNum = JSON.parse(mn[1]);
    const esperado = S.COLUMNAS_RATIO.map(h => S.HEADERS.indexOf(h) + 1).filter(i => i > 0);
    exigir(JSON.stringify([...gsNum].sort((a,b)=>a-b)) === JSON.stringify([...esperado].sort((a,b)=>a-b)),
        `NUM_ESTRES apunta a ${gsNum} y las columnas de ratio están en ${esperado}`);
}

// Y el script tiene que rechazar una fila de otro largo en vez de escribirla corrida.
exigir(/ESQUEMA_DESALINEADO/.test(gs), 'el script no rechaza filas con otra cantidad de columnas');
exigir(/HOJA_SIN_MIGRAR/.test(gs), 'el script no detecta una hoja con el encabezado viejo');
exigir(/function migrarEstresV1aV2/.test(gs), 'falta la migración de las filas existentes');

// La planilla propia de eco estrés usa apps-script-eco-estres.gs: tiene que ser
// exactamente el código que da la app en "Ver código del script".
const propio = fs.readFileSync(path.join(__dirname, '..', 'apps-script-eco-estres.gs'), 'utf8');
exigir(propio === S.codigoScript() + '\n',
    'apps-script-eco-estres.gs no coincide con EstresSheets.codigoScript(): regeneralo');
exigir(/LockService/.test(propio) && /SpreadsheetApp\.flush/.test(propio) && /accion/.test(propio),
    'el script propio tiene que esperar turno, escribir antes de responder y devolver la acción');

// Lectura del panel (dashboard de la calculadora): sólo con la clave, sólo lectura,
// fecha como AAAA-MM-DD. Se ejecuta el script con un Google Sheets simulado.
{
    const vm = require('vm');
    const props = {};
    const fecha = new Date(2026, 10, 25);
    const valores = [['Fecha', 'HC', 'Resultado'], [fecha, '123', 'negativo']];
    const mostrados = [['Fecha', 'HC', 'Resultado'], ['25/11/2026', '123', 'negativo']];
    let escrituras = 0;
    const hoja = {
        getLastRow: () => valores.length,
        getDataRange: () => ({ getValues: () => valores, getDisplayValues: () => mostrados.map(f => f.slice()) }),
        appendRow: () => { escrituras++; }, getRange: () => ({ setValues: () => { escrituras++; } }),
    };
    const ctx = {
        PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
        SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => n === 'Estrés' ? hoja : null, getSpreadsheetTimeZone: () => 'America/Argentina/Buenos_Aires' }) },
        Utilities: { getUuid: () => 'aaaa-bbbb', formatDate: d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` },
        Logger: { log: () => {} },
        ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) },
        LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    };
    vm.createContext(ctx);
    vm.runInContext(propio, ctx);
    const get = q => vm.runInContext(`doGet(${JSON.stringify({ parameter: q })})`, ctx);
    exigir(get({}).status === 'ok', 'doGet sin acción tiene que seguir respondiendo "Script activo"');
    exigir(get({ action: 'panel', key: 'x' }).status === 'denied', 'sin clave creada el panel tiene que ser rechazado');
    vm.runInContext('crearClavePanel()', ctx);
    exigir(get({ action: 'panel', key: 'mala' }).status === 'denied', 'con clave incorrecta el panel tiene que ser rechazado');
    const r = get({ action: 'panel', key: props.PANEL_KEY });
    exigir(r.status === 'ok' && r.headers.join() === 'Fecha,HC,Resultado', 'con la clave el panel recibe el encabezado');
    exigir(r.rows.length === 1 && r.rows[0][0] === '2026-11-25', `la fecha del panel tiene que viajar como AAAA-MM-DD (llegó ${r.rows && r.rows[0] && r.rows[0][0]})`);
    exigir(escrituras === 0, 'la lectura del panel no puede escribir en la planilla');
}

// Columna HC: lleva el nombre del paciente (Lucas, 02/12/2026), para buscar el
// estudio en el equipo. Con HC/ID cargada, van los dos.
{
    const iHC = S.HEADERS.indexOf('HC');
    w.document.getElementById('paciente_nombre').value = 'Paciente Ficticio';
    w.document.getElementById('paciente_id').value = '';
    exigir(S.construirFila(informe(w).texto)[iHC] === 'Paciente Ficticio', 'la columna HC tiene que llevar el nombre del paciente');
    w.document.getElementById('paciente_id').value = 'T-1';
    exigir(S.construirFila(informe(w).texto)[iHC] === 'T-1 · Paciente Ficticio', 'con HC/ID cargada, la columna HC lleva HC y nombre');
    w.document.getElementById('paciente_id').value = '';
    w.document.getElementById('paciente_nombre').value = '';
    exigir(S.construirFila(informe(w).texto)[iHC] === '-', 'sin nombre ni HC, la columna HC queda en "-"');
}

console.log(fallas ? `${fallas} FALLAS` : 'Sin fallas');
process.exit(fallas ? 1 : 0);
