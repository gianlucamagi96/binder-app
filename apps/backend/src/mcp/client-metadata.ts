import { lookup } from 'dns';
import { request } from 'https';
import { isIP, type LookupFunction } from 'net';

/**
 * Client ID Metadata Documents (draft-ietf-oauth-client-id-metadata-document):
 * un client MCP può presentarsi con un client_id che è l'URL HTTPS di un JSON
 * con nome e redirect_uris. Il documento si scarica dal server, quindi con
 * attenzione: solo HTTPS, niente indirizzi privati (anche dopo il DNS, così un
 * rebinding non porta dentro la rete), niente redirect, poco tempo e pochi byte.
 */

const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 5000;

export type ClientMetadata = { name: string; redirectUris: string[] };

export function isMetadataDocumentClientId(clientId: string): boolean {
  try {
    const url = new URL(clientId);
    return url.protocol === 'https:' && url.pathname !== '/' && !url.hash && !url.username;
  } catch {
    return false;
  }
}

/** Indirizzi che non devono mai essere raggiunti da una richiesta del server. */
export function isPrivateAddress(address: string): boolean {
  const v4 = address.startsWith('::ffff:') ? address.slice(7) : address;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = address.toLowerCase();
  return (
    v6 === '::' ||
    v6 === '::1' ||
    v6.startsWith('fc') ||
    v6.startsWith('fd') ||
    v6.startsWith('fe8') ||
    v6.startsWith('fe9') ||
    v6.startsWith('fea') ||
    v6.startsWith('feb') ||
    v6.startsWith('ff')
  );
}

const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    const list = addresses as unknown as { address: string; family: number }[];
    const blocked = list.find((entry) => isPrivateAddress(entry.address));
    if (blocked || list.length === 0) {
      return callback(new Error('Indirizzo del client non consentito'), '', 0);
    }
    if (options.all) {
      return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    }
    callback(null, list[0].address, list[0].family);
  });
};

function download(url: URL): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        lookup: publicOnlyLookup,
        timeout: TIMEOUT_MS,
        headers: { Accept: 'application/json' },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Documento del client: HTTP ${res.statusCode}`));
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy(new Error('Documento del client troppo grande'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error('Documento del client: tempo scaduto')));
    req.on('error', reject);
    req.end();
  });
}

/** Scarica e valida il documento; errore se non è utilizzabile. */
export async function fetchClientMetadata(clientId: string): Promise<ClientMetadata> {
  const url = new URL(clientId);
  if (isIP(url.hostname.replace(/^\[|\]$/g, '')) || url.hostname === 'localhost') {
    throw new Error('Il client_id deve usare un nome di dominio pubblico');
  }
  const body = JSON.parse(await download(url)) as Record<string, unknown>;
  if (body.client_id !== clientId) {
    throw new Error('Il client_id del documento non coincide con il suo indirizzo');
  }
  const redirectUris = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((uri): uri is string => typeof uri === 'string')
    : [];
  if (redirectUris.length === 0) {
    throw new Error('Il documento del client non ha redirect_uris');
  }
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== 'none') {
    throw new Error(`Metodo di autenticazione del client non supportato: ${JSON.stringify(method)}`);
  }
  const name =
    typeof body.client_name === 'string' && body.client_name.trim()
      ? body.client_name.trim().slice(0, 100)
      : url.hostname;
  return { name, redirectUris };
}
