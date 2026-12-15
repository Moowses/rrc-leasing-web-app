import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PropertyDetails from "@/components/PropertyDetails";
import { getPublicListing } from "@/lib/public-listings";
import { propertyMetadata } from "@/lib/property-sharing";

type PropertyPageProps = { params: Promise<{ reference: string }> };

export async function generateMetadata({ params }: PropertyPageProps): Promise<Metadata> {
  const { reference } = await params;
  const listing = await getPublicListing(reference);
  if (!listing) notFound();
  return propertyMetadata(listing);
}

export default async function PropertyPage({ params }: PropertyPageProps) {
  const { reference } = await params;
  const listing = await getPublicListing(reference);
  if (!listing) notFound();
  return <PropertyDetails listing={listing} />;
}
