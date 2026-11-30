import { describe, expect, it } from 'vitest';
import { utm } from '../../src/domain/utm';

describe('UTM pelo GPS', () => {
  it('converte como o pyproj (zona, banda, leste e norte)', () => {
    expect(utm(-8.76116, -63.90043)).toBe('20L 400962 9031435'); // Porto Velho
    expect(utm(-12.74, -60.146)).toBe('20L 809927 8589913'); // Vilhena (borda da zona)
    expect(utm(-10.8853, -61.9517)).toBe('20L 614570 8796505'); // Ji-Paraná
    expect(utm(-23.5505, -46.6333)).toBe('23K 333288 7394588');
    expect(utm(2.8235, -60.6758)).toBe('20N 758384 312342'); // hemisfério norte
  });
});
