import { major, minor } from "semver";

/** Before 1.0.0 the minor version signals a breaking change; after it, the major version does. */
export function signalsBreakingChange(
  publishedVersion: string,
  candidateVersion: string,
): boolean {
  if (major(candidateVersion) !== major(publishedVersion)) {
    return major(candidateVersion) > major(publishedVersion);
  }
  return (
    major(publishedVersion) === 0 &&
    minor(candidateVersion) > minor(publishedVersion)
  );
}
