import { z } from "zod"

export const displayNameSchema = z.string().trim().refine(
  (name) => [...name].length <= 100 && !/\p{Cc}/u.test(name),
  "Display name must be at most 100 characters and contain no control characters.",
)
