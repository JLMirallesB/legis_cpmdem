/**
 * Fichas de asignatura y marcos comunes para programar.
 *
 * Aquí no hay texto legal: data/fichas/ guarda solo la «receta» de cada
 * documento (qué ley, qué apartado y en qué orden) y esto lo monta en cada
 * publicación con el texto vigente. Si cambia una norma, cambia la ficha; si
 * una pieza desaparece, lanza un error y la validación no deja publicar.
 *
 * Los selectores se escriben en castellano; el valenciano se saca por posición
 * (mismo nodo y mismo número de párrafo), y si los dos textos dejan de ir en
 * paralelo también es un error.
 *
 * JS puro, sin Astro: lo usan el sitio (fichas.ts) y scripts/validate.mjs.
 */
import { currentContent, hashText, normalizeText } from './refs-core.mjs';

export const SITIO = 'https://jlmirallesb.github.io/legis_cpmdem/';

const L = (es, va) => ({ es, va });
const T = {
  comunitat: L('Comunitat Valenciana', 'Comunitat Valenciana'),
  montado: L('Texto vigente en Legis CPMDEM el {fecha} (versión {version}). Copia informativa: el texto oficial es el del DOGV.', 'Text vigent en Legis CPMDEM el {fecha} (versió {version}). Còpia informativa: el text oficial és el del DOGV.'),
  aviso: L('Este documento recoge lo que fija el decreto. No incluye mínimos exigibles, reparto por cursos, competencias ni criterios de calificación: los concretan el centro y el departamento.', 'Este document arreplega el que fixa el decret. No inclou mínims exigibles, repartiment per cursos, competències ni criteris de qualificació: els concreten el centre i el departament.'),
  curriculo: L('Currículo de la asignatura', 'Currículum de l’assignatura'),
  horas: L('Horas', 'Hores'),
  asignatura: L('Asignatura', 'Assignatura'),
  especialidades: L('Especialidades', 'Especialitats'),
  sinTabla: L('El anexo II del decreto no trae la tabla de horas de esta especialidad.', 'L’annex II del decret no porta la taula d’hores d’esta especialitat.'),
  pieHoras: L('Horas semanales por curso y total de las enseñanzas.', 'Hores setmanals per curs i total dels ensenyaments.'),
  seCursa: L('Según las tablas del anexo II, se cursa en: {x}.', 'Segons les taules de l’annex II, es cursa en: {x}.'),
  seCursaUna: L('En las tablas del anexo II solo figura en la especialidad de {x}.', 'En les taules de l’annex II només figura en l’especialitat de {x}.'),
  seCursaMenos: L('En las tablas del anexo II figura en todas las especialidades menos {x}.', 'En les taules de l’annex II figura en totes les especialitats menys {x}.'),
  ratio: L('Relación numérica profesor/alumno (anexo III)', 'Relació numèrica professor/alumne (annex III)'),
  sinRatio: L('El anexo III no fija la relación numérica profesor/alumno de esta asignatura.', 'L’annex III no fixa la relació numèrica professor/alumne d’esta assignatura.'),
  difieren: L('Ojo: el DOGV publicó cifras distintas en cada idioma. En la versión en valenciano dice:', 'Atenció: el DOGV va publicar xifres distintes en cada idioma. En la versió en castellà diu:'),
  objComunes: L('Objetivos comunes a todas las asignaturas', 'Objectius comuns a totes les assignatures'),
  objGenerales: L('Objetivos generales', 'Objectius generals'),
  objEspecificos: L('Objetivos específicos', 'Objectius específics'),
  curriculoDe: L('Currículo de {x}', 'Currículum de {x}'),
  juntos: L('El decreto regula juntos los {x}.', 'El decret regula junts els {x}.'),
  introduccion: L('Introducción', 'Introducció'),
  objetivos: L('Objetivos', 'Objectius'),
  contenidos: L('Contenidos', 'Continguts'),
  introCompartida: L('Párrafos de la introducción general del decreto que hablan de esta asignatura.', 'Paràgrafs de la introducció general del decret que parlen d’esta assignatura.'),
  contComunes: L('Contenidos comunes a todos los instrumentos', 'Continguts comuns a tots els instruments'),
  contPropios: L('Contenidos propios', 'Continguts propis'),
  evaluacion: L('Evaluación', 'Avaluació'),
  criterios: L('Criterios de evaluación', 'Criteris d’avaluació'),
  comunesInst: L('Comunes a todos los instrumentos.', 'Comuns a tots els instruments.'),
  sinCriterios: L('El decreto no fija criterios de evaluación para esta asignatura.', 'El decret no fixa criteris d’avaluació per a esta assignatura.'),
  comoEvalua: L('Cómo se evalúa y se califica', 'Com s’avalua i es qualifica'),
  pendiente: L('Si queda pendiente', 'Si queda pendent'),
  introInst: L('Introducción del decreto a los instrumentos', 'Introducció del decret als instruments'),
  comunInst: L('Común a todos los instrumentos.', 'Comuna a tots els instruments.'),
  principios: L('Principios metodológicos', 'Principis metodològics'),
  principiosNota: L('Comunes a las enseñanzas elementales de música.', 'Comuns als ensenyaments elementals de música.'),
  procedencia: L('De dónde sale cada parte', 'D’on ix cada part'),
  parte: L('Parte', 'Part'),
  redaccion: L('Redacción que se muestra', 'Redacció que es mostra'),
  original: L('Texto original, desde {f}', 'Text original, des de {f}'),
  modificado: L('{n}, desde {f}', '{n}, des de {f}'),
  pdf: L('PDF del DOGV', 'PDF del DOGV'),
  enLegis: L('{n} en Legis CPMDEM', '{n} en Legis CPMDEM'),
  contacto: L('Contacto', 'Contacte'),
  contactoFrase: L('Documento preparado con Legis CPMDEM, lector de la normativa de los conservatorios valencianos. Si ves un error, escríbeme.', 'Document preparat amb Legis CPMDEM, lector de la normativa dels conservatoris valencians. Si hi veus un error, escriu-me.'),
  marco: L('Marco común para programar', 'Marc comú per a programar'),
  curso: L('Curso', 'Curs'),
  marcoAviso: L('Este documento recoge lo que la norma exige a cualquier programación didáctica de estas enseñanzas. Se usa junto con la ficha de la asignatura, que lleva su currículo. Las citas son literales; lo demás son explicaciones de Legis CPMDEM.', 'Este document arreplega el que la norma exigix a qualsevol programació didàctica d’estos ensenyaments. S’usa junt amb la fitxa de l’assignatura, que porta el seu currículum. Les cites són literals; la resta són explicacions de Legis CPMDEM.'),
  soloCurso: L('solo curso {c}', 'només curs {c}'),
  decide: L('Lo decide el centro o el departamento:', 'Ho decidix el centre o el departament:'),
  norma: L('Norma', 'Norma'),
  articulo: L('Artículo o apartado', 'Article o apartat'),
};
const CURSOS = { es: ['1º', '2º', '3º', '4º', '5º', '6º'], va: ['1r', '2n', '3r', '4t', '5é', '6é'] };
const ORDINAL = { es: n => `${n}.º`, va: n => `${n}${['r', 'n', 'r', 't', 'é', 'é'][n - 1]}` };

