import {
  BLOCK_TEXT_FIELD_SPECS,
  type BlockTextFieldName,
} from '@/components/editor/blocks/block-field-specs';

type BlockTextFieldProps = {
  field: BlockTextFieldName;
  value: string;
  onChange: (value: string) => void;
};

/**
 * One text field for the inline block editors.
 *
 * The button label, button destination, image alt text and image caption each
 * carried the same label-wrapped text input and classes. This component owns
 * that shell; `block-field-specs` owns each field's label, placeholder and
 * validation, so a field cannot be paired with another field's copy and the
 * visual inspector cannot drift from the inline rule.
 */
export function BlockTextField({ field, value, onChange }: BlockTextFieldProps) {
  const config = BLOCK_TEXT_FIELD_SPECS[field];
  return (
    <label
      data-testid="block-text-field"
      data-field={field}
      className="block text-xs font-medium text-muted-foreground"
    >
      {config.label}
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={config.placeholder}
        className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
      />
    </label>
  );
}
