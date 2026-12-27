#!/usr/bin/env node

/**
 * Script de validación para los JSON de leyes en data/laws/
 * Ejecutar: npm run validate
 *
 * Valida: esquema, versiones, paridad es/va, cross-refs, IDs únicos, fechas
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import {
  findNode, currentContent, resolveApartado, resolveApartadoTree, refFreshness, hashText, parseApartados
} from '../src/lib/refs-core.mjs';
import { crearMontador } from '../src/lib/fichas-core.mjs';
import { checkCurriculos } from './curriculo-check.mjs';

const DATA_DIR = join(import.meta.dirname, '..', 'data');
const LAWS_DIR = join(DATA_DIR, 'laws');
const CATEGORIES_FILE = join(DATA_DIR, 'metadata', 'categories.json');
const REFS_DIRS = [join(DATA_DIR, 'notebooks'), join(DATA_DIR, 'center-docs'), join(DATA_DIR, 'organos')];

// Enums from types.ts
const LAW_TYPES = ['ley_organica', 'ley', 'real_decreto', 'real_decreto_ley', 'real_decreto_legislativo', 'reglamento_ue', 'decreto', 'orden', 'resolucion', 'circular', 'instrucciones', 'documento', 'acuerdo', 'correccion_errores'];
const VIGENCY_STATUSES = ['vigente', 'vigente_parcial', 'derogada_parcial', 'derogada'];
const STRUCTURE_NODE_TYPES = ['preambulo', 'titulo', 'capitulo', 'seccion', 'articulo', 'disposicion_adicional', 'disposicion_transitoria', 'disposicion_derogatoria', 'disposicion_final', 'anexo'];
const AFFECTATION_TYPES = ['modifica', 'deroga', 'deroga_parcial', 'anade', 'sustituye'];
const RELATIONSHIP_TYPES = ['habilitante', 'desarrollo', 'conformidad'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

let errors = 0;
let warnings = 0;

function error(file, msg) {
  console.error(`  ERROR  ${file}: ${msg}`);
  errors++;
}

function warn(file, msg) {
  console.warn(`  WARN   ${file}: ${msg}`);
  warnings++;
}

function isValidDate(str) {
  if (!DATE_RE.test(str)) return false;
  const d = new Date(str + 'T00:00:00');
  return !isNaN(d.getTime());
}

function requireString(obj, field, file, context = '') {
  const path = context ? `${context}.${field}` : field;
  if (typeof obj[field] !== 'string' || obj[field].trim() === '') {
    error(file, `Campo requerido ausente o vacío: ${path}`);
    return false;
  }
  return true;
}

function requireDate(obj, field, file, context = '') {
  const path = context ? `${context}.${field}` : field;
  if (!requireString(obj, field, file, context)) return false;
  if (!isValidDate(obj[field])) {
    error(file, `Fecha inválida en ${path}: "${obj[field]}" (esperado YYYY-MM-DD)`);
    return false;
  }
  return true;
}

function requireEnum(obj, field, allowed, file, context = '') {
  const path = context ? `${context}.${field}` : field;
  if (!allowed.includes(obj[field])) {
    error(file, `Valor inválido en ${path}: "${obj[field]}" (permitidos: ${allowed.join(', ')})`);
    return false;
  }
  return true;
}

// Load categories
let validCategories = [];
try {
  const catData = JSON.parse(readFileSync(CATEGORIES_FILE, 'utf-8'));
  validCategories = catData.categories.map(c => c.id);
} catch (e) {
  console.error(`No se pudo leer categories.json: ${e.message}`);
  process.exit(1);
}

// Collect all law slugs across both languages
const allSlugs = new Set();

function getLawFiles(lang) {
  const dir = join(LAWS_DIR, lang);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith('.json')).sort();
}

const esFiles = getLawFiles('es');
const vaFiles = getLawFiles('va');

// Check language parity
const esSlugs = new Set(esFiles.map(f => f.replace('.json', '')));
const vaSlugs = new Set(vaFiles.map(f => f.replace('.json', '')));

for (const slug of esSlugs) {
  if (!vaSlugs.has(slug)) error(slug, `Existe en es/ pero falta en va/`);
  allSlugs.add(slug);
}
for (const slug of vaSlugs) {
  if (!esSlugs.has(slug)) error(slug, `Existe en va/ pero falta en es/`);
  allSlugs.add(slug);
}

// Validate structure nodes recursively
// ── URLs del articulado ──────────────────────────────────────────────
// El texto del DOGV escribe las direcciones sin marcado y el renderizador las
// autoenlaza, así que una URL mal transcrita no falla de forma visible: se
// queda a medias, con la cola en texto plano, y el enlace lleva a un 404.
// El defecto viene siempre de la extracción del PDF, que parte las URLs por el
// salto de línea (metiendo un espacio) o se come el guion que había allí.

const URL_RE = /https?:\/\/[^\s<)]+[^\s<).,;:]/g;

// Tras una URL, un espacio y un fragmento que solo puede ser continuación de
// ella: codificación porcentual, `+` de query, extensión de fichero o un trozo
// de UUID. Nada de eso empieza una frase.
const SPLIT_TAIL_RE = /^[ \t]+(%[0-9A-Fa-f]{2}|[0-9A-Za-z._+%-]*(?:%[0-9A-Fa-f]{2}|\+|\.pdf\b)|[0-9a-f]{6,}\b)/;

// Igual que cited-links.ts: también los dominios escritos sin esquema, porque
// una errata conocida puede estar precisamente en uno de ellos ("www.aipd.es").
const BARE_URL_RE = /\bwww\.[^\s<)]+[^\s<).,;:]/g;

/** Todas las direcciones que aparecen en el articulado, para cotejar erratas */
const urlsEnElTexto = new Set();

