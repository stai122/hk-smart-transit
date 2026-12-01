export default function Loading() {
  return (
    <div className="planner" aria-busy="true">
      <div className="map-fallback">Loading the map</div>
      <section className="panel" aria-label="Journey plan">
        <header className="panel-head">
          <h1>HK Smart Transit</h1>
          <p>The fastest trip you can still walk to.</p>
        </header>
      </section>
    </div>
  );
}
