"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowClockwise, ArrowsLeftRight, Crosshair, PersonSimpleWalk, Warning } from "@phosphor-icons/react";

import type { GeoPoint, NearbyStop, Operator, PlanApiResponse, PlannedJourney, RealtimeDeparture } from "@/lib/types";
import { routeIdentityKey } from "@/lib/types";
import { INDEX_NOT_READY } from "@/lib/api/messages";
import {
  passengerPoint,
  shouldCommitLiveOrigin,
  trackLiveFix,
  type LiveFailure,
  type LiveFix,
} from "@/lib/maps/locate";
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
import { GpsStatus } from "./gps-status";
import { NavigateLink } from "./navigate-link";
import { OperatorBadge } from "./operator-badge";
import { OPERATOR_LABEL, serviceName } from "./operators";
import { placeName } from "./place";
import { readMapPoint } from "./points";
import { departureWarning, journeyMap, journeyTimeline, stopPinId } from "./selection";
import { StopTimeline } from "./stop-timeline";
import type { MapPin as StopPin } from "./transit-map";

const TransitMap = dynamic(
  () => import("./transit-map").then((module) => module.TransitMap),
  {
    ssr: false,
    loading: () => <div className="map-fallback">正在載入地圖</div>,
  },
);

type Endpoint = "origin" | "destination";
type Screen = "plan" | "depart";

const OPERATORS: Operator[] = ["KMB", "LWB", "CTB", "GMB", "MTR"];

function clock(iso: string): string {
  return /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? iso;
}

function shownProblem(message: string): string {
  if (message === INDEX_NOT_READY) {
    return "車站資料尚未就緒，請稍後再試。";
  }
  return "暫時未能載入，請再試。";
}

function freshness(refreshing: boolean, updated: string | null): string {
  if (refreshing) {
    return "正在更新班次。";
  }
  if (updated) {
    return `每 30 秒更新。已更新 ${updated}。`;
  }
  return "每 30 秒更新。";
}

function soonestDeparture(stop: NearbyStop): RealtimeDeparture | null {
  return (
    [...stop.departures].sort((left, right) => (left.etaMin ?? 1e9) - (right.etaMin ?? 1e9))[0] ??
    null
  );
}

function etaText(minutes: readonly (number | null)[]): string | null {
  const labels = minutes
    .filter((minute): minute is number => minute !== null && Number.isFinite(minute))
    .map((minute) => formatWalkMinutes(minute).replace(/ 分鐘$/, ""));
  if (labels.length === 0) {
    return null;
  }
  return `${labels.join("、")} 分鐘`;
}

interface DepartureLine {
  row: RealtimeDeparture;
  etas: number[];
}

function linesAtStop(stop: NearbyStop): DepartureLine[] {
  const lines = new Map<string, DepartureLine>();
  for (const row of stop.departures) {
    const key = routeIdentityKey(row.route);
    const existing = lines.get(key);
    if (existing) {
      if (row.etaMin !== null) {
        existing.etas.push(row.etaMin);
      }
      continue;
    }
    lines.set(key, { row, etas: row.etaMin === null ? [] : [row.etaMin] });
  }
  return [...lines.values()];
}

interface JourneyGroup {
  key: string;
  name: string;
  walkMin: number;
  items: PlannedJourney[];
}