// Hipervínculo oculto transcrito como `[texto visible](url)`: la URL tiene que
// ser absoluta y cerrar en `)` sin espacios por medio, o el renderizador no lo
// reconoce y el lector ve el marcado en crudo.
const MD_LINK_OPEN_RE = /\]\(/g;
const MD_LINK_OK_RE = /^\]\(https?:\/\/[^\s)]+\)/;

function checkUrls(text, file, where) {
  if (!text) return;
  for (const match of text.matchAll(MD_LINK_OPEN_RE)) {
    const rest = text.slice(match.index);
    // `![alt](/ruta)` es una imagen, no un enlace: va con ruta relativa al sitio
    const open = text.lastIndexOf('[', match.index);
    if (open > 0 && text[open - 1] === '!') continue;
    if (!MD_LINK_OK_RE.test(rest)) {
      error(file, `${where}: enlace markdown mal formado (URL no absoluta o partida por un espacio): "${text.slice(Math.max(0, match.index - 30), match.index + 60)}…"`);
    }
  }
  for (const match of text.matchAll(BARE_URL_RE)) {
    urlsEnElTexto.add(match[0]);
  }
  for (const match of text.matchAll(URL_RE)) {
    const url = match[0];
    urlsEnElTexto.add(url);
    const tail = text.slice(match.index + url.length);

    if (SPLIT_TAIL_RE.test(tail)) {
      error(file, `${where}: URL partida por un espacio (la cola queda en texto plano): "${url.slice(-50)} ${tail.trim().slice(0, 40)}…"`);
    }
    if (url.endsWith('-')) {
      error(file, `${where}: URL acabada en guion, señal de salto de línea sin unir: "${url.slice(-60)}"`);
    }
    // Una coma dentro de una URL casi siempre es el separador de la frase que
    // se ha quedado pegado por falta de espacio (".pdf,BOE núm. 294").
    if (/,[A-ZÀ-Þ]/.test(url)) {
      error(file, `${where}: coma pegada dentro de la URL (falta el espacio que separa la frase): "${url.slice(-60)}"`);
    }
  }
}

