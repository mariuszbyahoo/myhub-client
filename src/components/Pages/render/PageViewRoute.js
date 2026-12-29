import { useParams } from "react-router-dom";
import PageView from "./PageView";

// Keys PageView by slug so it REMOUNTS when navigating between two in-app pages, including across
// /p/:slug <-> /p/:category/:slug (which render the same element and would otherwise be reused with a
// stale state.doc -> the canonical-redirect A<->B request ping-pong, BUG-3).
export default function PageViewRoute() {
  const { slug } = useParams();
  return <PageView key={slug} />;
}
