import { getDb, schema } from "@/db/client";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { Panel } from "@/components/ui";
import { DeleteButton, PolicyEditor } from "../client";
import { deletePolicy } from "@/app/actions/settings";

export const metadata = { title: "Policies" };

export default async function PoliciesSettings() {
  await requireUser();
  const db = await getDb();
  const [t, policies] = await Promise.all([getT(), db.select().from(schema.policies)]);
  return (
    <Panel title={t("Policies")} bodyClassName="p-0" action={<PolicyEditor />}>
      <p className="text-ink-2 border-line border-b px-5 py-3 text-sm">
        {t("The HR assistant answers questions from these policies, in each person's language. Keep numbers exact.")}
      </p>
      <ul className="divide-line divide-y">
        {policies.map((p) => (
          <li key={p.id} className="flex items-start gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{p.title}</p>
              <p className="text-ink-2 mt-0.5 line-clamp-2 text-sm">{p.body}</p>
            </div>
            <PolicyEditor policy={p} />
            <DeleteButton id={p.id} action={deletePolicy} confirm={t("Delete this policy?")} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
