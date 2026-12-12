import { requireUser } from "@/lib/auth";
import { personaFor } from "@/lib/assistant/intents";
import { ChatPanel } from "@/components/assistant/chat-panel";

export const metadata = { title: "Pip, HR assistant" };

export default async function AssistantPage() {
  const user = await requireUser();
  return (
    <div className="panel mx-auto max-w-3xl overflow-hidden p-0">
      <ChatPanel userId={user.id} firstName={user.name.split(" ")[0]!} persona={personaFor(user.role, user.reportCount)} variant="page" />
    </div>
  );
}
