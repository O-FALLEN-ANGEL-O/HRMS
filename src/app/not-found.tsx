import type { Metadata } from "next";
import { ErrorWorld } from "@/components/error-world";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** 404 for every route: the company as a globe of people, with one seat empty. */
export default function NotFound() {
  return <ErrorWorld code="404" />;
}
