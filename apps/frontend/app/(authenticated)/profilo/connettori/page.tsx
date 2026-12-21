import { ConnectorsManager } from "@/components/connectors/ConnectorsManager";
import { PageContainer, PageHeader } from "@/components/PageContainer";

/** Connettori AI: indirizzo del server MCP, app collegate e token personali. */
export default function ConnectorsPage() {
  return (
    <PageContainer narrow className="gap-6">
      <PageHeader
        title="Connettori AI"
        breadcrumbs={[{ label: "Profilo", href: "/profilo" }, { label: "Connettori AI" }]}
        description="Usa Binder da Claude, ChatGPT e altri assistenti compatibili con MCP: possono leggere e organizzare i tuoi binder, mai scambi o pagamenti."
      />
      <ConnectorsManager />
    </PageContainer>
  );
}
