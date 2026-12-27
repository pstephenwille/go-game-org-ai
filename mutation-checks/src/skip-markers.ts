import { SETTINGS_FILE } from "./settings.ts";

const SKIP_MARKER = /\bmutants::skip\b|\bStryker (?:disable|restore)\b/;

export function findSkipMarkers(sources: Record<string, string>): string[] {
  return Object.entries(sources).flatMap(([file, source]) =>
    source
      .split("\n")
      .flatMap((line, index) =>
        SKIP_MARKER.test(line) ? [`${file}:${index + 1}`] : [],
      ),
  );
}

export function describeSkipMarkers(skipMarkers: string[]): string {
  return `Remove the marker that hides code from mutation testing from ${skipMarkers.join(", ")}. If a mutant makes no difference, add an exception with a reason to ${SETTINGS_FILE}.`;
}
