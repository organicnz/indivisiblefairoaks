const SERP_LIMITS = {
  'meta-title': 60,
  'meta-description': 155,
} as const;

export type SerpField = keyof typeof SERP_LIMITS;

type SerpCharacterCountProps = {
  field: SerpField;
  count: number;
};

/**
 * The one budget counter for the SEO meta fields.
 *
 * The title and description fields carried the same conditional span twice,
 * including the over-budget colour. The component owns each field's SERP
 * budget, so a call site cannot pair a field with the wrong limit, and the
 * `field` marker lets the tests pin each consumer separately. These limits are
 * Google's result-list budgets, not a storage cap: a title past ~60 and a
 * description past ~155 are cut in the result list.
 */
export function SerpCharacterCount({ field, count }: SerpCharacterCountProps) {
  const limit = SERP_LIMITS[field];
  return (
    <span
      data-testid="serp-character-count"
      data-field={field}
      className={`mt-0.5 block text-right text-[11px] ${
        count > limit ? 'font-bold text-accent-red' : 'text-muted-foreground'
      }`}
    >
      {count}/{limit}
    </span>
  );
}
