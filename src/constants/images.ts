/**
 * Brand assets bundled with the app.
 * - `netqwix_logo.png` — pin / Q mark (drawer toggle, compact header)
 * - `netqwix_logo-fulll.png` — full horizontal logo (drawer, auth, loaders, splash)
 */
/** First-launch intro carousel heroes. */
export const introImages = {
  leap: require("../../assets/intro/intro-leap.png"),
  coaches: require("../../assets/intro/intro-coaches.png"),
  live: require("../../assets/intro/intro-live.png"),
} as const;

/**
 * The full logo sliced into its own transparent layers (see `components/splash/logoPieces.ts`) so the
 * splash can animate the real artwork: the snapping hand, its three stars and the NETQWIX wordmark.
 */
export const logoPieceImages = {
  hand: require("../../assets/logo/logo-hand.png"),
  red: require("../../assets/logo/logo-red.png"),
  blue: require("../../assets/logo/logo-blue.png"),
  green: require("../../assets/logo/logo-green.png"),
  wordmark: require("../../assets/logo/logo-wordmark.png"),
} as const;

export const brandImages = {
  /** Pin badge — sidebar toggle, home nav title */
  netqwixMark: require("../../assets/netqwix_logo.png"),
  netqwixPin: require("../../assets/netqwix_logo.png"),
  /** Full NetQwix wordmark + mark (login, sign-up, drawer, loaders) */
  netqwixWordmark: require("../../assets/netqwix_logo-fulll.png"),
  netqwixFullLogo: require("../../assets/netqwix_logo-fulll.png"),
  /** Tight header lockup — same crop as the booking web top bar. */
  netqwixHeader: require("../../assets/netqwix_logo-header.png"),
  /** Slim wordmark for game-plan PDF HTML (keeps expo-print from corrupting output). */
  netqwixPdfLogo: require("../../assets/netqwix_logo_pdf.png"),
  /** Poster when a clip has no uploaded thumbnail, or the remote image fails. */
  defaultVideoThumb: require("../../assets/default-video-thumbnail.jpg"),
  /** Official Google G for SSO buttons. */
  googleG: require("../../assets/auth/google-g.png"),
} as const;
