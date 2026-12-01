export default function Loading() {
  return (
    <div className="planner" aria-busy="true">
      <div className="map-fallback">正在載入地圖</div>
      <section className="panel" aria-label="行程">
        <header className="panel-head">
          <h1>HK Smart Transit</h1>
        </header>
      </section>
    </div>
  );
}
