---
name: ingesta-legis
description: Proceso y lecciones para ingestar normativa en Legis CPMDEM (PDF o HTML del DOGV y del BOE → JSON bilingüe en data/laws/). Úsala cuando el usuario diga «Ingesta esta ley», «Añade este decreto» o pase la URL de una norma para añadirla; al re-extraer, corregir o versionar una ley ya ingestada (versions[], posteriorAffectations, modificaciones parciales); al cribar una ley contra las fichas; y al tocar los datasets externos de calendario o sorteo (scripts/gen-*-dataset.py, public/data/). Las consultas sobre qué dice la normativa no la necesitan.
---

## Ingesta de leyes desde PDF del DOGV

### Comando del usuario
Cuando el usuario diga algo como **"Ingesta esta ley: [URL del PDF]"** o **"Añade este decreto: [URL]"**, seguir este proceso:

### Proceso paso a paso

#### 0. ⚠️ Revisar las afectaciones en el BOE antes de ingestar (NO SALTAR)

**Paso obligatorio, antes de extraer nada** (regla del usuario, 26/12/2026, a raíz de la Ley 53/1984, que tenía 14 normas modificadoras). Si la norma se ha publicado hoy o estos días y la pasa él, basta comprobar a qué normas afecta **ella**: aún no la ha cambiado nadie. Si sale de una búsqueda histórica o tiene ya un tiempo, revisión completa. Consultar el análisis jurídico del BOE, también el de las normas valencianas que el BOE publica:

```bash
curl -s -H 'Accept: application/xml' https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/<BOE-A-…>/analisis
```

- Anotar **todas** las posteriores (modifica, deroga, añade, suprime, deja sin efecto, corrige errores, desarrolla, sentencias) y las anteriores que la norma modifica o deroga.
- Contrastarlas con las versiones por bloque de `/texto`: hay modificaciones que no cambian el texto y solo salen en el análisis (LO 4/2007 sobre el art. 12 de la Ley 53/1984).
- Mirar `estado_consolidacion` y `fecha_actualizacion` en `/metadatos`: si no está «Finalizado», buscar aparte lo más reciente.
- Comprobar que la modificadora sigue en vigor antes de citarla en una nota.
- Si la norma no está en la API de consolidada, usar la pestaña «Análisis» de `https://www.boe.es/buscar/doc.php?id=…`; en las valencianas, además, el análisis del DOGV.
- **Recursos y suspensiones del Tribunal Constitucional:** abrir la providencia, auto o sentencia y llevar **cada** precepto de su lista a **todas** las fichas afectadas, no solo a la ley que se ingesta. Los decretos valencianos no tienen análisis propio en la consolidada del BOE: lo que les pasa sale en el de la ley que los modificó. (El 26/12/2026 el recurso 7784-2026 se anotó en la Ley 4/2021 y no en el Decreto 193/2025 ni en la Ley 5/2026, aunque la providencia los nombraba.)
- Al terminar, el recuento de `posteriorAffectations` tiene que cuadrar con la lista del BOE; lo que se deje fuera, se dice.

#### 1. Descargar y extraer texto
```bash
# PDFs del DOGV pueden ser:
# A) Dos columnas (va izquierda, es derecha) - decretos antiguos
# B) PDFs separados por idioma (_es.pdf / _va.pdf) - decretos recientes
```

**Opción A: `pdftotext` (poppler)** — si está instalado:
```bash
# Para PDF de dos columnas:
pdftotext -layout -x 290 -y 0 -W 310 -H 842 "$PDF" /tmp/ley-es.txt  # columna derecha = ES
pdftotext -layout -x 0 -y 0 -W 305 -H 842 "$PDF" /tmp/ley-va.txt    # columna izquierda = VA

# Para PDFs separados:
pdftotext -layout "$PDF_ES" /tmp/ley-es.txt
pdftotext -layout "$PDF_VA" /tmp/ley-va.txt
```

