import {
  ArrayEditor, CheckField, CtaForm, MARKUP_HINT, NumberField, SelectField, StringListEditor, TextField, emptyCta,
} from "./editorFields";
import { INQUIRY_FIELDS } from "./render/InquiryFormSection";

// Editor side of the course and training section types: list entry, default and form per type. Limits are the API's
// (SectionRules); its message names the section and the field.

export const COURSE_SECTION_TYPES = [
  { type: "separator", label: "Separator" },
  { type: "callout", label: "Callout box" },
  { type: "courseOffer", label: "Course offer (price and button)" },
  { type: "instructor", label: "Instructor" },
  { type: "curriculum", label: "Curriculum" },
  { type: "factsRow", label: "Facts row" },
  { type: "cardGrid", label: "Card grid" },
  { type: "priceTiers", label: "Price tiers" },
  { type: "sectionBand", label: "Section band (full-width title)" },
  { type: "inquiryForm", label: "Inquiry form" },
];

export const courseItems = {
  curriculumPart: () => ({ title: "", description: "", lessons: [] }),
  lesson: () => ({ title: "", durationMinutes: null, isPreview: false }),
  instructorLink: () => ({ label: "", url: "" }),
  fact: () => ({ label: "", text: "" }),
  card: () => ({ heading: "", items: [], note: "" }),
  priceTier: () => ({ label: "", minPeople: null, price: null, currency: "PLN", suffix: "" }),
};

const FIELD_LABELS = {
  fullName: "Full name", company: "Company", email: "E-mail", phone: "Phone", location: "Training location",
  peopleCount: "Number of people", audience: "For whom", combineWith: "Combine with", message: "Message",
};

export function makeCourseSection(type) {
  switch (type) {
    case "separator":
      return { type, style: "stars" };
    case "callout":
      return { type, variant: "Info", icon: "", heading: "", body: "", items: [] };
    case "courseOffer":
      return {
        type, courseName: "", courseDescription: "", price: null, currency: "PLN", regularPrice: null, lowestPrice30Days: null,
        features: [], note: "", cta: { ...emptyCta(), mode: "ExternalUrl" },
      };
    case "instructor":
      return { type, heading: "", name: "", role: "", bio: "", imageUrl: "", imageAlt: "", highlights: [], links: [] };
    case "curriculum":
      return { type, heading: "", summary: "", showTotals: true, parts: [] };
    case "factsRow":
      return { type, items: [courseItems.fact()] };
    case "cardGrid":
      return { type, columns: 2, cards: [courseItems.card()] };
    case "priceTiers":
      return { type, heading: "", note: "", tiers: [courseItems.priceTier()] };
    case "sectionBand":
      return { type, title: "" };
    case "inquiryForm":
      return {
        type, anchorId: "inquiry", mode: "internal", heading: "", intro: "",
        fields: Object.fromEntries(INQUIRY_FIELDS.map((f) => [f.name, {
          enabled: ["fullName", "email", "message"].includes(f.name), label: FIELD_LABELS[f.name], ...(f.select ? { options: [] } : {}),
        }])),
        consentText: "", submitLabel: "Send", successText: "Thank you. We will get back to you.", externalUrl: "", buttonLabel: "",
      };
    default:
      return null;
  }
}

