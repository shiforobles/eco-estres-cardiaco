// Barrido aleatorio: ninguna combinación debe disparar la guarda de coherencia,
// dejar marcadores sin rellenar, romper la concordancia, sobreafirmar viabilidad
// ni dejar mudo un hallazgo informable.
const { cargarApp, set, casoBase, todoNormal, informe, linea } = require('./harness');

const w = cargarApp();
// WM es un `const` de script: no está en window, pero el eval global lo alcanza.
const WMx = w.eval('WM');
const PESO = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 4 };
const N = Number(process.argv[2] || 800);
// Con --doppler el barrido corre entero con el texto de los motores de Doppler: las
// mismas invariantes tienen que valer con cualquiera de los dos motores.
const MOTOR = process.argv.includes('--doppler') ? 'doppler' : 'actual';
if (MOTOR === 'doppler') console.log('(barrido con el texto de Doppler)');
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

let fallas = 0;
const vistos = {};
const reportar = (clave, detalle) => {
    fallas++;
    if (!vistos[clave]) { vistos[clave] = 0; console.log('\n✗ ' + clave + '\n    ' + detalle); }
    vistos[clave]++;
};

for (let i = 0; i < N; i++) {
    casoBase(w);
    todoNormal(w);

    set(w, 'edad', ri(35, 85));
    set(w, 'sexo', rnd(['M', 'F']));
    set(w, 'fevi_reposo', ri(25, 70));
    set(w, 'fevi_pico', ri(20, 80));
    set(w, 'esf_basal_fc', ri(50, 95));
    set(w, 'esf_max_fc', ri(90, 180));
    set(w, 'esf_basal_tas', ri(100, 160));
    set(w, 'esf_max_tas', ri(90, 240));
    set(w, 'esf_rec_fc', ri(70, 180));
    set(w, 'ej_mets', ri(2, 14));
    set(w, 'ej_seg_img', ri(20, 150));
    set(w, 'ej_fc_img', ri(80, 170));
    const cd = w.document.getElementById('ej_causa_detencion').options;
    set(w, 'ej_causa_detencion', cd[ri(1, cd.length - 1)].value);
    set(w, 'ventana', rnd(['buena', 'regular', 'limitada']));
    set(w, 'patron_motilidad', rnd(['segmentaria', 'segmentaria', 'segmentaria', 'global']));
    set(w, 'ant_betabloq', Math.random() < 0.3);
    set(w, 'ant_iam', Math.random() < 0.3);
    set(w, 'ant_bcri', Math.random() < 0.1);
    const dr = w.document.getElementById('diast_resultado');
    if (dr) set(w, 'diast_resultado', rnd(['', 'negativo', 'positivo', 'no_evaluado']));

    for (let k = 0, n = ri(0, 6); k < n; k++) {
        const id = ri(1, 17);
        w.setScore(id, 'reposo', rnd([0, 1, 2, 3, 4, 5]));
        w.setScore(id, 'estres', rnd([0, 1, 2, 3, 4, 5]));
    }

    let r;
    try { r = informe(w); }
    catch (e) { reportar('excepción: ' + e.message, (e.stack || '').split('\n')[1] || ''); continue; }

    const { H, texto, incoherencias } = r;

    if (incoherencias.length) reportar('guarda de coherencia', incoherencias.join(' | '));

    const marcador = texto.match(/\{\{[a-zA-Z]+\}\}/);
    if (marcador) reportar('marcador sin rellenar: ' + marcador[0], linea(texto, 'Esfuerzo').slice(0, 180));

    const conc = texto.match(/El segmento[^.]{0,120}?(modificaron|normalizaron|mejoraron|resultaron)|Los segmentos[^.]{0,120}?(modificó|normalizó|resultó valorable)/);
    if (conc) reportar('concordancia de número', conc[0]);

    const asc = texto.match(/ascendió de ([\d,]+) en reposo a ([\d,]+)/);
    if (asc && parseFloat(asc[2].replace(',', '.')) < parseFloat(asc[1].replace(',', '.')))
        reportar('dice "ascendió" pero el número bajó', asc[0]);

    // El eco de ESFUERZO no evalúa viabilidad: esa frase no puede volver nunca.
    if (/no cabe esperar recuperación funcional/.test(texto))
        reportar('SOBREAFIRMACIÓN de viabilidad', 'el eco de esfuerzo no es un test de viabilidad');

    // El informe describe el hallazgo y su significado, NUNCA la conducta: una
    // indicación escrita y firmada deja al médico tratante obligado a justificar por
    // qué no la siguió. La única fórmula permitida es "Se sugiere correlación clínica".
    const sinConducta = texto.replace(/Se sugiere correlación clínica/g, '');
    const CONDUCTA = [
        /se sugiere/i, /se recomienda/i, /considerar /i, /conviene (definir|evaluar|realizar|repetir)/i,
        /cinecoronariograf/i, /rehabilitación/i, /monitoreo ambulatorio/i, /apremio/i,
        /dobutamina a (dosis|baja)/i, /realce tardío/i, /\bMAPA\b/,
        /tratamiento antihipertensivo/i, /optimización del tratamiento/i,
        /actividad física programada/i, /obliga a evaluar/i, /repetir el estudio/i
    ];
    CONDUCTA.forEach(re => {
        const m = sinConducta.match(re);
        if (m) reportar('CONDUCTA en el informe: ' + re.source,
            (sinConducta.match(new RegExp('.{0,80}' + re.source + '.{0,80}', re.flags)) || [m[0]])[0]);
    });

    // Y cierra con ella, una sola vez y como última oración del informe. Varias ramas
    // terminaban en "Categorización: riesgo bajo" y no la decían en ninguna parte.
    const veces = (texto.match(/Se sugiere correlación clínica/g) || []).length;
    if (veces !== 1)
        reportar(`la fórmula de cierre aparece ${veces} veces, y tiene que aparecer una`,
            texto.slice(-160));
    const lConcl = linea(texto, 'Conclusión');
    if (!/Se sugiere correlación clínica\.\s*$/.test(lConcl.trim()))
        reportar('la conclusión no termina en la fórmula de cierre', lConcl.slice(-160));

    // ── La salida para el formulario de OSECAC, sobre el mismo caso ──
    // Repartir el informe en tres cuadros es recortar texto: estas dos reglas son
    // las que un recorte mal hecho rompe primero.
    let O;
    try { O = w.informeOsecac(H); }
    catch (e) { reportar('excepción en la salida de OSECAC: ' + e.message, ''); O = null; }
    if (O) {
        const wmsi = (O.esfuerzo.match(/WMSI/g) || []).length;
        if (wmsi > 1) reportar(`el cuadro de esfuerzo dice el WMSI ${wmsi} veces`, O.esfuerzo.slice(-200));
        const cierres = (O.conclusion.match(/Se sugiere correlación clínica/g) || []).length;
        if (cierres !== 1) reportar(`el cuadro de conclusión cierra ${cierres} veces`, O.conclusion.slice(-160));
        if (!/Se sugiere correlación clínica\.$/.test(O.conclusion.trim()))
            reportar('el cuadro de conclusión no termina en la fórmula de cierre', O.conclusion.slice(-160));
        // Si queda FEy post-esfuerzo cargada, el cuadro tiene que nombrarla: el
        // recorte del WMSI se llevaba la caída de la FEy pegada a esa oración.
        if (H.feyEstres > 0 && !/FEy/.test(O.esfuerzo))
            reportar('el cuadro de esfuerzo perdió la FEy post-esfuerzo', O.esfuerzo.slice(-200));
        const marca = O.texto.match(/<[a-z/!][^>]*>|\*\*|&nbsp;/i);
        if (marca) reportar('formato en la salida de OSECAC: ' + marca[0], '');
    }

    // Pronóstico y categorización fuera del informe (Lucas, 18/11/2026): ninguna de las
    // dos salidas lleva cifras de eventos, juicio de riesgo, categorización ni conducta.
    const RIESGO = /% anual|mortalidad|alto riesgo|riesgo alto|bajo riesgo|marcador de (alto )?riesgo|peor pronóstico|valor pronóstico|beneficio pronóstico|buen pronóstico|Categorización|la conducta puede/;
    [['informe', texto], ['OSECAC', O ? O.texto : '']].forEach(([cual, t]) => {
        const m = t.match(RIESGO);
        if (m) reportar(`riesgo o pronóstico en el ${cual}: "${m[0]}"`, (t.match(new RegExp('.{0,80}' + m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.{0,40}')) || [''])[0]);
    });

    // El bloque de esfuerzo abre siempre con el método y la hemodinamia, en prosa
    // (02/12/2026: antes iba en Reposo). Reposo ya no lo lleva.
    const lRep = linea(texto, 'Reposo');
    const lEsf0 = linea(texto, 'Esfuerzo');
    if (!/^Esfuerzo: Se realizó ecocardiograma con ejercicio en cicloergómetro/.test(lEsf0))
        reportar('el bloque de esfuerzo no abre con el método', lEsf0.slice(0, 140));
    if (/Se realizó ecocardiograma con ejercicio/.test(lRep))
        reportar('el método quedó en el bloque de reposo', lRep.slice(0, 140));
    // El significado del diastólico se dice una vez, y la ICFEp no va al informe.
    [['informe', texto], ['OSECAC', O ? O.texto : '']].forEach(([cual, t]) => {
        if (/insuficiencia cardíaca con fracción de eyección preservada/i.test(t))
            reportar(`ICFEp en el ${cual}`, '');
        const n = (t.match(/aumento de las presiones de llenado/gi) || []).length;
        if (n > 1) reportar(`presiones de llenado dichas ${n} veces en el ${cual}`, '');
    });

    // Y tiene sus tres párrafos separados.
    if (!/\n\nFunción diastólica:/.test(lRep))
        reportar('falta el párrafo de función diastólica', lRep.slice(-140));

    // Un hallazgo informable activo no puede quedarse sin párrafo. Los de nivel
    // 'pantalla' sí: salen del informe a propósito y siguen categorizando.
    const rama = w.elegirRama(H);
    const parr = w.oracionPronostica(H, rama);
    const activos = w.hallazgosActivos(H);
    const nivelDe = h => (typeof h.nivel === 'function' ? h.nivel(H) : h.nivel) || 'pantalla';
    const hayCritico = activos.some(h => nivelDe(h) === 'critico');
    const informable = activos.some(h => {
        if (nivelDe(h) === 'pantalla') return false;
        if (h.requiereSinCriticos && hayCritico) return false;
        if ((h.cubiertoPor || []).some(id => activos.some(x => x.id === id))) return false;
        // Desde el 18/11/2026 lo que va al informe es el `dato` descriptivo; la frase
        // pronóstica (`informe`) queda en pantalla.
        try { return !!(h.dato && h.dato(H, rama)); } catch (e) { return false; }
    });
    if (informable && !parr)
        reportar('hallazgo informable activo sin párrafo pronóstico',
            activos.map(h => h.id + '/' + nivelDe(h)).join(', '));

    // El WMSI tiene que estar en escala ASE 1-4: el corte >1,7 y su "~5 % de eventos
    // por año" salen de literatura hecha con esa escala. Con el puntaje crudo 1-5,
    // 139 de cada 150 informes que cruzaban el corte no lo cruzaban en realidad.
    // Cota superior: si TODOS los segmentos fueran disquinéticos, el índice da 4,00.
    [H.wmsiReposo, H.wmsiEstres].forEach(v => {
        if (v !== null && parseFloat(v) > 4)
            reportar('WMSI fuera de la escala ASE', `vale ${v} y el máximo posible es 4,00`);
    });
    // Y el máximo real del caso, por si el mapeo se rompiera sólo para algún puntaje.
    let peorPeso = 0;
    for (let id = 1; id <= 17; id++)
        [WMx.reposo[id], WMx.estres[id]].forEach(sc => { if (sc > 0) peorPeso = Math.max(peorPeso, PESO[sc] || 99); });
    if (peorPeso > 4) reportar('un puntaje pesa más de 4 en el índice', 'peso ' + peorPeso);

    // La aclaración de qué quedó fuera del índice va una sola vez, en la línea de
    // Motilidad: el informe dice "17 de 17 segmentos evaluables" y el WMSI se calcula
    // sobre 16, así que tiene que estar — pero una vez.
    const aclara = (texto.match(/calculado sobre/g) || []).length;
    if (H.wmsiEstres !== null && aclara !== 1)
        reportar('la aclaración del WMSI aparece ' + aclara + ' veces', 'debe aparecer exactamente una');
    if (H.wmsiEstres !== null && !/Motilidad:[^\n]*calculado sobre/.test(texto))
        reportar('la aclaración del WMSI no está en la línea de Motilidad', linea(texto, 'Motilidad').slice(0, 140));

    // ── Tanda de motilidad (criterios de Lucas, 04/11/2026) ──
    const lEsf = linea(texto, 'Esfuerzo'), lRepo = linea(texto, 'Reposo');
    const VASO = /territorios? (DA|CD|Cx)|arteria (descendente|coronaria derecha|circunfleja)/i;
    // El vaso se nombra sólo en la conclusión.
    if (!H.reposoLibre && VASO.test(lRepo)) reportar('vaso nombrado en Reposo', (lRepo.match(new RegExp('.{0,60}' + VASO.source + '.{0,40}', 'i')) || [''])[0]);
    if (VASO.test(lEsf)) reportar('vaso nombrado en Esfuerzo', (lEsf.match(new RegExp('.{0,60}' + VASO.source + '.{0,40}', 'i')) || [''])[0]);
    // El eco de esfuerzo no interpreta viabilidad.
    if (/compatible con viabilidad|viabilidad miocárdica/.test(texto) && !H.viabEnUso)
        reportar('interpreta viabilidad', (texto.match(/.{0,80}viabilidad.{0,40}/) || [''])[0]);
    if (/en dicho territorio/.test(texto)) reportar('"en dicho territorio"', '');
    // Por pared, no segmento por segmento.
    (texto.match(/de los segmentos [^.;]*/g) || []).forEach(m => {
        const listaSeg = m.replace(/^de los segmentos /, '').split(/, presente en reposo|, con |, en |, como |, atribuible |(?:,| y| e) (?:hipoquinesia|aquinesia|disquinesia)/)[0];
        if (listaSeg.split(/, | y | e /).length >= 4) reportar('enumera cuatro o más segmentos', m.slice(0, 200));
    });
    // "Evento previo" y "secuela de infarto" sólo con el infarto cargado.
    if (!H.infartoPrevio && /en relación con evento previo|secuela de infarto/.test(texto))
        reportar('atribuye a evento previo sin infarto cargado', '');
    // Un único segmento nuevo nunca es isquemia.
    if (H.isquemicos.length === 1) reportar('un solo segmento contado como isquemia', '');
    if (H.aislados.length) {
        if (['positivaUnico', 'positivaMulti', 'hipotensiva'].includes(rama))
            reportar('positivo por un segmento aislado', rama);
        if (!/hallazgo aislado de significado incierto/.test(lConcl))
            reportar('el segmento aislado no llega a la conclusión', lConcl.slice(0, 200));
        if (/sin nuevas alteraciones/.test(lEsf) && rama !== 'noConcluyente')
            reportar('"sin nuevas alteraciones" con un segmento nuevo aislado', lEsf.slice(0, 200));
    }
    // Un territorio cuenta con dos o más segmentos.
    ['isquemicos', 'secuelas'].forEach(lista => {
        const n = {};
        // Septum inferior (3, 9): CD con la pared inferior (4, 10); si no, DA junto al
        // anteroseptal (2, 8, 14); solo, CD (criterio propio, 02/12/2026).
        const ids = H[lista].map(x => x.id);
        const terr = x => ![3, 9].includes(x.id) ? x.territory
            : [4, 10].some(i => ids.includes(i)) ? 'CD'
            : [2, 8, 14].some(i => ids.includes(i)) ? 'DA' : x.territory;
        H[lista].forEach(x => { if (x.id !== 17) n[terr(x)] = (n[terr(x)] || 0) + 1; });
        const esperado = ['DA', 'CD', 'Cx'].filter(t => (n[t] || 0) >= 2).join('+');
        const dado = (lista === 'isquemicos' ? H.territoriosIsquemia : H.territoriosSecuela).join('+');
        if (esperado !== dado) reportar('territorio mal contado en ' + lista, `esperado ${esperado} · dado ${dado}`);
    });
    // La conclusión siempre nombra la alteración de reposo valorada con el esfuerzo.
    const basalValorada = H.secuelas.length + H.recuperaron.length;
    if (basalValorada && !H.patronGlobal && rama !== 'noConcluyente' &&
        !/alteración basal|Alteración basal/.test(lConcl))
        reportar('la conclusión no nombra la alteración de reposo', `[${rama}] ` + lConcl.slice(0, 220));
    if (/Δ [+-]?1 puntos/.test(texto)) reportar('"1 puntos"', '');
    if (/nueva nueva|Nuevas alteraciones de la motilidad: nueva/i.test(texto)) reportar('"nueva" repetido', lEsf.slice(0, 160));

    if (/undefined|NaN|\[object/.test(texto))
        reportar('valor roto en el texto', (texto.match(/.{0,60}(undefined|NaN|\[object).{0,60}/) || [])[0]);
}

console.log(`\n${N} casos · ${fallas} fallas`);
if (fallas) console.log(vistos);