const pon = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? `{${k}}`);
const fecha = iso => iso.split('-').reverse().join('/');
const llave = s => normalizeText(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[*.]/g, '').replace(/\s+/g, ' ').trim();
export const slugify = s => llave(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const RUTA = { es: 'ley', va: 'llei' };

/** Lista plana de los nodos con id, en el orden de la ley. */
function planos(nodes, out = []) {
  for (const n of nodes) { out.push(n); if (n.children) planos(n.children, out); }
  return out;
}
const partir = c => c.replace(/\n(?=– )/g, '\n\n').split('\n\n').map(p => p.trim()).filter(Boolean);
const esNota = p => /^\[Nota de Legis/.test(p);

/**
 * @param {(slug:string, lang:'es'|'va')=>any} getLey
 */
export function crearMontador({ getLey, catalogo, marco, version, hoy }) {
  const cache = new Map();
  const leyes = slug => {
    if (!cache.has(slug)) {
      const es = getLey(slug, 'es'), va = getLey(slug, 'va');
      if (!es || !va) throw new Error(`la ley ${slug} no está en los dos idiomas`);
      const a = planos(es.structure), b = planos(va.structure);
      if (a.length !== b.length) throw new Error(`${slug}: la estructura en castellano (${a.length} nodos) y en valenciano (${b.length}) no van en paralelo`);
      cache.set(slug, { es, va, a, b, pos: new Map(a.map((n, i) => [n.id, i])) });
    }
    return cache.get(slug);
  };

  /** Nodo de la ley en el idioma pedido, siempre por el id castellano. */
  function nodo(slug, id, lang) {
    const l = leyes(slug), i = l.pos.get(id);
    if (i === undefined) throw new Error(`${slug}: ya no existe «${id}»`);
    const n = lang === 'es' ? l.a[i] : l.b[i];
    if (l.a[i].type !== l.b[i].type) throw new Error(`${slug} ${id}: el nodo en valenciano es de otro tipo`);
    return n;
  }
  function parrafos(slug, id, lang) {
    const es = partir(currentContent(nodo(slug, id, 'es')) || ''), va = partir(currentContent(nodo(slug, id, 'va')) || '');
    if (!es.length) throw new Error(`${slug} ${id}: sin texto`);
    if (es.length !== va.length) throw new Error(`${slug} ${id}: ${es.length} párrafos en castellano y ${va.length} en valenciano`);
    return lang === 'es' ? es : va;
  }
  /** Párrafos literales desde el que empieza por `desde` (tras `tras`, si se da). */
  function tomar(slug, id, sel, lang) {
    const es = parrafos(slug, id, 'es'), out = parrafos(slug, id, lang);
    if (!sel) return out;
    return sel.flatMap(s => {
      if (s.corte) return ['[…]'];
      let k = 0;
      if (s.tras) { k = es.findIndex(p => p.startsWith(s.tras)) + 1; if (!k) throw new Error(`${slug} ${id}: no aparece «${s.tras}»`); }
      const j = es.findIndex((p, i) => i >= k && p.startsWith(s.desde));
      if (j < 0) throw new Error(`${slug} ${id}: no aparece el párrafo «${s.desde}»`);
      const n = s.n === 'fin' ? es.length - j : s.n ?? 1;
      if (j + n > es.length) throw new Error(`${slug} ${id}: faltan párrafos tras «${s.desde}»`);
      return out.slice(j, j + n);
    });
  }
  /** Divide un apartado del anexo por sus rótulos en negrita. */
  function secciones(slug, id, lang, asig = {}) {
    const es = parrafos(slug, id, 'es'), out = parrafos(slug, id, lang);
    const tipo = r => /^introducc/.test(r) ? 'intro' : /^objetiv/.test(r) ? 'obj' : /^contenid/.test(r) ? 'cont' : /^criterios/.test(r) ? 'crit' : 'otro';
    const secs = [], notas = [];
    let s = null;
    es.forEach((p, i) => {
      const m = p.match(/^\*\*(.+?)\*\*$/s), q = out[i];
      if (esNota(p)) { notas.push(q.replace(/^\[|\]$/g, '')); return; }
      if (m) {
        const limpia = x => x.replace(/^\*\*|\*\*$/g, '').replace(/^\d+[.)]\s*/, '').trim();
        if (!/^\*\*(.+?)\*\*$/s.test(q)) throw new Error(`${slug} ${id}: el rótulo «${m[1]}» no tiene pareja en valenciano`);
        s = { tipo: tipo(llave(limpia(p))), titulo: limpia(q), ps: [] }; secs.push(s); return;
      }
      if (!s) { s = { tipo: asig.sinRotulos ? 'obj' : 'intro', titulo: (asig.sinRotulos ? T.objetivos : T.introduccion)[lang], ps: [], suelto: true }; secs.push(s); }
      if (asig.sinRotulos && s.suelto && s.tipo === 'obj' && /^Los contenidos/.test(p)) { s = { tipo: 'cont', titulo: T.contenidos[lang], ps: [] }; secs.push(s); }
      s.ps.push(q);
    });
    // En los grupos de instrumentos el decreto repite la lista antes de los objetivos: no es una introducción.
    const util = secs.filter(x => !(x.suelto && x.tipo === 'intro' && x.ps.length === 1 && x.ps[0].length < 90));
    for (const t of ['obj', 'cont']) if (!util.some(x => x.tipo === t && x.ps.length)) throw new Error(`${slug} ${id}: sin ${t === 'obj' ? 'objetivos' : 'contenidos'}`);
    return { secs: util, notas };
  }

  // ── Horas ─────────────────────────────────────────────
  function tablas(slug, lang, ncursos) {
    const out = []; let esp = null;
    for (const ln of (currentContent(nodo(slug, 'anexo-2', lang)) || '').split('\n')) {
      const m = ln.match(/^\*\*(.+?)\*\*$/);
      if (m) { esp = m[1].replace(/^(Especialidad|Especialitat): /, ''); continue; }
      if (!ln.startsWith('|') || /^\|\s*-/.test(ln)) continue;
      const c = ln.replace(/^\||\|$/g, '').split('|').map(x => x.trim());
      if (out.at(-1)?.esp !== esp || !out.length) out.push({ esp, filas: [] });
      out.at(-1).filas.push({ k: llave(c[0]), v: c.slice(1, ncursos + 2) });
    }
    return out;
  }
  function filasHoras(ens, asig, lang) {
    if (!asig.fila) return null;
    const names = [asig.fila[lang]].flat().map(llave), ts = tablas(ens.ley, lang, ens.cursos);
    const grupos = new Map(), conTabla = [];
    ts.forEach((t, i) => {
      if (!t.filas.some(f => f.v.some(x => /\d/.test(x)))) return;
      conTabla.push(t.esp);
      if (asig.tabla && llave(t.esp) !== llave(asig.tabla[lang])) return;
      // Las optativas de Danza ocupan dos filas, una por curso.
      const vs = t.filas.filter(f => names.includes(f.k)).map(f => f.v);
      if (!vs.length) return;
      const k = vs.map(v => v.join('|')).join('/');
      if (!grupos.has(k)) grupos.set(k, { vs, esp: [], ix: [] });
      grupos.get(k).esp.push(t.esp); grupos.get(k).ix.push(i);
    });
    const g = [...grupos.values()];
    if (!g.length) throw new Error(`${ens.ley} anexo-2 (${lang}): no aparece la fila «${[asig.fila[lang]].flat()[0]}»`);
    const dentro = g.flatMap(x => x.esp);
    return { g, faltan: conTabla.filter(e => !dentro.includes(e)) };
  }
  function bloqueHoras(ens, asig, lang) {
    const nombre = asig.nombre[lang], otro = lang === 'es' ? 'va' : 'es', o = [];
    const h = filasHoras(ens, asig, lang);
    let cursos = null;
    if (!h) o.push(T.sinTabla[lang]);
    else {
      const x = filasHoras(ens, asig, otro);
      const pinta = (r, l) => {
        const varias = r.g.length > 1;
        const cab = [T.asignatura[lang], ...(varias ? [T.especialidades[lang]] : []), ...CURSOS[lang].slice(0, ens.cursos), 'Total'];
        return [`| ${cab.join(' | ')} |`, `|${cab.map(() => '---').join('|')}|`,
          ...r.g.flatMap(g => g.vs.map(v => `| ${[asig.etiquetaFila?.[lang] ?? nombre, ...(varias ? [g.esp.join(', ')] : []), ...v].join(' | ')} |`))].join('\n');
      };
      o.push(pinta(h, lang), T.pieHoras[lang]);
      if (h.g.length === 1 && h.faltan.length && !asig.tabla && !asig.instrumento) {
        const e = h.g[0].esp;
        o.push(e.length === 1 ? pon(T.seCursaUna[lang], { x: e[0] }) : h.faltan.length < 3 ? pon(T.seCursaMenos[lang], { x: h.faltan.join(', ') }) : pon(T.seCursa[lang], { x: e.join(', ') }));
      }
      const huella = r => r.g.map(g => g.vs.map(v => v.join('|')).join('/') + g.ix).sort().join('/');
      if (huella(h) !== huella(x)) o.push(`> ${T.difieren[lang]}\n>\n${pinta(x, otro).split('\n').map(l => '> ' + l).join('\n')}`, ...(asig.notaDifieren ? [asig.notaDifieren[lang]] : []));
      const curs = rs => [...new Set(rs.flatMap(r => r.g.flatMap(g => g.vs.flatMap(v => v.slice(0, ens.cursos).flatMap((c, i) => /\d/.test(c) ? [i + 1] : [])))))].sort((a, b) => a - b);
      cursos = curs([h]);
      // Huecos en medio (Baile flamenco en castellano): los completa la otra versión.
      if (!cursos.length || (h.g.length === 1 && cursos.at(-1) - cursos[0] !== cursos.length - 1)) cursos = curs([h, x]);
    }
    if (asig.notaHoras) o.push(asig.notaHoras[lang]);
    if (asig.condicion) o.push(asig.condicion[lang]);
    if (asig.ratio) {
      const r = asig.ratio.map(s => tomar(ens.ley, 'anexo-3', [{ desde: s }], lang)[0].replace(/^– /, ''));
      o.push(`${T.ratio[lang]}: «${[r[0], r.slice(1).join(', ')].join(' ').trim().replace(/[.]$/, '')}».`);
    } else o.push(T.sinRatio[lang]);
    return { texto: o.join('\n\n'), cursos };
  }

  // ── Procedencia ───────────────────────────────────────
  const nombreLey = (slug, lang) => leyes(slug)[lang].title.split(',')[0];
  const urlLey = (slug, lang) => `${SITIO}${lang}/${RUTA[lang]}/${slug}/`;
  function redaccion(slug, id, lang) {
    const v = nodo(slug, id, lang).versions?.[0];
    return v?.modifiedBy
      ? pon(T.modificado[lang], { n: v.modifiedBy.title.split(',')[0], f: fecha(v.effectiveDate) })
      : pon(T.original[lang], { f: fecha(leyes(slug)[lang].vigpiracy.effectiveDate) });
  }
  const pie = lang => `---\n\n## ${T.contacto[lang]}\n\n${T.contactoFrase[lang]}\n\n- Legis CPMDEM: [${SITIO}${lang}/](${SITIO}${lang}/)\n- José Luis Miralles Bono: [jlmirall.es](https://jlmirall.es) · [joseluismirallesbono@gmail.com](mailto:joseluismirallesbono@gmail.com)\n`;
  const cita = ps => ps.map(p => p.split('\n').map(l => '> ' + l).join('\n')).join('\n>\n');
  const sello = lang => pon(T.montado[lang], { fecha: fecha(hoy), version });

  // ── Ficha ─────────────────────────────────────────────
  function ficha(ensId, key, lang) {
    const ens = catalogo.ensenanzas[ensId], a = ens?.asignaturas.find(x => x.key === key);
    if (!a) throw new Error(`no hay receta para ${ensId}/${key}`);
    const D = ens.ley, usados = [], usa = id => { if (!usados.includes(id)) usados.push(id); };
    const o = [], notas = []; let num = 0;
    const h2 = t => o.push(`## ${++num}. ${t}`);
    const ref = (id, aps) => {
      const n = nodo(D, id, lang), art = n.title.split('.')[0].toLowerCase();
      o.push(`*${nombreLey(D, lang)}, ${art}.*`, ...tomar(D, id, aps.map(x => ({ desde: `${x}.` })), lang)); usa(id);
    };

    const horas = bloqueHoras(ens, a, lang);
    if (horas.cursos) usa('anexo-2');
    if (a.ratio) usa('anexo-3');
    const nom = a.nombre[lang], c = horas.cursos;
    const cursosTxt = !c ? '' : a.unCurso && c.length > 1
      ? (lang === 'es' ? `, en ${c.map(ORDINAL.es).join(' o ')} curso` : `, en ${c.map(ORDINAL.va).join(' o ')} curs`)
      : c.length === 1 ? (lang === 'es' ? `, ${ORDINAL.es(c[0])} curso` : `, ${ORDINAL.va(c[0])} curs`)
      : c.length === 2 ? (lang === 'es' ? `, ${c.map(ORDINAL.es).join(' y ')} curso` : `, ${c.map(ORDINAL.va).join(' i ')} curs`)
      : c.at(-1) - c[0] === c.length - 1 ? (lang === 'es' ? `, de ${ORDINAL.es(c[0])} a ${ORDINAL.es(c.at(-1))} curso` : `, de ${ORDINAL.va(c[0])} a ${ORDINAL.va(c.at(-1))} curs`)
      : `, cursos ${c.map(ORDINAL[lang]).join(', ')}`;
    const esp = a.especialidad ? ` (${lang === 'es' ? 'especialidad' : 'especialitat'}: ${a.especialidad[lang]})` : '';
    o.push(`# ${nom}${esp} · ${ens.nombre[lang]}`, `${T.curriculo[lang]}${cursosTxt} · ${T.comunitat[lang]}`, sello(lang), `> ${T.aviso[lang]}`);

    h2(T.horas[lang]); o.push(horas.texto);

    h2(T.objComunes[lang]);
    ens.objetivos.forEach((id, i) => { o.push(`### ${(i ? T.objEspecificos : T.objGenerales)[lang]}`, ...parrafos(D, id, lang)); usa(id); });

    h2(pon(T.curriculoDe[lang], { x: nom }).replace(/\bde (?=[AEIOUHÀÈÉÍÒÓÚ])/i, lang === 'va' ? 'd’' : 'de '));
    if (a.grupo) o.push(`*${pon(T.juntos[lang], { x: minus(nodo(D, a.nodo, lang).title) })}*`);
    const padre = partir(currentContent(nodo(D, 'anexo-1', lang)) || '').filter(esNota);
    padre.forEach(p => o.push(`*${p.replace(/^\[|\]$/g, '')}*`));
    if (a.introDe) { o.push(`### ${T.introduccion[lang]}`, `*${T.introCompartida[lang]}*`, ...a.introDe.sel.map(s => tomar(D, a.introDe.nodo, [s], lang)).flat()); usa(a.introDe.nodo); }
    const { secs, notas: ns } = secciones(D, a.nodo, lang, a); usa(a.nodo); notas.push(...ns);
    const inst = a.instrumento && ens.instrumentos;
    for (const s of secs.filter(s => s.tipo !== 'crit')) {
      if (s.tipo === 'cont' && inst?.comunes) {
        o.push(`### ${T.contComunes[lang]}`, ...comunes(D, inst, lang), `### ${T.contPropios[lang]}`, ...s.ps); usa(inst.intro);
      } else o.push(`### ${s.titulo}`, ...s.ps);
    }

    h2(T.evaluacion[lang]);
    o.push(`### ${T.criterios[lang]}`);
    const crit = secs.filter(s => s.tipo === 'crit').flatMap(s => s.ps);
    if (crit.length) o.push(...crit);
    else if (a.instrumento) {
      const id = a.criterios ?? inst.criterios;
      if (!a.criterios) o.push(`*${T.comunesInst[lang]}*`);
      const ps = parrafos(D, id, lang); usa(id);
      o.push(...ps.filter(p => !esNota(p)));
    } else if (a.sinCriterios) o.push(T.sinCriterios[lang]);
    else throw new Error(`${D} ${a.nodo}: sin criterios de evaluación`);
    o.push(`### ${T.comoEvalua[lang]}`); ref(ens.evaluacion.art, ens.evaluacion.apartados);
    o.push(`### ${T.pendiente[lang]}`); ref(ens.promocion.art, ens.promocion.apartados);

    if (inst) {
      h2(T.introInst[lang]); o.push(`*${T.comunInst[lang]}*`); usa(inst.intro);
      const es = parrafos(D, inst.intro, 'es'), ps = parrafos(D, inst.intro, lang);
      const fin = inst.comunes ? es.indexOf(`**${inst.comunes}**`) : es.length;
      if (fin < 0) throw new Error(`${D} ${inst.intro}: no aparece «${inst.comunes}»`);
      ps.slice(0, fin).forEach((p, i) => { const m = p.match(/^\*\*(.+?)\*\*$/); if (m) { if (i) o.push(`### ${m[1]}`); } else o.push(p); });
    }
    if (ens.principios) { h2(T.principios[lang]); o.push(`*${T.principiosNota[lang]}*`, ...parrafos(D, ens.principios, lang)); usa(ens.principios); }

    h2(T.procedencia[lang]);
    o.push([`| ${T.parte[lang]} | ${T.redaccion[lang]} |`, '|---|---|',
      ...usados.map(id => `| ${nombreLey(D, lang)}. ${rotulo(D, id, lang)} | ${redaccion(D, id, lang)} |`)].join('\n'));
    notas.forEach(n => o.push(`*${n}*`));
    o.push(`[${pon(T.enLegis[lang], { n: nombreLey(D, lang) })}](${urlLey(D, lang)}) · [${T.pdf[lang]}](${leyes(D)[lang].publishedIn.pdfUrl})`, pie(lang));
    return { titulo: `${nom}${esp}`, usados: usados.map(id => [D, id]), md: o.join('\n\n').replace(/\n{3,}/g, '\n\n') };
  }
  const minus = t => t.charAt(0).toLowerCase() + t.slice(1);
  const rotulo = (slug, id, lang) => {
    const l = leyes(slug), i = l.pos.get(id), n = nodo(slug, id, lang).title;
    // «Introducción» a secas no dice de qué: se antepone el apartado del anexo
    return /^introducc?i/i.test(n) ? `${l[lang === 'es' ? 'a' : 'b'][l.pos.get(id.includes('optativas') ? 'anexo-1-optativas' : 'anexo-1')].title}. ${n}` : n;
  };
  function comunes(D, inst, lang) {
    const es = parrafos(D, inst.intro, 'es'), k = es.indexOf(`**${inst.comunes}**`);
    if (k < 0) throw new Error(`${D} ${inst.intro}: no aparece «${inst.comunes}»`);
    return parrafos(D, inst.intro, lang).slice(k + 1);
  }

  // ── Marco ─────────────────────────────────────────────
  function marcoDe(ensId, lang) {
    const ens = catalogo.ensenanzas[ensId], o = [], usados = [];
    const real = l => l === '@curriculo' ? ens.ley : l === '@curso' ? `resolucion-inicio-curso-${marco.curso}` : l;
    const usa = (l, n) => { if (!usados.some(([a, b]) => a === l && b === n)) usados.push([l, n]); };
    const vars = s => s.replace(/\{ley:([^}]+)\}/g, (_, x) => `[${nombreLey(x, lang)}](${urlLey(x, lang)})`).replace(/\{decreto\}/g, nombreLey(ens.ley, lang));
    o.push(`# ${T.marco[lang]} · ${ens.nombre[lang]}`, `${T.curso[lang]} ${marco.curso} · ${T.comunitat[lang]}`, sello(lang), `> ${T.marcoAviso[lang]}`);
    let num = 0;
    for (const b of marco.bloques) {
      if (b.solo && !b.solo.includes(ensId)) continue;
      const tx = b[lang] && vars(b[lang]);
      if (b.t === 'h') o.push(`## ${++num}. ${tx}`);
      else if (b.t === 'h3') o.push(`### ${tx}`);
      else if (b.t === 'apartado') { o.push(`### ${tomar('decreto-57-2020', 'art-52', [{ desde: `${b.n}) ` }], lang)[0]}`); usa('decreto-57-2020', 'art-52'); }
      else if (b.t === 'p') o.push(tx);
      else if (b.t === 'decide') o.push(`**${T.decide[lang]}** ${tx}`);
      else if (b.t === 'cita') {
        const ley = real(b.ley), anual = b.ley === '@curso' ? ` · ${pon(T.soloCurso[lang], { c: marco.curso })}` : '';
        const pre = b.ley === '@curso' ? (lang === 'es' ? 'Resolución de inicio de curso' : 'Resolució d’inici de curs') : nombreLey(ley, lang);
        o.push(`*${pre}, ${tx}${anual}*`, cita(tomar(ley, b.nodo, b.sel, lang))); usa(ley, b.nodo);
      } else throw new Error(`marco: bloque desconocido «${b.t}»`);
    }
    const orden = [...new Set(usados.map(([l]) => l))].sort((a, b) => (b === ens.ley) - (a === ens.ley));
    const nom = l => l.startsWith('resolucion-inicio-curso') ? `${lang === 'es' ? 'Resolución de inicio de curso' : 'Resolució d’inici de curs'} ${marco.curso}` : nombreLey(l, lang);
    o.push(`## ${++num}. ${T.procedencia[lang]}`, [`| ${T.norma[lang]} | ${T.articulo[lang]} | ${T.redaccion[lang]} |`, '|---|---|---|',
      ...orden.flatMap(l => usados.filter(([a]) => a === l).map(([, id]) => `| [${nom(l)}](${urlLey(l, lang)}) | ${nodo(l, id, lang).title} | ${redaccion(l, id, lang)} |`))].join('\n'), pie(lang));
    return { titulo: `${T.marco[lang]} · ${ens.nombre[lang]}`, usados, md: o.join('\n\n') };
  }

  /** Todos los documentos: { ens, key, es:{…}, va:{…} }; key null = marco. */
  function todos() {
    const out = [];
    for (const ens of Object.keys(catalogo.ensenanzas)) {
      out.push({ ens, key: null });
      for (const a of catalogo.ensenanzas[ens].asignaturas) out.push({ ens, key: a.key });
    }
    return out;
  }
  const montar = (ens, key, lang) => key ? ficha(ens, key, lang) : marcoDe(ens, lang);
  /** Nombre de archivo: dice por sí solo qué es, aunque se descargue suelto. */
  function archivo(ens, key, lang) {
    const e = catalogo.ensenanzas[ens], a = key && e.asignaturas.find(x => x.key === key);
    return `${slugify(e.nombre[lang].replace(/^(Enseñanzas|Ensenyaments) /, ''))}-${a ? slugify(a.nombre[lang] + (a.especialidad ? ' ' + a.especialidad[lang] : '')) : (lang === 'es' ? 'marco-comun' : 'marc-comu')}.md`;
  }
  /** Huella del texto de cada pieza y normas que han afectado a cada ley: lo compara la validación con data/fichas/sello.json. */
  function huellas() {
    const piezas = {}, normas = {};
    for (const { ens, key } of todos()) for (const [ley, id] of montar(ens, key, 'es').usados) {
      piezas[`${ley} ${id}`] ??= ['es', 'va'].map(l => hashText(currentContent(nodo(ley, id, l)) || '')).join('-');
      normas[ley] ??= (leyes(ley).es.legalAnalysis?.posteriorAffectations ?? []).map(a => a.lawId || a.title).sort();
    }
    return { piezas, normas };
  }
  /** Apartados del anexo I con texto que no recoge ninguna ficha. */
  function sinFicha() {
    const usados = new Set(todos().filter(d => d.key).flatMap(d => montar(d.ens, d.key, 'es').usados.map(u => u.join(' '))));
    return Object.values(catalogo.ensenanzas).flatMap(e => leyes(e.ley).a
      .filter(n => n.id.startsWith('anexo-1') && currentContent(n) && !usados.has(`${e.ley} ${n.id}`) && !(e.noFicha ?? []).includes(n.id))
      .map(n => `${e.ley} ${n.id}`));
  }
  return { todos, montar, archivo, leyes, nodo, huellas, sinFicha };
}
