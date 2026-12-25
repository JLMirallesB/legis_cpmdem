#!/usr/bin/env node
/**
 * Da por revisado el texto que usan las fichas y los marcos para programar.
 *
 *   npm run fichas:sellar
 *
 * El texto de las fichas se actualiza solo; lo que no se actualiza son las
 * explicaciones de data/fichas/marco.json. Ejecutar solo DESPUÉS de mirar qué
 * ha cambiado (lo dice npm run validate) y comprobar que siguen siendo ciertas.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crearMontador } from '../src/lib/fichas-core.mjs';

const DATA = join(import.meta.dirname, '..', 'data');
const lee = p => JSON.parse(readFileSync(join(DATA, p), 'utf8'));
const m = crearMontador({
  getLey: (s, l) => lee(`laws/${l}/${s}.json`),
  catalogo: lee('fichas/asignaturas.json'), marco: lee('fichas/marco.json'), version: '', hoy: '2000-01-01',
});
const h = m.huellas();
writeFileSync(join(DATA, 'fichas', 'sello.json'), JSON.stringify(h, null, 2) + '\n');
console.log(`Sellado: ${Object.keys(h.piezas).length} piezas de ${Object.keys(h.normas).length} normas.`);
