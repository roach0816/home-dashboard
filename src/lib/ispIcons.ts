// Logos for the largest US ISPs (plus Starlink), matched against the
// provider name UniFi reports for each WAN. Two sources:
//
// - Iconify brand marks, where one exists and reads well at 22px. Each slug
//   was verified to resolve (many plausible-looking ones, like
//   "simple-icons:comcast" or "simple-icons:att", 404). Hex values are each
//   brand's official color from simple-icons' own data
//   (https://github.com/simple-icons/simple-icons/blob/develop/data/simple-icons.json)
//   — iconify serves brand marks as flat `currentColor` by default, so
//   without forcing the color explicitly every logo would render black.
// - Self-hosted site icons in /public/isp-logos for brands Iconify has no
//   usable mark for (Starlink's is a wordmark, illegible this small; Cox,
//   Mediacom and others aren't there at all). These are the providers' own
//   favicons, saved locally so they can't silently turn into a generic
//   globe if a favicon service stops finding them.
//
// Patterns are tested in order against the lowercased name, so put more
// specific ones first. Anything unmatched falls back to a generic icon.
type IspLogo = { pattern: RegExp } & ({ iconify: string; hex: string } | { src: string });

const ISP_LOGOS: IspLogo[] = [
  { pattern: /starlink|spacex/, src: "/isp-logos/starlink.png" },
  { pattern: /xfinity|comcast/, src: "/isp-logos/xfinity.png" },
  { pattern: /spectrum|charter/, iconify: "simple-icons:spectrum", hex: "7B16FF" },
  { pattern: /at&t|\batt\b/, iconify: "simple-icons:atandt", hex: "009FDB" },
  { pattern: /verizon/, iconify: "simple-icons:verizon", hex: "CD040B" },
  { pattern: /t-?mobile/, iconify: "simple-icons:tmobile", hex: "E20074" },
  { pattern: /\bcox\b/, src: "/isp-logos/cox.png" },
  { pattern: /optimum|altice|suddenlink/, src: "/isp-logos/optimum.png" },
  { pattern: /frontier/, src: "/isp-logos/frontier.png" },
  { pattern: /quantum fiber/, src: "/isp-logos/quantumfiber.png" },
  { pattern: /centurylink|lumen/, iconify: "arcticons:centurylink", hex: "00853F" },
  { pattern: /brightspeed/, src: "/isp-logos/brightspeed.png" },
  { pattern: /mediacom/, src: "/isp-logos/mediacom.png" },
];

const GENERIC_WAN_ICON = "mdi:web";

export function ispIcon(ispName: string | undefined): string {
  const name = ispName?.toLowerCase().trim();
  const match = name ? ISP_LOGOS.find(({ pattern }) => pattern.test(name)) : undefined;
  if (!match) return GENERIC_WAN_ICON;
  if ("src" in match) return match.src;
  const [prefix, ...rest] = match.iconify.split(":");
  return `https://api.iconify.design/${prefix}/${rest.join(":")}.svg?color=%23${match.hex}`;
}
