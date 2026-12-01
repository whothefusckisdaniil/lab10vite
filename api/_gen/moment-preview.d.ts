// Types of the generated bundle (scripts/build-server.mjs). Kept equal to
// src/server/momentPreview.ts by src/server/bundle.test.ts.
type Person = { name: string; img: string; dead: boolean; involved: boolean };
export interface MomentPreview {
  status: 'exact' | 'nearest';
  kicker: string;
  title: string;
  text: string;
  score: { radiant: number; dire: number; winner: 'radiant' | 'dire' | null } | null;
  radiant: Person[];
  dire: Person[];
  radiantWin: boolean;
  labels: { radiant: string; dire: string; kills: string; site: string; tag: string; notAffiliated: string };
  pageTitle: string;
  description: string;
}
export function momentPreview(raw: unknown, heroes: unknown[], eventId: string, lang: 'en' | 'ru'): MomentPreview | null;
