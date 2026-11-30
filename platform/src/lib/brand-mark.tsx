// The Slice OS logo: the orange slice from the Slice Consulting logo, with the product's name set
// beside it in the interface's own type. It is one link home, and every page has it: in the
// header, and smaller in the slim bar over an app (docs/design-profile.md, docs/brand-assets.md).

/** The slice on its own, cut from the original logo by scripts/make-tab-icon.py. */
export const BRAND_MARK = "/brand/slice-mark.png";
/** Height in pixels of the slice in the header, and in an app's slim bar. */
export const BRAND_SIZE = { header: 48, bar: 24 } as const;
// The file's own proportions, so the page does not move when the image arrives.
const RATIO = 176 / 192;

export function BrandMark({ compact = false }: { compact?: boolean }) {
  const height = compact ? BRAND_SIZE.bar : BRAND_SIZE.header;
  return (
    <a className={compact ? "brand brand-compact" : "brand"} href="/" aria-label="Slice OS home">
      {/* Decorative: the words beside it name the product. */}
      <img src={BRAND_MARK} alt="" width={Math.round(height * RATIO)} height={height} />
      <span className="brand-name">Slice OS</span>
    </a>
  );
}
