import { Link, matchRoutes, useInRouterContext } from "react-router-dom";

// The app's own routes, registered by App.js. A site path that none of them matches (a marketing slug the server answers
// at /{slug}, say) is a page of the same site that only the server can answer, so it is followed with a normal page load, not
// handed to a router that has no such route and would draw nothing. Unregistered (tests, other hosts): every path routes.
let appRoutes = null;
export const registerAppRoutes = (routes) => { appRoutes = routes; };
const isAppPath = (href) => href.startsWith("#") || !appRoutes || matchRoutes(appRoutes, href.split(/[?#]/)[0]) != null;

/** The one way a page document's link reaches the DOM. `link` comes from linkRules' resolveLink. */
export default function DocLink({ link, className, children }) {
  const routed = useInRouterContext();
  if (link.external) {
    return <a className={className} href={link.href} target="_blank" rel="noopener noreferrer">{children}</a>;
  }
  // "#anchor" too: index.html has <base href="/">, which would send a plain one to the home page.
  return routed && /^[/#]/.test(link.href) && isAppPath(link.href)
    ? <Link className={className} to={link.href}>{children}</Link>
    : <a className={className} href={link.href}>{children}</a>;
}
