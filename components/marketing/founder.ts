import { env } from "@/lib/env";
import { SUPPORT_EMAIL } from "@/lib/site";

/** Who is behind WhyThem, from FOUNDER_NAME. A real person's name when it's set to one; never an invented bio. */
export const FOUNDER = {
  name: env.FOUNDER_NAME,
  isPerson: !/whythem|team/i.test(env.FOUNDER_NAME),
};

/** FAQ answer to "Who's behind WhyThem?" (plain text, also used in FAQPage JSON-LD). */
export function whoAnswer() {
  return `${FOUNDER.isPerson ? `WhyThem is built and run by ${FOUNDER.name}.` : "WhyThem is a small independent company."} It's independent: not affiliated with any AI provider, and no brand can pay to appear in a report. More on the About page${SUPPORT_EMAIL ? `, or email ${SUPPORT_EMAIL} with any question before you buy and you'll get a reply from a person` : ""}.`;
}
