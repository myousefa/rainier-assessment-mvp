import type { EntityInfo } from "@app/shared";
import { type FilterRow, rowWhere } from "../filterRows.ts";
import { chipText } from "../filterText.ts";
import { CloseIcon } from "../icons.tsx";
import { AiTag } from "./Tags.tsx";

type Props = {
  rows: FilterRow[];
  entity: EntityInfo;
  onRemove: (key: string) => void;
};

/** The filters in force, above the table. Rows still being filled in aren't applied, so not shown. */
export function FilterChips({ rows, entity, onRemove }: Props) {
  const active = rows.flatMap((row) => {
    const where = rowWhere(row, entity.fields);
    return where ? [{ row, ...chipText(where, entity) }] : [];
  });
  if (active.length === 0) return null;

  return (
    <ul className="chips" aria-label="Filters in force">
      {active.map(({ row, label, text }) => (
        <li key={row.key} className={`chip${row.fromSearch ? " is-ai" : ""}`}>
          {row.fromSearch ? <AiTag /> : null}
          <span>
            {label ? `${label}: ` : null}
            <strong>{text}</strong>
          </span>
          <button
            type="button"
            className="chip-remove"
            aria-label={`Remove filter: ${label ? `${label} ${text}` : text}`}
            onClick={() => onRemove(row.key)}
          >
            <CloseIcon />
          </button>
        </li>
      ))}
    </ul>
  );
}
