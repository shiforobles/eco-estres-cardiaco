// Acotar el párrafo pronóstico: niveles, fusión de extensión, tope y exentos.
const { cargarApp, set, casoBase, todoNormal } = require('./harness');
const w = cargarApp();

function correr(nombre, preparar, mostrar) {
    casoBase(w); todoNormal(w);
    const d0 = w.document.getElementById('diast_resultado');
    if (d0) { d0.value = ''; d0.dispatchEvent(new w.Event('change', { bubbles: true })); }
    preparar();
    const H = w.recolectarHallazgos(), rama = w.elegirRama(H);
    const parr = w.oracionPronostica(H, rama).replace(/\s+/g, ' ').trim();
    // Se cuentan las oraciones después de la bisagra: la bisagra positiva no lleva
    // número ("Merecen señalarse además los siguientes hallazgos").
    const cuerpo = parr.replace(/^Merece señalarse que /, '')
                       .replace(/^Merecen señalarse además [^.]*\. /, '')
                       .replace(/^Ese buen pronóstico[^.]*\. /, '');
    const n = !parr ? 0 : cuerpo.split(/\.\s+(?=[A-ZÁÉÍÓÚ])/).filter(x => x.trim()).length;
    console.log(`\n── ${nombre}  [${n} frase(s)]`);
    console.log(`   activos: ${w.hallazgosActivos(H).map(h => h.id).join(', ') || '—'}`);
    if (mostrar !== false) console.log('   ' + (parr || '(sin párrafo)'));
    return { n, parr, H };
}

let fallas = 0;
const exigir = (cond, msg) => { if (!cond) { console.log('   ✗ ' + msg); fallas++; } };

// EL CASO REAL: WMSI >1,7 · FEy 45 · 3,4 METs · HRR₁ 10 · hipertensiva · sin reserva
let r = correr('CASO REAL de la jornada', () => {
    set(w, 'fevi_reposo', 45); set(w, 'fevi_pico', 47);
    set(w, 'ej_mets', 3.4); set(w, 'esf_max_tas', 228);
    set(w, 'esf_max_fc', 150); set(w, 'esf_rec_fc', 140);
    [1, 2, 3, 7, 8, 9, 13, 14].forEach(id => w.setScore(id, 'estres', 3));
});
// Desde el 18/11/2026 al informe va sólo el hallazgo descriptivo: la extensión y la
// capacidad funcional. El WMSI, la FEy, el HRR₁ y la tensión ya están en el cuerpo.
// Desde el 02/12/2026 la capacidad funcional sale de este párrafo: la dice la oración
// de respuesta al esfuerzo, junto con la cronotrópica y el HRR₁.
exigir(r.n === 1, `el caso real debía quedar en 1 frase, quedó en ${r.n}`);
// Desde el 02/12/2026 el septum inferior (3, 9) junto al anteroseptal y sin la pared
// inferior va a la DA: estos 8 segmentos son un solo territorio.
exigir(/La isquemia compromete 8 segmentos\./.test(r.parr), 'falta la frase de extensión');
exigir(/Capacidad funcional severamente reducida para la edad/.test(w.construirNarrativa(r.H).texto), 'falta la capacidad funcional');
exigir(!/Capacidad funcional/.test(r.parr), 'y no se repite en el párrafo pronóstico');
exigir(!/se sugiere/i.test(r.parr), 'el párrafo pronóstico no puede sugerir conducta');
exigir(!/alto riesgo de eventos/.test(r.parr),
    'en rama positiva no debe repetirse el juicio que ya dio el veredicto');
exigir(!/respuesta tensional|tensión arterial alcanzó/.test(r.parr), 'la hipertensiva no debía entrar');
exigir(!/recuperación de la frecuencia cardíaca/.test(r.parr), 'el HRR₁ de 10 no debía entrar');
exigir(!/reserva contráctil global/.test(r.parr), 'la reserva contráctil no debía entrar');

// La respuesta hipertensiva ya la describe el párrafo de hemodinamia: no se repite.
r = correr('hipertensiva sola, estudio limpio', () => { set(w, 'esf_max_tas', 228); });
exigir(!/tensión arterial alcanzó/.test(r.parr), 'la hipertensiva ya está en el cuerpo: no se repite');

r = correr('hipertensiva junto a un crítico', () => {
    set(w, 'esf_max_tas', 228); set(w, 'ej_mets', 3);
});
exigir(!/tensión arterial alcanzó/.test(r.parr), 'con un crítico, la hipertensiva debe callar');

r = correr('las tres de extensión juntas', () => {
    [1, 2, 3, 4, 10, 11].forEach(id => w.setScore(id, 'estres', 4));
});
exigir(r.n === 1, `las tres de extensión debían dar 1 frase, dieron ${r.n}`);

// Con escala ASE hacen falta aquinesias para cruzar 1,7: siete dan 1,82.
r = correr('extensa sin multiterritorial (7 segs DA aquinéticos)', () => {
    [1, 2, 7, 8, 13, 14, 17].forEach(id => w.setScore(id, 'estres', 4));
});
exigir(r.n === 1 && /La isquemia compromete 7 segmentos\./.test(r.parr), 'extensa + WMSI alto debían fusionarse');

// Testigo de la corrección de escala: seis segmentos con hipoquinesia moderada daban
// WMSI 1,71 con el puntaje crudo y la frase del "~5 % anual". En escala ASE dan 1,35.
r = correr('6 segs con hipoquinesia moderada: ya NO cruza 1,7', () => {
    [1, 2, 7, 8, 13, 14].forEach(id => w.setScore(id, 'estres', 3));
});
exigir(!/por encima de 1,7|5 % anual/.test(r.parr),
    'hipoquinesia moderada en 6 segmentos no puede disparar el estrato de >1,7');
