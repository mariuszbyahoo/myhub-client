/*
 * Brand descriptor. MyHub is the sole brand (the legacy per-prospect "ppp" brand was removed), so this
 * simply re-exports the myhub descriptor — importing it pulls in myhub.css. Kept as a seam so the rest
 * of the app keeps importing a single active-brand module rather than myhub.js directly.
 */
import myhub from "./brands/myhub";

export default myhub;
