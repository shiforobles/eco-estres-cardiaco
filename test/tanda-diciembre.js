// Tanda del 02/12/2026 (Lucas). Cada bloque vigila una decisión:
//  1 · la hemodinamia va en Esfuerzo, no en Reposo
//  2 · el diastólico se dice una vez y la ICFEp no va al informe (queda en pantalla)
//  3 · "control tensional subóptimo" en el informe, una vez, con basal elevada
//  4 · cirugía previa: el septum se analiza; la hipoquinesia leve que no cambia es de la cirugía
//  5 · septum inferior (3, 9): CD sólo con la pared inferior; junto al anteroseptal, DA
//  6 · no concluyente por estímulo: qué se vio, sin repetir betabloqueo ni FC objetivo
//  7 · avisos de pantalla: FC de recuperación casi basal, Q sin correlato, arritmia basal
//  8 · la casilla de IAM previo va primero y las arritmias basales se evalúan en Esfuerzo
const { cargarApp, set, casoBase, todoNormal, puntajes, informe, linea } = require('./harness');

let fallas = 0;
const exigir = (c, m, extra) => { if (!c) { fallas++; console.log('✗ ' + m + (extra ? '\n   ' + String(extra).slice(0, 300) : '')); } };
const cuenta = (t, re) => (t.match(re) || []).length;

function nuevo(prep) {
    const w = cargarApp();
    casoBase(w); todoNormal(w);
    if (prep) prep(w);
    return w;
}
const osecac = w => w.informeOsecac(w.recolectarHallazgos()).texto;

// ── 1 · Hemodinamia en Esfuerzo ──
{
    const w = nuevo();
    const { texto } = informe(w);
    exigir(/^Esfuerzo: Se realizó ecocardiograma con ejercicio/.test(linea(texto, 'Esfuerzo')),
        'la línea de Esfuerzo abre con el método y la hemodinamia', linea(texto, 'Esfuerzo'));
    exigir(!/Se realizó ecocardiograma|frecuencia cardíaca pasó/.test(linea(texto, 'Reposo')),
        'la línea de Reposo no lleva la hemodinamia', linea(texto, 'Reposo'));
    exigir(/al primer minuto \(pasiva, en decúbito\) fue de 20 lpm/.test(texto), 'el HRR₁ se informa con su número');
    set(w, 'esf_rec_fc', '');
    exigir(/al primer minuto no fue consignada/.test(informe(w).texto) &&
           !/fue de no consignad/.test(informe(w).texto), 'sin FC de recuperación: "no fue consignada", sin "fue de no consignada"');
}