**Opción B: `pdfplumber` (Python)** — alternativa si `pdftotext` no está disponible:
```python
import pdfplumber
with pdfplumber.open(pdf_path) as pdf:
    pw = pdf.pages[0].width
    mid = pw / 2
    for page in pdf.pages:
        right = page.crop((mid, 0, pw, page.height))  # ES
        left = page.crop((0, 0, mid, page.height))     # VA
        es_text = right.extract_text() or ""
        va_text = left.extract_text() or ""
```
`pdfplumber` suele estar disponible en el entorno aunque `pdftotext` no. Verificar con `python3 -c "import pdfplumber"` antes de empezar.

**⚠️ Preservación de párrafos (CRÍTICO):**
`extract_text()` de pdfplumber une todas las líneas de la columna con `\n` simple — NO distingue saltos de línea dentro de un párrafo de puntos y aparte reales. Si se usa `extract_text()` directamente y luego se unen líneas, el resultado es un bloque sin párrafos.

Para preservar los puntos y aparte, usar `region.chars` y detectar **sangrado** (indentation):
```python
from collections import Counter
chars = region.chars
# Agrupar chars por línea (misma coordenada top)
# Encontrar baseline x0 (el x0 más común entre todas las líneas)
# Línea con indent > 10pts sobre baseline = inicio de nuevo párrafo → insertar \n\n
```
- Baseline típico en DOGV: indent ≈ 8-9 pts desde el borde de columna
- Sangrado de párrafo: indent ≈ 22-23 pts (diferencia de ~14 pts)
- Títulos/encabezados: indent > 35 pts (no confundir con sangrado de párrafo)

#### 2. Analizar estructura
```bash
# Buscar artículos, capítulos, disposiciones, anexos, cláusula de promulgación
grep -n "^Artículo\|^\s*Artículo\|^Articulo\|^CAPÍTULO\|^DISPOSICION\|^ANEXO" /tmp/ley-es.txt
# Buscar cláusula de promulgación (lugar, fecha y firmantes)
grep -n "Valencia,\|València,\|San Vicente\|Sant Vicent" /tmp/ley-es.txt
```

#### 3. Generar JSON con script Python
Usar un script Python que:
- Parsee los artículos del texto extraído
- Extraiga la **cláusula de promulgación** (lugar, fecha, firmantes con nombre y cargo)
- Genere `data/laws/es/{slug}.json` y `data/laws/va/{slug}.json`
- Incluya el campo `promulgation` con `place`, `date` y `signatories[]`
- Siga el esquema de `src/lib/types.ts`
- El texto se extrae y se trocea con el script, no delegándolo en un agente o subagente LLM: con leyes largas (más de 50 artículos) resumen o pierden contenido.
- Tablas de tiempos lectivos: una por especialidad (`**Especialidad: Arpa**`), columnas `Asignatura | 1º | 2º | 3º | 4º | 5º | 6º | Total`, y las secciones A/B/C en negrita dentro de la tabla.

#### 4. Validar y compilar
```bash
npm run validate  # 0 errores obligatorio; de los avisos, solo se dejan pasar los de leyes no ingestadas
npm run build     # debe compilar sin errores
```

**Textos cortados.** El validador da error si un párrafo acaba en «l’» o parecido, y aviso si un texto termina a medias o un idioma tiene mucho menos texto que el otro. Cada uno se coteja con el PDF oficial. No ve un corte que caiga justo en un punto: comparar también el último artículo y el último anexo con el PDF, en los dos idiomas. (Hasta el 27/12/2026 hubo 23 artículos en valenciano cortados sin que nada avisara.)

Si la norma trae o cambia un anexo de currículo, actualizar también `data/curriculos/asignaturas.json` (pareja es/va de cada asignatura y sus bloques; ver `docs/DATA-SCHEMA.md`). Los párrafos repetidos que avise se cotejan con el PDF antes de admitirlos.

