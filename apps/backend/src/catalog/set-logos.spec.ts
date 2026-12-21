import { setLogo, withLogo } from './set-logos';

describe('set-logos', () => {
  it('dà i loghi che TCGdex non ha', () => {
    expect(setLogo('en', 'svp')).toMatch(/^https:\/\//);
    expect(setLogo('ja', 'SV2a')).toMatch(/sv2a_ja-logo/);
  });

  it('le espansioni cinesi usano il logo giapponese della stessa espansione', () => {
    expect(setLogo('zh-tw', 'M2a')).toBe(setLogo('ja', 'M2a'));
    expect(setLogo('zh-cn', 'CSV10.5C')).toBe(setLogo('ja', 'SV11B'));
    expect(setLogo('zh-cn', 'CBB7C')).toBeNull();
  });

  it("le espansioni italiane usano il logo dell'espansione inglese", () => {
    expect(setLogo('it', 'base1')).toBe('https://assets.tcgdex.net/en/base/base1/logo.png');
    expect(setLogo('it', 'svp')).toBe(setLogo('en', 'svp'));
    expect(setLogo('it', 'inesistente')).toBeNull();
  });

  it('non sostituisce un logo già presente', () => {
    const expansion = { id: 'SV2a', logo: 'https://example.test/logo.png' };
    expect(withLogo(expansion, 'ja')).toBe(expansion);
  });
});
