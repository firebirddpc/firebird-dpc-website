// Public inquiry submissions are disabled. Existing records are not modified.
export async function handler() {
  return { statusCode: 410, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, body: JSON.stringify({ error: "Online inquiries are no longer accepted. Please contact the practice directly." }) };
}