Después, revisión a ojo con `npm run dev`: la ley aparece en el catálogo, el lector muestra todos los artículos y disposiciones, la barra lateral navega, la búsqueda la encuentra, el análisis jurídico enseña las cross-references y se ven los dos idiomas (`/es/ley/{slug}/` y `/va/llei/{slug}/`).

Si la norma cita direcciones web en el texto, comprobar además que resuelven —
ver `referencias/urls.md` («URLs escritas dentro del articulado»).

#### 5. Actualizar cross-references si la ley modifica otras
- Añadir `posteriorAffectations` en las leyes modificadas
- **CREAR VERSIONES** en los artículos afectados (array `versions`)
- Actualizar `lastModifiedDate` en `vigpiracy`
- Actualizar `data/metadata/law-registry.json`

#### 6. ⚠️ Cribar la ley nueva contra las fichas

**Paso obligatorio de toda ingesta.** El cribado cubre **tres** carpetas, no
una: `data/center-docs/` (documentos), `data/organos/` (órganos y cargos) y
`data/notebooks/` (cuadernos). Un solo comando las recorre todas:

```bash
node scripts/refs-triage.mjs --todas --ley <slug-de-la-ley-nueva>
```

Para una ficha suelta, su slug en vez de `--todas`:

```bash
node scripts/refs-triage.mjs pec --ley <slug-de-la-ley-nueva>
```

Lista los apartados de esa ley que hablan del documento y que aún no están
decididos. Cada candidato acaba en uno de tres sitios de la ficha: en `refs` si
regula el documento; en `refs` con `effect` y nota bilingüe si, sin regularlo,
le da consecuencias (solo fichas de documentos, ver «Efectos» en
`docs/DATA-SCHEMA.md`); o en `discarded` con su motivo si es mención de pasada.
Lo ya decidido no se vuelve a preguntar, así que el cribado no se repite.

Criterio de corte: entra lo que **regula** el documento —qué contiene, quién lo
elabora, quién lo aprueba, qué obligación impone— y no lo que solo lo nombra
(«de acuerdo con el proyecto educativo»). Ante la duda, descartar y anotar por
qué: un descarte razonado se revisa fácil, una ficha inflada no se lee.

Efecto o descarte: es efecto si la norma hace depender algo **concreto y
comprobable** del documento —autoriza, obliga, permite reclamar, otra actuación
tiene que ajustarse a él, alguien lo vigila—. «De acuerdo con el proyecto
educativo» suelto, en una lista de funciones, sigue siendo marco genérico. El
cribado marca con `◆` los candidatos con pinta de efecto.

Regla de separación entre fichas: **si tienen nombre distinto son documentos
distintos**, aunque uno viva dentro de otro. El PEC, la PGA y el Plan de Mejora
son tres fichas, no una. (Y en conservatorios el documento se llama **Plan de
Mejora**: el PAM es otra cosa, de los centros de régimen general.) Pero la
regla sirve para no fundir fichas, **no para descartar**: un apartado que dice
«el plan de convivencia se incorporará a la PGA» regula las dos y entra en las
dos. Descartarlo de cada una con «ficha propia» fue el error que corrigió la
v2.9.1 (34 apartados).

**Ficha o parte.** Si la norma dice que un documento se elabora «mediante» o «dentro de» otro, es una parte de esa ficha (`parts[]`), no una ficha propia: así quedaron los proyectos curriculares en el PEC y el plan de autoevaluación en el Plan de Mejora. Un documento **renombrado** es una sola ficha y no entra en la regla de separación: el NOF es el antiguo RRI (buscar por «reglamento de régimen interior», «reglamento de régimen interno», «normas de organización y funcionamiento» y sus formas valencianas). Nombres que no se cambian: es **plan de convivencia** (D.193/2025, art. 18), aunque la coordinación pasó a llamarse de bienestar y protección; y el PAT es el **plan de orientación y acción tutorial** (D.57/2020, art. 50.3.h).

Si una ficha sale sospechosamente corta, mira primero qué ve el cribador: ya pasó que `parseApartados` dejaba invisible el 43 % del corpus. Y lee la lista completa, no solo lo marcado con `★`: el heurístico de verbos se dejó el corazón del PEC (D.57/2020, art. 50.2 y 50.3).

