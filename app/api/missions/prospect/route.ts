// The Find Leads button. Answers at once with the run id; the Prospect agent
// keeps working in the background (after() inside handleMissionPost).
import { z } from "zod";

import { handleMissionPost } from "@/lib/agent/launch";
import { isCountryCode } from "@/lib/countries";

export const maxDuration = 300;

const HOW_MANY = "Choose how many leads you want, from 1 to 10.";

const line = (empty: string, long: string) =>
  z
    .string(empty)
    .transform((value) => value.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(2, empty).max(120, long));

const bodySchema = z.object({
  niche: line(
    "Enter an industry, like dental clinics.",
    "Keep the industry under 120 characters.",
  ),
  city: line(
    "Enter a city, like Dubai.",
    "Keep the city under 120 characters.",
  ),
  country: z
    .string("Choose a country.")
    .transform((value) => value.trim().toUpperCase())
    .refine(isCountryCode, "Choose a country from the list."),
  limit: z.number(HOW_MANY).int(HOW_MANY).min(1, HOW_MANY).max(10, HOW_MANY),
});

export async function POST(request: Request) {
  return handleMissionPost(request, async (body) => {
    const parsed = bodySchema.safeParse(body ?? {});
    if (!parsed.success) {
      return {
        error: parsed.error.issues[0]?.message ?? "Check the form and retry.",
      };
    }
    return { mission: "prospect", input: parsed.data };
  });
}
