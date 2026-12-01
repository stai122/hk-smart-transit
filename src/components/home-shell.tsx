export function HomeShell() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-6 py-20">
      <p className="text-sm font-medium text-accent">Phase 1</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">
        HK Smart Transit
      </h1>
      <p className="mt-4 max-w-prose text-lg leading-8 text-muted">
        No-ads ETAs for KMB, LWB, Citybus, MTR, and green minibuses, built to
        rank the fastest trip you can still walk to.
      </p>
      <p className="mt-10 max-w-prose text-sm leading-6 text-muted">
        Live departures, nearby stops, and journey planning are not connected
        in this phase.
      </p>
    </main>
  );
}
