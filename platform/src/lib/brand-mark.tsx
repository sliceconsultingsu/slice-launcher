// The Slice OS logo: the orange slice from the Slice Consulting logo, with the words "SLICE OS"
// beside it, in capitals in the typeface that matches that logo's lettering. It is one link home, and every page has it: in the
// header, and smaller in the slim bar over an app (docs/design-profile.md, docs/brand-assets.md).

/** The slice on its own, cut from the original logo by scripts/make-tab-icon.py. */
export const BRAND_MARK = "/brand/slice-mark.png";
/** The words, drawn as outlines by scripts/make-logo-words.mjs, so no page loads a font. */
export const BRAND_WORDS = "/brand/slice-os-words.svg";
/** Height in pixels of the slice in the header, and in an app's slim bar. */
export const BRAND_SIZE = { header: 32, bar: 24 } as const;
/**
 * How the words sit beside the slice, as shares of the slice's height, from
 * scripts/make-logo-words.mjs: their height and width, and how far they start inside the slice
 * picture's own box, whose lower right is empty. The styles in app/globals.css hold the same
 * numbers.
 */
export const BRAND_WORDS_FIT = { height: 0.3131, width: 1.9603, tuck: -0.0729 } as const;
// The slice file's own proportions, so the page does not move when the image arrives.
const RATIO = 176 / 192;

export function BrandMark({ compact = false }: { compact?: boolean }) {
  const height = compact ? BRAND_SIZE.bar : BRAND_SIZE.header;
  return (
    <a className={compact ? "brand brand-compact" : "brand"} href="/" aria-label="Slice OS home">
      {/* The link is named above, so neither picture says anything more to a screen reader. */}
      <img
        className="brand-slice"
        src={BRAND_MARK}
        alt=""
        width={Math.round(height * RATIO)}
        height={height}
      />
      <img
        className="brand-words"
        src={BRAND_WORDS}
        alt=""
        width={Math.round(height * BRAND_WORDS_FIT.width)}
        height={Math.round(height * BRAND_WORDS_FIT.height)}
      />
    </a>
  );
}
