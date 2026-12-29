import { useEffect, useRef, useState } from "react";
import { externalHref } from "../../../externalHref";
import { apiFetch } from "../../Helpers/apiFetch";
import DocLink from "./DocLink";
import { Prose } from "./prose";
import { usePageTexts } from "./pageTexts";
import runtimeConfig from "../../../runtimeConfig";

// Mirrors _InquiryForm.cshtml. External: a button, nothing else. Internal: the form; the API checks it against the
// section as published and answers with one error code per field.

/** Field order and limits; the API's InquiryRules.Fields. */
export const INQUIRY_FIELDS = [
  { name: "fullName", maxLength: 200, autoComplete: "name" },
  { name: "company", maxLength: 200, autoComplete: "organization" },
  { name: "email", maxLength: 254, type: "email", autoComplete: "email" },
  { name: "phone", maxLength: 40, type: "tel", autoComplete: "tel" },
  { name: "location", maxLength: 200 },
  { name: "peopleCount", type: "number" },
  { name: "audience", select: true },
  { name: "combineWith", select: true },
  { name: "message", maxLength: 3000, textarea: true },
];
const REQUIRED = ["fullName", "email"];

export default function InquiryFormSection({ section, slug }) {
  const href = section.mode === "external" ? externalHref(section.externalUrl) : null;
  return (
    <section className="pt-section pt-inquiry">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        {section.mode === "external" ? (
          <>
            <Prose text={section.intro} />
            {href && <p><DocLink className="pt-btn" link={{ href, external: true }}>{section.buttonLabel}</DocLink></p>}
          </>
        ) : <InternalForm section={section} slug={slug} />}
      </div>
    </section>
  );
}

function InternalForm({ section, slug }) {
  const texts = usePageTexts();
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [state, setState] = useState("editing"); // editing | sending | sent
  const form = useRef(null);
  const thanks = useRef(null);
  const id = (name) => `${section.anchorId}-${name}`;

  useEffect(() => { if (state === "sent") thanks.current?.focus(); }, [state]);
  useEffect(() => { form.current?.querySelector("[aria-invalid=true]")?.focus(); }, [errors]);

  const submit = async (e) => {
    e.preventDefault();
    if (state !== "editing") return;
    const body = Object.fromEntries(new FormData(e.currentTarget));
    setState("sending");
    setProblem(null);
    setErrors({});
    try {
      const res = await apiFetch(`https://${runtimeConfig.apiAddress}/pages/${encodeURIComponent(slug)}/inquiries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) { setState("sent"); return; }
      const refused = res.status === 400 ? (await res.json().catch(() => null))?.errors : null;
      if (refused) setErrors(refused);
      setProblem(refused ? texts.formInvalid : res.status === 429 ? texts.tooMany : texts.sendFailed);
    } catch {
      setProblem(texts.sendFailed);
    }
    setState("editing");
  };

  if (state === "sent") return <p className="pt-form-ok" role="status" tabIndex={-1} ref={thanks}>{section.successText}</p>;

  const error = (name) => errors[name] && (
    <p className="pt-field-error" id={`${id(name)}-error`}>{texts.errors[errors[name]] ?? texts.formInvalid}</p>
  );
  return (
    <>
      <Prose text={section.intro} />
      <form className="pt-form" onSubmit={submit} ref={form}>
        <input type="hidden" name="sectionId" value={section.anchorId || ""} />
        <input className="pt-hp" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
        {problem && <p className="pt-form-error" role="alert">{problem}</p>}
        {INQUIRY_FIELDS.filter((f) => section.fields?.[f.name]?.enabled).map((f) => {
          const config = section.fields[f.name];
          const common = {
            id: id(f.name),
            name: f.name,
            "aria-invalid": errors[f.name] ? true : undefined,
            "aria-describedby": errors[f.name] ? `${id(f.name)}-error` : undefined,
          };
          const required = REQUIRED.includes(f.name);
          return (
            <div className={`pt-field pt-field-${f.name.toLowerCase()}`} key={f.name}>
              <label htmlFor={common.id}>{config.label} {required && <span aria-hidden="true">*</span>}</label>
              {f.select && (
                <select {...common} defaultValue="">
                  <option value="">{texts.choose}</option>
                  {(config.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              )}
              {f.textarea && <textarea {...common} rows={5} maxLength={f.maxLength} />}
              {!f.select && !f.textarea && (
                <input {...common} type={f.type || "text"} maxLength={f.maxLength} autoComplete={f.autoComplete} required={required}
                  {...(f.type === "number" ? { min: 1, max: 1000 } : {})} />
              )}
              {error(f.name)}
            </div>
          );
        })}
        <div className="pt-field pt-field-consent">
          <label>
            <input type="checkbox" name="consent" value="true" required aria-invalid={errors.consent ? true : undefined} />
            <span>{section.consentText} <span aria-hidden="true">*</span></span>
          </label>
          {error("consent")}
        </div>
        <button className="pt-btn" type="submit" disabled={state === "sending"}>{section.submitLabel}</button>
      </form>
    </>
  );
}
