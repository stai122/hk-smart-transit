"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ArrowClockwise, Crosshair, MapPin, Warning } from "@phosphor-icons/react";

import type { GeoPoint, NearbyStop, Operator, PlanApiResponse, RealtimeDeparture } from "@/lib/types";
import {
  formatWalkDistance,
  formatWalkMinutes,
  walkApproach,
} from "@/lib/maps/navigate";
import {
  LIVE_REFRESH_MS,
  PLAN_DEBOUNCE_MS,
  liveRefreshAction,
  mergeAbortSignals,
} from "@/lib/planner/refresh";

import { DepartureScreen } from "./departure-screen";
import { EtaRow, etaWarningFromTags } from "./eta-row";
import { NavigateLink } from "./navigate-link";
import { OperatorBadge } from "./operator-badge";
import { serviceName } from "./operators";
import { placeName } from "./place";
import { readMapPoint } from "./points";
import { departureWarning, journeyMap, journeyTimeline, stopPinId } from "./selection";
import { StopTimeline } from "./stop-timeline";
import type { MapPin as StopPin } from "./transit-map";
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

function soonestDeparture(stop: NearbyStop): RealtimeDeparture | null {
  return (
    [...stop.departures].sort((left, right) => (left.etaMin ?? 1e9) - (right.etaMin ?? 1e9))[0] ??
    null
  );
}

