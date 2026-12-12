import { Download } from "lucide-react";
import { Button } from "./ui-base";

/** A plain download link styled as a button, for CSV and file exports. */
export function ExportButton({ href, label }: { href: string; label: string }) {
  return (
    <Button asChild variant="outline">
      <a href={href} download>
        <Download aria-hidden /> {label}
      </a>
    </Button>
  );
}
