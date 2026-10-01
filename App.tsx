import { AppRoot } from "./src/app/AppRoot";
import { wrapWithSentry } from "./src/lib/sentry";

export default wrapWithSentry(AppRoot);
