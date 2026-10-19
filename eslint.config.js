// @ts-check
const tseslint = require("@typescript-eslint/eslint-plugin");
const reactHooks = require("eslint-plugin-react-hooks");
const tsparser = require("@typescript-eslint/parser");

const DESIGN_SELECTORS = [
  {
    selector: "Property[key.name='fontSize'][value.type='Literal']",
    message: "Use typography.* (or useScaledTypography) from theme instead of a fontSize literal.",
  },
  {
    selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
    message: "Use a theme color token (useThemeColors / useThemedStyles) instead of a hex literal.",
  },
];

// zustand v5: a selector that builds a new array each call never settles under useSyncExternalStore and
// re-renders until "Maximum update depth exceeded". Wrap it in useShallow (zustand/react/shallow).
const ZUSTAND_SELECTORS = [
  {
    selector:
      "CallExpression[callee.name=/^use[A-Za-z]*Store$/] > ArrowFunctionExpression[body.type='CallExpression'][body.callee.property.name=/^(values|keys|entries|filter|map|slice)$/]",
    message: "Selector returns a new array each render. Wrap it in useShallow(...) from zustand/react/shallow.",
  },
];

/** @type {import("eslint").Linter.FlatConfig[]} */
module.exports = [
  {
    files: ["src/features/**/*.{ts,tsx}"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    plugins: { "@typescript-eslint": tseslint, "react-hooks": reactHooks },
    rules: {
      // A hook after an early return changes the hook count between renders and crashes the app
      // ("Rendered more hooks than during the previous render").
      "react-hooks/rules-of-hooks": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "../../theme",
              importNames: ["colors"],
              message:
                "Use useThemeColors() or useThemedStyles() for runtime theming. Static `colors` is light-only.",
            },
            {
              name: "../../../theme",
              importNames: ["colors"],
              message:
                "Use useThemeColors() or useThemedStyles() for runtime theming. Static `colors` is light-only.",
            },
            {
              name: "../../../../theme",
              importNames: ["colors"],
              message:
                "Use useThemeColors() or useThemedStyles() for runtime theming. Static `colors` is light-only.",
            },
          ],
          patterns: [
            {
              group: ["**/theme", "@/theme"],
              importNames: ["colors"],
              message:
                "Use useThemeColors() or useThemedStyles() in features. Import typography/space/radii from theme is OK.",
            },
          ],
        },
      ],
    },
  },
  {
    // Design-system drift guard (warn-only so legacy code doesn't block CI; the count should only go down).
    // Live-lesson UI is intentionally excluded.
    files: ["src/features/**/*.{ts,tsx}"],
    ignores: ["src/features/calling/**"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    rules: {
      "no-restricted-syntax": ["warn", ...DESIGN_SELECTORS, ...ZUSTAND_SELECTORS],
    },
  },
  {
    // Live-lesson code is excluded from the design guard above, but not from the store-selector guard.
    files: ["src/features/calling/**/*.{ts,tsx}"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    rules: {
      "no-restricted-syntax": ["error", ...ZUSTAND_SELECTORS],
    },
  },
  {
    // Feature boundaries: scheduled-booking talks to the instant wizard only through booking-core.
    files: ["src/features/scheduled-booking/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/instant-lesson", "**/instant-lesson/**"],
              message: "Import shared booking pieces from features/booking-core instead of instant-lesson internals.",
            },
            {
              group: ["**/theme", "@/theme"],
              importNames: ["colors"],
              message: "Use useThemeColors() or useThemedStyles() in features.",
            },
          ],
        },
      ],
    },
  },
  {
    // Screens/components fetch through the feature's api/ module (or a hook), not apiClient directly.
    files: ["src/features/**/*.tsx"],
    ignores: ["src/features/calling/**"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    rules: {
      "no-restricted-syntax": ["warn", ...DESIGN_SELECTORS, ...ZUSTAND_SELECTORS],
      "no-restricted-properties": [
        "error",
        ...["get", "post", "put", "patch", "delete"].map((property) => ({
          object: "apiClient",
          property,
          message: "Call the API from the feature's api/ module (or a query hook), not from a component.",
        })),
      ],
    },
  },
  {
    // lib/ is a lower layer than features/: new imports from features/ are flagged (existing ones are legacy).
    files: ["src/lib/**/*.{ts,tsx}"],
    ignores: ["**/__tests__/**"],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    plugins: { "@typescript-eslint": tseslint, "react-hooks": reactHooks },
    rules: {
      "no-restricted-imports": [
        "warn",
        {
          patterns: [
            {
              group: ["**/features/**"],
              message: "lib/ must not depend on features/. Move the shared piece down into lib/ or inject it.",
            },
          ],
        },
      ],
    },
  },
];
