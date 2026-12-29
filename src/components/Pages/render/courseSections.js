import { isImageSrc, resolveLink } from "../../../linkRules";
import CtaButton from "./CtaButton";
import DocLink from "./DocLink";
import { Inline, Prose } from "./prose";
import { formatPrice, usePageTexts } from "./pageTexts";

// The blocks of a course sales page. Mirrors of the Razor partials with the same names.

export function SeparatorSection({ section }) {
  return section.style === "line"
    ? <div className="pt-separator"><div className="pt-wrap"><hr /></div></div>
    : <div className="pt-separator" role="separator"><span aria-hidden="true">✱ ✱ ✱ ✱ ✱</span></div>;
}

export function CalloutSection({ section }) {
  const items = section.items || [];
  return (
    <section className="pt-section">
      <div className="pt-wrap">
        <div className={`pt-callout pt-callout-${String(section.variant || "Info").toLowerCase()}`}>
          {section.icon && <span className="pt-callout-icon" aria-hidden="true">{section.icon}</span>}
          <div>
            <h2>{section.heading}</h2>
            <Prose text={section.body} />
            {items.length > 0 && <ul>{items.map((item, i) => <li key={i}><Inline text={item} /></li>)}</ul>}
          </div>
        </div>
      </div>
    </section>
  );
}

export function CourseOfferSection({ section }) {
  const texts = usePageTexts();
  const features = section.features || [];
  const reduced = section.regularPrice != null;
  return (
    <section className="pt-section pt-offer">
      <div className="pt-wrap">
        <div className="pt-offer-card">
          <h2>{section.courseName}</h2>
          <p>{section.courseDescription}</p>
          {reduced && <p className="pt-offer-regular">{texts.regularPrice}: <s>{formatPrice(section.regularPrice, section.currency)}</s></p>}
          <p className="pt-offer-price">{formatPrice(section.price, section.currency)}</p>
          {reduced && section.lowestPrice30Days != null && (
            <p className="pt-offer-lowest">{texts.lowestPrice}: {formatPrice(section.lowestPrice30Days, section.currency)}</p>
          )}
          {features.length > 0 && <ul>{features.map((f, i) => <li key={i}>{f}</li>)}</ul>}
          {section.note && <p className="pt-offer-note">{section.note}</p>}
          <CtaButton cta={section.cta} />
        </div>
      </div>
    </section>
  );
}

export function InstructorSection({ section }) {
  const highlights = section.highlights || [];
  return (
    <section className="pt-section pt-instructor">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <div className="pt-instructor-card">
          {isImageSrc(section.imageUrl) && <img src={section.imageUrl} alt={section.imageAlt || section.name} loading="lazy" />}
          <div>
            <h3>{section.name}</h3>
            {section.role && <p className="pt-instructor-role">{section.role}</p>}
            <Prose text={section.bio} />
            {highlights.length > 0 && <ul>{highlights.map((h, i) => <li key={i}>{h}</li>)}</ul>}
            {(section.links || []).map((l, i) => {
              const link = resolveLink(l.url);
              return link && <p key={i}><DocLink link={link}>{l.label}</DocLink></p>;
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export function CurriculumSection({ section }) {
  const texts = usePageTexts();
  const parts = section.parts || [];
  const lessons = parts.flatMap((p) => p.lessons || []);
  const totals = [texts.partCount(parts.length), texts.lessonCount(lessons.length)];
  // A total that leaves out the lessons without a duration would be a wrong total.
  if (lessons.length > 0 && lessons.every((l) => l.durationMinutes != null)) {
    totals.push(texts.duration(lessons.reduce((sum, l) => sum + l.durationMinutes, 0)));
  }
  return (
    <section className="pt-section pt-curriculum">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        {section.summary && <p>{section.summary}</p>}
        {section.showTotals !== false && <p className="pt-curriculum-totals">{totals.join(" • ")}</p>}
        {parts.map((part, i) => (
          <details className="pt-part" key={i} open={i === 0}>
            <summary>{part.title} <span className="pt-part-count">{texts.lessonCount((part.lessons || []).length)}</span></summary>
            {part.description && <p>{part.description}</p>}
            {(part.lessons || []).length > 0 && (
              <ol>
                {part.lessons.map((lesson, j) => (
                  <li key={j}>
                    <span>{lesson.title}</span>
                    {lesson.isPreview && <> <span className="pt-lesson-preview">{texts.freePreview}</span></>}
                    {lesson.durationMinutes != null && <> <span className="pt-lesson-time">{texts.duration(lesson.durationMinutes)}</span></>}
                  </li>
                ))}
              </ol>
            )}
          </details>
        ))}
      </div>
    </section>
  );
}
