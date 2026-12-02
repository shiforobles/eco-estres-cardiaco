# Eco Estrés Cardíaco

App web de ecocardiograma de estrés. HTML/CSS/JS puro, sin frameworks ni build.

## Forma de trabajo

Cuando Lucas pide algo, se hace **completo de punta a punta**, sin pedir aprobación
del plan ni hacer preguntas en el medio. Si aparece una decisión, se toma **la opción
más conservadora clínicamente** y se sigue.

Al terminar, siempre:

1. Correr la batería y el barrido (`cd test && npm test`).
2. Verificar en el navegador.
3. Commit y push a `main`.
4. Un resumen corto con: **qué se hizo**, **qué decisiones se tomaron por cuenta
   propia** —para que Lucas las revise— y **qué tiene que probar él**.

### Cuándo sí frenar y preguntar

Sólo dos casos:

- Algo que pueda **borrar datos o estudios guardados**.
- Algo que cambie un **criterio clínico ya validado**: cortes, umbrales, o qué va y
  qué no va al informe.

## Reglas del informe

Estas no se cambian sin consultar. Cada una está porque el error ya pasó.

- **El informe describe el hallazgo y su significado, nunca la conducta.** Una
  indicación escrita y firmada deja al médico tratante obligado a justificar por qué
  no la siguió, y el que trata es él. La única fórmula de cierre permitida es
  "Se sugiere correlación clínica".
- **"No evaluado" no es "normal".** Sin territorios evaluables no hay rama negativa
  ni cifra pronóstica.
- **El eco de esfuerzo no evalúa viabilidad.** La ausencia de mejoría con el esfuerzo
  no descarta miocardio hibernado.
- **La motilidad de reposo se lee de los puntajes de reposo**, nunca de la
  clasificación de respuesta al esfuerzo.
- **Una mención por hallazgo.** Si el veredicto ya lo dijo, el párrafo pronóstico no
  lo repite.
- **El tono es "se sugiere", nunca directivo**: el clínico que deriva es quien
  prescribe.
- **Motilidad (criterios de Lucas, 04/11/2026, propios de la app):** un territorio
  cuenta con ≥2 segmentos alterados; un único segmento nuevo es hallazgo aislado y no
  hace positivo; sobre un segmento ya alterado la isquemia exige cambio de categoría
  (hipoquinesia → aquinesia → disquinesia); de disquinesia a aquinesia no es mejoría.
- **El territorio coronario se nombra una sola vez, en la conclusión, con sigla**
  (DA, CD, Cx). Reposo y Esfuerzo describen la motilidad por pared, con el motor de
  eco Doppler, y sólo lo nuevo o lo que empeora en el esfuerzo.
- **Redacción de la motilidad: prosa ordenada (Lucas, 18/11/2026).** De lo más grave a
  lo más leve; paredes con los mismos niveles juntas y el nivel una sola vez, entre
  paréntesis ("de las paredes anterior, septal e inferior (basal y medio)"); "pared
  septal" y "pared lateral" cuando sus dos subdivisiones coinciden; "en toda su
  extensión (basal, medio y apical)" sólo con el segmento apical incluido; los cuatro apicales (13-16) son
  "el casquete apical" (no "anillo"). Vive en `motility-estres.js` (sólo
  eco estrés; la app de Doppler sigue con su texto). Lo vigila
  `test/motilidad-prosa-ordenada.js`.
- **"En relación con evento previo" sólo con la casilla Infarto previo.**
- **Pronóstico y categorización no van al informe (Lucas, 18/11/2026).** Ni cifras de
  eventos ("<1 % anual", "5 % anual"), ni juicio de riesgo ("predictor de mortalidad",
  "alto riesgo"), ni "Categorización:". Al informe va el hallazgo descriptivo (`dato`
  en HALLAZGOS) y sólo si el cuerpo no lo dijo; la frase pronóstica (`informe`) y la
  categoría se ven en pantalla. Lo vigila el barrido en las dos salidas.
- **METs: fórmula del ACSM para cicloergómetro** (1,8 × Kgm/min ÷ peso + 7) ÷ 3,5. El
  valor del ergómetro no la pisa: sólo se compara y se avisa si difiere ≥0,3.
- **Los criterios propios se declaran como tales** en pantalla: DP <20.000, HRR₁ ≤6,
  el umbral de segmentos sin par por territorio, el septum inferior (3, 9) que va a la
  DA sin pared inferior y el predicho de METs corregido por bici no son cortes de guía.
- **METs del predicho en bici (Lucas, 02/12/2026):** el predicho de cinta (Morris /
  Gulati) × 0,85. Capacidad reducida para la edad: <5 METs o <85 % del predicho.
- **Respuesta al esfuerzo alterada (Lucas, 02/12/2026):** en Esfuerzo el dato con su
  calificación entre paréntesis (METs, índice cronotrópico sin betabloqueo, HRR₁ ≤12);
  en la conclusión una sola oración descriptiva ("Capacidad funcional reducida para la
  edad, respuesta cronotrópica reducida y recuperación lenta de la frecuencia
  cardíaca."), sin pronóstico. Con todo normal no se agrega nada.
- **Cirugía previa (CRM, RVA, RVM) no saca el septum del análisis (Lucas, 11/11/2026).**
  Hipoquinesia leve septal que no cambia → "en relación con antecedente de" la cirugía.

## Datos del paciente

- La firma (nombre y matrícula) **nunca** se versiona ni se commitea.
- A la planilla va **el nombre del paciente** en la columna HC (y la HC/ID si se
  cargó): Lucas lo necesita para buscar las imágenes en el equipo (02/12/2026).
  La planilla no se publica; el panel la lee con clave.

## Contratos que no pueden separarse

- `sheets-storage.js` ↔ `apps-script-unificado.gs`: mismo listado de columnas.
- `apps-script-eco-estres.gs` es el script de la planilla propia de eco estrés
  (Base de Datos Eco Estrés) y es **copia exacta** de `EstresSheets.codigoScript()`:
  si cambia el código del script, se regenera el archivo. Lo vigila
  `test/contrato-planilla.js`; el guardado confirmado, `test/guardado-confirmado.js`.
  Lo vigila `test/contrato-planilla.js`.
- `vendor/doppler/` es copia byte a byte de la app de eco Doppler. **No se edita**:
  lo propio va en `motility-estres.js`. Lo vigila `test/drift-motores.js`.
- `motility-groups.js` deriva del modelo de Doppler con dos excepciones
  documentadas. Lo vigila `test/drift-grupos.js`.

## Tests

```bash
cd test
npm run setup   # sólo la primera vez
npm test
```

`jsdom` se instala **fuera** del proyecto: `Documents` está sincronizado con iCloud y
el módulo queda inutilizable adentro (medido: `require` de 764 segundos contra 2
milisegundos). Ver `test/README.md`.
