import BeforeAfterTile from './BeforeAfterTile';
import VideoTile from './VideoTile';
import { collectAreaJobs, AREA_MEDIA, publicJobNotes } from '../../lib/localEvidence';
import { useResolvedWebsiteMedia } from '../../lib/websiteMediaPositions';
import { useAreaGallery } from '../../lib/useAreaGallery';

export interface RecentJobsByAreaProps {
  areaName: string;
  section?: boolean;
  jobNotes?: string[];
}

/**
 * Renders real, area-tagged job photos/clips for an area page. Renders
 * nothing when there are none — this section must never show a placeholder
 * that implies a local job that hasn't actually happened.
 */
export default function RecentJobsByArea({ areaName, section, jobNotes = [] }: RecentJobsByAreaProps) {
  const resolved = useResolvedWebsiteMedia(AREA_MEDIA);
  const published = useAreaGallery(areaName);
  // A newly chosen job must not inherit the original photograph's location.
  const items = [...published, ...collectAreaJobs(areaName, resolved)];
  const notes = publicJobNotes(jobNotes);
  if (!items.length && !notes.length) return null;

  const gallery = items.length > 0 && (
      <div className="grid gap-6 mt-6 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,310px),1fr))]">
        {items.map((item) => {
          if (item.type === 'before-after') {
            return <BeforeAfterTile key={item.id} entry={item} placeholderLabel={item.label} />;
          }
          if (item.type === 'video') {
            return <VideoTile key={item.id} entry={item} placeholderLabel={item.label} />;
          }
          return (
            <figure
              key={item.id}
              className="rounded-2xl overflow-hidden border border-silver-200 shadow-sm bg-silver-50"
            >
              <img
                src={item.src}
                srcSet={item.srcSet}
                sizes={item.sizes}
                alt={item.alt}
                width={600}
                height={450}
                loading="lazy"
                decoding="async"
                className="w-full aspect-[4/3] object-contain block bg-navy-950"
              />
              <figcaption className="text-center text-sm font-semibold text-navy-800 py-3 px-4">
                {item.label}
              </figcaption>
            </figure>
          );
        })}
      </div>
  );
  if (section) return (
    <section className="wb-sec wb-sec--mist" aria-labelledby="wba-proof">
      <div className="wb-w">
        <h2 className="wb-h2" id="wba-proof">Our work in {areaName}</h2>
        {notes.length > 0 && <ul className="wb-list">{notes.map(note => <li key={note}>{note}</li>)}</ul>}
        {gallery && <div className="wb-legacy">{gallery}</div>}
      </div>
    </section>
  );
  return (
    <div className="mt-10">
      <h3 className="font-display text-xl md:text-2xl font-bold text-navy-900 mb-4">
        Recent jobs in {areaName}
      </h3>
      {gallery}
    </div>
  );
}
