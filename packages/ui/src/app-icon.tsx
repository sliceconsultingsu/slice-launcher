export type AppIconSize = 20 | 32 | 40 | 44 | 48;

export interface AppIconProps {
  /**
   * The picture: a platform-published icon path from the generated catalog
   * (/app-icons/example.svg?v=…), or where Slice OS serves an app's own icon. Null or left out
   * when the app has none; it is then shown as a tile made from its name.
   */
  src?: string | null;
  /** The app's name, for the letters on a tile. */
  name?: string;
  /** What the tile's colour is chosen from, so an app keeps its colour: the app's ID. */
  seed?: string;
  /** A skill's tile has a folded corner, like a page, so it is not taken for an app. */
  shape?: "app" | "skill";
  size?: AppIconSize;
}

/**
 * The colours a tile can have (docs/design-profile.md). Each carries the surface colour's
 * letters at 4.5:1 or better.
 */
export const TILE_COLORS = [
  "#1d5c63",
  "#a8501c",
  "#6b3f6e",
  "#3f4f8c",
  "#3c573b",
  "#7a5a12",
  "#3f5566",
  "#8c3a55",
] as const;

/** The colour for a seed: always the same one for the same seed. */
export function tileColor(seed: string): string {
  let hash = 0;
  for (const character of seed) hash = (hash * 31 + character.codePointAt(0)!) % 65521;
  return TILE_COLORS[hash % TILE_COLORS.length];
}

/** The letters on a tile: the first letter of the first two words, or of the only one. */
export function tileLetters(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const letters = words.slice(0, 2).map((word) => [...word][0].toUpperCase());
  return letters.join("") || "?";
}

/**
 * Shows an app's icon. A picture is always an <img>, never inline SVG, so icon files cannot run
 * code in the page. An app without one gets a tile in a colour of its own with its initials.
 * Either way it is decorative, because the app's name is always shown beside it.
 */
export function AppIcon({ src, name = "", seed, shape = "app", size = 40 }: AppIconProps) {
  if (src)
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="block shrink-0 rounded-[23%] object-cover"
        style={{ width: size, height: size }}
      />
    );
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-[23%] font-semibold tracking-tight text-(--surface) select-none"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.4),
        lineHeight: 1,
        background: tileColor(seed ?? name),
        ...(shape === "skill"
          ? { clipPath: "polygon(0 0, 68% 0, 100% 32%, 100% 100%, 0 100%)" }
          : {}),
      }}
    >
      {tileLetters(name)}
    </span>
  );
}
