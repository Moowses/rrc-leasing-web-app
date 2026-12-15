import { getPublicListing, fetchPublicSharePhotos } from "@/lib/public-listings";
import { renderPropertyShareImage } from "@/lib/property-share-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failure(status: number) {
  return new Response(status === 404 ? "Property not found." : "Preview is temporarily unavailable.", {
    status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ reference: string }> }) {
  try {
    const { reference } = await params;
    const listing = await getPublicListing(reference);
    if (!listing) return failure(404);
    const photos = await fetchPublicSharePhotos(listing);
    let data: ArrayBuffer;
    try {
      data = await renderPropertyShareImage(listing, photos);
    } catch (error) {
      if (!photos.length) throw error;
      // A corrupt or unsupported saved photo must not prevent a useful preview.
      data = await renderPropertyShareImage(listing, []);
    }
    return new Response(data, {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    console.error("Property share preview could not be generated.", error instanceof Error ? error.message : "Unknown error");
    return failure(503);
  }
}
