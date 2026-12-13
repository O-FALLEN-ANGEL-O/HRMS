import type { Family } from "./scenes";

export type ErrorInfo = {
  family: Family;
  /** Small label top left, after "HR+ ·". */
  place: string;
  title: string;
  body: string;
  /** Offer "Try again" (reload) as the main action. */
  retry: boolean;
  /** Who can fix it, shown under the text. */
  who?: "you" | "us" | "admin" | "wait";
  hint: string;
};

const E = (family: Family, place: string, title: string, body: string, retry: boolean, who: ErrorInfo["who"] = "us"): ErrorInfo => ({
  family,
  place,
  title,
  body,
  retry,
  who,
  hint: HINT[family],
});

const HINT: Record<Family, string> = {
  lost: "Drag or tilt to turn the org chart",
  dark: "Drag or tilt to look around",
  storm: "Push the paper around",
  network: "Drag or tilt to turn the globe",
  maintenance: "Drag or tilt to look around",
  lock: "Drag or tilt to look around",
  limit: "Drag or tilt to look around",
  memory: "Drag or tilt to look around",
  shield: "Drag or tilt to look around",
  verify: "Drag or tilt to look around",
  loader: "",
};

/**
 * Every error HR+ or Cloudflare can show, in plain words. Codes 4xx/5xx are
 * HTTP; 1xxx are Cloudflare's own; "offline" and "challenge" are ours.
 */
