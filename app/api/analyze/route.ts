// Older installed clients may still request image analysis after a successful upload.
export function POST() {
  return Response.json({ error: "Bildanalyse deaktiviert." }, { status: 410 });
}
