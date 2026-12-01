"use client";

import { Star } from "@phosphor-icons/react";
import { useEffect, useId, useState } from "react";

import { isBookmarked, listPlaces, type PlaceMemory } from "@/lib/places/memory";
import type { PlaceHit } from "@/lib/places/search";

interface PlaceChoice {
  name: string;
  lat: number;
  lng: number;
}

export function DestinationField({
  name,
  memory,
  onActivate,
  onSelect,
  onToggle,
}: {
  name: string;
  memory: PlaceMemory;
  onActivate: () => void;
  onSelect: (place: PlaceChoice) => void;
  onToggle: (place: PlaceChoice) => void;
}) {
  const listId = useId();
  const [draft, setDraft] = useState(name);
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const query = open ? draft : name;
  const searchingQuery = open && draft.trim() !== "" && draft.trim() !== name.trim();
  const stored = listPlaces(memory, searchingQuery ? draft : "");

  useEffect(() => {
    if (!open || !searchingQuery) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      setSearchFailed(false);
      const params = new URLSearchParams({ q: draft.trim() });
      fetch(`/api/places?${params}`, { signal: controller.signal, cache: "no-store" })
        .then(async (response) => {
          const body = (await response.json()) as { places?: PlaceHit[] };
          if (!response.ok) {
            throw new Error("search");
          }
          setHits(body.places ?? []);
        })
        .catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") {
            return;
          }
          setHits([]);
          setSearchFailed(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setSearching(false);
          }
        });
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [draft, open, searchingQuery]);

  function choose(place: PlaceChoice) {
    onSelect(place);
    setDraft(place.name);
    setOpen(false);
    setHits([]);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.repeat) {
      return;
    }
    event.preventDefault();
    const first = hits[0] ?? stored.bookmarks[0] ?? stored.recent[0];
    if (first) {
      choose(first);
    }
  }

  const showSearch = searchingQuery;
  const emptySearch = showSearch && !searching && hits.length === 0;

  return (
    <div
      className="place-field"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <label className="place-input-row">
        <span className="place-caption">目的地</span>
        <input
          className="place-input"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          placeholder="搜尋地點、車站或大廈"
          value={query}
          onFocus={() => {
            onActivate();
            setDraft(name);
            setOpen(true);
          }}
          onChange={(event) => {
            setDraft(event.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
      </label>
      {open ? (
        <div className="place-menu" id={listId}>
          <PlaceGroup
            label="常用地點"
            places={stored.bookmarks}
            memory={memory}
            onSelect={choose}
            onToggle={onToggle}
          />
          <PlaceGroup
            label="最近去過"
            places={stored.recent}
            memory={memory}
            onSelect={choose}
            onToggle={onToggle}
          />
          {showSearch ? (
            <section className="place-group" aria-label="搜尋結果">
              <p className="place-label">搜尋結果</p>
              {searching ? <p className="place-status">正在搜尋地點。</p> : null}
              {emptySearch ? (
                <p className="place-status">
                  {searchFailed
                    ? "暫時搜尋不到。可再試，或在地圖上點選。"
                    : "找不到這個地點。可換一個名稱，或在地圖上點選。"}
                </p>
              ) : null}
              {hits.map((place) => (
                <PlaceRow
                  key={`${place.name}:${place.lat.toFixed(4)}:${place.lng.toFixed(4)}`}
                  place={place}
                  detail={[place.district, place.address].filter(Boolean).join(" · ")}
                  saved={isBookmarked(memory, place)}
                  onSelect={choose}
                  onToggle={onToggle}
                />
              ))}
            </section>
          ) : null}
          {!showSearch && stored.bookmarks.length === 0 && stored.recent.length === 0 ? (
            <p className="place-status">輸入地名，或在地圖上點選。選定後可加入常用地點。</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PlaceGroup({
  label,
  places,
  memory,
  onSelect,
  onToggle,
}: {
  label: string;
  places: readonly PlaceChoice[];
  memory: PlaceMemory;
  onSelect: (place: PlaceChoice) => void;
  onToggle: (place: PlaceChoice) => void;
}) {
  if (places.length === 0) {
    return null;
  }
  return (
    <section className="place-group" aria-label={label}>
      <p className="place-label">{label}</p>
      {places.map((place) => (
        <PlaceRow
          key={`${place.name}:${place.lat.toFixed(4)}:${place.lng.toFixed(4)}`}
          place={place}
          saved={isBookmarked(memory, place)}
          onSelect={onSelect}
          onToggle={onToggle}
        />
      ))}
    </section>
  );
}

function PlaceRow({
  place,
  detail,
  saved,
  onSelect,
  onToggle,
}: {
  place: PlaceChoice;
  detail?: string;
  saved: boolean;
  onSelect: (place: PlaceChoice) => void;
  onToggle: (place: PlaceChoice) => void;
}) {
  return (
    <div className="place-row">
      <button type="button" className="place-pick" onClick={() => onSelect(place)}>
        <span className="place-name">{place.name}</span>
        {detail ? <span className="place-detail">{detail}</span> : null}
      </button>
      <button
        type="button"
        className={saved ? "place-star is-saved" : "place-star"}
        aria-pressed={saved}
        aria-label={saved ? `把${place.name}移出常用地點` : `把${place.name}加入常用地點`}
        onClick={() => onToggle(place)}
      >
        <Star size={18} weight={saved ? "fill" : "regular"} aria-hidden="true" />
      </button>
    </div>
  );
}