**Fichas que no se criban por términos.** Algunas no se definen por una
palabra sino por un tramo de articulado («los arts. 15-24 de la Ley 40/2015»)
o por un tema difuso. Buscarlas por término da mucho ruido y, peor, pierde
apartados que las regulan sin nombrarlas. Esas declaran en su JSON:

```json
"triage": { "mode": "manual", "reason": "…por qué el término no sirve…" }
```

`--todas` las lista al final, con su motivo, en vez de callárselas: el hueco
queda dicho para que alguien lo mire a mano. Hoy son tres cuadernos
(`organos-colegiados`, `evaluacion-equipo-docente`, `distribucion-horaria`).
Antes de poner `terms` a una ficha nueva, medir el **recall**: si el cribado no
reencuentra las refs que ya tiene, no sirve de red y va a manual.

**Órganos y cargos (`data/organos/`) no se criban por mención**: a la dirección la nombran cientos de apartados, casi siempre como firmante o destinataria. `node scripts/organos-clasificar.mjs <slug>` (informe; `--write` escribe la ficha) propone incluir cuando el órgano es sujeto de un deber o el artículo entero va de él, y agrupa el resto como menciones incidentales. Cada ficha lleva `titleTerms` (para reconocer sus artículos) y `exclude` (homónimos: «dirección del departamento», «dirección territorial»…). Lo que el clasificador se deja es sistemático: las relaciones **entre** órganos («el claustro elige a sus representantes en el Consejo Escolar»), porque el sujeto de la frase es el otro órgano. Revisa esa clase primero.

Tras tocar una ficha: `npm run validate` y, si procede, sellar **solo** lo revisado (paso 6 bis).

#### 6 bis. ⚠️ Revisar las referencias con ancla que apunten a lo que has tocado

`npm run validate` comprueba todas las referencias de `data/notebooks/`,
`data/center-docs/` y `data/organos/` contra las leyes:

- **Error** si un ancla ya no resuelve: el apartado citado ha desaparecido o se
  ha renumerado. Rompe el build a propósito.
- **Aviso** si el texto citado ha cambiado, si el artículo tiene versión nueva,
  si le afecta una norma posterior o si venció el curso de una norma anual.

Ante un aviso: abrir la cita, comprobar que sigue diciendo lo que se quería
citar y solo entonces volver a sellarla, diciendo cuál se ha revisado:

```bash
npm run refs:refresh -- --ley <slug> --articulo <id> --write   # o --ficha <slug>
```

Sin decir cuáles no escribe nada. `--todas --write` solo vale si se han mirado
todas: sellar sin mirar silencia justo el aviso que hacía falta.

Si la ley nueva llega con los apartados pegados en un solo párrafo (defecto
recurrente de extracción), `npm run fix:apartados` los separa: solo corta donde
continúa la serie esperada, así que no rompe referencias internas del tipo
«el artículo 5. La evaluación…».

#### 6 ter. Revisar las fichas para programar

Las fichas de `/es/fichas/` se montan solas con el texto vigente, pero las explicaciones del marco (`data/fichas/marco.json`) están escritas a mano. Si `npm run validate` da avisos de `fichas`:

- **Ha cambiado el texto o afecta una norma nueva:** leer el cambio, corregir las explicaciones del marco que ya no valgan, añadir lo nuevo que obligue a quien programa y solo entonces `npm run fichas:sellar`.
- **Nueva resolución de inicio de curso:** actualizar `curso` en `marco.json`, comprobar que los párrafos citados siguen siendo los mismos (la resolución se renumera cada año) y volver a sellar.
- **Apartado sin ficha:** añadir la asignatura en `data/fichas/asignaturas.json` (o a `noFicha` si es una introducción).

