const BLOCK_TEXT_FIELDS = {
  'button-label': { label: 'Label', placeholder: undefined },
  'button-destination': { label: 'Destination', placeholder: '/contact' },
  'image-alt': { label: 'Alt text', placeholder: 'Describe the image for screen readers' },
  'image-caption': { label: 'Caption', placeholder: 'Optional' },
} as const;

type BlockTextFieldName = keyof typeof BLOCK_TEXT_FIELDS;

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
 * that shell and each field's label and placeholder, so a field cannot be
 * paired with another field's copy. The block editor keeps the patch and undo
 * intent for each field; the marker keeps each instance distinct in tests.
 */
export function BlockTextField({ field, value, onChange }: BlockTextFieldProps) {
  const config = BLOCK_TEXT_FIELDS[field];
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