// ── Textos cortados y avisos con etiqueta ───────────────────────────
// La extracción del DOGV se comió el texto que seguía a un enlace («d’acord amb
// l’») en 23 artículos en valenciano y nadie lo vio hasta el 27/12/2026.
const NOTA_LEGIS = /^\[Nota de Legis CPMDEM/;
const ACABA_EN_APOSTROFO = /(?:^|[\s(])(?:l|d|s|n|m|t)[’']$/i;
const ACABA_A_MEDIAS = /(?:^|\s)(?:de|del|al|la|el|els|les|los|las|amb|con|en|per|por|para|que|y|i|o)$/i;

function checkTextoCortado(text, file, where) {
  if (!text) return;
  const parrafos = text.split('\n\n').filter(p => p.trim() && !NOTA_LEGIS.test(p));
  parrafos.forEach((p, i) => {
    const t = p.trim();
    if (ACABA_EN_APOSTROFO.test(t)) {
      error(file, `${where}: texto cortado, un párrafo acaba en «${t.slice(-40)}»`);
    } else if (i === parrafos.length - 1 && !t.startsWith('|') && ACABA_A_MEDIAS.test(t)) {
      warn(file, `${where}: el texto parece cortado, acaba en «${t.slice(-40)}»`);
    }
  });
}

const ETIQUETAS_AVISO = new Set([
  'Choque entre normas', 'Pendiente de actualización', 'Duda sin resolver',
  'Xoc entre normes', 'Pendent d’actualització', 'Dubte sense resoldre',
  'Jurisprudencia', 'Criterio de un organismo',
  'Jurisprudència', 'Criteri d’un organisme',
]);
const etiquetasDe = text => [...(text || '').matchAll(/\[Nota de Legis CPMDEM · ([^:\]\n]+):/g)].map(m => m[1]);

// Los avisos van en el texto vigente. En una versión antigua hablarían de un
// articulado que ya no está en vigor.
function checkAvisos(node, file, ctx) {
  for (const e of etiquetasDe(node.content)) {
    if (!ETIQUETAS_AVISO.has(e)) error(file, `${ctx} (${node.id}): etiqueta de aviso desconocida: «${e}»`);
  }
  (node.versions || []).slice(1).forEach(v => {
    if (etiquetasDe(v.content).length) {
      warn(file, `${ctx} (${node.id}): hay un aviso con etiqueta en la versión antigua ${v.versionId}`);
    }
  });
}

function validateStructure(nodes, file, ids, parentContext = 'structure') {
  if (!Array.isArray(nodes)) {
    error(file, `${parentContext} no es un array`);
    return;
  }

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const ctx = `${parentContext}[${i}]`;

    requireEnum(node, 'type', STRUCTURE_NODE_TYPES, file, ctx);
    requireString(node, 'id', file, ctx);
    requireString(node, 'title', file, ctx);

    checkUrls(node.content, file, `${ctx} (${node.id})`);

    checkTextoCortado(node.content, file, `${ctx} (${node.id})`);
    checkAvisos(node, file, ctx);

    // Check unique IDs
    if (node.id) {
      if (ids.has(node.id)) {
        error(file, `ID de estructura duplicado: "${node.id}"`);
      }
      ids.add(node.id);
    }

    // Validate versions
    if (node.versions && Array.isArray(node.versions)) {
      if (node.versions.length === 0) {
        error(file, `${ctx} (${node.id}): versions es un array vacío (eliminar si no hay versiones)`);
      }

      for (let v = 0; v < node.versions.length; v++) {
        const ver = node.versions[v];
        const vctx = `${ctx}.versions[${v}]`;

        requireString(ver, 'versionId', file, vctx);
        requireDate(ver, 'effectiveDate', file, vctx);
        requireString(ver, 'content', file, vctx);

        checkUrls(ver.content, file, `${vctx} (${node.id})`);

        if (ver.modifiedBy !== null && ver.modifiedBy !== undefined) {
          requireString(ver.modifiedBy, 'lawId', file, `${vctx}.modifiedBy`);
          requireString(ver.modifiedBy, 'title', file, `${vctx}.modifiedBy`);
        }
      }

      // Check versions sorted newest-first
      for (let v = 1; v < node.versions.length; v++) {
        if (node.versions[v].effectiveDate > node.versions[v - 1].effectiveDate) {
          error(file, `${ctx} (${node.id}): versions no están ordenadas de más reciente a más antigua`);
          break;
        }
      }

      // Check content matches newest version
      if (node.versions.length > 0 && node.content !== undefined) {
        if (node.content !== node.versions[0].content) {
          error(file, `${ctx} (${node.id}): content no coincide con versions[0].content`);
        }
      }
    }

    // Recurse into children
    if (node.children) {
      validateStructure(node.children, file, ids, `${ctx}.children`);
    }
  }
}

// Validate affectations
function validateAffectations(affs, file, context) {
  if (!Array.isArray(affs)) return;
  for (let i = 0; i < affs.length; i++) {
    const aff = affs[i];
    const ctx = `${context}[${i}]`;
    requireString(aff, 'lawId', file, ctx);
    requireString(aff, 'title', file, ctx);
    requireEnum(aff, 'type', AFFECTATION_TYPES, file, ctx);
    if (aff.date) requireDate(aff, 'date', file, ctx);
  }
}

// Validate a single law file
function validateLaw(filePath, lang) {
  const fileName = basename(filePath);
  const label = `${lang}/${fileName}`;
  let law;

  try {
    law = JSON.parse(readFileSync(filePath, 'utf-8'));
  } catch (e) {
    error(label, `JSON inválido: ${e.message}`);
    return;
  }

  // Top-level required fields
  requireString(law, 'id', label);
  requireString(law, 'slug', label);
  requireEnum(law, 'type', LAW_TYPES, label);
  const isDocumentos = law.docType === 'documentos' || (law.publishedIn && law.publishedIn.source === 'Documentos');
  if (!isDocumentos) requireString(law, 'number', label);
  requireDate(law, 'date', label);
  requireString(law, 'title', label);
  requireString(law, 'titleShort', label);

  // slug should match filename
  const expectedSlug = fileName.replace('.json', '');
  if (law.slug !== expectedSlug) {
    error(label, `slug "${law.slug}" no coincide con nombre de archivo "${expectedSlug}"`);
  }

  // id should match slug
  if (law.id !== law.slug) {
    error(label, `id "${law.id}" no coincide con slug "${law.slug}"`);
  }

  // Category
  if (!validCategories.includes(law.category)) {
    error(label, `Categoría inválida: "${law.category}" (permitidas: ${validCategories.join(', ')})`);
  }

  // publishedIn
  if (law.publishedIn) {
    requireString(law.publishedIn, 'source', label, 'publishedIn');
    if (!isDocumentos) requireString(law.publishedIn, 'number', label, 'publishedIn');
    requireDate(law.publishedIn, 'date', label, 'publishedIn');
    if (!isDocumentos) requireString(law.publishedIn, 'url', label, 'publishedIn');
  } else {
    error(label, 'Campo requerido ausente: publishedIn');
  }

  // vigpiracy
  if (law.vigpiracy) {
    requireEnum(law.vigpiracy, 'status', VIGENCY_STATUSES, label, 'vigpiracy');
    requireString(law.vigpiracy, 'statusLabel', label, 'vigpiracy');
    requireDate(law.vigpiracy, 'effectiveDate', label, 'vigpiracy');
    if (law.vigpiracy.lastModifiedDate) {
      requireDate(law.vigpiracy, 'lastModifiedDate', label, 'vigpiracy');
    }
  } else {
    error(label, 'Campo requerido ausente: vigpiracy');
  }

  // structure
  if (law.structure) {
    const ids = new Set();
    validateStructure(law.structure, label, ids);
  } else {
    error(label, 'Campo requerido ausente: structure');
  }

  // legalAnalysis
  if (law.legalAnalysis) {
    const la = law.legalAnalysis;

    // enactedPursuantTo
    if (Array.isArray(la.enactedPursuantTo)) {
      for (let i = 0; i < la.enactedPursuantTo.length; i++) {
        const ep = la.enactedPursuantTo[i];
        const ctx = `legalAnalysis.enactedPursuantTo[${i}]`;
        requireString(ep, 'title', label, ctx);
        requireEnum(ep, 'relationship', RELATIONSHIP_TYPES, label, ctx);
      }
    }

    validateAffectations(la.priorAffectations, label, 'legalAnalysis.priorAffectations');
    validateAffectations(la.posteriorAffectations, label, 'legalAnalysis.posteriorAffectations');
    validateAffectations(la.derogations, label, 'legalAnalysis.derogations');

    // concordances
    if (Array.isArray(la.concordances)) {
      for (let i = 0; i < la.concordances.length; i++) {
        requireString(la.concordances[i], 'title', label, `legalAnalysis.concordances[${i}]`);
      }
    }
  } else {
    error(label, 'Campo requerido ausente: legalAnalysis');
  }
}

// Cross-reference integrity
function checkCrossRefs(lang) {
  const dir = join(LAWS_DIR, lang);
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).filter(f => f.endsWith('.json'));

  for (const file of files) {
    const filePath = join(dir, file);
    const label = `${lang}/${file}`;
    let law;
    try {
      law = JSON.parse(readFileSync(filePath, 'utf-8'));
    } catch { continue; }

    if (!law.legalAnalysis) continue;

    // Check all lawId references
    const refs = [
      ...law.legalAnalysis.priorAffectations,
      ...law.legalAnalysis.posteriorAffectations,
      ...law.legalAnalysis.derogations,
    ];

    for (const ref of refs) {
      if (ref.lawId) {
        const targetFile = join(dir, `${ref.lawId}.json`);
        if (!existsSync(targetFile)) {
          warn(label, `Referencia a ley inexistente: "${ref.lawId}" (saldrá como texto, sin enlace, hasta que se ingeste)`);
        }
      }
    }

    // Check modifiedBy in article versions
    function checkVersionRefs(nodes) {
      for (const node of nodes) {
        if (node.versions) {
          for (const ver of node.versions) {
            if (ver.modifiedBy && ver.modifiedBy.lawId) {
              const targetFile = join(dir, `${ver.modifiedBy.lawId}.json`);
              if (!existsSync(targetFile)) {
                warn(label, `Artículo ${node.id} versión ${ver.versionId} referencia ley inexistente: "${ver.modifiedBy.lawId}"`);
              }
            }
          }
        }
        if (node.children) checkVersionRefs(node.children);
      }
    }

    if (law.structure) checkVersionRefs(law.structure);
  }
}

// --- Main ---
console.log('\nValidando leyes en data/laws/...\n');

// Validate all law files
for (const lang of ['es', 'va']) {
  const dir = join(LAWS_DIR, lang);
  if (!existsSync(dir)) continue;
  const files = readdirSync(dir).filter(f => f.endsWith('.json'));
  for (const file of files) {
    validateLaw(join(dir, file), lang);
  }
}

// Cross-reference check (only on es/ to avoid duplicate warnings)
console.log('');
checkCrossRefs('es');

// ── Referencias con ancla (cuadernos) ───────────────────
//
// Aquí es donde se detecta que una cita ha dejado de decir lo que decía.
// Ancla que no resuelve = ERROR: preferimos romper el build a publicar un
// cuaderno al que le falta un fragmento sin que nadie se entere.

function loadLaws(lang) {
  const map = new Map();
  const dir = join(LAWS_DIR, lang);
  if (!existsSync(dir)) return map;
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    map.set(f.replace('.json', ''), JSON.parse(readFileSync(join(dir, f), 'utf8')));
  }
  return map;
}

