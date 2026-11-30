/**
 * Latitude/longitude (GPS, WGS84 ≈ SIRGAS 2000) → UTM no formato dos outros apps de campo: "20L 400962 9031435" (zona e
 * banda, leste e norte em metros). Séries de Snyder (USGS PP 1395), as mesmas do sHub: erro menor que 1 mm na zona.
 */
const A = 6378137;
const F = 1 / 298.257223563;
const K0 = 0.9996;
const BANDAS = 'CDEFGHJKLMNPQRSTUVWXX';
const E2 = F * (2 - F);
const E4 = E2 * E2;
const E6 = E4 * E2;
const EP2 = E2 / (1 - E2);

const rad = (graus: number) => (graus * Math.PI) / 180;

export function utm(lat: number, lon: number): string {
  const zona = Math.min(60, Math.floor((lon + 180) / 6) + 1);
  const banda = BANDAS[Math.min(20, Math.max(0, Math.floor((lat + 80) / 8)))]!;
  const phi = rad(lat);
  const n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi) ** 2;
  const c = EP2 * Math.cos(phi) ** 2;
  const a = Math.cos(phi) * rad(lon - (zona * 6 - 183));
  const m =
    A *
    ((1 - E2 / 4 - (3 * E4) / 64 - (5 * E6) / 256) * phi -
      ((3 * E2) / 8 + (3 * E4) / 32 + (45 * E6) / 1024) * Math.sin(2 * phi) +
      ((15 * E4) / 256 + (45 * E6) / 1024) * Math.sin(4 * phi) -
      ((35 * E6) / 3072) * Math.sin(6 * phi));
  const leste = 500_000 + K0 * n * (a + ((1 - t + c) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * c - 58 * EP2) * a ** 5) / 120);
  const norte =
    (lat < 0 ? 10_000_000 : 0) +
    K0 * (m + n * Math.tan(phi) * ((a * a) / 2 + ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 + ((61 - 58 * t + t * t + 600 * c - 330 * EP2) * a ** 6) / 720));
  return `${zona}${banda} ${Math.round(leste)} ${Math.round(norte)}`;
}
