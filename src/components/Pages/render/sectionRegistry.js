import {
  HeroSection,
  RichTextSection,
  CtaBannerSection,
  FeatureGridSection,
  PricingSection,
  TestimonialsSection,
  FaqSection,
  FooterSection,
  LogoStripSection,
  GallerySection,
  EmbedSection,
  TilesSection,
} from "./sections";
import VideoShowcaseSection from "./VideoShowcaseSection";
import { SeparatorSection, CalloutSection, CourseOfferSection, InstructorSection, CurriculumSection } from "./courseSections";
import { FactsRowSection, CardGridSection, PriceTiersSection, SectionBandSection } from "./trainingSections";
import InquiryFormSection from "./InquiryFormSection";
import { ColumnsSection, ImageSection, LibraryPreviewSection } from "./layoutSections";

// The section-type REGISTRY: wire discriminator STRING -> React component. Keys MUST match the backend
// [JsonDerivedType] names on Section.cs (and the editor's SECTION_TYPES in PagesAdmin.js). The contract
// test (sectionRegistry.test.js) fails CI if the editor knows a type this registry doesn't — the
// anti-drift guard so any InAppCsr page renders every type it can contain.
export const sectionRegistry = {
  hero: HeroSection,
  richText: RichTextSection,
  ctaBanner: CtaBannerSection,
  featureGrid: FeatureGridSection,
  pricing: PricingSection,
  testimonials: TestimonialsSection,
  faq: FaqSection,
  footer: FooterSection,
  logoStrip: LogoStripSection,
  gallery: GallerySection,
  videoShowcase: VideoShowcaseSection,
  embed: EmbedSection,
  tiles: TilesSection,
  separator: SeparatorSection,
  callout: CalloutSection,
  courseOffer: CourseOfferSection,
  instructor: InstructorSection,
  curriculum: CurriculumSection,
  factsRow: FactsRowSection,
  cardGrid: CardGridSection,
  priceTiers: PriceTiersSection,
  sectionBand: SectionBandSection,
  inquiryForm: InquiryFormSection,
  columns: ColumnsSection,
  libraryPreview: LibraryPreviewSection,
  image: ImageSection,
};