export const ERRORS: Record<string, ErrorInfo> = {
  "400": E(
    "storm",
    "Crumpled request",
    "That request got crumpled.",
    "Something in the link or form didn't make sense to the server. Go back and try again.",
    false,
    "you",
  ),
  "401": E("verify", "Members only", "Sign in to see this.", "Your session ended or you haven't signed in yet.", false, "you"),
  "403": E(
    "shield",
    "Restricted",
    "This door needs a different badge.",
    "Your role doesn't have access here. Ask your HR admin if you think it should.",
    false,
    "admin",
  ),
  "404": E(
    "lost",
    "Off the chart",
    "You've drifted off the org chart.",
    "The page you're looking for isn't on any team. The link may be old or mistyped.",
    false,
    "you",
  ),
  "405": E(
    "storm",
    "Wrong form",
    "That's not how this page works.",
    "The page was asked to do something it can't. Go back and use the buttons on the page.",
    false,
    "you",
  ),
  "408": E(
    "limit",
    "Timed out",
    "You took a little too long.",
    "The connection sat idle, so the server closed it. Reload to pick up where you were.",
    true,
    "you",
  ),
  "413": E("memory", "Too heavy", "That upload is too big.", "Make the file smaller or split it, then try again.", false, "you"),
  "429": E("limit", "Slow down", "Too many requests at once.", "You're going faster than HR+ allows. Wait a minute, then try again.", true, "wait"),
  "500": E("storm", "Paper storm", "A gust scattered this page.", "Your data is safe. Something broke on our side; tidy up and try again.", true),
  "502": E(
    "network",
    "Broken line",
    "The line to HR+ snapped.",
    "Cloudflare reached us but got a garbled answer. It usually fixes itself within a minute.",
    true,
  ),
  "503": E(
    "maintenance",
    "Maintenance",
    "We're tuning HR+.",
    "A short planned upgrade is in progress. Your data is safe and nothing is lost; we'll be back shortly.",
    true,
    "wait",
  ),
  "504": E("limit", "Timed out", "HR+ took too long to answer.", "The server didn't reply in time. Try again in a moment.", true),
  "520": E(
    "network",
    "Unknown reply",
    "HR+ answered in a way nobody understood.",
    "Cloudflare got an empty or unexpected reply from our server. Try again in a minute.",
    true,
  ),
  "521": E("network", "Server down", "HR+'s server isn't answering.", "Our server refused the connection. We're on it; try again shortly.", true),
  "522": E(
    "network",
    "Connection timed out",
    "The road to HR+ timed out.",
    "Cloudflare couldn't finish connecting to our server in time. Try again in a minute.",
    true,
  ),
  "523": E(
    "network",
    "Unreachable",
    "HR+ can't be reached right now.",
    "The route to our server is down. This often happens for a few minutes after an address change.",
    true,
  ),
  "524": E(
    "limit",
    "Took too long",
    "HR+ started, but didn't finish in time.",
    "The page needed more than 100 seconds. Try again; big exports may need a smaller date range.",
    true,
  ),
  "525": E(
    "lock",
    "Handshake failed",
    "The secure handshake didn't go through.",
    "Cloudflare and our server couldn't agree on encryption, so nothing was sent. We're fixing it.",
    true,
  ),
  "526": E(
    "lock",
    "Invalid certificate",
    "Our security certificate didn't check out.",
    "To keep you safe, the connection was stopped before anything was sent. We're renewing it.",
    true,
  ),
  "530": E("network", "Origin error", "HR+ can't be reached right now.", "Cloudflare couldn't reach our server. The details below say why.", true),
  "1000": E(
    "network",
    "DNS",
    "This address points somewhere it shouldn't.",
    "The domain's settings are pointing at the wrong place. The site owner needs to fix the DNS records.",
    false,
    "admin",
  ),
  "1001": E(
    "network",
    "DNS",
    "This address doesn't lead anywhere yet.",
    "The domain isn't set up on Cloudflare, or a change is still spreading. Try again in a few minutes.",
    true,
    "wait",
  ),
  "1003": E("shield", "Direct IP", "Please use the web address, not the IP.", "Open HR+ by its name, for example hr.praxel.space.", false, "you"),
  "1004": E("network", "DNS", "The address is still being set up.", "A DNS change is spreading across the internet. Try again in a few minutes.", true, "wait"),
  "1006": E(
    "shield",
    "Access denied",
    "Your network has been blocked.",
    "The site owner blocked your IP address. If you think that's a mistake, contact your HR admin.",
    false,
    "admin",
  ),
  "1007": E(
    "shield",
    "Access denied",
    "Your network has been blocked.",
    "The site owner blocked your IP address. If you think that's a mistake, contact your HR admin.",
    false,
    "admin",
  ),
  "1008": E(
    "shield",
    "Access denied",
    "Your network has been blocked.",
    "The site owner blocked your IP address. If you think that's a mistake, contact your HR admin.",
    false,
    "admin",
  ),
  "1009": E(
    "shield",
    "Region blocked",
    "HR+ isn't available from your country.",
    "The site owner limited access by location. Contact your HR admin if you need access.",
    false,
    "admin",
  ),
  "1010": E(
    "shield",
    "Browser check",
    "Your browser didn't pass a security check.",
    "Try a different browser or turn off extensions that change how it identifies itself.",
    true,
    "you",
  ),
  "1012": E("shield", "Access denied", "This request was blocked.", "A security rule stopped it. Contact your HR admin if you need access.", false, "admin"),
  "1014": E(
    "network",
    "Domain mismatch",
    "This address is set up on another account.",
    "The domain is pointed at a different Cloudflare account. The site owner needs to fix it.",
    false,
    "admin",
  ),
  "1015": E(
    "limit",
    "Rate limited",
    "You're going a little too fast.",
    "Too many requests came from your network in a short time. Wait a minute, then try again.",
    true,
    "wait",
  ),
  "1016": E("network", "DNS", "HR+'s server address can't be found.", "Cloudflare couldn't look up our server. We're on it.", true),
  "1019": E("storm", "Script error", "Something went wrong at the edge.", "A script running in front of HR+ failed. Try again in a moment.", true),
  "1020": E(
    "shield",
    "Blocked",
    "A firewall rule stopped this.",
    "This request looked unusual, so it was blocked. Contact your HR admin if you need access.",
    false,
    "admin",
  ),
  "1025": E("limit", "Plan limit", "HR+ has hit a plan limit.", "The site has used its allowance for now. Try again later.", true, "wait"),
  "1027": E(
    "limit",
    "Daily limit",
    "HR+ is resting until tomorrow.",
    "The site used its daily request allowance. It resets at midnight UTC; try again then.",
    true,
    "wait",
  ),
  "1101": E("storm", "Worker crashed", "A gust scattered this page.", "The code that runs HR+ hit an error. Your data is safe; try again.", true),
  "1102": E(
    "memory",
    "Out of room",
    "HR+ ran out of room on this one.",
    "The page needed more memory or time than allowed. Try again; if it keeps happening, tell your HR admin.",
    true,
  ),
  "1200": E("limit", "Too busy", "HR+ is very busy right now.", "Too many requests are waiting. Try again in a minute.", true, "wait"),
  offline: E(
    "dark",
    "Lights out",
    "You're offline.",
    "The team is still here; the line to them just dropped. HR+ reloads by itself when you're back online.",
    true,
    "you",
  ),
  challenge: E(
    "verify",
    "Quick check",
    "Just checking your badge.",
    "Cloudflare is making sure you're a person, not a bot. Complete the check below and you'll be on your way.",
    false,
    "you",
  ),
};

export function errorInfo(code: string): ErrorInfo {
  if (ERRORS[code]) return ERRORS[code];
  if (/^5\d\d$/.test(code)) return ERRORS["500"]!;
  if (/^4\d\d$/.test(code)) return ERRORS["400"]!;
  if (/^1\d\d\d$/.test(code)) return { ...ERRORS["1012"]!, place: "Cloudflare", title: "Cloudflare stopped this request.", body: "The details below say why." };
  return ERRORS["500"]!;
}
