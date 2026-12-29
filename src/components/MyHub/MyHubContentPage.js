import { Link } from "react-router-dom";
import { CircularProgress } from "@mui/material";
import { t } from "i18next";

// Shared MyHub content/text page (About "O stronie", Regulations, Privacy) — matches
// myhub_content_page.html: a centered readable column, a title row with an admin "Edytuj" button,
// and a navy card. Admin-authored HTML is wrapped in .mh-prose so tables/images/pre are contained
// and cannot overflow the shell at ~390px. Presentation only; each caller keeps its own fetch.
//
// Opt-in props (both default off, so Regulations/Privacy are unchanged):
//   hideTitle    — drop the in-page <h1> (the /about page shows no in-page heading).
//   editIconOnly — render the admin edit trigger as an icon-only pencil (tile ✎ style) instead of
//                  the "✎ Edytuj" text button. Same navigation to editRoute.
const MyHubContentPage = ({
  title, html, isLoading, editRoute, isAdmin, fallback,
  hideTitle = false, editIconOnly = false,
}) => {
  const showTitle = !hideTitle;
  const showEdit = isAdmin && !!editRoute;
  return (
  <div className="mh-content-page">
    {(showTitle || showEdit) && (
      <div className="mh-content-head">
        {showTitle && <h1 className="mh-content-title">{title}</h1>}
        {showEdit &&
          (editIconOnly ? (
            <Link to={editRoute} className="mh-content-edit-icon" aria-label={t("MhEdit")} title={t("MhEdit")}>
              <span aria-hidden="true">✎</span>
            </Link>
          ) : (
            <Link to={editRoute} className="mh-content-edit">
              <span aria-hidden="true">✎</span>
              {t("MhEdit")}
            </Link>
          ))}
      </div>
    )}
    <div className="mh-content-card">
      {isLoading ? (
        <div style={{ textAlign: "center", padding: "1rem" }}>
          <CircularProgress sx={{ color: "var(--c-gold)" }} />
        </div>
      ) : html ? (
        <div
          className="mh-prose ql-editor"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className="mh-prose">{fallback}</div>
      )}
    </div>
  </div>
  );
};

export default MyHubContentPage;