Una norma que obligue a programar algo y no toque ninguna de esas leyes **no da aviso**: preguntarse en cada ingesta si va al marco. Formato: `docs/DATA-SCHEMA.md` §«Fichas para programar».

**Aclaraciones de aplicación.** Si existe `data/aclaraciones/<slug>.md` de la norma nueva o de alguna que ella modifica, deroga o sustituye, leerlo entero y comprobar que cada nota sigue valiendo: que el artículo citado existe, dice lo mismo y no se ha resuelto la duda. Buscar también las menciones: `grep -rl '<número de la norma>' data/aclaraciones/`. Lo que ya no valga se corrige o se retira, **con el visto bueno del usuario** si es una «Aclaración» comunicada por escrito.

#### 6 quater. ⚠️ Buscar choques con las normas que ya había (NO SALTAR)

**Paso obligatorio de toda ingesta**, también al versionar una norma ya ingestada (decisión del usuario, 27/12/2026). Se busca si lo que dice la norma nueva es incompatible con lo que dice otra del repositorio sobre lo mismo. El registro es `docs/choques-normativos.md`, que solo está en el Mac (fuera de git): si no existe en esta máquina, dar los hallazgos en el resumen de la ingesta y decir que faltan por anotar.

1. **Revisar los choques ya anotados.** `grep -n '<slug>' docs/choques-normativos.md` con la norma nueva y con **cada norma que modifica, deroga o desarrolla**. Un choque puede haberse resuelto, haber cambiado de sentido o llevar una cita que ya no es la vigente. El resuelto no se borra: se marca `Resuelto (fecha): por qué norma`.
2. **Hacer la lista de lo que la norma nueva decide**: plazos, cifras (ratios, horas, días, importes, edades), quién decide o aprueba, requisitos, procedimiento, efectos y remisiones a otras normas.
3. **Buscar cada punto en el resto del corpus**, por la materia y no solo por el número de la norma: `grep -rilE '<término>|<sinónimo>' data/laws/es/`. Leer el artículo entero de cada candidata, en su versión vigente (`versions[0]` si la hay). Mirar siempre las instrucciones anuales y las circulares: son las que más se quedan atrás.
4. **Comprobar las remisiones** en los dos sentidos: que lo que cita la norma nueva exista y diga eso, y que nadie remita a un artículo que ella deroga, suprime o renumera.
5. **Descartar lo que no es choque:** una norma especial que se aparta de la general porque puede, ámbitos distintos (otro cuerpo, otra enseñanza, otro tipo de centro), una mejora que la norma básica permite, y lo derogado expresamente o ya fuera de vigencia.
6. **Anotar cada choque** con la numeración siguiente (C-NN) y el formato del registro: tipo, las dos citas literales con slug y ancla, por qué chocan, qué prevalece y por qué (rango, fecha, especialidad), confianza, y si afecta al día a día de un conservatorio. Las citas se copian del JSON, no de memoria. Si no está claro qué prevalece, se pone «dudoso».
7. **Decirlo en el resumen de la ingesta**, aunque sea «revisado, ningún choque nuevo», con las normas con las que se ha comparado.

Es lectura del repositorio, no criterio oficial. **Quién decide qué se ve en la web es el usuario:** se le proponen los choques nuevos como «aviso» (nota en el artículo) o «registro» (solo en el inventario), y no se escribe ningún aviso sin su visto bueno. El formato y las tres etiquetas están en `docs/DATA-SCHEMA.md` §«Avisos con etiqueta dentro del articulado».

Al redactar un aviso: en los dos idiomas y en cada norma desde la que se pueda llegar a la duda; citar el artículo que corresponde a **cada** lugar donde va; no extender a todos lo que la norma dice de un caso (p. ej. «de diseño propio»); no dar causas que ninguna norma dice; y comprobar que nadie salga perjudicado por seguirlo. Antes de darlo por bueno, un subagente que no lo haya escrito coteja las citas con las normas (el 27/12/2026 encontró fallos en 31 de 103). Si la norma nueva resuelve un choque, se retira o se actualiza su aviso en todos los artículos donde esté.

