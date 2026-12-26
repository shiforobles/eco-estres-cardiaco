// BORRAR TODO deja la barra de motilidad como al abrir la app (auditoría 26/12/2026).
// En OSECAC pareció que la motilidad del paciente anterior quedaba al cerrar un
// estudio y abrir otro. Dos caminos lo explicaban y los dos se vigilan acá, con
// clics como en el navegador:
//   1. El pincel (grado), la fase, la vista y la pared sobrevivían: el primer toque
//      en el paciente siguiente pintaba el grado del anterior.
//   2. El aviso "Estudio borrado · Deshacer" quedaba 15 s encima de GENERAR y
//      COPIAR: un clic ahí devolvía el estudio anterior entero.
const { cargarApp, casoBase, PROJ } = require('./harness');
const fs = require('fs');
const path = require('path');

const w = cargarApp();
const d = w.document;
let fallas = 0;
const exigir = (c, m) => { if (!c) { console.log('✗ ' + m); fallas++; } };
const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const seg = (fase, id) => d.querySelector(`#svg-${fase} path[data-id="${id}"]`);

// Paciente 1 (ficticio): Ambas, todo normal, aquinesia con el pincel, pared y vista elegidas
casoBase(w);
click(d.querySelector('[data-fase="ambas"]'));
click(d.getElementById('mb-todo-normal'));
click(d.querySelector('[data-grado="4"]'));
[4, 10].forEach(i => click(seg('estres', i)));
const pared = d.querySelector('[data-pared]');
if (pared) click(pared);
const vista = d.querySelector('[data-vista]');
if (vista) click(vista);
exigir(w.eval('GRADO_PINCEL') === 4 && w.eval('FASE_CARGA') === 'ambas', 'el caso arranca con pincel y fase elegidos');

click(d.getElementById('btn_reset'));

exigir(w.eval('GRADO_PINCEL') === null, 'BORRAR TODO apaga el pincel');
exigir(w.eval('FASE_CARGA') === 'reposo', 'BORRAR TODO vuelve la fase a Reposo');
exigir(w.eval('VISTA_ACTIVA') === null, 'BORRAR TODO apaga la vista apical');
exigir(w.eval('PARED_ELEGIDA') === null, 'BORRAR TODO suelta la pared elegida');
exigir([...d.querySelectorAll('[data-grado]')].every(b => b.getAttribute('aria-pressed') !== 'true'),
    'ningún botón de grado queda marcado');
exigir([...d.querySelectorAll('#svg-reposo path[data-id], #svg-estres path[data-id]')]
    .every(p => p.getAttribute('opacity') !== '0.18'), 'ningún segmento queda atenuado por la vista');
for (let i = 1; i <= 17; i++) {
    exigir(w.eval(`WM.reposo[${i}]`) === 1 && w.eval(`WM.estres[${i}]`) === 1, `segmento ${i} vuelve en verde`);
}

// Paciente 2: un solo toque en estrés 12 no puede pintar aquinesia ni tocar reposo
casoBase(w);
click(seg('estres', 12));
exigir(w.eval('WM.estres[12]') !== 4, 'el primer toque del paciente nuevo no pinta el grado del anterior');
exigir(w.eval('WM.reposo[12]') === 1, 'ni escribe en reposo por una fase "Ambas" que quedó');
exigir([4, 10].every(i => w.eval(`WM.estres[${i}]`) === 1), 'la aquinesia del paciente anterior no vuelve');

// El Deshacer no puede quedar encima de la botonera
const css = fs.readFileSync(path.join(PROJ, 'styles.css'), 'utf8');
const regla = (css.match(/\.undo-bar\s*\{[^}]*\}/) || [''])[0];
exigir(/top\s*:/.test(regla), 'el Deshacer se ancla arriba');
exigir(!/bottom\s*:/.test(regla), 'y no abajo, donde está la botonera');

console.log(fallas ? `\n${fallas} fallas` : 'BORRAR TODO y herramientas de motilidad: sin fallas');
process.exit(fallas ? 1 : 0);
