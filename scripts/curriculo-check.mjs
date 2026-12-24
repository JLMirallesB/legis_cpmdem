/**
 * Control de los anexos de currículo (lo llama validate.mjs).
 *
 * El índice data/curriculos/asignaturas.json dice qué apartados tiene cada
 * anexo, cómo se llama cada uno en es y en va (los identificadores cambian de
 * un idioma a otro) y qué bloques lleva. Aquí se compara con las leyes.
 *
 * Detecta fallos de forma: no sustituye al cotejo con el PDF oficial.
 */
import { currentContent, hashText } from '../src/lib/refs-core.mjs';

const LANGS = ['es', 'va'];
/** Un párrafo más corto puede repetirse sin que signifique nada */
const PARRAFO_LARGO = 200;
/** Diferencia de longitud admitida entre idiomas */
const RATIO = [0.8, 1.2];

const BLOQUES = [
  ['introduccion', /^introducci/],
  ['objetivos', /^obje(c)?ti/],
  ['contenidos', /^conte?n|^contin/],
  ['criterios', /^criteri/],
];

const plano = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Párrafos del texto oficial: las notas editoriales no cuentan */
const parrafos = c => c.split('\n\n').map(p => p.trim()).filter(p => p && !p.startsWith('[Nota de Legis'));

