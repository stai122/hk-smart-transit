"use client";

import { ArrowLeft, PersonSimpleWalk } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";

import type { PlannedJourney } from "@/lib/types";
import { formatHongKongIso } from "@/lib/types";

import { serviceName } from "./operators";
import { WarningList } from "./warnings";

interface DepartureScreenProps {
  item: PlannedJourney | null;
  departAt: string | null;
  generatedAt: string | null;
  refreshing: boolean;
  sample: boolean;
  missing: boolean;
  onBack: () => void;
}

function clock(iso: string): string {
  return /T(\d{2}:\d{2})/.exec(iso)?.[1] ?? "";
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

function dueClock(departAt: string, etaMin: number): string {
  const depart = new Date(departAt);
  if (Number.isNaN(depart.getTime()) || !Number.isFinite(etaMin)) {
    return "";
  }
  return clock(formatHongKongIso(new Date(depart.getTime() + etaMin * 60_000)));
}

export function DepartureScreen({
  item,
  departAt,
  generatedAt,
  refreshing,
  sample,
  missing,
  onBack,
}: DepartureScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const journeyId = item?.journey.id ?? "none";
  useEffect(() => {
    headingRef.current?.focus();
  }, [journeyId]);

  const leg = item?.journey.legs[0];
  const board = item?.geometry[0];
  const nextLeg = item?.journey.legs[1];
  const boardName = board ? board.boardName.en || board.boardName.tc : "the stop";
  const alightName = board ? board.alightName.en || board.alightName.tc : "";
  const due = leg && departAt ? dueClock(departAt, leg.catchableEtaMin) : "";
  const updated = generatedAt ? clock(generatedAt) : "";

  return (
    <div className="departure">
      <button type="button" className="choice choice-quiet back-trip" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        Back to trips
      </button>
      {leg && item ? (
        <>
          <h2 ref={headingRef} tabIndex={-1} className="departure-title">
            Leaves in {duration(leg.catchableEtaMin)}
          </h2>
          <p className="departure-route">
            {serviceName(leg.route)} from {boardName}.
            {due ? ` Due at ${due}.` : ""}
          </p>
          {alightName ? <p className="departure-route">Get off at {alightName}.</p> : null}
          {nextLeg ? <p className="departure-route">Then {serviceName(nextLeg.route)}.</p> : null}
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
                ? `About ${duration(item.journey.walkToStopMin)} to ${boardName}, including time to reach the platform.`
                : `Walk ${duration(item.journey.walkToStopMin)} to ${boardName}.`}
            </span>
          </p>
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
