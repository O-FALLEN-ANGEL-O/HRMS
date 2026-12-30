/**
 * React clears a form after its action runs. On an error, put back what was
 * typed so nothing is lost. Hidden fields are left alone (ids, versions).
 */
export function restoreForm(form: React.RefObject<HTMLFormElement | null>, fd: FormData) {
  setTimeout(() => {
    const el = form.current;
    if (!el) return;
    for (const input of Array.from(el.elements) as HTMLInputElement[]) {
      if (!input.name || input.type === "file" || input.type === "hidden" || input.type === "submit") continue;
      const values = fd.getAll(input.name).map(String);
      if (input.type === "checkbox" || input.type === "radio") input.checked = values.includes(input.value);
      else if (values.length) input.value = values[0]!;
    }
  }, 0);
}
