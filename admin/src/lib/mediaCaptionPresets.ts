import type { BeforeAfter, MediaCategory, MediaType } from "../types/media";

export type MediaCaptionPreset = {
  id: "simple" | "service" | "stage";
  label: string;
  title: string;
  altText: string;
};

const services = {
  carpet: { subject: "Carpet", title: "Carpet cleaning", work: "carpet cleaning" },
  "sofa-upholstery": {
    subject: "Upholstery",
    title: "Sofa & upholstery cleaning",
    work: "sofa and upholstery cleaning",
  },
  "end-of-tenancy": {
    subject: "End of tenancy",
    title: "End-of-tenancy cleaning",
    work: "end-of-tenancy cleaning",
  },
  "property-services": {
    subject: "Property",
    title: "Property services",
    work: "property services",
  },
} as const;

// Subjects are chosen by the person looking at the media. No image or
// customer metadata is sent anywhere to assemble these editable previews.
export const mediaSubjects: Record<MediaCategory, string[]> = {
  carpet: ["Stair carpet", "Landing carpet", "Hallway carpet", "Living room carpet", "Bedroom carpet", "Office carpet"],
  "sofa-upholstery": ["Sofa", "Seat cushion", "Armchair", "Dining chair", "Mattress"],
  "end-of-tenancy": ["Kitchen", "Oven interior", "Inside the cupboards", "Bathroom", "Shower screen", "Living room", "Bedroom"],
  "property-services": ["Kitchen", "Bathroom", "Living room", "Entrance", "Patio", "Driveway"],
};

// These are editable starters based only on the owner's classifications.
// Do not add inferred locations, materials, treatments or cleaning outcomes.
export function mediaCaptionPresets(
  category: MediaCategory,
  stage: BeforeAfter,
  mediaType: MediaType,
  subject = "",
): MediaCaptionPreset[] {
  const service = services[category];
  const type = mediaType === "video" ? "video" : "photo";
  const Type = mediaType === "video" ? "Video" : "Photo";
  if (mediaSubjects[category].includes(subject)) {
    const activity = category === "end-of-tenancy" ? "the end-of-tenancy clean"
      : category === "property-services" ? "work" : "cleaning";
    const when = stage === "none" ? "" : ` ${stage} ${activity}`;
    const description = `${subject}${when}.`;
    return [
      { id: "simple", label: "Simple caption", title: `${subject}${when}`, altText: description },
      { id: "service", label: "Service first", title: `${service.title} — ${subject}${stage === "none" ? "" : ` (${stage})`}`, altText: description },
      { id: "stage", label: "Short title", title: subject, altText: `${Type} showing ${subject.charAt(0).toLowerCase()}${subject.slice(1)}${when}.` },
    ];
  }
  if (stage === "none") {
    return [
      {
        id: "simple", label: "Simple caption",
        title: `${service.title} ${type}`,
        altText: `${Type} from our ${service.work} work.`,
      },
      {
        id: "service", label: "Service first",
        title: `${service.title} — our work`,
        altText: `Our ${service.work} work, shown in a ${type}.`,
      },
      {
        id: "stage", label: "Short title",
        title: "A look at our work",
        altText: `A ${type} from our ${service.work} work.`,
      },
    ];
  }
  const Stage = stage.charAt(0).toUpperCase() + stage.slice(1);
  const activity = category === "property-services" ? "work" : "cleaning";
  return [
    {
      id: "simple", label: "Simple caption",
      title: category === "end-of-tenancy"
        ? `${Stage} the end-of-tenancy clean`
        : `${service.subject} ${stage} ${activity}`,
      altText: stage === "during"
        ? `${Type} taken during our ${service.work} work.`
        : `${Stage}-${activity} ${type} from our ${service.work} work.`,
    },
    {
      id: "service", label: "Service first",
      title: `${service.title} — ${stage}`,
      altText: `${Type} from our ${service.work} work, taken ${stage} ${activity}.`,
    },
    {
      id: "stage", label: "Short title",
      title: `${Stage} ${activity}`,
      altText: `Our ${service.work} work, shown ${stage} ${activity} in this ${type}.`,
    },
  ];
}