export function PlannerApp() {
  const [mode, setMode] = useState<Endpoint>("origin");
  const [screen, setScreen] = useState<Screen>("plan");
  const [origin, setOrigin] = useState<GeoPoint | null>(null);
  const [destination, setDestination] = useState<GeoPoint | null>(null);
  const [stops, setStops] = useState<NearbyStop[]>([]);
  const [stopsSample, setStopsSample] = useState(false);
  const [pickedStopId, setPickedStopId] = useState<string | null>(null);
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
          const body = (await response.json()) as {
            stops?: NearbyStop[];
            error?: string;
            sample?: boolean;
          };
          if (!response.ok) {
            throw new Error(body.error ?? "Nearby stops could not be loaded.");
          }
          setStops(body.stops ?? []);
          setStopsSample(body.sample === true);
          setStopsNote(null);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          setStops([]);
          setStopsSample(false);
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
  const visibleStops = useMemo(() => (origin ? stops : []), [origin, stops]);
  const journeys = visiblePlan?.journeys ?? [];
  const selected = journeys.find((item) => item.journey.id === selectedId) ?? journeys[0] ?? null;
  const started = startedId
    ? (journeys.find((item) => item.journey.id === startedId) ?? null)
    : (journeys[0] ?? null);
  const departStopId =
    screen === "depart" && started?.geometry[0] && started.journey.legs[0]
      ? stopPinId(started.journey.legs[0].operator, started.geometry[0].boardStopId)
      : null;
  const activeStopId = departStopId ?? pickedStopId;
  const drawn = useMemo(
    () => journeyMap(screen === "depart" ? started : selected),
    [screen, started, selected],
  );
  const timeline = useMemo(() => (selected ? journeyTimeline(selected) : []), [selected]);
  const pins = useMemo(() => {
    const byId = new Map<string, StopPin>();
    for (const stop of visibleStops) {
      const next = soonestDeparture(stop);
      byId.set(stopPinId(stop.operator, stop.stopId), {
        id: stopPinId(stop.operator, stop.stopId),
        operator: stop.operator,
        route: next?.route ?? null,
        name: placeName(stop.name),
        location: stop.location,
      });
    }
    return [...byId.values()];
  }, [visibleStops]);
  const picked = useMemo(() => {
    if (!activeStopId) {
      return null;
    }
    return (
      pins.find((pin) => pin.id === activeStopId) ??
      drawn?.pins.find((pin) => pin.id === activeStopId) ??
      timeline.find((stop) => stop.id === activeStopId) ??
      null
    );
  }, [activeStopId, pins, drawn, timeline]);
  const walk = useMemo(
    () => (origin && picked ? { from: origin, to: picked.location } : null),
    [origin, picked],
  );
  const walkLabel = walk ? walkApproach(walk.from, walk.to) : null;
  const walkChip =
    walkLabel === null
      ? null
      : walkLabel.distanceMeters < 30
        ? "已在此站附近"
        : `${formatWalkDistance(walkLabel.distanceMeters)} · 步行 ${formatWalkMinutes(walkLabel.walkMin)}`;
  const mapWalk = walkLabel && walkLabel.distanceMeters >= 30 ? walk : null;
  const frame = useMemo(() => {
    const farEnough = walk ? walkApproach(walk.from, walk.to).distanceMeters >= 30 : false;
    if (screen === "plan" && walk && farEnough) {
      return [walk.from, walk.to];
    }
    return [
      ...(origin ? [origin] : []),
      ...(destination ? [destination] : []),
      ...(drawn?.pins.map((pin) => pin.location) ?? []),
    ];
  }, [screen, walk, origin, destination, drawn]);

  function pick(point: GeoPoint) {
    if (mode === "origin") {
      setOrigin(point);
      setMode("destination");
      setSelectedId(null);
      setPickedStopId(null);
      return;
    }
    setDestination(point);
    setSelectedId(null);
    setPickedStopId(null);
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
        setPickedStopId(null);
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
    setPickedStopId(null);
  }

  const alert = visibleError ?? (settled ? refreshNote : null) ?? locateError;
  const firstLeg = selected?.journey.legs[0];
  const legend: Operator[] = ["KMB", "LWB", "CTB", "GMB", "MTR"];
  const signal = visiblePlan?.sample || stopsSample ? "sample" : "live";
  const detailStop = timeline.find((stop) => stop.id === pickedStopId) ?? timeline[0] ?? null;

  return (
    <div className="planner">
      <div className="map-pane">
        <div className="map-stage">
          <TransitMap
            origin={origin}
            destination={destination}
            stops={pins}
            journey={drawn}
            selectedStopId={activeStopId}
            walk={mapWalk}
            frame={frame}
            onPick={screen === "plan" ? pick : undefined}
            onSelectStop={setPickedStopId}
          />
          {walkChip ? <p className="walk-chip">{walkChip}</p> : null}
        </div>
        <ul className="legend" aria-label="Operators">
          {legend.map((operator) => (
            <li key={operator}>
              <OperatorBadge operator={operator} />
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
            generatedAt={visiblePlan?.generatedAt ?? null}
            refreshing={refreshing}
            sample={visiblePlan?.sample === true}
            missing={settled && !started}
            onBack={backToTrips}
            onHighlightStop={setPickedStopId}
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
                  ? "Tap the map to set where you are, or a stop to walk there."
                  : "Tap the map to set where you are going, or a stop to walk there."}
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
                  const leg = item.journey.legs[0];
                  const shape = item.geometry[0];
                  const current = item.journey.id === selected?.journey.id;
                  if (!leg) {
                    return null;
                  }
                  return (
                    <li key={item.journey.id} className="route-card">
                      <EtaRow
                        operator={leg.operator}
                        route={leg.route}
                        destination={placeName(leg.destinationLabel) || placeName(shape?.alightName)}
                        stopName={shape ? placeName(shape.boardName) : ""}
                        etaMin={leg.catchableEtaMin}
                        signal={signal}
                        warning={etaWarningFromTags(item.journey.tags)}
                        pressed={current}
                        onSelect={() => setSelectedId(item.journey.id)}
                      />
                      {item.journey.legs.slice(1).map((extra, index) => {
                        const extraShape = item.geometry[index + 1];
                        return (
                          <EtaRow
                            key={`${item.journey.id}:leg:${index + 1}`}
                            operator={extra.operator}
                            route={extra.route}
                            destination={placeName(extra.destinationLabel) || placeName(extraShape?.alightName)}
                            stopName={extraShape ? placeName(extraShape.boardName) : "轉車"}
                            etaMin={extra.catchableEtaMin}
                            signal={signal}
                            warning={etaWarningFromTags(extra.tags)}
                          />
                        );
                      })}
                      <WarningTags tags={item.journey.tags} />
                      {current && detailStop ? (
                        <div className="route-detail">
                          <StopTimeline
                            stops={timeline}
                            selectedId={pickedStopId}
                            onSelect={(stop) => setPickedStopId(stop.id)}
                          />
                          <NavigateLink
                            destination={detailStop.location}
                            stopName={detailStop.name}
                            onHighlight={() => setPickedStopId(detailStop.id)}
                          />
                          <p className="walk-hint">地圖虛線是步行方向。按鈕會開啟 Google 地圖步行路線。</p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {visibleStops.length > 0 ? (
                <section className="nearby" aria-label="附近車站">
                  <h2>附近車站</h2>
                  <ul>
                    {visibleStops.map((stop) => {
                      const id = stopPinId(stop.operator, stop.stopId);
                      const open = id === pickedStopId;
                      const next = soonestDeparture(stop);
                      return (
                        <li key={id}>
                          <button
                            type="button"
                            className="nearby-stop"
                            aria-pressed={open}
                            onClick={() => setPickedStopId(open ? null : id)}
                          >
                            <OperatorBadge operator={stop.operator} route={next?.route ?? null} />
                            <span className="nearby-copy">
                              <span className="stop-name">{placeName(stop.name)}</span>
                              <span className="stop-meta">步行 {formatWalkMinutes(stop.walkToStopMin)}</span>
                            </span>
                          </button>
                          {open ? (
                            <div className="nearby-etas">
                              {stop.departures.length === 0 ? <p className="status">暫無到站</p> : null}
                              {stop.departures.map((row, index) => (
                                <EtaRow
                                  key={`${id}:${row.seq}:${index}`}
                                  operator={row.operator}
                                  route={row.route}
                                  destination={placeName(row.destination)}
                                  stopName={placeName(stop.name)}
                                  etaMin={row.etaMin}
                                  signal={row.etaMin === null ? null : signal}
                                  warning={departureWarning(row)}
                                />
                              ))}
                              <NavigateLink
                                destination={stop.location}
                                stopName={placeName(stop.name)}
                                onHighlight={() => setPickedStopId(id)}
                              />
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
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
