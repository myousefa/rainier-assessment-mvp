import type { EntityInfo, FieldInfo } from "@app/shared";
import { type EditableRow, newRow, type ReadOnlyRow, withOp } from "../filterRows.ts";
import { describeWhere, opLabel } from "../filterText.ts";
import { TrashIcon } from "../icons.tsx";
import { AiTag } from "./Tags.tsx";
import { ValueEditor } from "./ValueEditor.tsx";

type EditorProps = {
  row: EditableRow;
  /** 0 for the first row: it reads "Where", the others "and". */
  position: number;
  /** The fields a row can be set to. */
  fields: FieldInfo[];
  onChange: (row: EditableRow) => void;
  /** Typing in the value: the records re-run once the typing pauses. */
  onType: (row: EditableRow) => void;
  onRemove: () => void;
};

/** One condition: field · operator · value · remove. */
export function FilterRowEditor(props: EditorProps) {
  const { row, position, fields, onChange, onType, onRemove } = props;
  const field = fields.find((candidate) => candidate.name === row.field);
  const n = position + 1;

  return (
    <div className={`filter-row${row.fromSearch ? " is-ai" : ""}`}>
      <RowLead position={position} />
      <select
        className="select"
        aria-label={`Filter ${n} field`}
        value={row.field}
        onChange={(event) => {
          const next = fields.find((candidate) => candidate.name === event.target.value);
          if (next) onChange(newRow(next, row.key));
        }}
      >
        {fields.map((candidate) => (
          <option key={candidate.name} value={candidate.name}>
            {candidate.label}
          </option>
        ))}
      </select>
      <select
        className="select"
        aria-label={`Filter ${n} operator`}
        value={row.op}
        onChange={(event) => {
          const op = field?.ops.find((candidate) => candidate === event.target.value);
          if (op) onChange(withOp(row, op));
        }}
      >
        {(field?.ops ?? [row.op]).map((op) => (
          <option key={op} value={op}>
            {opLabel(op, field?.type ?? "text")}
          </option>
        ))}
      </select>
      {field ? (
        <ValueEditor
          row={row}
          field={field}
          label={`Filter ${n} value`}
          onChange={onChange}
          onType={onType}
        />
      ) : (
        <span />
      )}
      <RemoveButton n={n} onRemove={onRemove} />
    </div>
  );
}

type ReadOnlyProps = {
  row: ReadOnlyRow;
  position: number;
  entity: EntityInfo;
  onRemove: () => void;
};

/** A condition the row editor can't show (a relation, an or, a record name): text and remove. */
export function ReadOnlyFilterRow({ row, position, entity, onRemove }: ReadOnlyProps) {
  const text = describeWhere(row.where, entity);
  return (
    <div className={`filter-row${row.fromSearch ? " is-ai" : ""}`}>
      <RowLead position={position} />
      <span
        className="fixed-text"
        title={`${text}. Set by AI search: it can be removed, not edited.`}
      >
        <span className="clip">{text}</span>
        {row.fromSearch ? <AiTag /> : null}
      </span>
      <RemoveButton n={position + 1} onRemove={onRemove} />
    </div>
  );
}

function RowLead({ position }: { position: number }) {
  return <span className="row-lead">{position === 0 ? "Where" : "and"}</span>;
}

function RemoveButton({ n, onRemove }: { n: number; onRemove: () => void }) {
  return (
    <button type="button" className="icon-btn" aria-label={`Remove filter ${n}`} onClick={onRemove}>
      <TrashIcon />
    </button>
  );
}