export function CourseSectionForm({ section, onChange }) {
  const set = (patch) => onChange({ ...section, ...patch });
  const text = (key, label, more) => <TextField label={label} value={section[key]} onChange={(v) => set({ [key]: v })} {...more} />;
  const number = (key, label, more) => <NumberField label={label} value={section[key]} onChange={(v) => set({ [key]: v })} {...more} />;
  const of = (it, setIt) => (key, label, more) => <TextField label={label} value={it[key]} onChange={(v) => setIt({ ...it, [key]: v })} {...more} />;

  switch (section.type) {
    case "separator":
      return <SelectField label="Style" value={section.style || "stars"} onChange={(style) => set({ style })} options={[["stars", "✱ ✱ ✱ ✱ ✱"], ["line", "Line"]]} />;
    case "callout":
      return (
        <>
          <SelectField label="Variant" value={section.variant || "Info"} onChange={(variant) => set({ variant })}
            options={["Info", "Guarantee", "Access", "Warning"].map((v) => [v, v])} />
          {text("icon", "Icon (emoji, optional)")}
          {text("heading", "Heading")}
          {text("body", "Body", { textarea: true, hint: MARKUP_HINT })}
          <StringListEditor label="List (optional)" items={section.items} onChange={(items) => set({ items })} />
        </>
      );
    case "courseOffer":
      return (
        <>
          {text("courseName", "Course name")}
          {text("courseDescription", "Short description", { textarea: true })}
          {number("price", "Price", { min: 0, step: 0.01 })}
          {text("currency", "Currency", { placeholder: "PLN" })}
          {number("regularPrice", "Regular price (only for a reduction)", { min: 0, step: 0.01 })}
          {number("lowestPrice30Days", "Lowest price in the 30 days before the reduction", {
            min: 0, step: 0.01, hint: "Required with a regular price (EU Omnibus directive).",
          })}
          <StringListEditor label="What is included" items={section.features} onChange={(features) => set({ features })} />
          {text("note", "Small print (optional)")}
          <CtaForm cta={section.cta || emptyCta()} onChange={(cta) => set({ cta })} />
        </>
      );
    case "instructor":
      return (
        <>
          {text("heading", "Heading (optional)")}
          {text("name", "Name")}
          {text("role", "Role (optional)")}
          {text("bio", "Bio", { textarea: true, hint: MARKUP_HINT })}
          {text("imageUrl", "Photo URL (optional)", { placeholder: "https://… or /brand/…" })}
          {text("imageAlt", "Photo description (optional)")}
          <StringListEditor label="Highlights (up to 8)" items={section.highlights} onChange={(highlights) => set({ highlights })} />
          <ArrayEditor label="Links" items={section.links} factory={courseItems.instructorLink} onChange={(links) => set({ links })}
            renderItem={(it, setIt) => <>{of(it, setIt)("label", "Label")}{of(it, setIt)("url", "URL", { placeholder: "https://…" })}</>} />
        </>
      );
    case "curriculum":
      return (
        <>
          {text("heading", "Heading (optional)")}
          {text("summary", "Summary (optional)", { textarea: true })}
          <CheckField label="Show totals" checked={section.showTotals !== false} onChange={(showTotals) => set({ showTotals })} />
          <ArrayEditor label="Parts" items={section.parts} factory={courseItems.curriculumPart} onChange={(parts) => set({ parts })}
            renderItem={(part, setPart) => (
              <>
                {of(part, setPart)("title", "Part title")}
                {of(part, setPart)("description", "Description (optional)")}
                <ArrayEditor label="Lessons" items={part.lessons} factory={courseItems.lesson} onChange={(lessons) => setPart({ ...part, lessons })}
                  renderItem={(lesson, setLesson) => (
                    <>
                      {of(lesson, setLesson)("title", "Lesson title")}
                      <NumberField label="Minutes (optional)" value={lesson.durationMinutes} min={1} max={1440}
                        onChange={(durationMinutes) => setLesson({ ...lesson, durationMinutes })} />
                      <CheckField label="Free preview" checked={lesson.isPreview} onChange={(isPreview) => setLesson({ ...lesson, isPreview })} />
                    </>
                  )} />
              </>
            )} />
        </>
      );
    case "factsRow":
      return (
        <ArrayEditor label="Facts (1–6)" items={section.items} factory={courseItems.fact} onChange={(items) => set({ items })}
          renderItem={(it, setIt) => <>{of(it, setIt)("label", "Label (optional)")}{of(it, setIt)("text", "Text")}</>} />
      );
    case "cardGrid":
      return (
        <>
          <SelectField label="Columns" value={String(section.columns || 2)} onChange={(v) => set({ columns: Number(v) })}
            options={["1", "2", "3"].map((v) => [v, v])} />
          <ArrayEditor label="Cards" items={section.cards} factory={courseItems.card} onChange={(cards) => set({ cards })}
            renderItem={(card, setCard) => (
              <>
                {of(card, setCard)("heading", "Heading (emoji allowed)")}
                <StringListEditor label="Points" items={card.items} onChange={(items) => setCard({ ...card, items })} />
                {of(card, setCard)("note", "Note (optional)")}
              </>
            )} />
        </>
      );
    case "priceTiers":
      return (
        <>
          {text("heading", "Heading (optional)")}
          <ArrayEditor label="Tiers" items={section.tiers} factory={courseItems.priceTier} onChange={(tiers) => set({ tiers })}
            renderItem={(tier, setTier) => (
              <>
                {of(tier, setTier)("label", "Label")}
                <NumberField label="Minimum people (optional)" value={tier.minPeople} min={1} onChange={(minPeople) => setTier({ ...tier, minPeople })} />
                <NumberField label="Price" value={tier.price} min={0} step={0.01} onChange={(price) => setTier({ ...tier, price })} />
                {of(tier, setTier)("currency", "Currency")}
                {of(tier, setTier)("suffix", "After the price (optional)")}
              </>
            )} />
          {text("note", "Note (optional)")}
        </>
      );
    case "sectionBand":
      return text("title", "Title");
    case "inquiryForm":
      return <InquiryFormForm section={section} set={set} text={text} />;
    default:
      return null;
  }
}

function InquiryFormForm({ section, set, text }) {
  const internal = section.mode !== "external";
  const setField = (name, patch) => set({ fields: { ...section.fields, [name]: { ...section.fields?.[name], ...patch } } });
  return (
    <>
      <SelectField label="Mode" value={section.mode || "internal"} onChange={(mode) => set({ mode })}
        options={[["internal", "Form on this page (stored and mailed to you)"], ["external", "Button to a form elsewhere"]]} />
      {text("heading", "Heading (optional)")}
      {text("intro", "Intro (optional)", { textarea: true, hint: MARKUP_HINT })}
      {!internal && text("externalUrl", "Form URL", { placeholder: "https://…" })}
      {!internal && text("buttonLabel", "Button label")}
      {internal && INQUIRY_FIELDS.map(({ name, select }) => {
        const field = section.fields?.[name] || {};
        return (
          <div key={name}>
            <CheckField label={`Ask for: ${FIELD_LABELS[name]}`} checked={field.enabled} onChange={(enabled) => setField(name, { enabled })} />
            {field.enabled && <TextField label={`${FIELD_LABELS[name]}: label`} value={field.label} onChange={(label) => setField(name, { label })} />}
            {field.enabled && select && <StringListEditor label={`${FIELD_LABELS[name]}: options`} items={field.options} onChange={(options) => setField(name, { options })} />}
          </div>
        );
      })}
      {internal && text("consentText", "Consent text (required checkbox)", { textarea: true })}
      {internal && text("submitLabel", "Button label")}
      {internal && text("successText", "Text after sending")}
    </>
  );
}
