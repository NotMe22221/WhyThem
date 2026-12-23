/**
 * Homepage explainer: click-to-play with captions. preload="none" so it costs nothing until a visitor presses play.
 * Files are rendered by marketing/videos/render-all.sh into public/video/.
 */
export function LandingVideo() {
  return (
    <section aria-labelledby="explainer-title">
      <h2 id="explainer-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">
        See how it works in 60 seconds
      </h2>
      <p className="mt-2 max-w-2xl text-muted">What WhyThem checks, what the report shows, and how the fix plan works. Captions included.</p>
      <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
        <video
          className="block aspect-video w-full bg-[#f3f1ec]"
          controls
          playsInline
          preload="none"
          poster="/video/whythem-explainer-poster.jpg"
          aria-describedby="explainer-title"
        >
          <source src="/video/whythem-explainer.mp4" type="video/mp4" />
          <track kind="captions" src="/video/whythem-explainer.vtt" srcLang="en" label="English" default />
        </video>
      </div>
      <p className="mt-2 text-xs text-muted">Example data for a fictional brand. Independent tool, not affiliated with any AI provider.</p>
    </section>
  );
}
