"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { run, formObject, UserError } from "@/lib/action";
import { throttle } from "@/lib/ratelimit";
import { humanCheck } from "@/lib/turnstile";
import { sendDirect } from "@/lib/email";
import { CONTACT } from "@/lib/site-facts";

const TOPICS = ["question", "billing", "bug", "security", "enterprise", "privacy"] as const;

const contactSchema = z.object({
  name: z.string().trim().min(2, "Tell us your name.").max(80),
  email: z.email("Enter an email we can reply to.").max(120),
  company: z.string().trim().max(120).optional(),
  topic: z.enum(TOPICS),
  message: z.string().trim().min(10, "Tell us a little more.").max(4000),
  website: z.string().max(0).optional(), // honeypot: people never fill this in
});

/** The public contact form. Goes to the HR+ inbox; the reply goes straight back to the sender. */
export async function sendContact(_: unknown, fd: FormData) {
  return run(async (t) => {
    const ip = (await headers()).get("cf-connecting-ip") ?? "local";
    await throttle("slow", "contact", ip);
    const v = contactSchema.parse(formObject(fd));
    if (!(await humanCheck(fd.get("cf-turnstile-response"), ip))) throw new UserError(t("Please complete the human check, then try again."));
    const sent = await sendDirect({
      to: CONTACT.email,
      replyTo: v.email,
      subject: `[HR+ ${v.topic}] ${v.name}${v.company ? ` · ${v.company}` : ""}`,
      text: `${v.message}\n\n—\nFrom: ${v.name} <${v.email}>\nCompany: ${v.company || "—"}\nTopic: ${v.topic}`,
    });
    if (!sent) throw new UserError(t("Our form can't send right now. Email {email} directly and we'll reply there.", { email: CONTACT.email }));
    return { message: t("Thanks, we've got it. We reply within one working day, from {email}.", { email: CONTACT.email }) };
  });
}
