export type ListingPhoto = { id: string; url: string; alt: string; isCover: boolean };

export type Listing = {
  id: string;
  name: string;
  type: "COMMERCIAL" | "RESIDENTIAL";
  title: string;
  kind: string;
  area: string;
  city: string;
  rent: number;
  size: number;
  floor: string;
  availability: string;
  publish: boolean;
  status?: "DRAFT" | "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED";
  shareVersion?: string;
  imageUrl: string;
  imageAlt: string;
  images?: ListingPhoto[];
  address?: string;
  mapUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export type ApiFailure = { error?: string };
