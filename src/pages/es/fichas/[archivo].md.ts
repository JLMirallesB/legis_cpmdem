import type { APIRoute } from 'astro';
import { rutasFichas, respuestaFicha } from '../../../lib/fichas';

export const getStaticPaths = () => rutasFichas('es');

export const GET: APIRoute = ({ props }) => respuestaFicha(props.ens, props.key, 'es');