**Avisos que ya estaban puestos.** Al re-extraer una norma o crear una versión se pierden con facilidad:

- **Antes**, sacar los que tiene: `grep -o '\[Nota de Legis CPMDEM[^]]*\]' data/laws/{es,va}/<slug>.json | sort -u`.
- **Al re-extraer**, volver a ponerlos en el mismo sitio, en los dos idiomas.
- **Al crear una versión**, el aviso va solo en el texto vigente (`content` y `versions[0]`): se quita de la versión que pasa a ser antigua, y en la nueva se pone únicamente si el choque continúa. Si se ha resuelto, se marca en el inventario.
- **Después**, `git diff data/laws | grep '^-.*Nota de Legis'`: cada aviso que desaparezca tiene que tener su explicación. El validador comprueba que haya los mismos en los dos idiomas, que la etiqueta exista y que no queden en versiones antiguas.

#### 6 quinquies. ⚠️ Norma anual nueva: cambio de curso (NO SALTAR si la norma es anual)

Cuando llega la edición nueva de una norma anual (inicio de curso, admisión, plantillas, calendario, instrucciones de la Inspección…):

1. **Sacar la lista de citas a la edición anterior:** `npm run validate 2>&1 | grep curso-caducado` y, como el aviso no sale hasta que vence, también `grep -rn '"<slug-anterior>"' data/center-docs data/organos data/notebooks`.
2. **Buscar el equivalente por el contenido, no por el número:** los apartados se renumeran cada año. Leer los dos textos.
3. **Añadir la cita de la edición nueva; no borrar la vieja.** En `data/center-docs/` y `data/organos/`, lo vencido cae solo al bloque plegado «Cursos anteriores», que se conserva a propósito para consultar qué se pedía entonces. Lo que hay que comprobar es que **cada cita vencida tenga su equivalente de este curso**, y añadirlo si falta. En `data/notebooks/` no hay ese bloque: ahí se **sustituye**. Una regla que desaparece no se da por vigente: se dice al usuario, tras buscarla en todo `data/`. (El 27/12/2026 se propuso por error borrar 71 citas del histórico.)
4. **Revisar las notas y textos escritos a mano** que hablen de «este curso» o citen la edición anterior: fichas, `data/fichas/marco.json`, avisos con etiqueta y aclaraciones.
5. Enseñarle la propuesta al usuario, por fichas, antes de aplicarla.

#### 7. ⚠️ Comprobar si la ley alimenta un dataset externo (NO SALTAR)

**Este paso es obligatorio en toda ingesta.** Hay apps externas que leen datasets estáticos generados a partir de las leyes de este repo. Si la ley recién ingestada es una de sus fuentes y no se regenera el dataset, esas apps siguen sirviendo datos del curso pasado sin avisar de nada.

| Si la ley es… | Regenerar con | Detalle |
|---|---|---|
| Calendario escolar, calendario laboral/festivos autonómicos, o fiestas locales | `python3 scripts/gen-calendario-dataset.py` | `referencias/datasets.md`, «Dataset de calendario escolar…» |
| Sorteo público de admisión (`resolucion-sorteo-admision-{curso}`), convocatoria anual de admisión de Música y Danza, u orden de admisión que sustituya a la Orden 8/2026 | `python3 scripts/gen-sorteo-dataset.py` | `referencias/datasets.md`, «Dataset del sorteo de admisión…» |

Los generadores **extraen los datos del texto de las leyes ingestadas**: casi nunca basta con ejecutarlos, hay que registrar antes la ley nueva en la lista de fuentes del script (`LOCAL_SOURCES`, `COURSES`, `STANDING_RULE`…). Cada sección de `referencias/datasets.md` explica qué tocar.

Después: `npm run build` (Astro copia `public/` a `dist/`), release normal y **push** — el dataset solo llega a las apps externas cuando se despliega.