function validateRefs() {
  const laws = { es: loadLaws('es'), va: loadLaws('va') };
  let total = 0;
  let aRevisar = 0;

  for (const dir of REFS_DIRS) {
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const nb = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    const ctx = basename(dir) + '/' + file;

    if (!Array.isArray(nb.refs)) {
      error(ctx, 'falta el array refs[] (¿cuaderno sin migrar a referencias con ancla?)');
      continue;
    }

    nb.refs.forEach((ref, i) => {
      total++;
      const donde = `${ctx} refs[${i}] ${ref.law}/${ref.article}${ref.apartado ? '#' + ref.apartado : ''}`;

      // Efectos: solo en documentos, con tipo conocido y nota en los dos
      // idiomas, porque la nota es lo que la ficha enseña primero.
      if (ref.effect !== undefined) {
        if (basename(dir) !== 'center-docs') {
          error(donde, `effect solo se usa en las fichas de documentos (data/center-docs/)`);
        } else if (!['vincula', 'parametro', 'control'].includes(ref.effect)) {
          error(donde, `effect desconocido "${ref.effect}" (permitidos: vincula, parametro, control)`);
        }
        for (const lang of ['es', 'va']) {
          if (typeof ref.note !== 'object' || !ref.note?.[lang]?.trim()) {
            error(donde, `un efecto necesita note.${lang}: la consecuencia dicha en una frase`);
          }
        }
      }

      for (const lang of ['es', 'va']) {
        const law = laws[lang].get(ref.law);
        if (!law) { error(donde, `la ley no existe en ${lang}/`); continue; }

        const node = findNode(law.structure, ref.article);
        if (!node) { error(donde, `el artículo no existe en ${lang}/`); continue; }

        const content = currentContent(node);
        let texto = content;

        if (ref.apartado) {
          const res = ref.subtree
            ? resolveApartadoTree(content, ref.apartado)
            : resolveApartado(content, ref.apartado);
          if (!res.ok) {
            error(donde, res.reason === 'ambiguo'
              ? `apartado ambiguo en ${lang}, candidatos: ${res.candidates.join(', ')}`
              : `el apartado no existe en ${lang}; hay: ${res.candidates.slice(0, 12).join(', ')}`);
            continue;
          }
          texto = res.text;
        }

        const estado = refFreshness({ law, node, ref, lang, resolvedText: texto });
        if (estado.level !== 'ok') {
          aRevisar++;
          const motivos = estado.reasons.map(r => r.code + (r.detail ? ` (${r.detail})` : '')).join('; ');
          warn(donde, `${lang}: ${estado.level} — ${motivos}`);
        }
      }
    });
  }
  }

  // Un artículo con distinto número de apartados en cada idioma delata una
  // extracción incompleta: es lo que impide anclar una cita en valenciano.
  const va = loadLaws('va');
  for (const [slug, law] of loadLaws('es')) {
    const otro = va.get(slug);
    if (!otro) continue;
    const walk = nodes => {
      for (const n of nodes) {
        const c = currentContent(n);
        if (c && n.type === 'articulo') {
          const nodoVa = findNode(otro.structure, n.id);
          if (nodoVa) {
            const a = parseApartados(c).length;
            const b = parseApartados(currentContent(nodoVa)).length;
            if (a && b && Math.abs(a - b) > Math.max(2, a * 0.25)) {
              warn(`${slug}/${n.id}`, `apartados desiguales entre idiomas: ${a} en es, ${b} en va`);
            }
          }
        }
        // Un idioma con mucho menos texto que el otro, o con distintos avisos.
        const gemelo = c ? findNode(otro.structure, n.id) : null;
        if (gemelo) {
          const cVa = currentContent(gemelo) || '';
          const sinNotas = s => s.split('\n\n').filter(p => !NOTA_LEGIS.test(p)).join('\n\n').length;
          const [lEs, lVa] = [sinNotas(c), sinNotas(cVa)];
          if (Math.max(lEs, lVa) > 300 && Math.min(lEs, lVa) < 0.6 * Math.max(lEs, lVa)) {
            warn(`${slug}/${n.id}`, `texto desigual entre idiomas: ${lEs} caracteres en es, ${lVa} en va`);
          }
          const [aEs, aVa] = [etiquetasDe(c).length, etiquetasDe(cVa).length];
          if (aEs !== aVa) error(`${slug}/${n.id}`, `avisos con etiqueta desiguales: ${aEs} en es, ${aVa} en va`);
        }
        if (n.children) walk(n.children);
      }
    };
    walk(law.structure);
  }

  console.log(`Referencias comprobadas: ${total} (${aRevisar} necesitan revisión)`);
  return total;
}

