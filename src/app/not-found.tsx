import type { Metadata } from "next";
import { ErrorWorld } from "@/components/error-world";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

/** 404 for every route: the company's org chart in the night sky, with one seat empty. */
export default function NotFound() {
  return (
    <ErrorWorld
      kind="404"
      place="Off the chart"
      code="Error 404"
      title="You've drifted off the org chart."
      body="The page you're looking for isn't on any team. The link may be old or mistyped."
      primary={{ label: "Back to HR+", href: "/home" }}
      backLabel="Go back"
    />
  );
}
