import type { CellValue, ColumnInfo, FieldInfo } from "@app/shared";
import { formatCell, formatMoneyExact, humanize } from "../format.ts";
import { CheckIcon } from "../icons.tsx";

type Props = {
  column: ColumnInfo;
  value: CellValue | undefined;
  /** The column's field in the catalog, for enum labels. */
  field: FieldInfo | undefined;
  /** The record's name: the first column, drawn in the primary text style. */
  isName: boolean;
};

/** The number of tag colors in styles.css (.tag-0 to .tag-5). */
const TAG_COLORS = 6;

export function RecordCell({ column, value, field, isName }: Props) {
  const className = `type-${column.type}${isName ? " cell-name" : ""}`;
  // Money is shown rounded, so the exact amount is a hover away.
  const title = typeof value === "object" && value !== null ? formatMoneyExact(value) : undefined;

  return (
    <td className={className} title={title}>
      {column.type === "enum" && typeof value === "string" ? (
        <EnumTag value={value} field={field} />
      ) : column.type === "boolean" && typeof value === "boolean" ? (
        <BooleanMark value={value} />
      ) : (
        formatCell(value, column.type)
      )}
    </td>
  );
}

/** An enum value as a colored tag. Each value keeps its color: its position in the catalog's list. */
function EnumTag({ value, field }: { value: string; field: FieldInfo | undefined }) {
  const options = field?.values ?? [];
  const index = options.findIndex((option) => option.value === value);
  const label = options[index]?.label ?? humanize(value);
  // Grey is kept for values the catalog doesn't list, so a listed value never looks unknown.
  const color = index >= 0 ? `tag-${index % TAG_COLORS}` : "tag-neutral";
  return <span className={`tag ${color}`}>{label}</span>;
}

function BooleanMark({ value }: { value: boolean }) {
  const text = value ? "Yes" : "No";
  return (
    <span className={`mark ${value ? "mark-on" : "mark-off"}`} title={text}>
      {value ? <CheckIcon /> : null}
      <span className="visually-hidden">{text}</span>
    </span>
  );
}
