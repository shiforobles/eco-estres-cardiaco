// Auditoría del 16/12/2026, corregida el 26/12/2026 (rama aparte, revisión de Lucas).
// Casos ficticios. Cada bloque vigila un error que dejaba un informe incorrecto.
const h = require('./harness');
const { armar } = require('./casos-motilidad-def');
const w = h.cargarApp();
let fallas = 0;
const exigir = (c, m) => { if (!c) { console.log('✗ ' + m); fallas++; } };
const L = (r, k) => h.linea(r.texto, k);

// ── 1. BCRI / marcapasos con infarto septal ──
// La acinesia septal de reposo no la explica el bloqueo: antes se reescribía como
// "asincronía ... y no a secuela isquémica" y la conclusión hablaba de "un segmento
// aislado".
let r = armar(w, h, { campos: { ant_iam: true, ant_bcri: true, ecg_conduccion: 'bcri' },
    reposo: { 2: 4, 3: 4, 8: 4, 9: 4, 14: 4 }, estres: { 2: 4, 3: 4, 8: 4, 9: 4, 14: 4 } });
exigir(/Aquinesia de la pared septal/.test(L(r, 'Reposo')), '1a. la acinesia septal con BCRI se describe como acinesia');
exigir(!/no a secuela isquémica/.test(r.texto), '1a. con infarto previo no se descarta la secuela');
exigir(/territorio DA/.test(L(r, 'Conclusión')) && !/segmento aislado/.test(L(r, 'Conclusión')),
    '1a. la secuela septal se nombra en territorio DA, no como segmento aislado');

r = armar(w, h, { campos: { ant_iam: true, ant_marcapasos: true, ecg_conduccion: 'marcapasos' },
    reposo: { 2: 5, 8: 4 }, estres: { 2: 5, 8: 4 } });
exigir(!/asincronía/.test(L(r, 'Reposo')) || /Disquinesia|Aquinesia/.test(L(r, 'Reposo')),
    '1b. con marcapasos la discinesia septal tampoco se esconde como asincronía');

// Hipoquinesia septal con BCRI sigue siendo asincronía, como antes
r = armar(w, h, { campos: { ant_bcri: true, ecg_conduccion: 'bcri' }, reposo: { 2: 2, 8: 2 }, estres: { 2: 2, 8: 2 } });
exigir(/asincronía/.test(L(r, 'Reposo')) && /no a secuela isquémica/.test(L(r, 'Reposo')),
    '1c. sin infarto, la hipoquinesia septal con BCRI sigue como asincronía');
r = armar(w, h, { campos: { ant_iam: true, ant_bcri: true, ecg_conduccion: 'bcri' }, reposo: { 2: 2, 8: 2 }, estres: { 2: 2, 8: 2 } });
exigir(/asincronía/.test(L(r, 'Reposo')) && !/no a secuela isquémica/.test(L(r, 'Reposo')),
    '1d. con infarto previo la asincronía no afirma que no sea secuela');

// Septum que empeora con el esfuerzo bajo BCRI: no hace positivo, pero se dice
r = armar(w, h, { campos: { ant_bcri: true, ecg_conduccion: 'bcri' }, reposo: {}, estres: { 2: 3, 3: 3, 8: 3, 9: 3 } });
exigir(r.rama === 'negativa', '1e. el septum que empeora con BCRI no hace positiva la prueba');
exigir(/empeoró la motilidad de la pared septal/.test(L(r, 'Esfuerzo')), '1e. pero el empeoramiento se describe');
exigir(/empeoró la motilidad de la pared septal/.test(r.O.esfuerzo), '1e. también en el cuadro de OSECAC');

// ── 2. Datos que faltan: no se dan por normales ──
w.resetFormulario(); h.casoBase(w);           // bull's eye sin tocar
r = h.informe(w);
exigir(r.rama === 'noConcluyente', '2a. sin motilidad leída la prueba es no concluyente');
exigir(!/Motilidad parietal normal/.test(L(r, 'Reposo')) && /motilidad parietal no consignada/i.test(L(r, 'Reposo')),
    '2a. y el reposo no afirma motilidad normal');
exigir(!/motilidad parietal normal/i.test(w.informeOsecac(w.recolectarHallazgos()).reposo), '2a. tampoco en el cuadro de OSECAC');

w.resetFormulario(); h.casoBase(w); h.todoNormal(w); h.set(w, 'esf_max_fc', '');
r = h.informe(w);
exigir(/^Conclusión: Suficiencia del test no valorable \(FC pico no consignada\)\. Prueba/.test(L(r, 'Conclusión')),
    '2b. sin FC pico se dice que la suficiencia no es valorable, con mayúscula');

w.resetFormulario(); h.casoBase(w); h.todoNormal(w); h.set(w, 'fevi_reposo', ''); h.set(w, 'fevi_pico', '');
r = h.informe(w);
exigir(!/FEy — %/.test(r.texto) && /FEy no consignada/.test(L(r, 'Reposo')), '2c. sin FEy no aparece "FEy — %"');
exigir(!/reserva contráctil/.test(L(r, 'Conclusión')), '2c. y la conclusión no afirma reserva contráctil');

console.log(fallas ? `\n${fallas} fallas` : 'Sin fallas — auditoría de diciembre');
process.exit(fallas ? 1 : 0);
