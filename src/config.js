import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  GUILD_ID: z.string().optional(),
  MONGODB_URI: z.string().min(1),
  FEE_RATE: z.string().optional(),
  STAFF_ROLE_ID: z.string().optional(),
  MATCH_CATEGORY_NAME: z.string().default("Matches")
});

const raw = schema.parse(process.env);

export const config = {
  ...raw,
  FEE_RATE_NUM: raw.FEE_RATE ? Math.min(Math.max(parseFloat(raw.FEE_RATE), 0), 0.8) : 0.2
};
