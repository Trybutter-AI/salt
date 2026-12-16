import { askAboutHref, cardFootage, cardTitle, sceneType, type Business } from "../../lib/businesses";
import TaskPixelScene from "./TaskPixelScene";

const SHOWN = 2;

/** Two chips, and the rest in "+N", unless asked for them all. */
function ChipRow({ label, values, shown = SHOWN }: { label: string; values: string[]; shown?: number }) {
  const rest = values.slice(shown);
  return (
    <div className="datasetCardParamRow">
      <span className="datasetCardParamLabel">{label}</span>
      <div className="datasetCardChips datasetCardChipsWrap">
        {values.slice(0, shown).map((value) => (
          <span key={value} className="datasetCardChip">
            {value}
          </span>
        ))}
        {rest.length > 0 && (
          <span className="datasetCardChip datasetCardChipMore" title={rest.join(", ")} aria-label={rest.join(", ")}>
            +{rest.length}
          </span>
        )}
      </div>
    </div>
  );
}

/** A blur over a stand-in, so what is hidden never reaches the page. */
function HiddenRow({ label, standIn }: { label: string; standIn: string }) {
  return (
    <div className="datasetCardParamRow">
      <span className="datasetCardParamLabel">{label}</span>
      <span className="datasetCardParamValue datasetCardHidden" role="img" aria-label={`${label} hidden`}>
        <span aria-hidden>{standIn}</span>
      </span>
    </div>
  );
}

export default function BusinessCard({
  business,
  index = 0,
}: {
  business: Business;
  /** Position in the grid, used only to stagger the card animations. */
  index?: number;
}) {
  const scenes = business.scenes.map(sceneType);
  /* A school teaches many trades, and the range is the point. */
  const footage = cardFootage(business);
  const tasksShown = business.scenes[0] === "school" ? business.tasks.length : SHOWN;

  return (
    <div className="datasetCard">
      {footage ? (
        <div className="datasetCardArt datasetCardArt-footage">
          <video
            className="datasetCardFootage"
            src={footage.video}
            poster={footage.poster}
            aria-label={`Footage: ${footage.task}`}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
          />
          <span className="datasetCardArtLabel">{footage.task}</span>
        </div>
      ) : (
        <div className="datasetCardArt">
          <TaskPixelScene scene={scenes[0].art} seed={index} />
          <span className="datasetCardArtLabel">{business.tasks[0]}</span>
        </div>
      )}

      <h2 className="datasetCardTitle datasetCardTitleShort">{cardTitle(business)}</h2>

      <div className="datasetCardStats">
        {business.onRequest
          ? "On request · no hours yet"
          : `${business.episodes.toLocaleString("en-US")} episodes · ${business.validHours.toLocaleString("en-US")} valid hours`}
      </div>

      <div className="datasetCardParams">
        {business.onRequest ? (
          <div className="datasetCardParamRow">
            <span className="datasetCardParamLabel">Business</span>
            <span className="datasetCardParamValue">
              <span className="datasetCardTier datasetCardTier-senior">On request</span>
            </span>
          </div>
        ) : business.listings.length > 1 ? (
          <ChipRow label="Businesses" values={[String(business.listings.length)]} />
        ) : (
          <HiddenRow label="Business" standIn="Business name" />
        )}
        {business.country ? (
          <ChipRow label="Location" values={[business.country]} />
        ) : (
          <HiddenRow label="Location" standIn="Country name" />
        )}
        <ChipRow label="Scenes" values={scenes.map((s) => s.name)} />
        <ChipRow label="Tasks" values={business.tasks} shown={tasksShown} />
        <ChipRow label="Rig" values={[business.rig.view]} />
        <ChipRow label="Camera" values={business.rig.lens} />
        <ChipRow label="Audio" values={[business.rig.audio ? "Yes" : "No"]} />
      </div>

      <div className="datasetCardFooter datasetCardFooterEnd">
        <a href={askAboutHref(business)} className="datasetCardAsk">
          Ask about this →
        </a>
      </div>
    </div>
  );
}
