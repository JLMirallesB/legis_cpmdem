#!/usr/bin/env node

/**
 * Vuelve a sellar las referencias: recalcula el hash del texto citado y pone la
 * fecha de revisión a hoy.
 *
 *   node scripts/refs-refresh.mjs           informe de qué cambiaría
 *   … --ley <slug> [--articulo <id>] [--ficha <slug>] --write   sella solo esas
 *   … --todas --write                       sella todas (solo si se han mirado todas)
 *
 * OJO: esto da por bueno el texto actual. Ejecutarlo solo DESPUÉS de mirar qué
 * ha cambiado y comprobar que la cita sigue diciendo lo que se quería citar;
 * si se lanza a ciegas, silencia justo el aviso que hace falta.
 */

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { findNode, currentContent, resolveApartado, resolveApartadoTree, hashText } from '../src/lib/refs-core.mjs';

const DATA = join(import.meta.dirname, '..', 'data');
const WRITE = process.argv.includes('--write');
const opcion = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const [LEY, ARTICULO, FICHA] = ['--ley', '--articulo', '--ficha'].map(opcion);
for (const [n, v] of [['--ley', LEY], ['--articulo', ARTICULO], ['--ficha', FICHA]]) {
  if (process.argv.includes(n) && (!v || v.startsWith('--'))) {
    console.error(`Falta el valor de ${n}.`);
    process.exit(1);
  }
}
if (WRITE && !LEY && !FICHA && !process.argv.includes('--todas')) {
  console.error('Di qué has revisado: --ley <slug> [--articulo <id>] o --ficha <slug>. Para todas, --todas.');
  process.exit(1);
}
const TODAY = new Date().toISOString().slice(0, 10);

const laws = {};
for (const lang of ['es', 'va']) {
  laws[lang] = new Map();
  const dir = join(DATA, 'laws', lang);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    laws[lang].set(f.replace('.json', ''), JSON.parse(readFileSync(join(dir, f), 'utf8')));
  }
}

function textoDe(ref, lang) {
  const law = laws[lang].get(ref.law);
  if (!law) return null;
  const node = findNode(law.structure, ref.article);
  if (!node) return null;
  const content = currentContent(node);
  if (!ref.apartado) return content;
  const res = ref.subtree
    ? resolveApartadoTree(content, ref.apartado)
    : resolveApartado(content, ref.apartado);
  return res.ok ? res.text : null;
}

let cambiados = 0, rotos = 0, total = 0;
const fuentes = [join(DATA, 'notebooks'), join(DATA, 'center-docs'), join(DATA, 'organos')];

for (const dir of fuentes) for (const file of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const path = join(dir, file);
  const nb = JSON.parse(readFileSync(path, 'utf8'));
  let tocado = false;

  if (FICHA && nb.slug !== FICHA) continue;

  for (const ref of nb.refs || []) {
    if ((LEY && ref.law !== LEY) || (ARTICULO && ref.article !== ARTICULO)) continue;
    total++;
    const nuevo = {};
    let roto = false;

    for (const lang of ['es', 'va']) {
      const texto = textoDe(ref, lang);
      if (texto === null) { roto = true; continue; }
      nuevo[lang] = hashText(texto);
    }

    const donde = `${nb.slug}  ${ref.law}/${ref.article}${ref.apartado ? '#' + ref.apartado : ''}`;
    if (roto) {
      console.log(`  ✗ ${donde} — no resuelve, se deja como estaba`);
      rotos++;
      continue;
    }

    const antes = JSON.stringify(ref.hash || {});
    // Si se dice cuál se ha revisado, cuenta la revisión aunque el texto no haya
    // cambiado: es lo que apaga el aviso de «le afecta una norma posterior».
    const revisada = (LEY || FICHA) && ref.checkedAt !== TODAY;
    if (antes !== JSON.stringify(nuevo) || revisada) {
      console.log(`  ↻ ${donde}`);
      ref.hash = nuevo;
      ref.checkedAt = TODAY;
      cambiados++;
      tocado = true;
    }
  }

  if (tocado && WRITE) writeFileSync(path, JSON.stringify(nb, null, 2) + '\n');
}

console.log(`\n${total} referencias · ${cambiados} resselladas · ${rotos} sin resolver`);
if (!WRITE) console.log('(informe: para aplicar: --write con --ley, --ficha o --todas)');
