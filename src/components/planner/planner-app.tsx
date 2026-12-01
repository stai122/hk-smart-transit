"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ArrowClockwise, Crosshair, MapPin, Warning } from "@phosphor-icons/react";

import type {
  GeoPoint,
  NearbyStop,
  PlanApiResponse,
  PlannedJourney,
} from "@/lib/types";
import {
  LIVE_REFRESH_MS,
  PLAN_DEBOUNCE_MS,
  liveRefreshAction,
  mergeAbortSignals,
} from "@/lib/planner/refresh";

import { DepartureScreen } from "./departure-screen";
import { OPERATOR_COLOR, OPERATOR_LABEL, serviceName } from "./operators";
import { readMapPoint } from "./points";
import type { MapJourney } from "./transit-map";
import { WarningTags } from "./warnings";

const TransitMap = dynamic(
  () => import("./transit-map").then((module) => module.TransitMap),
  {
    ssr: false,
    loading: () => <div className="map-fallback">Loading the map</div>,
  },
);

type Endpoint = "origin" | "destination";
type Screen = "plan" | "depart";

function minutes(value: number): string {
  const rounded = Math.round(value);
  if (rounded < 1) {
    return "<1 min";
  }
  return `${rounded} min`;
}

function clock(iso: string): string {
  return /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? iso;
}

function duration(value: number): string {
  const rounded = Math.round(value);
  if (rounded < 1) {
    return "under a minute";
  }
  if (rounded === 1) {
    return "1 min";
  }
  return `${rounded} min`;
}

function journeyMap(journey: PlannedJourney | null): MapJourney | null {
  if (!journey) {
    return null;
  }
  return {
    id: journey.journey.id,
    paths: journey.geometry.map((leg) => leg.path),
    points: journey.geometry.flatMap((leg, index) => {
      const points = [
        {
          location: leg.board,
          label: `Board ${leg.boardName.en || leg.boardName.tc}`,
        },
      ];
      if (index === journey.geometry.length - 1) {
        points.push({
          location: leg.alight,
          label: `Alight ${leg.alightName.en || leg.alightName.tc}`,
        });
      }
      return points;
    }),
  };
}

