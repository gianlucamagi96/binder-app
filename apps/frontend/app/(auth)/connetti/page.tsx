import { ConsentForm } from "@/components/connectors/ConsentForm";

/**
 * Consenso OAuth di un connettore MCP (Claude, ChatGPT...): il backend manda
 * qui l'utente da /oauth/authorize con l'id della richiesta. Pagina protetta:
 * senza sessione si passa dal login e si torna qui.
 */
export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const { request } = await searchParams;
  return <ConsentForm requestId={request ?? null} />;
}
