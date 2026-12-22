/**
 * URL of a static data file with the build's content hash: `/data/x.json?v=…`.
 * vercel.json serves `?v=` URLs of /data and /builds as immutable, so a
 * returning visitor reads them from the browser cache; a data refresh is a new
 * deploy with a new hash. Without a hash (unknown build) the plain URL is used.
 */
const VERSION: Record<'data' | 'builds', string> = {
  data: typeof __DATA_V__ === 'string' ? __DATA_V__ : '',
  builds: typeof __BUILDS_V__ === 'string' ? __BUILDS_V__ : '',
};

export function staticUrl(dir: 'data' | 'builds', file: string): string {
  const v = VERSION[dir];
  return `${import.meta.env.BASE_URL}${dir}/${file}${v ? `?v=${v}` : ''}`;
}
