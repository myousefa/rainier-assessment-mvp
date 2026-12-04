import type { Entity } from "@app/shared";
import { useMemo, useState } from "react";
import { createApi } from "./api.ts";
import { DataAsOf } from "./components/DataAsOf.tsx";
import { Library } from "./components/Library.tsx";
import { OrgSwitcher } from "./components/OrgSwitcher.tsx";
import { parseDevOrgs } from "./devOrgs.ts";
import { LogoIcon } from "./icons.tsx";
import { createMockApi } from "./mockApi.ts";

// Development only: a build has no switcher (and no keys in its bundle) until sign-in exists.
const DEV_ORGS = import.meta.env.DEV ? parseDevOrgs(import.meta.env.VITE_DEV_ORGS ?? "") : [];
// Temporary: canned answers while the API is in progress (see mockApi.ts).
const USE_MOCK = import.meta.env.VITE_USE_MOCK === "1";

export function App() {
  const [orgKey, setOrgKey] = useState(DEV_ORGS[0]?.key ?? "");
  // Kept here, above the per-organization remount, so a switch stays on the same tab.
  const [entity, setEntity] = useState<Entity | null>(null);
  const api = useMemo(() => (USE_MOCK ? createMockApi() : createApi(orgKey)), [orgKey]);

  return (
    <div className="page">
      <header className="topbar">
        <div className="brand">
          <span className="logo">
            <LogoIcon />
          </span>
          Rainier Library
        </div>
        {DEV_ORGS.length > 0 ? (
          <div className="topbar-end">
            <DataAsOf api={api} />
            <OrgSwitcher orgs={DEV_ORGS} selectedKey={orgKey} onChange={setOrgKey} />
          </div>
        ) : null}
      </header>

      <h1>Library</h1>
      <p className="lede">
        Every record your organization holds. Describe what you want in a sentence, and AI search
        finds the matching records.
      </p>

      {DEV_ORGS.length === 0 ? (
        <p className="banner" role="alert">
          {import.meta.env.DEV
            ? "No organizations to show. Add them to VITE_DEV_ORGS in apps/web/.env (see .env.example)."
            : "The organization switcher is for development only, and sign-in doesn't exist yet. Run the page with bun run dev:web."}
        </p>
      ) : (
        // A new key per organization remounts the Library, which drops all of the previous
        // organization's state (filters, search, rows): none of it can stay on screen after a
        // switch, and none of its record ids can be sent with the new key.
        <Library key={orgKey} api={api} initialEntity={entity} onEntityChange={setEntity} />
      )}
    </div>
  );
}
