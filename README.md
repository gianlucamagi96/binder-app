# binder-app

## Struttura

```
binder-app/
  apps/
    frontend/   # Next.js
    backend/    # NestJS
  docker-compose.yml
  README.md
```

## Tag di ricerca

Ogni carta del catalogo ha dei tag automatici che la barra di ricerca capisce insieme al nome,
in tutte le lingue del catalogo: `pikachu kanda`, `charizard sar`, `fuoco fase 2`, `gen 1 holo`.

- **Da dove vengono:** dagli attributi del repository dei dati di TCGdex
  ([tcgdex/cards-database](https://github.com/tcgdex/cards-database), licenza MIT), salvati in
  `apps/backend/src/catalog/card-attributes.data.ts`. Lo script
  `node scripts/generate-card-attributes.js` (dalla cartella del backend) li rigenera. Legge i
  file TypeScript del repository solo come testo, senza eseguirli.
- **Il cinese semplificato** prende gli attributi della carta giapponese o internazionale gemella,
  con la rarità del proprio catalogo. Le carte fuori da TCGdex usano rarità, tipi e nome inglese.
- **Famiglie di tag:** categoria (allenatore, aiuto, stadio, energia speciale…), tipo, meccanica
  (ex, V, VMAX, VSTAR, GX, mega, fase 1/2…), rarità normalizzata (comune, rara, full art, alt art,
  SAR, segreta, oro…), generazione e regione, forme regionali, Pokémon di un allenatore,
  evoluzioni di Eevee, illustratore, varianti (holo, reverse, prima edizione, shadowless,
  Poké Ball e Master Ball) e regolamento. Ogni tag ha sinonimi in italiano, inglese, giapponese e
  cinese, definiti in `src/catalog/card-tags.ts`. La meccanica tera non c'è nei dati di TCGdex.
- **Tag personali:** ogni utente può aggiungere i propri tag a una carta (dal suo dettaglio, o con
  i tool MCP `tag_card` e `untag_card`). Li cerca solo lui; nella ricerca valgono più dei tag
  automatici.

## Rarità delle carte

- **Pagine delle espansioni:** rarità e tipi delle carte di TCGdex vengono dagli stessi attributi
  dei tag, così il filtro per rarità e tipo c'è in tutte le espansioni.
- **Rarità mancanti:** TCGdex non indica la rarità di molte carte giapponesi oltre l'elenco
  principale (AR, SR, SAR, UR) e il sito taiwanese non la pubblica. Le rarità ricavate sono in
  `apps/backend/src/catalog/rarity-fills.data.ts`, generato da
  `node scripts/generate-rarity-fills.js`:
  - giapponese: il simbolo di [type-null/PTCG-database](https://github.com/type-null/PTCG-database)
    (MIT) della carta con lo stesso codice, numero e nome;
  - cinese tradizionale: la rarità della carta giapponese con lo stesso codice e numero, solo se PS
    e tipi coincidono in quasi tutta l'espansione. Le promo restano fuori, perché hanno una
    numerazione diversa.
- **Nomi:** nelle espansioni di TCGdex i simboli si mostrano con i nomi di TCGdex ("SAR" →
  "Special illustration rare"); nelle altre restano i simboli stampati.
- **Senza rarità di proposito:** mazzi, promo, kit allenatore, McDonald's e le carte base delle
  espansioni high class giapponesi non hanno una rarità stampata, e restano senza.

## Connettore MCP per Claude e ChatGPT

Il backend espone un server MCP remoto (Streamable HTTP, senza stato) su un unico endpoint:

```
https://binder-app-production.up.railway.app/mcp
```

Ogni chiamata agisce a nome di un solo utente Binder e vede solo i suoi binder. I tool
riguardano binder, catalogo e collezione: nessuno tocca scambi, trattative o pagamenti.

| Tool | Tipo | Cosa fa |
|---|---|---|
| `list_binders` | lettura | I tuoi binder, paginati |
| `get_binder` | lettura | Un binder con pagine e carte (pagine paginate) |
| `search_cards` | lettura | Cerca nel catalogo per nome, espansione, tipo, rarità e tag di ricerca |
| `search_expansions` | lettura | Trova l'id di un'espansione dal nome |
| `get_card` | lettura | Dettaglio di una carta con i suoi tag, e immagine se richiesta |
| `get_collection_stats` | lettura | Totali e completamento per espansione |
| `get_missing_cards` | lettura | Carte mancanti di un binder checklist (con pagina e tasca) o di un'espansione |
| `find_in_collection` | lettura | Dove sono le copie possedute di una carta, per id o per nome |
| `list_wishlists` | lettura | Le tue wishlist, normali e da fiera |
| `get_wishlist` | lettura | Le carte di una wishlist con priorità, nota e se le possiedi già |
| `create_binder` | scrittura | Crea un binder |
| `add_card_to_binder` | scrittura | Mette una carta in una tasca (pagina e tasca facoltative) |
| `move_card` | scrittura | Sposta una carta tra due tasche dello stesso binder |
| `update_card_in_slot` | scrittura, distruttivo | Cambia quantità, condizione, lingua o variante di una carta già inserita |
| `remove_card_from_binder` | scrittura, distruttivo | Svuota una tasca indicata esplicitamente |
| `add_to_wishlist` | scrittura | Aggiunge una carta a una wishlist (senza id, a quella predefinita) |
| `remove_from_wishlist` | scrittura, distruttivo | Toglie una sola carta da una wishlist |
| `tag_card` | scrittura | Aggiunge un tag personale a una carta |
| `untag_card` | scrittura, distruttivo | Toglie un tag personale da una carta |

Il catalogo copre inglese, italiano, giapponese, cinese tradizionale e cinese semplificato
(parametro `language`: `en`, `it`, `ja`, `zh-tw`, `zh-cn`). Gli id di carte ed espansioni hanno
il prefisso del catalogo, tranne l'inglese (`ja:SV2a-025`, `zh-cn:CBB1C`). Le carte giapponesi e
cinesi si cercano col nome originale o inglese. Con il solo `setId`, `search_cards` elenca le carte
di un'espansione in ogni lingua. I filtri per tipo e rarità valgono solo per inglese e italiano.
Le scansioni di PokéCottage e di Scrydex (le rarità alte giapponesi appena uscite, finché Limitless
non le pubblica) restano solo nell'app e non vengono passate ai connettori.

I tool che modificano o tolgono qualcosa chiedono sempre anche l'id della carta attesa:
se non coincide non cambia niente. Le wishlist non mostrano prezzi né acquisti.

Pagine e tasche sono numerate da 1. I permessi sono due: `binder:read` (sola lettura)
e `binder:write` (anche modifica, comprende la lettura). Chi ha solo la lettura non
vede i tool di scrittura.

### Collegarlo a Claude

1. In Claude apri **Impostazioni → Connettori → Aggiungi connettore personalizzato**.
2. Nome `Binder`, URL `https://binder-app-production.up.railway.app/mcp`. Lascia vuoti
   client ID e secret: Claude si registra da solo.
3. Premi **Connetti**. Si apre Binder: accedi (anche con Google), scegli i permessi e
   premi **Autorizza**.
4. In una chat attiva il connettore dal menu degli strumenti.

Esempio di prompt:

> Guarda il mio binder "151" e dimmi quali carte dell'espansione mancano ancora.
> Poi aggiungi Mew ex della 151 nella prima tasca libera.

### Collegarlo a ChatGPT

1. In ChatGPT apri **Impostazioni → App e connettori → Impostazioni avanzate** e attiva
   la **Modalità sviluppatore**.
2. Torna in **App e connettori** e premi **Crea**. Nome `Binder`, URL del server MCP
   `https://binder-app-production.up.railway.app/mcp`, autenticazione **OAuth**.
3. Conferma, accedi a Binder nella finestra che si apre e premi **Autorizza**.
4. In una chat scegli **Modalità sviluppatore** dal menu **+** e attiva Binder.

Esempio di prompt:

> Quali sono le 5 espansioni che ho completato di più? Per la prima, crea un binder
> "Da completare" a 9 tasche per pagina.

### Token personale

Per client che non supportano OAuth (o per i test) crea un token in Binder da
**Profilo → Connettori AI → Token personali**: scegli nome, permessi e durata (30, 90
o 365 giorni). Il token si vede una sola volta e si revoca dalla stessa pagina, dove
compaiono anche le app collegate via OAuth. Si usa come intestazione
`Authorization: Bearer bnd_pat_…`.

Prova con MCP Inspector:

```bash
npx @modelcontextprotocol/inspector --cli https://binder-app-production.up.railway.app/mcp \
  --transport http --header "Authorization: Bearer bnd_pat_..." --method tools/list
```

### Autenticazione

Il backend è anche il server di autorizzazione OAuth 2.1 del connettore e riusa il login
di Binder (email e password o Google).

- **Flusso:** authorization code con PKCE S256 obbligatorio.
- **Registrazione dei client:** registrazione dinamica (RFC 7591) e Client ID Metadata
  Document.
- **Indicatori di risorsa:** RFC 8707.
- **Token:** opachi; nel database sono salvati solo gli hash. L'access token dura 1 ora.
  Il refresh token dura 60 giorni e cambia a ogni rinnovo.
- **Revoca:** dall'app oppure con `POST /oauth/revoke`.

Il discovery è su `/.well-known/oauth-protected-resource/mcp` e
`/.well-known/oauth-authorization-server`.

### Protezioni

- **Origin:** quelli ammessi sono claude.ai, claude.com, chatgpt.com, il frontend,
  localhost e gli host in `MCP_ALLOWED_ORIGINS`.
- **Limiti per utente:** 600 richieste e 120 chiamate a tool ogni 10 minuti.
- **Log:** ogni chiamata viene registrata con metodo, tool, utente, esito e durata.

### Variabili d'ambiente (servizio backend su Railway)

| Variabile | Valore |
|---|---|
| `PUBLIC_API_URL` | `https://binder-app-production.up.railway.app` (obbligatoria: issuer OAuth e URL della risorsa) |
| `FRONTEND_URL` | URL del frontend su Vercel: lì avvengono login e consenso |
| `MCP_ALLOWED_ORIGINS` | facoltativa, altri hostname ammessi come Origin |