exigir(parseFloat(r.H.wmsiEstres) < 1.7,
    `el WMSI debía quedar por debajo de 1,7 y dio ${r.H.wmsiEstres}`);

r = correr('secuela: la frase de viabilidad', () => {
    [10, 11].forEach(id => { w.setScore(id, 'reposo', 3); w.setScore(id, 'estres', 3); });
});
// Desde la tanda de motilidad la salvedad es UNA frase fija y va como oración propia
// de la conclusión, fuera del párrafo pronóstico.
const conclSecuela = w.construirNarrativa(r.H).piezas.conclusion;
exigir(/La ausencia de mejoría con el esfuerzo no descarta miocardio viable\./.test(conclSecuela),
    'falta la salvedad de viabilidad en la conclusión');
exigir((conclSecuela.match(/no descarta miocardio viable/g) || []).length === 1, 'y va una sola vez');
exigir(!/no descarta/.test(r.parr), 'la salvedad ya no va en el párrafo pronóstico');
exigir(!/dobutamina|resonancia|realce tardío|revascularización/.test(conclSecuela), 'la conducta de viabilidad no va al informe');
exigir(!/no cabe esperar recuperación funcional/.test(conclSecuela), 'SOBREAFIRMACIÓN: el esfuerzo no evalúa viabilidad');

r = correr('HRR₁ 10: sale del informe', () => { set(w, 'esf_rec_fc', 140); set(w, 'esf_max_fc', 150); });
exigir(r.n === 0, 'el HRR₁ de 10 no debe imprimir');

// El HRR₁ ya figura en el párrafo de hemodinamia; su lectura pronóstica, en pantalla.
r = correr('HRR₁ 4: no se repite en la conclusión', () => { set(w, 'esf_rec_fc', 146); set(w, 'esf_max_fc', 150); });
exigir(r.n === 0, 'el HRR₁ de 4 ya está en el cuerpo: no se repite');
exigir(w.frasesPronosticoPantalla(r.H, w.elegirRama(r.H)).some(f => /disfunción autonómica/.test(f)),
    'pero su lectura pronóstica sigue en pantalla');

// patronApical exento del tope: 1 crítico + 5 de segunda, el apical no puede caer
r = correr('tope activo + patrón apical exento', () => {
    set(w, 'ej_mets', 3);
    set(w, 'fevi_reposo', 42); set(w, 'fevi_pico', 45);
    set(w, 'esf_rec_fc', 146); set(w, 'esf_max_fc', 150);
    const d = w.document.getElementById('diast_resultado');
    if (d) { d.value = 'positivo'; d.dispatchEvent(new w.Event('change', { bubbles: true })); }
    [13, 14, 15, 16].forEach(id => w.setScore(id, 'estres', 3));
    [10, 11].forEach(id => { w.setScore(id, 'reposo', 3); w.setScore(id, 'estres', 3); });
});
exigir(/compromiso apical|región apical|tres territorios coronarios por anatomía/.test(r.parr),
    'el patrón apical quedó fuera pese a estar exento del tope');

r = correr('todo normal', () => {});
exigir(r.n === 0, 'un estudio normal no debe tener párrafo');
// Negativo con buen estímulo: la cifra de <1 % anual queda en pantalla, no en el informe.
const conclNormal = w.construirNarrativa(r.H).piezas.conclusion;
exigir(!/% anual|Categorización|bajo riesgo/.test(conclNormal), 'la conclusión no lleva cifras ni categorización');
exigir(w.frasesPronosticoPantalla(r.H, w.elegirRama(r.H)).some(f => /menor al 1 % anual/.test(f)),
    'la cifra de bajo riesgo se ve en pantalla');

// Sin hemodinamia no se sabe si el estímulo fue suficiente: ni en pantalla se afirma
// el bajo riesgo ("no evaluado" no es "normal").
r = correr('negativo sin FC ni TA cargadas', () => {
    ['esf_max_fc', 'esf_max_tas', 'esf_max_tad'].forEach(id => set(w, id, ''));
});
exigir(!w.frasesPronosticoPantalla(r.H, w.elegirRama(r.H)).some(f => /1 % anual/.test(f)),
    'sin FC ni doble producto no se afirma el bajo riesgo');

// Ninguna frase del informe puede estratificar riesgo ni indicar conducta.
r = correr('caso cargado: nada de riesgo en el informe', () => {
    set(w, 'fevi_reposo', 40); set(w, 'fevi_pico', 38);
    set(w, 'ej_mets', 3.4); set(w, 'esf_max_tas', 228);
    set(w, 'esf_max_fc', 150); set(w, 'esf_rec_fc', 146);
    [1, 2, 3, 4, 7, 8, 9, 10, 13, 14].forEach(id => w.setScore(id, 'estres', 4));
});
const conclCargada = w.construirNarrativa(r.H).piezas.conclusion;
exigir(!/% anual|mortalidad|alto riesgo|marcador de|peor pronóstico|valor pronóstico|beneficio pronóstico|Categorización|conducta puede/.test(conclCargada),
    'la conclusión no puede llevar cifras de eventos, juicio de riesgo ni conducta: ' + conclCargada);

console.log(fallas ? `\n${fallas} FALLAS` : '\nSin fallas');