function journeyGroups(items: readonly PlannedJourney[]): JourneyGroup[] {
  const groups: JourneyGroup[] = [];
  for (const item of items) {
    const leg = item.journey.legs[0];
    const shape = item.geometry[0];
    if (!leg || !shape) {
      continue;
    }
    const key = `${leg.operator}:${shape.boardStopId}`;
    const existing = groups.find((group) => group.key === key);
    if (existing) {
      existing.items.push(item);
      continue;
    }
    groups.push({
      key,
      name: placeName(shape.boardName),
      walkMin: item.journey.walkToStopMin,
      items: [item],
    });
  }
  return groups;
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
  const [stopsNote, setStopsNote] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [retry, setRetry] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [liveFix, setLiveFix] = useState<LiveFix | null>(null);
  const [gpsFailure, setGpsFailure] = useState<LiveFailure | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsFollow, setGpsFollow] = useState(false);
  const [hiddenOps, setHiddenOps] = useState<ReadonlySet<Operator>>(() => new Set());
  const gpsFollowRef = useRef(false);
  const anchoredRef = useRef(false);
  const stopTrackingRef = useRef<(() => void) | null>(null);
  const pointKey =
    origin && destination
      ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)},${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`
      : null;

  useEffect(() => {
    return () => {
      stopTrackingRef.current?.();
    };
  }, []);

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
            throw new Error(body.error ?? "附近車站暫時載入不到。");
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
          setStopsNote("附近車站暫時載入不到。");
        });
    }, PLAN_DEBOUNCE_MS);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [origin, retry]);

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
              "error" in body && body.error ? body.error : "暫時未能載入行程，請再試。",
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
          const message = error instanceof Error ? error.message : "";
          if (reason === "replace") {
            setPlan(null);
            setPlanKey(key);
            setPlanError(shownProblem(message));
          } else {
            setRefreshNote("即時班次暫時更新不到，仍顯示上次的時間。");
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
  const operatorShown = (operator: Operator) => !hiddenOps.has(operator);
  const visibleStops = useMemo(
    () => (origin ? stops.filter((stop) => !hiddenOps.has(stop.operator)) : []),
    [origin, stops, hiddenOps],
  );
  const allJourneys = visiblePlan?.journeys ?? [];
  const journeys = allJourneys.filter((item) =>
    item.journey.legs.some((leg) => !hiddenOps.has(leg.operator)),
  );
  const focused = journeys.find((item) => item.journey.id === selectedId) ?? journeys[0] ?? null;
  const started = startedId
    ? (allJourneys.find((item) => item.journey.id === startedId) ?? null)
    : (journeys[0] ?? null);
  const departStopId =
    screen === "depart" && started?.geometry[0] && started.journey.legs[0]
      ? stopPinId(started.journey.legs[0].operator, started.geometry[0].boardStopId)
      : null;
  const focusedBoardId =
    focused?.geometry[0] && focused.journey.legs[0]
      ? stopPinId(focused.journey.legs[0].operator, focused.geometry[0].boardStopId)
      : null;
  const activeStopId = pickedStopId ?? departStopId ?? focusedBoardId;
  const drawn = journeyMap(screen === "depart" ? started : focused);
  const timeline = focused ? journeyTimeline(focused) : [];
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
  const picked = !activeStopId
    ? null
    : (pins.find((pin) => pin.id === activeStopId) ??
      drawn?.pins.find((pin) => pin.id === activeStopId) ??
      timeline.find((stop) => stop.id === activeStopId) ??
      null);
  const passenger = passengerPoint({ origin, live: liveFix, follow: gpsFollow });
  const navigateFrom = liveFix ? { lat: liveFix.lat, lng: liveFix.lng } : null;
  const walk = passenger && picked ? { from: passenger, to: picked.location } : null;
  const walkLabel = walk ? walkApproach(walk.from, walk.to) : null;
  const walkChip =
    walkLabel === null
      ? null
      : walkLabel.distanceMeters < 30
        ? "已在此站附近"
        : `${formatWalkDistance(walkLabel.distanceMeters)} · 步行 ${formatWalkMinutes(walkLabel.walkMin)}`;
  const mapWalk = walkLabel && walkLabel.distanceMeters >= 30 ? walk : null;
  const farEnough =
    origin && picked ? walkApproach(origin, picked.location).distanceMeters >= 30 : false;
  const frameKey = [
    screen,
    farEnough ? "walk" : "ends",
    origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : "",
    destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : "",
    picked ? `${picked.location.lat.toFixed(5)},${picked.location.lng.toFixed(5)}` : "",
    drawn?.paths
      .flatMap((path) => path.points)
      .map((point) => `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`)
      .join(";") ?? "",
  ].join("|");
  const frame = useMemo(() => {
    const route = drawn?.paths.flatMap((path) => path.points) ?? [];
    if (screen === "plan" && origin && picked && farEnough && route.length === 0) {
      return [origin, picked.location];
    }
    return [
      ...(origin ? [origin] : []),
      ...(destination ? [destination] : []),
      ...route,
      ...(route.length === 0 ? (drawn?.pins.map((pin) => pin.location) ?? []) : []),
    ];
    // The coordinate key is the frame. Object identity of the same places must not refit the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey]);

  function followGps(next: boolean) {
    gpsFollowRef.current = next;
    setGpsFollow(next);
  }

  function pick(point: GeoPoint) {
    if (mode === "origin") {
      followGps(false);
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
    if (locating) {
      return;
    }
    stopTrackingRef.current?.();
    setLocating(true);
    setGpsFailure(null);
    followGps(true);
    anchoredRef.current = false;
    stopTrackingRef.current = trackLiveFix({
      onFix(fix) {
        setLiveFix(fix);
        setGpsFailure(null);
        setLocating(false);
        if (!gpsFollowRef.current) {
          return;
        }
        const snap = !anchoredRef.current;
        anchoredRef.current = true;
        setOrigin((current) => {
          if (!shouldCommitLiveOrigin(current, fix, snap)) {
            return current;
          }
          return { lat: fix.lat, lng: fix.lng };
        });
        if (snap) {
          setMode("destination");
          setSelectedId(null);
          setPickedStopId(null);
        }
      },
      onError(failure) {
        setGpsFailure(failure);
        setLocating(false);
      },
    });
  }

  function swapEnds() {
    followGps(false);
    const nextOrigin = destination;
    const nextDestination = origin;
    setOrigin(nextOrigin);
    setDestination(nextDestination);
    if (!nextOrigin) {
      setMode("origin");
    } else if (!nextDestination) {
      setMode("destination");
    }
    setSelectedId(null);
    setPickedStopId(null);
  }

  function toggleOperator(operator: Operator) {
    setHiddenOps((current) => {
      const next = new Set(current);
      if (next.has(operator)) {
        next.delete(operator);
      } else {
        next.add(operator);
      }
      return next;
    });
    setSelectedId(null);
    setPickedStopId(null);
  }

  function startTrip() {
    if (!focused) {
      return;
    }
    setStartedId(focused.journey.id);
    setScreen("depart");
  }

  function backToTrips() {
    setScreen("plan");
    setStartedId(null);
    setPickedStopId(null);
  }

  const alert = visibleError ?? (settled ? refreshNote : null) ?? stopsNote;
  const firstLeg = focused?.journey.legs[0];
  const showingSample = visiblePlan?.sample === true || (stopsSample && !visiblePlan);
  const originLabel = !origin || gpsFollow ? "目前位置" : "已選起點";
  const destinationLabel = destination ? "已選目的地" : "點地圖選目的地";
  const operatorsHidden = hiddenOps.size === OPERATORS.length;
  const filteredEmpty = !operatorsHidden && allJourneys.length > 0 && journeys.length === 0;

  return (
    <div className="planner">
      <div className="map-pane">
        <div className="map-stage">
          <TransitMap
            origin={origin}
            destination={destination}
            originIsLive={gpsFollow && liveFix !== null}
            liveFix={liveFix}
            navigateFrom={navigateFrom}
            stops={drawn ? [] : pins}
            journey={drawn}
            selectedStopId={activeStopId}
            walk={mapWalk}
            frame={frame}
            onPick={screen === "plan" ? pick : undefined}
            onSelectStop={setPickedStopId}
          />
          {walkChip ? <p className="walk-chip">{walkChip}</p> : null}
          <GpsStatus fix={liveFix} failure={gpsFailure} />
          <button
            type="button"
            className="locate-fab"
            onClick={locate}
            aria-label={locating ? "正在定位" : "使用目前位置"}
            aria-busy={locating}
          >
            {locating ? (
              <span className="locate-spin" aria-hidden="true" />
            ) : (
              <Crosshair size={22} weight="bold" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <section className="panel" aria-label={screen === "depart" ? "這程車" : "行程"}>
        <header className="panel-head">
          <h1>HK Smart Transit</h1>
        </header>
        {screen === "depart" ? (
          <DepartureScreen
            item={started}
            generatedAt={visiblePlan?.generatedAt ?? null}
            refreshing={refreshing}
            sample={visiblePlan?.sample === true}
            missing={settled && !started}
            navigateFrom={navigateFrom}
            selectedStopId={pickedStopId}
            onBack={backToTrips}
            onHighlightStop={setPickedStopId}
          />
        ) : (
          <>
            <div className="od-bar" role="group" aria-label="起點與終點">
              <button
                type="button"
                className={origin ? "od-end" : "od-end is-empty"}
                aria-pressed={mode === "origin"}
                aria-label={origin ? `起點：${originLabel}` : "起點：目前位置，點地圖或使用定位"}
                onClick={() => setMode("origin")}
              >
                <span className="od-text">{originLabel}</span>
              </button>
              <button type="button" className="od-swap" aria-label="對調起點與終點" onClick={swapEnds}>
                <ArrowsLeftRight size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className={destination ? "od-end" : "od-end is-empty"}
                aria-pressed={mode === "destination"}
                aria-label={destination ? "終點：已選目的地" : "終點：點地圖選目的地"}
                onClick={() => setMode("destination")}
              >
                <span className="od-text">{destinationLabel}</span>
              </button>
            </div>
            {visiblePlan || showingSample || loading ? (
              <div className="status-row">
                {visiblePlan ? (
                  <span className="status-pill">
                    <PersonSimpleWalk size={16} aria-hidden="true" />
                    全程步行 {formatWalkMinutes(visiblePlan.walkOnlyMin)}
                  </span>
                ) : null}
                {showingSample ? <span className="status-pill status-pill-sample">樣本</span> : null}
                {loading ? <span className="status-pill">正在規劃</span> : null}
              </div>
            ) : null}
            <div className="op-filters" role="group" aria-label="營運商">
              {OPERATORS.map((operator) => {
                const shown = operatorShown(operator);
                return (
                  <button
                    key={operator}
                    type="button"
                    className="op-filter"
                    aria-pressed={shown}
                    aria-label={shown ? `顯示${OPERATOR_LABEL[operator]}` : `隱藏${OPERATOR_LABEL[operator]}`}
                    onClick={() => toggleOperator(operator)}
                  >
                    <span aria-hidden="true">
                      <OperatorBadge operator={operator} />
                    </span>
                  </button>
                );
              })}
            </div>
            {alert ? (
              <div className="alert" role="alert">
                <Warning size={18} aria-hidden="true" />
                <p>{alert}</p>
                {visibleError || refreshNote || stopsNote ? (
                  <button type="button" onClick={() => setRetry((count) => count + 1)}>
                    <ArrowClockwise size={16} aria-hidden="true" />
                    再試一次
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="results" aria-busy={loading || refreshing}>
              {loading ? <p className="status">正在查看仍趕得及的班次。</p> : null}
              {!loading && !origin ? <p className="status">請先設定起點，以查看附近車站。</p> : null}
              {!loading && origin && !destination ? (
                <p className="status">
                  {visibleStops.length > 0
                    ? `附近有 ${visibleStops.length} 個車站。請設定目的地。`
                    : "請設定目的地以規劃行程。"}
                </p>
              ) : null}
              {!loading && operatorsHidden ? <p className="status">請選擇最少一個營運商。</p> : null}
              {!loading && filteredEmpty ? <p className="status">沒有符合所選營運商的班次。</p> : null}
              {!loading && visiblePlan && journeys.length === 0 && !operatorsHidden && !filteredEmpty ? (
                <p className="status">
                  沒有趕得及步行抵達的班次。
                  {visiblePlan.omitted.miss > 0 ? "較早的班次因步行時間來不及，已略過。" : ""}
                </p>
              ) : null}
              {visiblePlan && visiblePlan.errors.length > 0 && journeys.length > 0 ? (
                <p className="status">部分即時班次未返回，以下顯示已取得的時間。</p>
              ) : null}
              <div className="journeys">
                {journeyGroups(journeys).map((group) => (
                  <section key={group.key} className="stop-card" aria-label={group.name}>
                    <header className="stop-card-head">
                      <h2>{group.name}</h2>
                      <p className="walk-corner">
                        <PersonSimpleWalk size={16} aria-hidden="true" />
                        {formatWalkMinutes(group.walkMin)}
                      </p>
                    </header>
                    {group.items.map((item) => {
                      const leg = item.journey.legs[0];
                      const shape = item.geometry[0];
                      const open = item.journey.id === focused?.journey.id;
                      if (!leg) {
                        return null;
                      }
                      const boardId = shape ? stopPinId(leg.operator, shape.boardStopId) : null;
                      return (
                        <div key={item.journey.id} className="route-card">
                          <EtaRow
                            density="inline"
                            operator={leg.operator}
                            route={leg.route}
                            destination={placeName(leg.destinationLabel) || placeName(shape?.alightName)}
                            etaMin={leg.catchableEtaMin}
                            signal={visiblePlan?.sample || stopsSample ? "sample" : "live"}
                            warning={etaWarningFromTags(item.journey.tags)}
                            pressed={open}
                            onSelect={() => {
                              setSelectedId(item.journey.id);
                              setPickedStopId(boardId);
                            }}
                          />
                          {item.journey.legs.slice(1).map((extra, index) => {
                            const extraShape = item.geometry[index + 1];
                            return (
                              <EtaRow
                                key={`${item.journey.id}:leg:${index + 1}`}
                                density="inline"
                                operator={extra.operator}
                                route={extra.route}
                                destination={placeName(extra.destinationLabel) || placeName(extraShape?.alightName)}
                                stopName="轉車"
                                etaMin={extra.catchableEtaMin}
                                signal={visiblePlan?.sample || stopsSample ? "sample" : "live"}
                                warning={etaWarningFromTags(extra.tags)}
                              />
                            );
                          })}
                          {open ? (
                            <div className="route-detail">
                              <StopTimeline
                                stops={timeline}
                                selectedId={activeStopId}
                                navigateFrom={navigateFrom}
                                onSelect={(stop) => setPickedStopId(stop.id)}
                              />
                              <p className="walk-hint">地圖虛線是步行方向。前往會開啟 Google 地圖步行路線。</p>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>
              {visibleStops.some((stop) => stop.departures.length > 0) ? (
                <section className="nearby" aria-label="附近車站">
                  <h2>附近車站</h2>
                  <div className="nearby-list">
                    {visibleStops.map((stop) => {
                      const id = stopPinId(stop.operator, stop.stopId);
                      const lines = linesAtStop(stop);
                      if (lines.length === 0) {
                        return null;
                      }
                      return (
                        <section key={id} className="stop-card" aria-label={placeName(stop.name)}>
                          <header className="stop-card-head">
                            <h3>{placeName(stop.name)}</h3>
                            <p className="walk-corner">
                              <PersonSimpleWalk size={16} aria-hidden="true" />
                              {formatWalkMinutes(stop.walkToStopMin)}
                            </p>
                          </header>
                          {lines.map((line) => (
                            <EtaRow
                              key={`${id}:${routeIdentityKey(line.row.route)}`}
                              density="inline"
                              operator={line.row.operator}
                              route={line.row.route}
                              destination={placeName(line.row.destination)}
                              etaMin={line.etas[0] ?? null}
                              etaText={etaText(line.etas)}
                              signal={line.etas.length === 0 ? null : stopsSample ? "sample" : "live"}
                              warning={departureWarning(line.row)}
                              pressed={id === pickedStopId}
                              onSelect={() => setPickedStopId(id === pickedStopId ? null : id)}
                            />
                          ))}
                          <NavigateLink
                            compact
                            label="前往"
                            destination={stop.location}
                            stopName={placeName(stop.name)}
                            origin={navigateFrom}
                            onHighlight={() => setPickedStopId(id)}
                          />
                        </section>
                      );
                    })}
                  </div>
                </section>
              ) : null}
            </div>
            {focused && firstLeg ? (
              <div className="start-bar">
                <p id="start-help" className="start-help">
                  {serviceName(firstLeg.route)} · 步行 {formatWalkMinutes(focused.journey.walkToStopMin)}
                </p>
                <button type="button" className="start-trip" aria-describedby="start-help" onClick={startTrip}>
                  開始這程
                </button>
                <p className="freshness" role="status" aria-atomic="true">
                  {freshness(refreshing, visiblePlan ? clock(visiblePlan.generatedAt) : null)}
                </p>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}
