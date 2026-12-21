import { isMetadataDocumentClientId, isPrivateAddress } from './client-metadata';
import { grantedScopes, isOwnResource } from './mcp.config';
import { publicCardImage, resolveSetId } from './mcp-tools.service';
import { isAcceptableRedirectUri } from './oauth.service';

describe('connettori MCP', () => {
  it('accetta solo redirect HTTPS, loopback HTTP o schemi privati di app', () => {
    expect(isAcceptableRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true);
    expect(isAcceptableRedirectUri('http://localhost:6274/oauth/callback')).toBe(true);
    expect(isAcceptableRedirectUri('http://127.0.0.1:33418/cb')).toBe(true);
    expect(isAcceptableRedirectUri('com.example.app:/oauth')).toBe(true);
    expect(isAcceptableRedirectUri('http://evil.example/cb')).toBe(false);
    expect(isAcceptableRedirectUri('https://claude.ai/cb#frag')).toBe(false);
    expect(isAcceptableRedirectUri('javascript:alert(1)')).toBe(false);
    expect(isAcceptableRedirectUri('not a url')).toBe(false);
  });

  it('riconosce gli indirizzi privati, anche IPv4 mappati in IPv6', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) {
      expect(isPrivateAddress(address)).toBe(true);
    }
    for (const address of ['8.8.8.8', '104.18.0.1', '2606:4700::1111']) {
      expect(isPrivateAddress(address)).toBe(false);
    }
  });

  it('un client ID metadata document è un URL HTTPS con un percorso', () => {
    expect(isMetadataDocumentClientId('https://claude.ai/oauth/mcp-client.json')).toBe(true);
    expect(isMetadataDocumentClientId('https://claude.ai/')).toBe(false);
    expect(isMetadataDocumentClientId('http://claude.ai/client.json')).toBe(false);
    expect(isMetadataDocumentClientId('bnd_client_123')).toBe(false);
  });

  it('binder:write comprende binder:read', () => {
    expect([...grantedScopes(['binder:write'])].sort()).toEqual(['binder:read', 'binder:write']);
    expect([...grantedScopes(['binder:read'])]).toEqual(['binder:read']);
  });

  it('riconosce la propria risorsa con o senza barra finale', () => {
    expect(isOwnResource('http://localhost:3001/mcp')).toBe(true);
    expect(isOwnResource('http://localhost:3001/mcp/')).toBe(true);
    expect(isOwnResource('http://localhost:3001')).toBe(true);
    expect(isOwnResource('https://altro.example/mcp')).toBe(false);
  });

  it('ai connettori passa le immagini pubbliche, non quelle di PokiFrame', () => {
    expect(
      publicCardImage(
        'https://cards.happread.com/it/base1-4.webp#fallback=https%3A%2F%2Fassets.tcgdex.net%2Fen%2Fbase%2Fbase1%2F4%2Fhigh.webp',
      ),
    ).toBe('https://assets.tcgdex.net/en/base/base1/4/high.webp');
    expect(publicCardImage('/card-images/en/tk-xy-w/1/low.webp')).toBe(
      'http://localhost:3000/card-images/en/tk-xy-w/1/low.webp',
    );
    expect(publicCardImage(null)).toBeNull();
    // PokéCottage: solo nel browser dell'utente.
    expect(
      publicCardImage('https://pokecottagecdn.com/mastersets/images/cards/x__large.webp'),
    ).toBeNull();
    expect(publicCardImage('https://images.squarespace-cdn.com/content/abc/Mew.png.webp')).toBeNull();
  });

  it('risolve gli id delle espansioni con o senza prefisso del catalogo', () => {
    expect(resolveSetId('ja:SV2a')).toEqual({ lang: 'ja', id: 'SV2a', appId: 'ja:SV2a' });
    expect(resolveSetId('SV2a', 'ja')).toEqual({ lang: 'ja', id: 'SV2a', appId: 'ja:SV2a' });
    expect(resolveSetId('zh-cn:CBB1C', 'zh-cn')).toEqual({ lang: 'zh-cn', id: 'CBB1C', appId: 'zh-cn:CBB1C' });
    expect(resolveSetId('sv03.5')).toEqual({ lang: 'en', id: 'sv03.5', appId: 'sv03.5' });
    expect(() => resolveSetId('ja:SV2a', 'zh-tw')).toThrow('catalogo ja');
  });
});
