// Paso E del ABCDE y recuperación de FC (Lucas, 02/12/2026).
// Reserva de FC <1,80; índice cronotrópico <0,80 (o <0,62 con betabloqueo); se exigen los dos.
// METs en pantalla: <5 severamente reducida, 5–7 reducida, 7–10 adecuada, >10 excelente.
// El informe dice si la recuperación fue pasiva en decúbito o activa.
const { cargarApp, casoBase, set, todoNormal, informe } = require('./harness');
let fallas = 0;
const exigir = (c, m) => { if (!c) { console.log('✗ ' + m); fallas++; } };
const ver = process.argv.includes('--ver');

function caso({ edad = 60, fcB, fcP, bb = false, rec, recFc }) {
    const w = cargarApp(); casoBase(w); todoNormal(w);
    set(w, 'edad', edad); set(w, 'esf_basal_fc', fcB); set(w, 'esf_max_fc', fcP);
    set(w, 'esf_rec_fc', recFc || '');
    if (rec) set(w, 'ej_recuperacion', rec);
    const chk = w.document.getElementById('ant_betabloq'); chk.checked = bb;
    if (chk.onchange) chk.onchange();
    w.calcEjercicio();
    const H = w.recolectarHallazgos();
    return { w, H, crono: w.cronotropicaReducida(H), texto: informe(w).texto };
}

// Sin betabloqueo, edad 60 → predicha 160
let r = caso({ fcB: 80, fcP: 142 });   // IC 0,775 · reserva 1,775 → ambos bajos
exigir(r.crono, 'IC 0,78 y reserva 1,78 sin BB: incompetencia');
exigir(/índice cronotrópico 0,78, reducido/.test(r.texto), 'el informe nombra el índice reducido');
r = caso({ fcB: 78, fcP: 142 });       // reserva 1,82 (≥1,80; antes <1,85 disparaba) · IC 0,78
exigir(!r.crono, 'reserva 1,82: ya no es anormal con el corte 1,80');
r = caso({ fcB: 70, fcP: 125 });       // IC 0,61 · reserva 1,79, CON betabloqueo
const conBB = caso({ fcB: 70, fcP: 125, bb: true });
exigir(conBB.crono, 'con BB: IC 0,61 (<0,62) y reserva 1,79 → incompetencia (antes no se evaluaba)');
const bbLimite = caso({ fcB: 70, fcP: 127, bb: true }); // IC 0,63 · reserva 1,81
exigir(!bbLimite.crono, 'con BB: IC 0,63 y reserva 1,81 → normal');
const bbSoloIC = caso({ fcB: 75, fcP: 128, bb: true }); // IC 0,62 · reserva 1,71
exigir(!bbSoloIC.crono, 'con BB: IC 0,62 no es <0,62');
exigir(/aun considerando el tratamiento que frena la frecuencia/.test(conBB.w.panelPronosticoHTML()),
    'panel de pronóstico: con BB no dice «sin betabloqueo»');

// METs en pantalla
const etiquetas = [[4.6, 'severamente reducida'], [6, 'capacidad funcional reducida'], [8, 'adecuada'], [11, 'excelente']];
{ const w = cargarApp(); etiquetas.forEach(([m, t]) => exigir(w.categoriaMETs(m).includes(t), `METs ${m} → ${t}`)); }

// Recuperación
r = caso({ fcB: 80, fcP: 150, recFc: 130 });
exigir(/al primer minuto \(pasiva, en decúbito\) fue de 20 lpm/.test(r.texto), 'por defecto: pasiva, en decúbito');
r = caso({ fcB: 80, fcP: 150, recFc: 130, rec: 'activa' });
exigir(/al primer minuto \(activa\) fue de 20 lpm/.test(r.texto), 'recuperación activa');
r = caso({ fcB: 80, fcP: 150 });
exigir(/al primer minuto no fue consignada/.test(r.texto), 'sin FC de recuperación no se nombra el método');
if (ver) console.log(r.texto.match(/La frecuencia cardíaca pasó[^\n]*/)[0]);

console.log(fallas ? `${fallas} fallas` : 'Sin fallas — paso E del ABCDE, METs en pantalla y método de recuperación');
process.exit(fallas ? 1 : 0);