/** Bloques (objetivos, contenidos…) que anuncian los encabezados del texto */
export function bloquesDe(content) {
  const vistos = new Set();
  for (const p of parrafos(content)) {
    const m = p.match(/^\*\*([^*]+)\*\*$/);
    if (!m) continue;
    const t = plano(m[1]).replace(/^[\s«"“\d.)–-]+/, '');
    for (const [id, re] of BLOQUES) if (re.test(t)) vistos.add(id);
  }
  return BLOQUES.map(b => b[0]).filter(b => vistos.has(b));
}

/** Nodos de los anexos, en orden, con su texto vigente */
export function nodosDeAnexo(law) {
  const out = [];
  const walk = (nodes, dentro) => {
    for (const n of nodes) {
      const d = dentro || n.type === 'anexo';
      if (d) out.push({ id: n.id, title: n.title, content: parrafos(currentContent(n) || '').join('\n\n') });
      if (n.children) walk(n.children, d);
    }
  };
  walk(law.structure, false);
  return out;
}

/** Párrafos largos que salen en más de un apartado de la misma ley */
export function repetidos(nodos) {
  const donde = new Map();
  for (const n of nodos) {
    for (const p of parrafos(n.content)) {
      if (p.length <= PARRAFO_LARGO) continue;
      const h = hashText(p);
      if (!donde.has(h)) donde.set(h, { texto: p, ids: new Set() });
      donde.get(h).ids.add(n.id);
    }
  }
  return [...donde].filter(([, v]) => v.ids.size > 1).map(([hash, v]) => ({ hash, texto: v.texto, ids: [...v.ids] }));
}

/** 'es', 'va' o null si el texto es corto o no está claro */
export function idiomaDe(content) {
  const t = plano(content);
  if (t.length < 400) return null;
  const n = re => (t.match(re) || []).length;
  const es = n(/\b(y|los|las|con|una|por)\b/g);
  const va = n(/\b(i|els|les|amb|dels|per)\b/g);
  if (es > va * 2) return 'es';
  if (va > es * 2) return 'va';
  return null;
}

/** Cabeceras y números de página del DOGV que se cuelan al extraer el PDF */
export function restosDePagina(content) {
  const m = content.match(/N[úu]m\.\s*\d{3,5}\s*\/\s*\d{2}[./]\d{2}[./]\d{4}/) || content.match(/(?:^|\n\n)\d{5}(?=\n\n|$)/);
  return m ? m[0].trim() : null;
}

/** Rótulo del capítulo o título siguiente pegado al final de un artículo */
export function rotuloPegado(content) {
  const m = content.match(/\s(?:CAP[IÍ]T(?:OL|ULO)|T[IÍ]T(?:OL|ULO)) [IVXÚU][A-ZÚÓ]*\s[^.;]{0,110}$/);
  return m ? m[0].trim() : null;
}

/** El título acaba a media frase: el resto se quedó en otra línea del PDF */
export const tituloCortado = title =>
  /(\s(de|del|la|los|las|les|els|el|y|en|per|para|con|amb|que|garantizará)|,|[A-Z]-)$/.test(title.trim()) && !/^(anexo|annex)/i.test(title);

/** El texto empieza repitiendo las últimas palabras del título */
export function tituloRepetido(title, content) {
  const n = s => plano(s).replace(/[^a-z0-9]/g, '');
  const m = content.slice(0, 260).match(/^[a-zà-ÿ][^.]*\./);
  return m && n(m[0]).length > 4 && n(title).endsWith(n(m[0])) ? m[0] : null;
}

export function checkCurriculos({ laws, indice, error, warn }) {
  // Defectos de extracción: en cualquier ley, no solo en las de currículo
  for (const lang of LANGS) {
    for (const [slug, law] of laws[lang]) {
      const walk = nodes => {
        for (const n of nodes) {
          for (const t of new Set([n.content, ...(n.versions || []).map(v => v.content)])) {
            const r = t && restosDePagina(t);
            if (r) error(`${lang}/${slug}`, `${n.id}: queda un resto de página del DOGV en el texto: "${r}"`);
          }
          const c = currentContent(n) || '';
          const rotulo = rotuloPegado(c);
          if (rotulo) error(`${lang}/${slug}`, `${n.id}: acaba con el rótulo del capítulo siguiente: "${rotulo.replace(/\s+/g, ' ')}"`);
          if (tituloCortado(n.title || '')) warn(`${lang}/${slug}`, `${n.id}: el título parece cortado: "…${n.title.slice(-60)}"`);
          const rep = tituloRepetido(n.title || '', c);
          if (rep) warn(`${lang}/${slug}`, `${n.id}: el texto empieza repitiendo el final del título: "${rep}"`);
          if (n.children) walk(n.children);
        }
      };
      walk(law.structure || []);
    }
  }

  let total = 0;
  for (const [slug, def] of Object.entries(indice.leyes)) {
    const nodos = {};
    for (const lang of LANGS) {
      const law = laws[lang].get(slug);
      if (!law) { error(`curriculos/${slug}`, `la ley no existe en ${lang}/`); continue; }
      nodos[lang] = new Map(nodosDeAnexo(law).map(n => [n.id, n]));
    }
    if (!nodos.es || !nodos.va) continue;
    const admitidos = new Set((def.repeticionesAdmitidas || []).flatMap(r => r.hashes));

    for (const ap of def.apartados) {
      total++;
      const par = {};
      for (const lang of LANGS) {
        const n = nodos[lang].get(ap[lang]);
        if (n) par[lang] = n;
        else error(`${lang}/${slug}`, `falta el apartado de currículo "${ap[lang]}" (en ${lang === 'es' ? 'va' : 'es'} es "${ap[lang === 'es' ? 'va' : 'es']}")`);
      }
      for (const lang of LANGS) {
        const n = par[lang];
        if (!n) continue;
        const faltan = (ap.bloques || []).filter(b => !bloquesDe(n.content).includes(b));
        if (faltan.length) warn(`${lang}/${slug}`, `${n.id}: falta el bloque ${faltan.join(', ')}`);
        const otro = idiomaDe(n.content);
        if (otro && otro !== lang && !ap.soloCastellano) warn(`${lang}/${slug}`, `${n.id}: el texto parece estar en ${otro}`);
      }
      if (par.es && par.va) {
        const a = par.es.content.length, b = par.va.content.length;
        if (!a !== !b) error(`curriculos/${slug}`, `${a ? 'va' : 'es'}: "${a ? ap.va : ap.es}" está vacío y en el otro idioma tiene texto`);
        else if (a && (b / a < RATIO[0] || b / a > RATIO[1])) warn(`curriculos/${slug}`, `"${ap.es}": longitud muy distinta entre idiomas (${a} en es, ${b} en va)`);
      }
    }

    for (const lang of LANGS) {
      const conocidos = new Set(def.apartados.map(a => a[lang]));
      for (const id of nodos[lang].keys()) {
        if (!conocidos.has(id)) error(`${lang}/${slug}`, `"${id}" no está en data/curriculos/asignaturas.json: añadirlo con su pareja en el otro idioma`);
      }
      for (const r of repetidos([...nodos[lang].values()])) {
        if (!admitidos.has(r.hash)) warn(`${lang}/${slug}`, `párrafo repetido en ${r.ids.join(' y ')}: "${r.texto.slice(0, 70)}…" (cotejar con el PDF; si es del original, admitir ${r.hash})`);
      }
    }
  }
  return total;
}
