// Largest value an INTEGER column can hold
const MAX_ID = 2_147_483_647;

export const idSchema = { type: "integer", minimum: 1, maximum: MAX_ID };

export const idParams = {
  type: "object",
  required: ["id"],
  properties: { id: idSchema },
};

export const searchQuery = {
  type: "object",
  required: ["search"],
  properties: { search: { type: "string", minLength: 1, maxLength: 100 } },
};

// Stops % and _ typed by the user from acting as LIKE wildcards
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}