export function PlannerApp() {
  const [mode, setMode] = useState<Endpoint>("origin");
  const [screen, setScreen] = useState<Screen>("plan");
  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [destination, setDestination] = useState<GeoPoint | null>(null);
  const [stops, setStops] = useState<NearbyStop[]>([]);
  const [plan, setPlan] = useState<PlanApiResponse | null>(null);
  const [planKey, setPlanKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [startedId, setStartedId] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [stopsNote, setStopsNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [retry, setRetry] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const pointKey =
    origin && destination
      ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)},${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
      : null;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = readMapPoint(params, "originLat", "originLng");
    const toUrl = readMapPoint(params, "destLat", "destLng");
    const openDeparture = params.get("trip") === "1";
    queueMicrotask(() => {
      if (fromUrl) {
        setOrigin(fromUrl);
        setMode("destination");
      }
      if (toUrl) {
        setDestination(toUrl);
      }
      if (openDeparture && fromUrl && toUrl) {
        setScreen("depart");
      }
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    const params = new URLSearchParams();
    if (origin) {
      params.set("originLat", origin.lat.toFixed(6));
      params.set("originLng", origin.lng.toFixed(6));
    }
    if (destination) {
      params.set("destLat", destination.lat.toFixed(6));
      params.set("destLng", destination.lng.toFixed(6));
    }
    if (screen === "depart" && origin && destination) {
      params.set("trip", "1");
    }
    const next = params.toString();
    window.history.replaceState(null, "", next ? `/?${next}` : "/");
  }, [origin, destination, hydrated, screen]);

  useEffect(() => {
    if (!origin) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        lat: String(origin.lat),
        lng: String(origin.lng),
        radiusM: "700",
        limit: "20",
      });
      fetch(`/api/nearby?${params}`, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          const body = (await response.json()) as { stops?: NearbyStop[]; error?: string };
          if (!response.ok) {
            throw new Error(body.error ?? "Nearby stops could not be loaded.");
          }
          setStops(body.stops ?? []);
          setStopsNote(null);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          setStops([]);
          setStopsNote("Nearby stops could not be loaded.");
        });
    }, PLAN_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [origin]);

  useEffect(() => {
    if (!origin || !destination || !pointKey) {
      return;
    }
    const key = pointKey;
    const from = origin;
    const to = destination;
    let disposed = false;
    let inFlight = false;
    let lastStartedAt = 0;
    let request = 0;
    let controller: AbortController | null = null;

    const load = (reason: "replace" | "refresh") => {
      if (reason === "refresh" && inFlight) {
        return;
      }
      const id = ++request;
      controller?.abort();
      const next = new AbortController();
      controller = next;
      const signal = mergeAbortSignals([next.signal, AbortSignal.timeout(20_000)]);
      inFlight = true;
      lastStartedAt = Date.now();
      if (reason === "replace") {
        setPlanKey(null);
        setRefreshNote(null);
      } else {
        setRefreshing(true);
      }
      const params = new URLSearchParams({
        originLat: String(from.lat),
        originLng: String(from.lng),
        destLat: String(to.lat),
        destLng: String(to.lng),
      });
      fetch(`/api/plan?${params}`, { signal, cache: "no-store" })
        .then(async (response) => {
          const body = (await response.json()) as PlanApiResponse | { error?: string };
          if (!response.ok || !("journeys" in body)) {
            throw new Error(
              "error" in body && body.error ? body.error : "The plan could not be loaded.",
            );
          }
          if (disposed || id !== request) {
            return;
          }
          setPlan(body);
          setPlanKey(key);
          setPlanError(null);
          setRefreshNote(null);
        })
        .catch((error: unknown) => {
          if (disposed || id !== request) {
            return;
          }
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          const message =
            error instanceof Error ? error.message : "The plan could not be loaded. Try again.";
          if (reason === "replace") {
            setPlan(null);
            setPlanKey(key);
            setPlanError(message);
          } else {
            setRefreshNote("Live times could not be refreshed. Showing the last times that loaded.");
          }
        })
        .finally(() => {
          if (id === request) {
            inFlight = false;
          }
          if (!disposed && id === request) {
            setRefreshing(false);
          }
        });
    };

    const debounceTimer = window.setTimeout(() => load("replace"), PLAN_DEBOUNCE_MS);
    const intervalTimer = window.setInterval(() => {
      const action = liveRefreshAction({
        hidden: document.hidden,
        inFlight,
        elapsedMs: Date.now() - lastStartedAt,
        reason: "interval",
      });
      if (action === "fetch") {
        load("refresh");
      }
    }, LIVE_REFRESH_MS);
    const onVisible = () => {
      const action = liveRefreshAction({
        hidden: document.hidden,
        inFlight,
        elapsedMs: Date.now() - lastStartedAt,
        reason: "visible",
      });
      if (action === "fetch") {
        load("refresh");
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      disposed = true;
      controller?.abort();
      window.clearTimeout(debounceTimer);
      window.clearInterval(intervalTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [origin, destination, pointKey, retry]);

  const settled = pointKey !== null && planKey === pointKey;
  const visiblePlan = settled ? plan : null;
  const visibleError = settled ? planError : null;
  const loading = pointKey !== null && !settled;
  const visibleStops = origin ? stops : [];
  const journeys = visiblePlan?.journeys ?? [];
  const selected = journeys.find((item) => item.journey.id === selectedId) ?? journeys[0] ?? null;
  const started = startedId
    ? (journeys.find((item) => item.journey.id === startedId) ?? null)
    : (journeys[0] ?? null);
  const drawn = useMemo(
    () => journeyMap(screen === "depart" ? started : selected),
    [screen, started, selected],
  );

  function pick(point: GeoPoint) {
    if (mode === "origin") {
      setOrigin(point);
      setMode("destination");
      setSelectedId(null);
      return;
    }
    setDestination(point);
    setSelectedId(null);
  }

  function locate() {
    if (!navigator.geolocation) {
      setLocateError("Location is unavailable. Tap the map to set where you are.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setOrigin({ lat: position.coords.latitude, lng: position.coords.longitude });
        setMode("destination");
        setLocateError(null);
        setSelectedId(null);
      },
      () => {
        setLocateError("Location is unavailable. Tap the map to set where you are.");
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    );
  }

  function startTrip() {
    if (!selected) {
      return;
    }
    setStartedId(selected.journey.id);
    setScreen("depart");
  }

  function backToTrips() {
    setScreen("plan");
    setStartedId(null);
  }

  const alert = visibleError ?? (settled ? refreshNote : null) ?? locateError;
  const firstLeg = selected?.journey.legs[0];

  return (
    <div className="planner">
      <div className="map-pane">
        <div className="map-stage">
          <TransitMap
            origin={origin}
            destination={destination}
            stops={visibleStops}
            journey={drawn}
            onPick={screen === "plan" ? pick : undefined}
          />
        </div>
        <ul className="legend" aria-label="Operators">
          {(Object.keys(OPERATOR_LABEL) as (keyof typeof OPERATOR_LABEL)[]).map((operator) => (
            <li key={operator}>
              <span className="swatch" style={{ background: OPERATOR_COLOR[operator] }} aria-hidden="true" />
              {OPERATOR_LABEL[operator]}
            </li>
          ))}
        </ul>
      </div>
      <section className="panel" aria-label={screen === "depart" ? "This trip" : "Journey plan"}>
        <header className="panel-head">
          <h1>HK Smart Transit</h1>
          {screen === "plan" ? <p>The fastest trip you can still walk to.</p> : null}
        </header>
        {screen === "depart" ? (
          <DepartureScreen
            item={started}
            departAt={visiblePlan?.departAt ?? null}
            generatedAt={visiblePlan?.generatedAt ?? null}
            refreshing={refreshing}
            sample={visiblePlan?.sample === true}
            missing={settled && !started}
            onBack={backToTrips}
          />
        ) : (
          <>
            <div className="controls">
              <button
                type="button"
                className="choice"
                aria-pressed={mode === "origin"}
                onClick={() => setMode("origin")}
              >
                <MapPin size={18} aria-hidden="true" />
                Origin
              </button>
              <button
                type="button"
                className="choice"
                aria-pressed={mode === "destination"}
                onClick={() => setMode("destination")}
              >
                <MapPin size={18} aria-hidden="true" />
                Destination
              </button>
              <button type="button" className="choice choice-quiet" onClick={locate}>
                <Crosshair size={18} aria-hidden="true" />
                My location
              </button>
            </div>
            <p className="hint">
              {stopsNote
                ? stopsNote
                : mode === "origin"
                  ? "Tap the map, or a stop, to set where you are."
                  : "Tap the map to set where you are going."}
            </p>
            {alert ? (
              <div className="alert" role="alert">
                <Warning size={18} aria-hidden="true" />
                <p>{alert}</p>
                {visibleError || refreshNote ? (
                  <button type="button" onClick={() => setRetry((count) => count + 1)}>
                    <ArrowClockwise size={16} aria-hidden="true" />
                    Try again
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="results" aria-busy={loading || refreshing}>
              {loading ? <p className="status">Checking which trips you can still walk to.</p> : null}
              {!loading && !origin ? <p className="status">Set an origin to see nearby stops.</p> : null}
              {!loading && origin && !destination ? (
                <p className="status">
                  {visibleStops.length > 0
                    ? `${visibleStops.length} stops nearby. Set a destination to plan.`
                    : "Set a destination to plan."}
                </p>
              ) : null}
              {!loading && visiblePlan && journeys.length === 0 ? (
                <p className="status">
                  No trip you can walk to in time.
                  {visiblePlan.omitted.miss > 0
                    ? " Earlier vehicles were skipped because the walk takes longer than their arrival."
                    : ""}
                </p>
              ) : null}
              {visiblePlan?.sample ? <p className="status">Sample trips for Central and Admiralty.</p> : null}
              {visiblePlan ? (
                <p className="walk-note">Walking the whole way is about {minutes(visiblePlan.walkOnlyMin)}.</p>
              ) : null}
              {visiblePlan && visiblePlan.errors.length > 0 && journeys.length > 0 ? (
                <p className="status">
                  Some live times did not come back. The trips below use the times that did.
                </p>
              ) : null}
              <ol className="journeys">
                {journeys.map((item) => {
                  const current = item.journey.id === selected?.journey.id;
                  return (
                    <li key={item.journey.id}>
                      <button
                        type="button"
                        className="journey"
                        aria-pressed={current}
                        onClick={() => setSelectedId(item.journey.id)}
                      >
                        <span className="journey-time">
                          <strong>{minutes(item.journey.totalJourneyMin)}</strong>
                          <span>Arrive {clock(item.journey.destinationEta)}</span>
                        </span>
                        <span className="journey-body">
                          {item.journey.legs.map((leg, index) => {
                            const shape = item.geometry[index];
                            return (
                              <span key={`${item.journey.id}:${index}`} className="leg">
                                <span
                                  className="swatch"
                                  style={{ background: OPERATOR_COLOR[leg.operator] }}
                                  aria-hidden="true"
                                />
                                <span>
                                  {serviceName(leg.route)}
                                  {shape
                                    ? ` · ${shape.boardName.en || shape.boardName.tc} to ${shape.alightName.en || shape.alightName.tc}`
                                    : ""}
                                </span>
                              </span>
                            );
                          })}
                          <WarningTags tags={item.journey.tags} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
            {selected && firstLeg ? (
              <div className="start-bar">
                <p id="start-help" className="start-help">
                  {serviceName(firstLeg.route)} · walk {duration(selected.journey.walkToStopMin)}
                </p>
                <button type="button" className="start-trip" aria-describedby="start-help" onClick={startTrip}>
                  Start this trip
                </button>
                <p className="freshness" role="status" aria-atomic="true">
                  {refreshing
                    ? "Checking live times."
                    : visiblePlan
                      ? `Times refresh every 30 seconds. Updated ${clock(visiblePlan.generatedAt)}.`
                      : "Times refresh every 30 seconds."}
                </p>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
