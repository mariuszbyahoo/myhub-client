// THE status pill — extracted from the "Stripe connected" header pill so every admin status badge
// looks the same and there is one place to restyle. Same .mh-adm-pill markup/classes; the tone adds a
// modifier class (.danger / .warn) defined alongside it in myhub.css.
//
// THREE tones, not two. `ok` (green) and `danger` (red) were enough while every negative state was the
// admin's fault, but "the provider is momentarily unreachable" is not: painting it red sends them
// hunting for a broken key that is perfectly fine. `warn` (rusty) is the "not your fault, not
// actionable, probably transient" tone.
//
// Back-compatible: callers that pass the original `ok` boolean keep working. `tone` wins when given.
//
// Deliberately dumb: it renders state, it never decides it. Callers pass a value they read from the
// server, so a badge can't drift from reality the way a hardcoded label does.
const TONE_CLASS = { ok: "", warn: " warn", danger: " danger" };

const StatusPill = ({ ok, tone, children, title }) => {
  const resolved = TONE_CLASS[tone] !== undefined ? tone : (ok ? "ok" : "danger");
  return (
    <span className={`mh-adm-pill${TONE_CLASS[resolved]}`} title={title} role="status" data-tone={resolved}>
      <span className="dot" aria-hidden="true">●</span>
      {children}
    </span>
  );
};

export default StatusPill;