**Al crear un dataset nuevo** (una tercera app que quiera leer datos de este repo), hay cuatro sitios que tocar, y ninguno es opcional:
1. `scripts/gen-{nombre}-dataset.py` — generador que **extrae los datos del texto de las leyes ingestadas**, nunca valores tecleados a mano.
2. `public/data/{nombre}/` — salida: `manifest.json` con `courses[]` + un fichero por curso.
3. Una **fila en la tabla de este paso 7** y una **sección en `referencias/datasets.md`** con el disparador y las convenciones del esquema.
4. `src/lib/opendata.ts` — descriptor bilingüe del dataset; es lo que alimenta la página pública `/es/datos/` y `/va/dades/`. Si cambia la forma de un fichero ya publicado, actualizarlo también.

**Antes de proponer un dataset nuevo**, que haya un consumidor que lo pida: los dos que hay nacieron de la petición concreta de una app externa. Un dataset sin consumidor no lo regenera nadie y, cuando alguien lo encuentra años después, sirve un dato ya falso. Ordenar las ideas por «hay alguien que lo pediría», no por «se podría hacer».

**Se publica la cita de la norma, no el algoritmo.** El consumidor tiene que poder separar ante su usuario qué es texto legal y qué es su propia lectura (lo pidió una app consumidora después de que un error suyo de interpretación afectara a actas ya emitidas). Si la norma base no está ingestada, el dataset lo dice (`procedure.sourceIngested: false` en el del sorteo) en vez de aparentar una fuente que no está.


#### 8. ⚠️ Lista de cierre (NO SALTAR)

El resumen de la ingesta lleva **todos** estos puntos, cada uno con lo que se hizo, «no procede» y por qué, o «sin hacer». Ninguno se omite en silencio.

1. Afectaciones revisadas en el BOE o el DOGV, y si el recuento cuadra (paso 0).
2. Texto completo y cotejado en los dos idiomas (paso 4).
3. Normas que cambia: versiones creadas, `posteriorAffectations` y registro (paso 5).
4. Fichas de documentos, órganos y cuadernos cribados, incluidos los que se miran a mano; y si hace falta una ficha nueva (paso 6).
5. Citas revisadas y selladas (paso 6 bis).
6. Fichas para programar y currículos (pasos 4 y 6 ter).
7. Aclaraciones (paso 6 ter).
8. Cambio de curso, si es anual (paso 6 quinquies).
9. Choques nuevos, anotados y resueltos; avisos conservados (paso 6 quater).
10. Datasets (paso 7).
11. Validación, build y páginas miradas, con qué páginas.
12. Lo que se ha dejado fuera o queda por decidir.

### Errores conocidos y lecciones aprendidas

Están en `referencias/`, por temas. Léelas en su momento: **antes de extraer el texto, `extraccion.md`; antes de escribir el JSON, `contenido.md`; si la ley modifica otra o ya fue modificada, `versiones.md`; si cita direcciones web, `urls.md`; si alimenta un dataset, `datasets.md`.**

- `referencias/extraccion.md`: método según la fuente (DOGV, BOE, consolidados, HTML), extracción del DOGV, PDF consolidados del BOE, separación de párrafos, tablas HTML del BOE, imágenes y diagramas, apartados de primer nivel, sub-secciones de anexos curriculares, preámbulos y marcadores dispositivos.
- `referencias/contenido.md`: disposiciones, listas y formato, renderizado, leyes solo en castellano, contenido no relevante para conservatorios, estructura JSON, propiedades de clasificación, cláusula de promulgación, enlaces de publicación oficial, cross-references, leyes de desarrollo y modificadoras, leyes ingresadas, resoluciones y leyes de medidas fiscales.
- `referencias/versiones.md`: ingesta desde texto consolidado, versiones de artículos, cadenas de versiones, leyes ya modificadas y modificaciones parciales.
- `referencias/urls.md`: URLs escritas en el articulado, hipervínculos ocultos y erratas del DOGV.
- `referencias/datasets.md`: datasets de calendario escolar y de sorteo de admisión (disparadores y convenciones).
