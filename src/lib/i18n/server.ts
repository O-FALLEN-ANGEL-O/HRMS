import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isLang, LANG_COOKIE, loadDict, makeT, type Lang } from "./core";

/** The viewer's UI language: their saved choice (cookie), else the browser's, else English. */
export const getLang = cache(async (): Promise<Lang> => {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(c)) return c;
  const accept = (await headers()).get("accept-language") ?? "";
  for (const part of accept.split(",")) {
    const code = part.split(";")[0]!.trim().slice(0, 2).toLowerCase();
    if (isLang(code)) return code;
  }
  return "en";
});

export const getDict = cache(async () => loadDict(await getLang()));

export const getT = cache(async () => makeT(await getDict()));