console.log('\nValidando referencias de los cuadernos...\n');
validateRefs();

// ── Anexos de currículo ──────────────────────────────────────────────
// Asignaturas que faltan en un idioma, texto de otra asignatura, restos de
// página del DOGV: lo que se corrigió a mano en las v2.24.1 y v2.24.2.
const CURRICULOS_FILE = join(DATA_DIR, 'curriculos', 'asignaturas.json');
console.log('\nValidando los anexos de currículo...\n');
try {
  const indice = JSON.parse(readFileSync(CURRICULOS_FILE, 'utf-8'));
  const n = checkCurriculos({ laws: { es: loadLaws('es'), va: loadLaws('va') }, indice, error, warn });
  console.log(`Apartados de currículo comprobados: ${n}`);
} catch (e) {
  error('curriculos/asignaturas.json', e.message);
}

// ── Erratas de enlace conocidas ──────────────────────────────────────
// La tabla corrige direcciones que la norma publicó mal. Si la entrada ya no
// coincide con nada del articulado es que el texto se corrigió (y sobra) o que
// la URL se transcribió distinta (y la corrección no se está aplicando): en los
// dos casos hay que mirarlo, porque una corrección muda no avisa de nada.
const CORRECTIONS_FILE = join(DATA_DIR, 'metadata', 'link-corrections.json');
if (existsSync(CORRECTIONS_FILE)) {
  const file = 'metadata/link-corrections.json';
  let corrections;
  try {
    corrections = JSON.parse(readFileSync(CORRECTIONS_FILE, 'utf-8'));
  } catch (e) {
    error(file, `JSON inválido: ${e.message}`);
    corrections = [];
  }
  if (!Array.isArray(corrections)) {
    error(file, 'se esperaba un array de correcciones');
    corrections = [];
  }

  const vistas = new Set();
  for (let i = 0; i < corrections.length; i++) {
    const c = corrections[i];
    const ctx = `[${i}]`;

    if (!requireString(c, 'url', file, ctx)) continue;
    requireString(c, 'correctedUrl', file, ctx);

    if (vistas.has(c.url)) error(file, `${ctx}: url duplicada "${c.url}"`);
    vistas.add(c.url);

    if (c.correctedUrl && !/^https?:\/\//i.test(c.correctedUrl)) {
      error(file, `${ctx}: correctedUrl debe ser absoluta (con https://): "${c.correctedUrl}"`);
    }
    if (c.correctedUrl === c.url) {
      error(file, `${ctx}: correctedUrl es idéntica a url, la corrección no corrige nada`);
    }
    for (const lang of ['es', 'va']) {
      if (typeof c.note?.[lang] !== 'string' || c.note[lang].trim() === '') {
        error(file, `${ctx}: falta note.${lang} (hay que explicar por qué se corrige)`);
      }
    }
    if (!urlsEnElTexto.has(c.url)) {
      error(file, `${ctx}: "${c.url}" ya no aparece en el articulado de ninguna ley (corrección obsoleta o URL transcrita de otra forma)`);
    }
  }
}

