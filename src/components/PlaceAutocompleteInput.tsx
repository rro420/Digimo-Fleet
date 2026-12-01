import React, { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Navigation } from 'lucide-react';

export interface SelectedLocation {
  address: string;
  lat: number;
  lng: number;
}

interface PlaceAutocompleteInputProps {
  label: string;
  placeholder: string;
  value: SelectedLocation | null;
  onSelect: (loc: SelectedLocation) => void;
  id: string;
}

const INTERNAL_CAMPUS_SITES: SelectedLocation[] = [
  { address: 'Digimo HQ · Building A', lat: 37.7897, lng: -122.3972 },
  { address: 'West Campus · Studio 4', lat: 37.7689, lng: -122.4312 },
  { address: 'North Site · Innovation Annex', lat: 37.8044, lng: -122.4158 },
  { address: 'South Warehouse · Receiving Bay 3', lat: 37.7618, lng: -122.3924 },
  { address: 'Regional Hub · Bay Terminal', lat: 37.7749, lng: -122.4194 },
];

interface PlacePredictionSuggestion {
  placePrediction?: {
    text: { text: string };
    toPlace: () => {
      displayName?: string;
      formattedAddress?: string;
      location?: { lat: (() => number) | number; lng: (() => number) | number };
      fetchFields: (opts: { fields: string[] }) => Promise<unknown>;
    };
  };
}

export const PlaceAutocompleteInput: React.FC<PlaceAutocompleteInputProps> = ({
  label,
  placeholder,
  value,
  onSelect,
  id,
}) => {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<unknown>(null);
  const [queryText, setQueryText] = useState(value?.address ?? '');
  const [suggestions, setSuggestions] = useState<PlacePredictionSuggestion[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (value?.address && value.address !== queryText) {
      setQueryText(value.address);
    }
  }, [value?.address]);

  useEffect(() => {
    if (!placesLib || !open) return;
    const trimmed = queryText.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      return;
    }

    const typedPlaces = placesLib as unknown as {
      AutocompleteSessionToken?: new () => unknown;
      AutocompleteSuggestion?: {
        fetchAutocompleteSuggestions: (req: {
          input: string;
          sessionToken?: unknown;
        }) => Promise<{ suggestions?: PlacePredictionSuggestion[] }>;
      };
    };

    if (!typedPlaces.AutocompleteSuggestion || !typedPlaces.AutocompleteSessionToken) return;
    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new typedPlaces.AutocompleteSessionToken();
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      typedPlaces.AutocompleteSuggestion!
        .fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current ?? undefined,
        })
        .then((res: { suggestions?: PlacePredictionSuggestion[] }) => {
          if (!cancelled) {
            setSuggestions(res?.suggestions ?? []);
          }
        })
        .catch((err: unknown) => {
          const msg = String(err);
          if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          if (!cancelled) setSuggestions([]);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, queryText, open]);

  const handleSelectPrediction = async (suggestion: PlacePredictionSuggestion) => {
    if (!suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['displayName', 'formattedAddress', 'location'],
      });
      const loc = place.location;
      if (loc) {
        const formatted = place.formattedAddress || place.displayName || suggestion.placePrediction.text.text;
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        setQueryText(formatted);
        onSelect({ address: formatted, lat, lng });
      }
      sessionTokenRef.current = null;
      setSuggestions([]);
      setOpen(false);
    } catch (err: unknown) {
      const msg = String(err);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc: SelectedLocation = {
          address: `Current GPS (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setQueryText(loc.address);
        onSelect(loc);
        setOpen(false);
      },
      () => {
        // Fallback silently if user denies geolocation permission
      }
    );
  };

  const matchingCampus = INTERNAL_CAMPUS_SITES.filter(
    (s) =>
      queryText.trim() === '' ||
      s.address.toLowerCase().includes(queryText.trim().toLowerCase())
  );

  return (
    <div className="relative">
      <div className="flex items-center justify-between mb-1.5">
        <label htmlFor={id} className="text-xs font-medium text-slate-700">
          {label}
        </label>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700 font-medium whitespace-nowrap shrink-0"
        >
          <Navigation className="w-3 h-3" />
          Use GPS
        </button>
      </div>

      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id={id}
          type="text"
          value={queryText}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            setQueryText(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-colors"
          autoComplete="off"
        />
      </div>

      {open && (suggestions.length > 0 || matchingCampus.length > 0) && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100">
          {suggestions.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500 bg-slate-50">
                Google Places Search
              </div>
              {suggestions.map((s, idx) => (
                <button
                  key={`gmp_${idx}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleSelectPrediction(s);
                  }}
                  className="w-full text-left px-3 py-2.5 text-sm text-slate-800 hover:bg-blue-50 transition-colors flex items-start gap-2"
                >
                  <MapPin className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span className="truncate">{s.placePrediction?.text.text}</span>
                </button>
              ))}
            </div>
          )}

          {matchingCampus.length > 0 && (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-medium text-slate-500 bg-slate-50">
                Internal Office Sites
              </div>
              {matchingCampus.map((site) => (
                <button
                  key={site.address}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setQueryText(site.address);
                    onSelect(site);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2.5 text-sm text-slate-800 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate">{site.address}</span>
                  <span className="text-xs text-slate-400 font-mono shrink-0">Campus</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
