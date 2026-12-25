import type { Lang } from './types';
import { getLawBySlug } from './laws';
import { VERSION } from './version';
import { crearMontador } from './fichas-core.mjs';
import catalogo from '../../data/fichas/asignaturas.json';
import marco from '../../data/fichas/marco.json';

const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

const montador = crearMontador({
  getLey: (slug: string, lang: Lang) => getLawBySlug(slug, lang),
  catalogo, marco, version: VERSION, hoy,
});

/** Rutas de los .md descargables, para getStaticPaths. */
export function rutasFichas(lang: Lang) {
  return montador.todos().map(({ ens, key }: { ens: string; key: string | null }) => ({
    params: { archivo: montador.archivo(ens, key, lang).replace(/\.md$/, '') },
    props: { ens, key },
  }));
}

export function respuestaFicha(ens: string, key: string | null, lang: Lang): Response {
  return new Response(montador.montar(ens, key, lang).md, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}

/** Índice para la página: enseñanzas → marco + grupos de asignaturas. */
export function indiceFichas(lang: Lang) {
  return Object.entries(catalogo.ensenanzas as Record<string, any>).map(([id, e]) => ({
    id,
    nombre: e.nombre[lang] as string,
    marco: montador.archivo(id, null, lang),
    curso: marco.curso,
    sinFicha: e.sinFicha?.[lang] as string | undefined,
    total: e.asignaturas.length as number,
    grupos: e.grupos.map((g: any) => ({
      nombre: g.nombre[lang] as string,
      fichas: e.asignaturas
        .filter((a: any) => a.tipo === g.tipo)
        .map((a: any) => ({ nombre: a.nombre[lang] as string, archivo: montador.archivo(id, a.key, lang) }))
        .sort((a: any, b: any) => a.nombre.localeCompare(b.nombre, lang === 'va' ? 'ca' : 'es')),
    })),
  }));
}