// ── Fichas para programar (data/fichas/) ────────────────
// Se montan todas en los dos idiomas: si una pieza ya no existe o los textos
// dejan de ir en paralelo, es un error y no se publica. Los avisos son para
// revisar a mano lo que no se actualiza solo (las explicaciones del marco).
{
  const file = 'fichas';
  const lee = p => JSON.parse(readFileSync(join(DATA_DIR, 'fichas', p), 'utf-8'));
  const cache = {};
  const ley = (s, l) => {
    const p = join(DATA_DIR, 'laws', l, `${s}.json`);
    return cache[p] ??= existsSync(p) ? JSON.parse(readFileSync(p, 'utf-8')) : null;
  };
  try {
    const marco = lee('marco.json');
    const m = crearMontador({ getLey: ley, catalogo: lee('asignaturas.json'), marco, version: '', hoy: '2000-01-01' });
    let rotas = 0;
    const archivos = new Set();
    for (const { ens, key } of m.todos()) for (const lang of ['es', 'va']) {
      try {
        m.montar(ens, key, lang);
        const a = `${lang}/${m.archivo(ens, key, lang)}`;
        if (archivos.has(a)) error(file, `dos fichas con el mismo archivo: ${a}`);
        archivos.add(a);
      } catch (e) { rotas++; error(file, `${ens}/${key ?? 'marco'} (${lang}): ${e.message}`); }
    }
    if (!rotas) {
      const sello = lee('sello.json'), h = m.huellas();
      for (const [k, v] of Object.entries(h.piezas)) if (sello.piezas[k] !== v) warn(file, `${k}: ${sello.piezas[k] ? 'ha cambiado el texto' : 'pieza nueva'}. Mirar si las explicaciones del marco siguen valiendo y luego npm run fichas:sellar`);
      for (const [ley, ns] of Object.entries(h.normas)) for (const n of ns) if (!(sello.normas[ley] ?? []).includes(n)) warn(file, `${n} afecta a ${ley}: mirar si añade algo a las fichas o al marco y luego npm run fichas:sellar`);
      for (const k of m.sinFicha()) warn(file, `${k}: apartado del currículo que no está en ninguna ficha`);
      const cursos = [...allSlugs].filter(s => /^resolucion-inicio-curso-\d{4}-\d{4}$/.test(s)).map(s => s.slice(-9)).sort();
      if (cursos.at(-1) > marco.curso) warn(file, `el marco usa el curso ${marco.curso} y ya está la resolución de ${cursos.at(-1)}: actualizar «curso» en marco.json`);
    }
  } catch (e) { error(file, e.message); }
}

// Summary
console.log(`\n${'='.repeat(50)}`);
console.log(`Leyes validadas: ${allSlugs.size} (${esFiles.length} es, ${vaFiles.length} va)`);
console.log(`Errores: ${errors}`);
console.log(`Avisos:  ${warnings}`);
console.log(`${'='.repeat(50)}\n`);

if (errors > 0) {
  console.error('La validación falló con errores.');
  process.exit(1);
} else if (warnings > 0) {
  console.log('Validación OK (con avisos).');
} else {
  console.log('Validación OK.');
}