// ── 2 · Diastólico una vez, sin ICFEp en el informe ──
const diastPos = w => {
    ['e_onda_rep:80', 'a_onda_rep:70', 'e_prima_rep:6', 'e_prima_lat_rep:8', 'e_onda_est:120', 'e_prima_est:7']
        .forEach(x => { const [i, v] = x.split(':'); set(w, i, v); });
    if (w.calcDiastolico) w.calcDiastolico();
};
{
    const w = nuevo(diastPos);
    const { texto, rama } = informe(w);
    const O = osecac(w);
    exigir(rama === 'diastolico', 'el caso diastólico sale por su rama', rama);
    [['informe', texto], ['OSECAC', O]].forEach(([cual, t]) => {
        exigir(!/insuficiencia cardíaca con fracción de eyección preservada/i.test(t), `sin ICFEp en el ${cual}`);
        exigir(cuenta(t, /con aumento de las presiones de llenado/gi) === 1,
            `el aumento de presiones de llenado se dice una vez en el ${cual}`, t);
        exigir(/E\/e' 11,4 → 17,1/.test(t), `los valores del diastólico están en el ${cual}`);
    });
    exigir(/test diastólico de esfuerzo positivo/.test(linea(texto, 'Conclusión')), 'la conclusión nombra el diastólico positivo');
    // En pantalla sí: el párrafo de pantalla trae la lectura de ICFEp.
    const pantalla = w.oracionPronostica(w.recolectarHallazgos(), rama, false);
    exigir(/insuficiencia cardíaca con fracción de eyección preservada/.test(pantalla),
        'la ICFEp queda en pantalla, para el operador', pantalla);
}
{
    // Diastólico positivo en otra rama (isquemia): el modificador lo dice, sin ICFEp.
    const w = nuevo(w => { diastPos(w); puntajes(w, {}, { 1: 3, 7: 3, 13: 3 }); });
    const { texto, rama } = informe(w);
    exigir(rama.startsWith('positiva'), 'el caso isquémico + diastólico sale positivo', rama);
    exigir(!/fracción de eyección preservada/.test(texto), 'sin ICFEp en un positivo con diastólico', texto);
    exigir(cuenta(texto, /con aumento de las presiones de llenado/gi) === 1, 'una sola mención de las presiones', texto);
}

// ── 3 · Control tensional subóptimo ──
{
    const w = nuevo(w => { set(w, 'esf_basal_tas', 150); set(w, 'esf_basal_tad', 90);
                           set(w, 'esf_max_tas', 220); set(w, 'esf_max_tad', 110); });
    const t = informe(w).texto, O = osecac(w);
    exigir(cuenta(t, /control tensional subóptimo/g) === 1, 'informe: "control tensional subóptimo" una vez', t);
    exigir(cuenta(O, /control tensional subóptimo/g) === 1, 'OSECAC: "control tensional subóptimo" una vez', O);
    exigir(/hipertensiva, partiendo de cifras basales ya elevadas, compatible con control tensional subóptimo/.test(t),
        'va pegado a la frase hemodinámica');
}
{
    // Con basal normal no se afirma: lo anormal es la respuesta, no el control en reposo.
    const w = nuevo(w => { set(w, 'esf_max_tas', 230); });
    exigir(!/control tensional subóptimo/.test(informe(w).texto), 'con basal normal no dice control subóptimo');
}

// ── 4 · Cirugía previa y septum ──
{
    const w = nuevo(w => { set(w, 'ant_crm', true); puntajes(w, { 2: 2, 3: 2, 8: 2, 9: 2 }, { 2: 2, 3: 2, 8: 2, 9: 2 }); });
    const { H, texto, rama } = informe(w);
    exigir(!H.hayConduccion && !H.wmsiExcluyeSeptales, 'la CRM no saca el septum del análisis ni del WMSI');
    exigir(H.septalesPostquirurgicos.length === 4, 'la hipoquinesia leve septal fija queda atribuida a la cirugía');
    exigir(rama === 'negativa', 'sin secuela isquémica ni territorio', rama);
    exigir(/en relación con antecedente de cirugía de revascularización miocárdica; resto de la motilidad parietal normal/.test(linea(texto, 'Reposo')),
        'el reposo atribuye la hipoquinesia a la cirugía', linea(texto, 'Reposo'));
    exigir(!/trastorno de conducción|segmento ST|territorio DA|secuela/i.test(linea(texto, 'Conclusión')),
        'la conclusión no habla de conducción, ST, DA ni secuela', linea(texto, 'Conclusión'));
    exigir(/WMSI 1,25/.test(texto), 'y sigue contando en el WMSI', linea(texto, 'Motilidad'));
    exigir(/en relación con antecedente de cirugía/.test(osecac(w)), 'OSECAC dice lo mismo');
}
{
    // Septum normal con CRM: nada sobre la cirugía.
    const w = nuevo(w => set(w, 'ant_crm', true));
    const t = informe(w).texto;
    exigir(!/cirugía|post-quirúrgic/i.test(linea(t, 'Reposo') + linea(t, 'Conclusión')), 'septum normal: no se menciona la cirugía', t);
    exigir(/Motilidad parietal normal/.test(linea(t, 'Reposo')), 'y la motilidad es normal');
}
{
    // Leve → aquinesia con el esfuerzo: isquemia.
    const w = nuevo(w => { set(w, 'ant_crm', true); puntajes(w, { 2: 2, 8: 2 }, { 2: 4, 8: 4 }); });
    const { rama, H } = informe(w);
    exigir(rama.startsWith('positiva') && H.territoriosIsquemia.includes('DA'), 'leve → aquinesia septal con CRM es isquemia en DA', rama);
}
{
    // Aquinesia septal fija: hallazgo real, no se atribuye a la cirugía.
    const w = nuevo(w => { set(w, 'ant_crm', true); puntajes(w, { 2: 4, 8: 4 }, { 2: 4, 8: 4 }); });
    const { rama, texto } = informe(w);
    exigir(rama === 'secuela', 'aquinesia septal fija con CRM es secuela', rama);
    exigir(!/en relación con antecedente de cirugía/.test(texto), 'y no se atribuye a la cirugía');
}
{
    // Con BCRI, en cambio, el septum sigue fuera y la frase habla de sensibilidad.
    const w = nuevo(w => set(w, 'ant_bcri', true));
    const t = informe(w).texto;
    exigir(/sensibilidad/.test(linea(t, 'Conclusión')) && !/especificidad/.test(t), 'BCRI: sensibilidad, no especificidad', linea(t, 'Conclusión'));
}

// ── 5 · Septum inferior ──
{
    const w = nuevo(w => puntajes(w, {}, { 2: 3, 8: 3, 3: 3, 9: 3 }));
    const { H } = informe(w);
    exigir(H.territoriosIsquemia.join() === 'DA', 'anteroseptal + inferoseptal sin pared inferior → DA', H.territoriosIsquemia);
}
{
    const w = nuevo(w => puntajes(w, {}, { 3: 3, 9: 3, 4: 3, 10: 3 }));
    const { H } = informe(w);
    exigir(H.territoriosIsquemia.join() === 'CD', 'inferoseptal + pared inferior → CD', H.territoriosIsquemia);
}
{
    const w = nuevo(w => puntajes(w, {}, { 3: 3, 9: 3 }));
    const { H } = informe(w);
    exigir(H.territoriosIsquemia.join() === 'CD', 'inferoseptal sola sigue en CD', H.territoriosIsquemia);
}
{
    const w = cargarApp();
    exigir(/septum inferior \(3, 9\) cuenta para la\s+CD sólo con la pared inferior/.test(w.document.body.textContent),
        'el criterio propio se declara en pantalla');
}

// ── 6 · No concluyente por estímulo ──
{
    const w = nuevo(w => { set(w, 'esf_max_fc', 126); set(w, 'esf_max_tas', 158); set(w, 'ant_betabloq', true); });
    const { texto, rama } = informe(w);
    const c = linea(texto, 'Conclusión');
    exigir(rama === 'noConcluyente', 'DP <20.000 sin isquemia es no concluyente', rama);
    exigir(/^Conclusión: Test insuficiente \(80 % de la FCMT y doble producto 19\.908, bajo tratamiento betabloqueante\)\. Sin nuevas alteraciones de la motilidad parietal ni cambios isquémicos del ST al nivel de esfuerzo alcanzado, que no permite descartar con seguridad isquemia miocárdica inducible\./.test(c),
        'la conclusión dice qué se vio al nivel alcanzado', c);
    const sinAnt = texto.split('\n\n').filter(p => !p.startsWith('Antecedentes:')).join('\n\n');
    exigir(cuenta(sinAnt, /betabloqueante/g) === 2, 'betabloqueo: una vez en Esfuerzo y una en la conclusión', sinAnt);
    exigir(!/FC objetivo/.test(c), 'la conclusión no repite la FC objetivo');
    exigir(!/predictor|mortalidad/.test(texto), 'nada pronóstico en el informe');
}
{
    // Sin FC pico, no hay "Test insuficiente (— %)".
    const w = nuevo(w => set(w, 'esf_max_fc', ''));
    exigir(!/Test \w+ \(—/.test(informe(w).texto), 'sin FC pico no se abre con "Test … (— %)"');
}

// ── 7 · Avisos de pantalla ──
const avisos = w => w.evaluarAvisosClinicos().map(a => a.titulo).join(' | ');
{
    const w = nuevo(w => set(w, 'esf_rec_fc', 80));   // basal 70, pico 150: 80 ≤ 70 + 16
    exigir(/casi en la basal/.test(avisos(w)), 'FC de recuperación casi basal: aviso', avisos(w));
    exigir(!/casi en la basal/.test(avisos(nuevo())), 'FC de recuperación habitual: sin aviso');
}
{
    const conQ = w => w.ECGmod.aplicar({ ...w.ECGmod.serialize(), q: [{ id: 'q', leads: ['DII', 'DIII', 'aVF'] }] });
    const w = nuevo(conQ);
    exigir(/Ondas Q en cara inferior/.test(avisos(w)), 'Q inferiores con cara inferior normal: aviso', avisos(w));
    const t = informe(w).texto;
    exigir(!/con motilidad de reposo normal/.test(t), 'el aviso no va al informe');
    const w2 = nuevo(w => { conQ(w); puntajes(w, { 4: 4, 10: 4 }, { 4: 4, 10: 4 }); });
    exigir(!/Ondas Q en cara inferior/.test(avisos(w2)), 'Q inferiores con la cara alterada: sin aviso');
}
{
    const w = nuevo(w => w.ECGmod.aplicar({ ...w.ECGmod.serialize(),
        arrBasal: [{ type: 'EV', freq: 'aisladas', morf: 'monomorfas', pats: [], evol: 'desaparecen' }],
        arrEsf: [{ type: 'EV', freq: 'aisladas', morf: 'monomorfas', pats: [], place: 'esfuerzo', stage: '' }] }));
    exigir(/desaparece" pero está cargada/.test(avisos(w)), 'contradicción de arritmia basal: aviso', avisos(w));
}

// ── 8 · Pantalla ──
{
    const w = cargarApp();
    const d = w.document;
    const primera = d.querySelector('.ant-grupos .ant-grupo input');
    exigir(primera && primera.id === 'ant_iam', 'IAM previo es la primera casilla de antecedentes');
    exigir(/IAM previo \(secuela\)/.test(d.querySelector('label[for="ant_iam"]').textContent), 'con su rótulo nuevo');
    // La evolución de las arritmias basales se carga en Esfuerzo, sólo si hay basales.
    const caja = d.getElementById('ecgx_evolBasalCaja');
    exigir(caja && caja.hidden, 'sin arritmias basales, el bloque de evolución no se ve');
    w.ECGmod.aplicar({ ...w.ECGmod.serialize(), arrBasal: [{ type: 'EV', freq: 'aisladas', morf: 'monomorfas', pats: [], evol: 'persisten' }] });
    exigir(!caja.hidden, 'con arritmias basales, aparece en la sección de esfuerzo');
    exigir(!d.querySelector('#ecgx_eventosBasal .arrevol'), 'el selector ya no está en el ECG basal');
    exigir(d.querySelector('#ecgx_evolBasal .arrevol').value === 'persisten', 'y conserva lo guardado');
    exigir(w.ECGmod.serialize().arrBasal[0].evol === 'persisten', 'y se guarda en el mismo campo');
    casoBase(w); todoNormal(w);
    const t = informe(w).texto;
    exigir(/sin arritmias nuevas durante el esfuerzo ni la recuperación\. Las extrasístoles ventriculares basales persistieron/i.test(t),
        'el informe no dice "sin arritmias" y después que persistieron', linea(t, 'ECG post-esfuerzo'));
}

// ── 9 · METs en bici y respuesta al esfuerzo alterada ──
{
    const w = cargarApp();
    exigir(Math.abs(w.metsPredichos(62, 'M') - (18 - 0.15 * 62) * 0.85) < 1e-9, 'predicho de cinta × 0,85 para la bici');
    exigir(/predicho de cinta × 0,85/.test(w.document.getElementById('criterios-propios-nota').textContent),
        'el criterio se declara en pantalla');
}
{
    const w = nuevo(w => { set(w, 'ej_mets', 6.1); set(w, 'esf_max_fc', 118); set(w, 'esf_rec_fc', 110); });
    const t = informe(w).texto, c = linea(t, 'Conclusión'), e = linea(t, 'Esfuerzo');
    exigir(/6,1 METs \(\d+ % del predicho para edad y sexo, capacidad reducida para la edad\)/.test(e), 'Esfuerzo califica los METs', e);
    exigir(/índice cronotrópico 0,55, reducido/.test(e), 'Esfuerzo califica el índice cronotrópico', e);
    exigir(/fue de 8 lpm \(lenta\)/.test(e), 'Esfuerzo califica el HRR₁', e);
    exigir(/Capacidad funcional reducida para la edad, respuesta cronotrópica reducida y recuperación lenta de la frecuencia cardíaca\./.test(c),
        'la conclusión dice qué significa, en una oración', c);
    exigir(!/buena capacidad funcional|adecuada tolerancia/.test(c), 'sin contradecirse en la cola negativa', c);
    exigir(!/predictor|mortalidad|riesgo/.test(t), 'sin pronóstico');
    exigir(cuenta(osecac(w), /Capacidad funcional reducida para la edad/g) === 1, 'OSECAC lo dice una vez');
}
{
    const w = nuevo(w => set(w, 'ant_betabloq', true));
    const w2 = nuevo(w => { set(w, 'esf_max_fc', 118); set(w, 'ant_betabloq', true); });
    exigir(!/respuesta cronotrópica reducida/.test(informe(w2).texto), 'con betabloqueo no se califica la respuesta cronotrópica');
    const t = informe(nuevo()).texto;
    exigir(!/reducida para la edad|\(lenta\)|respuesta cronotrópica reducida/.test(t), 'con todo normal no se agrega nada', linea(t, 'Conclusión'));
}

console.log(fallas ? `${fallas} FALLAS` : 'Sin fallas — tanda de diciembre: hemodinamia, diastólico, TA, cirugía y septum, estímulo, avisos, METs en bici');
process.exit(fallas ? 1 : 0);
