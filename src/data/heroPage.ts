import type { Hero } from '../types';

/** The address of a hero's public page — the same slug as scripts/seo/heroes.mjs (heroSlug). */
export const heroSlug = (name: string) => name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const heroPageUrl = (hero: Pick<Hero, 'name'>, lang: string) => `${lang === 'ru' ? '/ru' : ''}/heroes/${heroSlug(hero.name)}`;
