/** Payment network brand colors (card logos) — fixed brand hues, not app theme. */
export const paymentBrandColors = {
  visa: "#1A1F71",
  mastercard: "#EB001B",
  amex: "#006FCF",
  discover: "#FF6F00",
  default: "#3A415A",
} as const;

/** Social platform brand colors for link chips. */
export const socialBrandColors = {
  facebook: { color: "#1877F2", bg: "#E8F1FE" },
  instagram: { color: "#E4405F", bg: "#FDE8EF" },
} as const;

/** Official Google / Apple sign-in button chrome (fixed brand hues). */
export const ssoBrandColors = {
  googleBg: "#FFFFFF",
  googleBorder: "#747775",
  googleText: "#1F1F1F",
  appleBlack: "#000000",
  appleWhite: "#FFFFFF",
} as const;
