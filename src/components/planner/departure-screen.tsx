"use client";

import { ArrowLeft, PersonSimpleWalk } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";

import type { PlannedJourney } from "@/lib/types";
import { formatWalkMinutes } from "@/lib/maps/navigate";

import { EtaRow, etaWarningFromTags } from "./eta-row";
import { NavigateLink } from "./navigate-link";
import { placeName } from "./place";
import { WarningList } from "./warnings";

interface DepartureScreenProps {
  item: PlannedJourney | null;
  generatedAt: string | null;
  refreshing: boolean;
  sample: boolean;
  missing: boolean;
  onBack: () => void;
  onHighlightStop?: (id: string) => void;
}

function walkPhrase(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded < 1) {
    return "under a minute";
  }
  if (rounded === 1) {
    return "1 min";
  }
  return `${rounded} min`;
}

function clock(iso: string): string {
  return /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? "";
}

export function DepartureScreen({
  item,
  generatedAt,
  refreshing,
  sample,
  missing,
  onBack,
  onHighlightStop,
}: DepartureScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const journeyId = item?.journey.id ?? "none";
  useEffect(() => {
    headingRef.current?.focus();
  }, [journeyId]);

  const leg = item?.journey.legs[0];
  const board = item?.geometry[0];
  const nextLeg = item?.journey.legs[1];
  const boardName = board ? placeName(board.boardName) : "the stop";
  const boardNameEn = board ? board.boardName.en || board.boardName.tc : "the stop";
  const destination = leg ? placeName(leg.destinationLabel) || placeName(board?.alightName) : "";
  const updated = generatedAt ? clock(generatedAt) : "";
  const stopId = leg && board ? `${leg.operator}:${board.boardStopId}` : null;

  return (
    <div className="departure">
      <button type="button" className="choice choice-quiet back-trip" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        Back to trips
      </button>
      {leg && item && board ? (
        <>
          <h2 ref={headingRef} tabIndex={-1} className="sr-only">
            往 {destination || boardName}，{formatWalkMinutes(leg.catchableEtaMin)}後開出
          </h2>
          <EtaRow
            operator={leg.operator}
            route={leg.route}
            destination={destination || boardName}
            stopName={boardName}
            etaMin={leg.catchableEtaMin}
            signal={sample ? "sample" : "live"}
            warning={etaWarningFromTags(leg.tags)}
          />
          {nextLeg ? (
            <EtaRow
              operator={nextLeg.operator}
              route={nextLeg.route}
              destination={placeName(nextLeg.destinationLabel) || "轉車"}
              stopName="轉車"
              etaMin={nextLeg.catchableEtaMin}
              signal={sample ? "sample" : "live"}
              warning={etaWarningFromTags(nextLeg.tags)}
            />
          ) : null}
          {sample ? <p className="status">Sample times for Central and Admiralty.</p> : null}
          <p className="freshness" role="status" aria-atomic="true">
            {refreshing
              ? "Checking live times."
              : updated
                ? `Times refresh every 30 seconds. Updated ${updated}.`
                : "Times refresh every 30 seconds."}
          </p>
          <p className="walk-line">
            <PersonSimpleWalk size={20} aria-hidden="true" />
            <span>
              {leg.operator === "MTR"
                ? `About ${walkPhrase(item.journey.walkToStopMin)} to ${boardNameEn}, including time to reach the platform.`
                : `Walk ${walkPhrase(item.journey.walkToStopMin)} to ${boardNameEn}.`}
            </span>
          </p>
          <NavigateLink
            destination={board.board}
            stopName={boardName}
            onHighlight={stopId && onHighlightStop ? () => onHighlightStop(stopId) : undefined}
          />
          <p className="walk-hint">地圖虛線是步行方向。按鈕會開啟 Google 地圖步行路線。</p>
          <WarningList tags={item.journey.tags} />
        </>
      ) : (
        <>
          <h2 ref={headingRef} tabIndex={-1} className="departure-title">
            {missing ? "This trip can no longer be caught." : "Checking this trip."}
          </h2>
          {missing ? (
            <p className="status">Go back to trips to see what you can still walk to.</p>
          ) : null}
          <p className="freshness" role="status" aria-atomic="true">
            {refreshing ? "Checking live times." : "Times refresh every 30 seconds."}
          </p>
        </>
      )}
    </div>
  );
}
