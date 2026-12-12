"use client";

import { createContext, useContext, useMemo } from "react";
import { makeT, type Dict, type Lang } from "./core";
import { makeFmt, DEFAULT_FMT, type FmtConfig } from "../format";

const Ctx = createContext<{ lang: Lang; dict: Dict; fmt: FmtConfig }>({ lang: "en", dict: {}, fmt: DEFAULT_FMT });

/** Gives client components the viewer's language and number/date formatting. */
export function LocaleProvider({ lang, dict, fmt, children }: { lang: Lang; dict: Dict; fmt: FmtConfig; children: React.ReactNode }) {
  const value = useMemo(() => ({ lang, dict, fmt }), [lang, dict, fmt]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useT() {
  const { dict } = useContext(Ctx);
  return useMemo(() => makeT(dict), [dict]);
}

export function useFmt() {
  const { fmt } = useContext(Ctx);
  return useMemo(() => makeFmt(fmt), [fmt]);
}

export function useLang() {
  return useContext(Ctx).lang;
}
