import type { Ticket } from "./unfinished-work.ts";

export type TicketState = "open" | "closed" | "missing";

const GITHUB_PAGE = "https://github.com/";
const GITHUB_API = "https://api.github.com/repos/";
const NO_LONGER_THERE = [404, 410];

export async function findTicketProblems(
  tickets: Ticket[],
  readState: (url: string) => Promise<TicketState>,
): Promise<string[]> {
  const problems = await Promise.all(
    tickets.map(async ({ url, places }) => {
      const state = await readState(url);
      const namedIn = places.join(", ");
      if (state === "closed") {
        return [`${url} is closed, but ${namedIn} still names it.`];
      }
      if (state === "missing") {
        return [`${url} doesn't exist, but ${namedIn} names it.`];
      }
      return [];
    }),
  );
  return problems.flat();
}

export async function readTicketState(url: string): Promise<TicketState> {
  const { GH_TOKEN } = process.env;
  const response = await fetch(url.replace(GITHUB_PAGE, GITHUB_API), {
    headers: GH_TOKEN ? { authorization: `Bearer ${GH_TOKEN}` } : {},
  });
  if (NO_LONGER_THERE.includes(response.status)) return "missing";
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} for ${url}.`);
  }
  const { state } = (await response.json()) as { state: "open" | "closed" };
  return state;
}
