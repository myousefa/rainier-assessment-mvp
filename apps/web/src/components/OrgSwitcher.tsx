import type { DevOrg } from "../devOrgs.ts";

type Props = {
  orgs: DevOrg[];
  selectedKey: string;
  onChange: (key: string) => void;
};

/** "Viewing as": picks the organization whose key the page sends. Development only. */
export function OrgSwitcher({ orgs, selectedKey, onChange }: Props) {
  return (
    <label className="org-switcher">
      Viewing as
      <select
        className="select"
        value={selectedKey}
        onChange={(event) => onChange(event.target.value)}
      >
        {orgs.map((org) => (
          <option key={org.key} value={org.key}>
            {org.name}
          </option>
        ))}
      </select>
    </label>
  );
}
