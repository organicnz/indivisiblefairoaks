/**
 * A realistic bulletin summary over the 220-character card budget.
 *
 * The preview, card, admin-row and detail tests all claim to cover a summary
 * past that boundary. Sharing the text keeps one test from silently shrinking
 * its input while still claiming the over-220 case.
 */
export const LONG_BULLETIN_SUMMARY =
  'Neighborhood canvassing teams met at the community center before the weekend action. ' +
  'They reviewed the phone-bank script, confirmed the food-drive drop-off times, and shared ' +
  'the choir rehearsal schedule with every volunteer who asked for a role. The final note ' +
  'lists the next meeting, the accessibility contact, and the rideshare pickup corner.';
