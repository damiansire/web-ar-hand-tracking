/**
 * Windows where the bar of options does not fit next to the sliders (under 900 px wide)
 * or where the bars at the top and at the bottom are too close (a phone lying down).
 *
 * The components with a Shadow DOM put it in their own `<style>`. `styles.css` has to
 * repeat it, because CSS cannot import it; `compact.test.ts` checks that they match.
 */
export const COMPACT = "(max-width: 900px), (max-height: 500px)";
