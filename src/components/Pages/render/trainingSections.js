import { formatPrice, usePageTexts } from "./pageTexts";

// The blocks of a stationary-training page. Mirrors of the Razor partials with the same names.

export function FactsRowSection({ section }) {
  return (
    <section className="pt-section pt-facts">
      <div className="pt-wrap">
        <ul>
          {(section.items || []).map((fact, i) => (
            <li key={i}>
              {fact.label && <span className="pt-fact-label">{fact.label}</span>}
              <strong>{fact.text}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function CardGridSection({ section }) {
  const columns = Math.min(3, Math.max(1, Number(section.columns) || 1));
  return (
    <section className="pt-section pt-cards">
      <div className="pt-wrap">
        <div className="pt-card-grid" style={{ "--pt-columns": columns }}>
          {(section.cards || []).map((card, i) => (
            <div className="pt-card" key={i}>
              <h3>{card.heading}</h3>
              {(card.items || []).length > 0 && <ul>{card.items.map((item, j) => <li key={j}>{item}</li>)}</ul>}
              {card.note && <p className="pt-card-note">{card.note}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PriceTiersSection({ section }) {
  const texts = usePageTexts();
  return (
    <section className="pt-section pt-price-tiers">
      <div className="pt-wrap">
        {section.heading && <h2>{section.heading}</h2>}
        <ul>
          {(section.tiers || []).map((tier, i) => (
            <li key={i}>
              <span className="pt-ptier-label">{tier.label}</span>
              {tier.minPeople != null && <span className="pt-ptier-min">{texts.minPeopleText(tier.minPeople)}</span>}
              <span className="pt-ptier-price"><strong>{formatPrice(tier.price, tier.currency)}</strong> {tier.suffix}</span>
            </li>
          ))}
        </ul>
        {section.note && <p className="pt-ptier-note">{section.note}</p>}
      </div>
    </section>
  );
}

export function SectionBandSection({ section }) {
  return <section className="pt-band"><div className="pt-wrap"><h2>{section.title}</h2></div></section>;
}
