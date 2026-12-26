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
