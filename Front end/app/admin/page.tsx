"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { Listing, ListingPhoto } from "@/lib/types";
import PropertyPhoto from "@/components/PropertyPhoto";
import ListingLocationFields from "@/components/ListingLocationFields";

type Staff = { displayName: string; email: string; role: string };
type RequestItem = { id: string; type: string; status: string; contactName: string; email: string; phone?: string; requestedAt: string; notes?: string; applicationData?: Record<string, unknown>; property: { reference: string; name: string; type: string; area: { name: string; city: string } }; unit?: { name: string; monthlyRent?: string }; documents: { id: string; kind: string; fileName: string; submittedAt: string }[] };
type Notice = { id: string; title: string; body: string; actionUrl?: string; status: string; createdAt: string };
type Panel = "overview" | "listings" | "requests" | "notifications" | "careers" | "audit" | "settings" | "emails";
type AuditItem = { id: string; action: string; entityType: string; entityId: string; createdAt: string; actor?: { displayName: string; email: string; role: string } | null; metadata?: unknown };
type StaffUser = { id: string; displayName: string; email: string; role: string; status: string; createdAt: string };
type JobItem = { id: string; reference: string; title: string; department: string; employmentType: string; location: string; description: string; requirements: string; status: string };
type CareerItem = { id: string; fullName: string; email: string; phone?: string; coverNote?: string; status: string; submittedAt: string; jobPosting: { title: string; reference: string }; documents: { id: string; fileName: string; kind: string }[] };

const platform = "/api/platform";
const money = (value: number | string) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(value || 0));
const date = (value: string) => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(new Date(value));

async function jsonRequest(path: string, init?: RequestInit) {
  const response = await fetch(`${platform}${path}`, { ...init, cache: "no-store", headers: { ...(init?.headers || {}), ...(init?.body ? { "Content-Type": "application/json" } : {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `The request failed (${response.status}).`);
  return data;
}

function playChime() {
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine"; oscillator.frequency.setValueAtTime(740, context.currentTime);
    gain.gain.setValueAtTime(0.035, context.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.28);
    oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + 0.28);
    oscillator.addEventListener("ended", () => void context.close());
  } catch { /* Audio is optional and must never block dashboard use. */ }
}

function Brand() { return <div className="admin-brand"><Image src="/assets/rrc-logo.png" alt="RRC" width={60} height={46} priority /><span>ROSEFOOD REALTY<br />OPERATIONS</span></div>; }

function Login({ onSignedIn }: { onSignedIn: (staff: Staff) => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try { const response = await jsonRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }); onSignedIn(response.user); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Sign-in failed."); }
    finally { setBusy(false); }
  }
  return <main className="login-page"><form className="login-card" onSubmit={submit}><Brand /><p className="eyebrow">Staff access</p><h1>Welcome back</h1><p>Sign in to manage properties, leasing requests, and notifications.</p>{error && <div className="form-error" role="alert">{error}</div>}<div className="field"><label htmlFor="staff-email">Email</label><input id="staff-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></div><div className="field"><label htmlFor="staff-password">Password</label><input id="staff-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></div><button className="btn btn-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in to Operations"}</button><small>Authorized RRC staff only. Contact the Super Admin for access.</small></form></main>;
}

const photoTypes = "image/jpeg,image/png,image/webp";
type PendingGalleryPhoto = { id: string; file: File };

function adminPhotoPath(photo: ListingPhoto) {
  return `${platform}/api/admin/property-images/${encodeURIComponent(photo.id)}`;
}

function validatePhoto(file: File) {
  if (!photoTypes.split(",").includes(file.type) || file.size < 32 || file.size > 5 * 1024 * 1024)
    throw new Error(`${file.name}: choose a JPG, PNG or WebP image no larger than 5 MB.`);
}

function readPhoto(file: File) {
  validatePhoto(file);
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function PendingPhoto({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <PropertyPhoto src={src} alt={`Preview of ${file.name}`} eager /> : <div className="property-photo-fallback">Preparing preview…</div>;
}

function ListingEditor({ listing, onClose, onSaved, notify }: { listing?: Listing; onClose: () => void; onSaved: () => void; notify: (value: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [locationBusy, setLocationBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [progress, setProgress] = useState("");
  const [savedReference, setSavedReference] = useState(listing?.id || "");
  const [cover, setCover] = useState<File | null>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const initialCover = listing?.images?.find(image => image.isCover) ?? listing?.images?.[0];
  const [savedCover, setSavedCover] = useState(initialCover);
  const [savedGallery, setSavedGallery] = useState(() => listing?.images?.filter(image => !image.isCover && image.id !== initialCover?.id) || []);
  const [gallery, setGallery] = useState<PendingGalleryPhoto[]>([]);

  function selectGallery(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    setSelectionError("");
    if (!files.length) return;
    try {
      for (const file of files) validatePhoto(file);
      if (savedGallery.length + gallery.length + files.length > 9) throw new Error("You can save up to nine gallery photos. Select fewer files or remove a photo first.");
      const pending = files.map(file => ({ file, id: crypto.randomUUID() }));
      setGallery(current => [...current, ...pending]);
    } catch (cause) {
      setSelectionError(cause instanceof Error ? cause.message : "Could not select those photos.");
    }
  }

  async function removeImage(image: ListingPhoto) {
    if (!savedReference || image.isCover || busy) return;
    setBusy(true);
    setError("");
    try {
      await jsonRequest(`/api/admin/properties/${encodeURIComponent(savedReference)}/images/${encodeURIComponent(image.id)}`, { method: "DELETE" });
      setSavedGallery(current => current.filter(photo => photo.id !== image.id));
      setSelectionError("");
      notify("Gallery photo removed.");
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove that photo.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const reference = savedReference || String(form.get("reference") || "").trim();
    if (locationBusy) { setError("Wait for the map pin lookup to finish before saving."); return; }
    const propertyPath = `/api/admin/properties/${encodeURIComponent(reference)}`;
    let detailsSaved = false;
    setBusy(true);
    setError("");
    setProgress("Saving listing details…");
    try {
      if (!/^[A-Z]-\d{3}$/.test(reference)) throw new Error("Enter a listing reference such as C-001.");
      const imageData = cover ? await readPhoto(cover) : undefined;
      const body = {
        reference, name: String(form.get("name") || ""), unitName: String(form.get("unitName") || ""),
        type: String(form.get("type") || "COMMERCIAL"), listingKind: String(form.get("listingKind") || "Retail"),
        floorLabel: String(form.get("floorLabel") || "Ground floor"), address: String(form.get("address") || ""),
        area: String(form.get("area") || ""), city: String(form.get("city") || "Davao City"),
        mapUrl: String(form.get("mapUrl") || "").trim() || null,
        latitude: String(form.get("latitude") || "").trim() ? Number(form.get("latitude")) : null,
        longitude: String(form.get("longitude") || "").trim() ? Number(form.get("longitude")) : null,
        monthlyRent: Number(form.get("monthlyRent") || 0), floorAreaSqm: Number(form.get("floorAreaSqm") || 0),
        availability: String(form.get("availability") || "AVAILABLE"), publish: form.get("publish") === "on",
        imageData, imageType: cover?.type, imageAlt: String(form.get("imageAlt") || "RRC property listing photo"),
      };
      const result = await jsonRequest(savedReference ? propertyPath : "/api/admin/properties", { method: savedReference ? "PUT" : "POST", body: JSON.stringify(body) });
      detailsSaved = true;
      setSavedReference(reference);
      if (result.cover) setSavedCover(result.cover);
      setCover(null);
      if (coverInput.current) coverInput.current.value = "";
      for (const [index, { file, id }] of gallery.entries()) {
        setProgress(`Uploading photo ${index + 1} of ${gallery.length}: ${file.name}`);
        try {
          const uploaded = await jsonRequest(`${propertyPath}/images`, { method: "POST", body: JSON.stringify({
            uploadId: id, imageData: await readPhoto(file), imageType: file.type, imageAlt: `${body.unitName} · gallery photo`.slice(0, 180),
          }) });
          if (!uploaded.image?.id) throw new Error("The server did not confirm the saved photo.");
          setSavedGallery(current => current.some(photo => photo.id === uploaded.image.id) ? current : [...current, uploaded.image]);
          setGallery(current => current.filter(item => item.id !== id));
        } catch (cause) {
          throw new Error(`${file.name}: ${cause instanceof Error ? cause.message : "Upload failed."}`);
        }
      }
      notify(gallery.length ? `Listing and ${gallery.length} gallery photo${gallery.length === 1 ? "" : "s"} saved.` : "Listing saved.");
      onClose();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "The listing could not be saved.";
      setError(detailsSaved ? `Listing details were saved. ${message} Click Save listing again to retry the remaining photos.` : message);
    } finally {
      if (detailsSaved) onSaved();
      setProgress("");
      setBusy(false);
    }
  }

  return <div className="overlay"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="editor-title">
    <header className="modal-header"><h2 id="editor-title">{savedReference ? "Edit listing" : "Add a listing"}</h2><button type="button" className="icon-button" aria-label="Close listing editor" onClick={onClose} disabled={busy}>×</button></header>
    <form className="modal-body" onSubmit={submit}>
      {error && <div className="form-error" role="alert">{error}</div>}
      <fieldset className="form-grid editor-fields" disabled={busy}>
    <div className="field"><label htmlFor="listing-reference">Reference *</label><input id="listing-reference" name="reference" required pattern="[A-Z]-[0-9]{3}" placeholder="C-103" defaultValue={listing?.id || ""} readOnly={Boolean(savedReference)} /></div>
    <div className="field"><label htmlFor="listing-name">Property / building name *</label><input id="listing-name" name="name" required minLength={3} defaultValue={listing?.name || ""} /></div>
    <div className="field"><label htmlFor="listing-title">Listing title *</label><input id="listing-title" name="unitName" required minLength={3} defaultValue={listing?.title || ""} /></div>
    <div className="field"><label htmlFor="listing-kind">Space type *</label><input id="listing-kind" name="listingKind" required defaultValue={listing?.kind || "Retail"} /></div>
    <div className="field"><label htmlFor="listing-type">Category *</label><select id="listing-type" name="type" defaultValue={listing?.type || "COMMERCIAL"}><option value="COMMERCIAL">Commercial</option><option value="RESIDENTIAL">Residential</option></select></div>
    <div className="field"><label htmlFor="listing-floor">Floor / level *</label><input id="listing-floor" name="floorLabel" required defaultValue={listing?.floor || "Ground floor"} /></div>
    <div className="field"><label htmlFor="listing-area">Area *</label><input id="listing-area" name="area" required defaultValue={listing?.area || ""} /></div>
    <div className="field"><label htmlFor="listing-city">City *</label><input id="listing-city" name="city" required defaultValue={listing?.city || "Davao City"} /></div>
    <div className="field full"><label htmlFor="listing-address">Address *</label><input id="listing-address" name="address" required defaultValue={listing?.address || `${listing?.area || ""}, ${listing?.city || "Davao City"}`} /></div>
    <ListingLocationFields listing={listing} onBusyChange={setLocationBusy} />
    <div className="field"><label htmlFor="listing-rent">Monthly rent (PHP) *</label><input id="listing-rent" name="monthlyRent" type="number" min="1" step="1" required defaultValue={listing?.rent || ""} /></div>
    <div className="field"><label htmlFor="listing-size">Floor area (m²) *</label><input id="listing-size" name="floorAreaSqm" type="number" min="1" step="0.1" required defaultValue={listing?.size || ""} /></div>
    <div className="field"><label htmlFor="listing-availability">Availability</label><select id="listing-availability" name="availability" defaultValue={listing?.availability || "AVAILABLE"}>{["AVAILABLE", "UNAVAILABLE", "VIEWING_PENDING", "APPLICATION_PENDING", "RESERVED", "OCCUPIED"].map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></div>
      <div className="field full">
        <label htmlFor="listing-cover">Cover image {savedCover ? "(optional replacement)" : "*"}</label>
        {(cover || savedCover) && <figure className="image-preview cover-preview">
          {cover ? <PendingPhoto file={cover} /> : <PropertyPhoto key={savedCover?.id} src={adminPhotoPath(savedCover!)} alt={savedCover!.alt || "Current cover image"} eager />}
          <figcaption>{cover ? "New cover · not yet saved" : "Current cover"}</figcaption>
        </figure>}
        <input ref={coverInput} id="listing-cover" type="file" accept={photoTypes} required={!savedCover} onChange={event => setCover(event.target.files?.[0] || null)} />
        <small>JPG, PNG or WebP · Up to 5 MB</small>
      </div>
      <div className="field full">
        <label htmlFor="listing-gallery">Gallery photos (optional)</label>
        <input id="listing-gallery" type="file" accept={photoTypes} multiple disabled={savedGallery.length + gallery.length >= 9} onChange={selectGallery} />
        <small>{savedGallery.length} saved · {gallery.length} to upload · Up to nine gallery photos, 5 MB each.</small>
        {selectionError && <p className="photo-selection-error" role="alert">{selectionError}</p>}
        {savedGallery.length + gallery.length > 0 && <div className="image-gallery">
          {savedGallery.map(image => <figure className="image-preview" key={image.id}>
            <PropertyPhoto src={adminPhotoPath(image)} alt={image.alt || "Listing gallery photo"} eager />
            <button type="button" className="image-remove" aria-label={`Remove saved photo ${image.alt || image.id}`} onClick={() => void removeImage(image)}>×</button>
            <figcaption>Saved gallery photo</figcaption>
          </figure>)}
          {gallery.map(({ id, file }) => <figure className="image-preview" key={id}>
            <PendingPhoto file={file} />
            <button type="button" className="image-remove" aria-label={`Remove selected photo ${file.name}`} onClick={() => { setGallery(current => current.filter(item => item.id !== id)); setSelectionError(""); }}>×</button>
            <figcaption>To upload · {file.name}</figcaption>
          </figure>)}
        </div>}
      </div>
    <div className="field full"><label htmlFor="listing-alt">Image description *</label><input id="listing-alt" name="imageAlt" required defaultValue={listing?.imageAlt || "RRC property listing photo"} /></div>
    <label className="check-row field full"><input type="checkbox" name="publish" defaultChecked={listing?.publish ?? false} /><span>Publish this listing on the public website when saved.</span></label>
      </fieldset>
      <div className="form-actions">
        {progress && <p role="status" className="photo-save-progress">{progress}</p>}
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || locationBusy}>{busy ? "Saving…" : locationBusy ? "Reading map pin…" : "Save listing"}</button>
      </div>
    </form>
  </section></div>;
}

export default function AdminPage() {
  const [staff, setStaff] = useState<Staff | null>(null); const [checking, setChecking] = useState(true); const [panel, setPanel] = useState<Panel>("overview");
  const [listings, setListings] = useState<Listing[]>([]); const [requests, setRequests] = useState<RequestItem[]>([]); const [notices, setNotices] = useState<Notice[]>([]); const [unread, setUnread] = useState(0);
  const [auditItems, setAuditItems] = useState<AuditItem[]>([]); const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]); const [deliveries, setDeliveries] = useState<{ id: string; recipientEmail: string; templateKey: string; status: string; errorCode?: string | null; queuedAt: string; sentAt?: string | null }[]>([]);
  const [editor, setEditor] = useState<Listing | "new" | null>(null); const [request, setRequest] = useState<RequestItem | null>(null); const [filter, setFilter] = useState("ALL"); const [search, setSearch] = useState(""); const [feedback, setFeedback] = useState(""); const [sound, setSound] = useState(false); const [audioReady, setAudioReady] = useState(false); const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (chime = false) => {
    try {
      const [listingData, requestData, noticeData, summary] = await Promise.all([
        jsonRequest("/api/admin/properties"), jsonRequest("/api/admin/leasing-requests"), jsonRequest("/api/admin/notifications"), jsonRequest("/api/admin/operations-summary"),
      ]);
      setListings(listingData); setRequests(requestData); setNotices(noticeData); setUnread(summary.unread);
      if (chime && summary.unread > unread && audioReady && sound) playChime();
    } catch (cause) { if (cause instanceof Error && cause.message.toLowerCase().includes("sign in")) setStaff(null); }
  }, [audioReady, sound, unread]);

  useEffect(() => { try { setSound(localStorage.getItem("rrc-admin-chime") !== "off"); } catch { setSound(true); } }, []);
  useEffect(() => { let alive = true; jsonRequest("/api/auth/me").then((user) => { if (alive) { setStaff(user); setChecking(false); } }).catch(() => { if (alive) setChecking(false); }); return () => { alive = false; }; }, []);
  useEffect(() => { if (!staff) return; void refresh(); const timer = window.setInterval(() => void refresh(true), 30000); return () => window.clearInterval(timer); }, [staff, refresh]);
  useEffect(() => { if (!staff) return; if (panel === "audit") void jsonRequest("/api/admin/audit-events?take=100").then(setAuditItems).catch(cause => setFeedback(cause.message)); if (panel === "settings" && staff.role === "SUPER_ADMIN") void jsonRequest("/api/admin/users").then(setStaffUsers).catch(cause => setFeedback(cause.message)); if (panel === "emails") void jsonRequest("/api/admin/email-deliveries").then(setDeliveries).catch(cause => setFeedback(cause.message)); }, [panel, staff]);
  useEffect(() => { if (!feedback) return; const timer = window.setTimeout(() => setFeedback(""), 4500); return () => window.clearTimeout(timer); }, [feedback]);

  const counts = useMemo(() => ({ available: listings.filter((item) => item.availability === "AVAILABLE" && item.publish).length, newRequests: requests.filter((item) => ["NEW", "IN_REVIEW"].includes(item.status)).length, viewing: requests.filter((item) => item.type === "VIEWING").length, applications: requests.filter((item) => item.type === "APPLICATION").length }), [listings, requests]);
  const visibleRequests = useMemo(() => requests.filter((item) => (filter === "ALL" || item.type === filter) && `${item.contactName} ${item.email} ${item.property.reference}`.toLowerCase().includes(search.toLowerCase())), [filter, requests, search]);

  async function openRequest(id: string) { try { const item = await jsonRequest(`/api/admin/leasing-requests/${id}`); setRequest(item); } catch (cause) { setFeedback(cause instanceof Error ? cause.message : "Could not open request."); } }
  async function updateStatus(id: string, status: string) { try { await jsonRequest(`/api/admin/leasing-requests/${id}`, { method: "PUT", body: JSON.stringify({ status }) }); setFeedback("Request status updated."); await refresh(); if (request?.id === id) await openRequest(id); } catch (cause) { setFeedback(cause instanceof Error ? cause.message : "Status could not be updated."); } }
  async function updateListingState(item: Listing, status: string) { try { await jsonRequest(`/api/admin/properties/${encodeURIComponent(item.id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }); setFeedback(`${item.id} is now ${status.toLowerCase()}.`); await refresh(); } catch (cause) { setFeedback(cause instanceof Error ? cause.message : "Listing state could not be updated."); } }
  async function createResubmission(item: RequestItem, requiredDocuments: string[]) {
    try { const result = await jsonRequest(`/api/admin/leasing-requests/${item.id}/resubmission-link`, { method: "POST", body: JSON.stringify({ requiredDocuments }) }); setFeedback(result.emailSent ? `Secure upload link emailed to ${item.email}; it expires in 72 hours.` : `Email failed. Use the secure upload link in the application detail and contact ${item.email}.`); if (!result.emailSent && result.uploadUrl) await navigator.clipboard.writeText(result.uploadUrl).catch(() => undefined); await refresh(); await openRequest(item.id); return result; } catch (cause) { setFeedback(cause instanceof Error ? cause.message : "Could not create the link."); throw cause; }
  }
  async function markRead(item: Notice) { try { await jsonRequest(`/api/admin/notifications/${item.id}/read`, { method: "PUT" }); await refresh(); if (item.actionUrl?.includes("applications/")) await openRequest(item.actionUrl.split("/").pop() || ""); } catch { setFeedback("The notification could not be marked read."); } }
  async function logout() { await jsonRequest("/api/auth/logout", { method: "POST" }).catch(() => undefined); setStaff(null); }
  function toggleSound() { const value = !sound; setSound(value); setAudioReady(true); try { localStorage.setItem("rrc-admin-chime", value ? "on" : "off"); } catch { /* Preference is optional. */ } if (value) playChime(); }

  if (checking) return <main className="login-page"><p role="status">Checking staff session…</p></main>;
  if (!staff) return <Login onSignedIn={(user) => { setStaff(user); setAudioReady(true); }} />;

  const nav: [Panel, string][] = [["overview", "Overview"], ["listings", "Content & listings"], ["requests", "Leasing requests"], ["notifications", "Notifications"], ["careers", "Careers · HR"], ["emails", "Email delivery"], ["audit", "Audit trail"], ["settings", "Staff & settings"]];
  const titles: Record<Panel, string> = { overview: "Operations overview", listings: "Content & availability", requests: "Leasing requests", notifications: "Notifications", careers: "Careers and HR", emails: "Email delivery", audit: "Audit trail", settings: "Staff & settings" };
  const panelContent = panel === "overview" ? <>
    <div className="metric-grid"><div className="metric"><span>Published and available</span><strong>{counts.available}</strong></div><div className="metric"><span>Requests needing review</span><strong>{counts.newRequests}</strong></div><div className="metric"><span>Applications</span><strong>{counts.applications}</strong></div><div className="metric"><span>Viewing requests</span><strong>{counts.viewing}</strong></div></div>
    <section className="panel"><div className="panel-head"><h2>Recent leasing activity</h2><button className="action-button" onClick={() => setPanel("requests")}>View requests</button></div><RequestTable items={requests.slice(0, 6)} onOpen={openRequest} onStatus={updateStatus} /></section>
    <section className="panel"><div className="panel-head"><h2>Latest notifications</h2><button className="action-button" onClick={() => setPanel("notifications")}>All notifications ({unread} unread)</button></div><NotificationList items={notices.slice(0, 5)} onRead={markRead} onOpen={openRequest} /></section>
  </> : null;
  const listingsContent = <section className="panel"><div className="panel-head"><div><h2>Property listings</h2><small>Publication state controls the public catalogue; availability is managed separately.</small></div><button className="btn btn-primary" onClick={() => setEditor("new")}>Add property</button></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Listing</th><th>Location</th><th>Details</th><th>Monthly rent</th><th>State / availability</th><th>Action</th></tr></thead><tbody>{listings.map((item) => <tr key={item.id}><td><strong>{item.title}</strong><small>{item.id} · {item.type.toLowerCase()}</small></td><td>{item.area}<small>{item.city}</small></td><td>{item.kind}<small>{item.size} m² · {item.floor}</small></td><td>{money(item.rent)}</td><td><select aria-label={`Publication state for ${item.id}`} value={item.status || (item.publish ? "PUBLISHED" : "DRAFT")} onChange={event => void updateListingState(item, event.target.value)}>{["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"].map(value => <option key={value}>{value}</option>)}</select><small>{item.availability.replaceAll("_", " ")}</small></td><td><button className="action-button" onClick={() => setEditor(item)}>Edit</button></td></tr>)}{!listings.length && <tr><td colSpan={6}>No listings are saved yet. Add the first listing to begin.</td></tr>}</tbody></table></div></section>;
  const requestsContent = <section className="panel"><div className="panel-head"><h2>Applications and viewings</h2><div className="filter-row">{[["ALL", "All"], ["APPLICATION", "Applications"], ["VIEWING", "Viewings"]].map(([value, label]) => <button className="filter-chip" aria-pressed={filter === value} key={value} onClick={() => setFilter(value)}>{label}</button>)}</div></div><div className="toolbar"><strong>{visibleRequests.length} request{visibleRequests.length === 1 ? "" : "s"}</strong><input className="search-input" aria-label="Search requests" placeholder="Search applicant or listing" value={search} onChange={(event) => setSearch(event.target.value)} /></div><RequestTable items={visibleRequests} onOpen={openRequest} onStatus={updateStatus} /></section>;
  const notificationsContent = <section className="panel"><div className="panel-head"><div><h2>Notifications</h2><small>New items refresh every 30 seconds while this workspace is open.</small></div><button className="action-button" onClick={toggleSound}>{sound ? "Mute chime" : "Enable chime"}</button></div><NotificationList items={notices} onRead={markRead} onOpen={openRequest} /></section>;
  const auditContent = <section className="panel"><div className="panel-head"><div><h2>Who changed what</h2><small>Server-recorded actions, including listing rent and publication changes.</small></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Time</th><th>Staff member</th><th>Action</th><th>Record</th><th>Change summary</th></tr></thead><tbody>{auditItems.map(item => <tr key={item.id}><td>{date(item.createdAt)}</td><td>{item.actor?.displayName || "System"}<small>{item.actor?.email || "Automated event"}</small></td><td>{item.action.replaceAll("_", " ")}</td><td>{item.entityType}<small>{item.entityId}</small></td><td>{JSON.stringify(item.metadata ?? {})}</td></tr>)}{!auditItems.length && <tr><td colSpan={5}>No audit events are available yet.</td></tr>}</tbody></table></div></section>;
  const staffContent = <StaffSettings staff={staff} users={staffUsers} onCreated={user => setStaffUsers(current => [...current, user])} onStatusChanged={(id, status) => setStaffUsers(current => current.map(user => user.id === id ? { ...user, status } : user))} notify={setFeedback} />;
  const emailContent = <section className="panel"><div className="panel-head"><div><h2>Tracked email attempts</h2><small>Delivery state is recorded by the API; a SENT state confirms SMTP accepted the recipient, not inbox placement.</small></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Created</th><th>Recipient</th><th>Purpose</th><th>Status</th><th>Failure code</th></tr></thead><tbody>{deliveries.map(item => <tr key={item.id}><td>{date(item.queuedAt)}</td><td>{item.recipientEmail}</td><td>{item.templateKey.replaceAll("_", " ")}</td><td><span className="status-pill">{item.status}</span></td><td>{item.errorCode || "—"}</td></tr>)}{!deliveries.length && <tr><td colSpan={5}>No email attempts are recorded yet.</td></tr>}</tbody></table></div></section>;

  return <div className="admin-shell"><header className="admin-top"><Brand /><div className="admin-top-actions"><span className="staff-name">{staff.displayName} · {staff.role.replaceAll("_", " ")}</span><button className="action-button" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Mute notification chime" : "Enable notification chime"}>{sound ? "Chime on" : "Chime off"}</button><button className="action-button" onClick={logout}>Sign out</button></div></header><div className="admin-layout"><aside className="admin-sidebar" aria-label="Admin navigation">{nav.map(([id, label]) => <button key={id} className="admin-nav" aria-current={panel === id ? "page" : undefined} onClick={() => setPanel(id)}>{label}{id === "notifications" && unread > 0 && <span className="nav-count">{unread > 99 ? "99+" : unread}</span>}</button>)}<div className="admin-sidebar-foot">Signed in as {staff.email}<br /><a href="/" target="_blank" rel="noreferrer">Open public website ↗</a></div></aside><main className="admin-content"><div className="admin-page-head"><div><p className="eyebrow">RRC staff workspace</p><h1>{titles[panel]}</h1><p>Manage listings, applications, jobs, and staff activity.</p></div><button className="action-button" onClick={() => void refresh()}>Refresh</button></div>{panelContent}{panel === "listings" && listingsContent}{panel === "requests" && requestsContent}{panel === "notifications" && notificationsContent}{panel === "careers" && <CareersPanel notify={setFeedback} />}{panel === "audit" && auditContent}{panel === "settings" && staffContent}{panel === "emails" && emailContent}</main></div>
    {editor && <ListingEditor listing={editor === "new" ? undefined : editor} onClose={() => setEditor(null)} onSaved={() => void refresh()} notify={setFeedback} />}
    {request && <RequestDetail item={request} onClose={() => setRequest(null)} onStatus={(status) => void updateStatus(request.id, status)} onResubmit={(required) => createResubmission(request, required)} />}
    {feedback && <div className="toast" role="status" aria-live="polite">{feedback}</div>}
  </div>;
}

function RequestTable({ items, onOpen, onStatus }: { items: RequestItem[]; onOpen: (id: string) => void; onStatus: (id: string, status: string) => void }) {
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>Received</th><th>Type</th><th>Applicant</th><th>Listing</th><th>Status</th><th>Open</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{date(item.requestedAt)}</td><td>{item.type === "VIEWING" ? "Viewing" : "Application"}</td><td><strong>{item.contactName}</strong><small>{item.email}</small></td><td>{item.property.reference}<small>{item.property.area.name}</small></td><td><select aria-label={`Request status for ${item.contactName}`} value={item.status} onChange={(event) => onStatus(item.id, event.target.value)}>{["NEW", "IN_REVIEW", "SCHEDULED", "APPROVED", "DECLINED", "CLOSED"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></td><td><button className="action-button" onClick={() => onOpen(item.id)}>Details</button></td></tr>)}{!items.length && <tr><td colSpan={6}>No requests match this filter.</td></tr>}</tbody></table></div>;
}

function NotificationList({ items, onRead, onOpen }: { items: Notice[]; onRead: (item: Notice) => void; onOpen: (id: string) => void }) {
  return <div className="panel-body">{items.map((item) => <article className="notification-item" key={item.id}><div><h3>{item.title}</h3><p>{item.body}</p><time>{date(item.createdAt)}</time></div><div className="filter-row">{item.actionUrl?.includes("applications/") && <button className="action-button" onClick={() => onOpen(item.actionUrl!.split("/").pop() || "")}>Open</button>}{item.status !== "READ" && <button className="action-button" onClick={() => onRead(item)}>Mark read</button>}</div></article>)}{!items.length && <p>No notifications yet. New applications and viewing requests will appear here.</p>}</div>;
}

function RequestDetail({ item, onClose, onStatus, onResubmit }: { item: RequestItem; onClose: () => void; onStatus: (status: string) => void; onResubmit: (required: string[]) => Promise<{ uploadUrl?: string; emailSent: boolean }> }) {
  const [required, setRequired] = useState<string[]>([]); const [custom, setCustom] = useState(""); const [working, setWorking] = useState(false); const [link, setLink] = useState(""); const [error, setError] = useState("");
  const fields = Object.entries(item.applicationData || {}).filter(([key, value]) => !["accuracy", "consent", "previewAcknowledgement", "typedName"].includes(key) && value !== "" && value !== false);
  async function sendRequest(all = required) { if (!all.length) { setError("Select at least one document to request."); return; } setWorking(true); setError(""); try { const result = await onResubmit(all); setLink(result.uploadUrl || ""); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not send the request."); } finally { setWorking(false); } }
  const options = ["Government-issued ID", "Proof of income", "Business registration", "Authorization letter", "Other supporting document"];
  return <div className="overlay"><section className="modal request-detail" role="dialog" aria-modal="true" aria-labelledby="request-detail-title"><header className="modal-header"><div><p className="eyebrow detail-eyebrow">{item.type} · {item.status.replaceAll("_", " ")}</p><h2 id="request-detail-title">{item.contactName}</h2></div><button className="icon-button" aria-label="Close request details" onClick={onClose}>×</button></header><div className="modal-body"><p><a href={`mailto:${item.email}`}>{item.email}</a>{item.phone && <> · <a href={`tel:${item.phone}`}>{item.phone}</a></>}<br />{item.property.reference} · {item.property.name} · {item.property.area.name}</p><section className="detail-section"><h3>Request details</h3><dl className="review-list">{fields.length ? fields.map(([key, value]) => <div key={key}><dt>{key.replace(/([A-Z])/g, " $1").replace(/^./, (text) => text.toUpperCase())}</dt><dd>{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>) : <div><dt>Notes</dt><dd>{item.notes || "No additional details were supplied."}</dd></div>}</dl></section><section className="detail-section"><h3>Submitted documents</h3>{item.documents?.length ? <ul className="document-list">{item.documents.map((file) => <li key={file.id}><span><strong>{file.kind}</strong><small>{file.fileName} · {date(file.submittedAt)}</small></span><a className="action-button" href={`${platform}/api/admin/application-documents/${encodeURIComponent(file.id)}`} target="_blank" rel="noreferrer">Open file</a></li>)}</ul> : <p>No documents have been submitted yet.</p>}</section>{item.type === "APPLICATION" && <section className="detail-section"><h3>Request missing documents</h3><p>A private 72-hour upload link will be emailed to {item.email}. The applicant will see their existing details and only the selected requirements.</p>{error && <div className="form-error" role="alert">{error}</div>}{link && <div className="form-success">Upload link: <a href={link} target="_blank" rel="noreferrer">Open secure form</a></div>}<div className="required-checklist">{options.map(option => <label key={option}><input type="checkbox" checked={required.includes(option)} onChange={event => setRequired(current => event.target.checked ? [...current, option] : current.filter(value => value !== option))} />{option}</label>)}<label className="field"><span>Custom requirement</span><input value={custom} onChange={event => setCustom(event.target.value)} placeholder="e.g. Latest utility bill" /></label><button type="button" className="btn btn-primary" disabled={working} onClick={() => void sendRequest(custom.trim() && !required.includes(custom.trim()) ? [...required, custom.trim()] : required)}>{working ? "Sending…" : "Email secure upload request"}</button></div></section>}<div className="form-actions"><label className="field"><span>Update status</span><select value={item.status} onChange={(event) => onStatus(event.target.value)}>{["NEW", "IN_REVIEW", "SCHEDULED", "APPROVED", "DECLINED", "CLOSED"].map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label><button className="btn btn-secondary" onClick={onClose}>Close</button></div></div></section></div>;
}

function StaffSettings({ staff, users, onCreated, onStatusChanged, notify }: { staff: Staff; users: StaffUser[]; onCreated: (user: StaffUser) => void; onStatusChanged: (userId: string, status: string) => void; notify: (value: string) => void }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const formElement = event.currentTarget; setBusy(true); setError(""); const form = new FormData(formElement); try { const result = await jsonRequest("/api/admin/users", { method: "POST", body: JSON.stringify({ displayName: String(form.get("displayName")), email: String(form.get("email")), password: String(form.get("password")), role: String(form.get("role")) }) }); onCreated({ ...result.user, displayName: String(form.get("displayName")), status: "ACTIVE", createdAt: new Date().toISOString() }); formElement.reset(); notify("Staff account created."); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not create the account."); } finally { setBusy(false); } }
  async function setAccountState(user: StaffUser, status: string) { setError(""); try { await jsonRequest(`/api/admin/users/${user.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }); onStatusChanged(user.id, status); notify(`Staff account ${status.toLowerCase()}.`); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update staff state."); } }
  return <><section className="panel"><div className="panel-head"><div><h2>Staff accounts</h2><small>Role-based access is enforced by the API. Suspended sessions are revoked immediately.</small></div></div>{error && <div className="form-error" role="alert">{error}</div>}<div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Access</th></tr></thead><tbody>{users.map(user => <tr key={user.id}><td>{user.displayName}</td><td>{user.email}</td><td>{user.role.replaceAll("_", " ")}</td><td>{user.status}</td><td>{staff.role === "SUPER_ADMIN" && <button type="button" className="action-button" onClick={() => void setAccountState(user, user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE")}>{user.status === "ACTIVE" ? "Suspend" : "Reactivate"}</button>}</td></tr>)}{!users.length && <tr><td colSpan={5}>{staff.role === "SUPER_ADMIN" ? "No staff accounts are available." : "Staff account administration is reserved for the Super Admin."}</td></tr>}</tbody></table></div></section>{staff.role === "SUPER_ADMIN" && <section className="panel"><div className="panel-head"><div><h2>Add staff account</h2><small>Use a unique email and a temporary password of at least 12 characters; share it securely.</small></div></div><form className="panel-body" onSubmit={create}>{error && <div className="form-error" role="alert">{error}</div>}<div className="form-grid"><div className="field"><label htmlFor="staff-new-name">Full name</label><input id="staff-new-name" name="displayName" required minLength={2} /></div><div className="field"><label htmlFor="staff-new-email">Work email</label><input id="staff-new-email" name="email" type="email" required /></div><div className="field"><label htmlFor="staff-new-password">Temporary password</label><input id="staff-new-password" name="password" type="password" required minLength={12} autoComplete="new-password" /></div><div className="field"><label htmlFor="staff-new-role">Role</label><select id="staff-new-role" name="role"><option value="LEASING">Leasing</option><option value="HR_MANAGER">HR Manager</option><option value="HR_STAFF">HR Staff</option><option value="CONTENT_MANAGER">Content Manager</option><option value="ADMIN">Admin</option><option value="AUDITOR">Auditor</option></select></div></div><button className="btn btn-primary" disabled={busy}>{busy ? "Creating…" : "Create staff account"}</button></form></section>}</>;
}

function CareersPanel({ notify }: { notify: (value: string) => void }) {
  const [jobs, setJobs] = useState<JobItem[]>([]); const [applicants, setApplicants] = useState<CareerItem[]>([]); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => { try { const [jobData, applicantData] = await Promise.all([jsonRequest("/api/admin/jobs"), jsonRequest("/api/admin/career-applications")]); setJobs(jobData); setApplicants(applicantData); } catch (cause) { setError(cause instanceof Error ? cause.message : "HR records could not load."); } }, []);
  useEffect(() => { void reload(); }, [reload]);
  async function saveJob(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement); setBusy(true); setError(""); const payload = { reference: String(form.get("reference")), title: String(form.get("title")), department: String(form.get("department")), employmentType: String(form.get("employmentType")), location: String(form.get("location")), description: String(form.get("description")), requirements: String(form.get("requirements")), status: String(form.get("status")) }; try { await jsonRequest("/api/admin/jobs", { method: "POST", body: JSON.stringify(payload) }); formElement.reset(); notify("Job posting created."); await reload(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this job."); } finally { setBusy(false); } }
  async function changeStatus(application: CareerItem, status: string) { try { await jsonRequest(`/api/admin/career-applications/${application.id}`, { method: "PUT", body: JSON.stringify({ status }) }); notify(`Applicant status updated to ${status.replaceAll("_", " ")}.`); await reload(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update the applicant."); } }
  async function toggleJob(job: JobItem, status: string) { try { await jsonRequest(`/api/admin/jobs/${job.id}`, { method: "PUT", body: JSON.stringify({ reference: job.reference, title: job.title, department: job.department, employmentType: job.employmentType, location: job.location, description: job.description, requirements: job.requirements, status }) }); notify(`Job ${job.reference} is now ${status.toLowerCase()}.`); await reload(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update this job."); } }
  return <><section className="panel"><div className="panel-head"><div><h2>Job postings</h2><small>HR can publish, unpublish, or archive open positions.</small></div></div>{error && <div className="form-error" role="alert">{error}</div>}<div className="table-wrap"><table className="data-table"><thead><tr><th>Position</th><th>Department</th><th>Location</th><th>Status</th><th>Action</th></tr></thead><tbody>{jobs.map(job => <tr key={job.id}><td>{job.title}<small>{job.reference} · {job.employmentType}</small></td><td>{job.department}</td><td>{job.location}</td><td>{job.status}</td><td><select aria-label={`Status for ${job.title}`} value={job.status} onChange={event => void toggleJob(job, event.target.value)}>{["DRAFT", "PUBLISHED", "UNPUBLISHED", "ARCHIVED"].map(value => <option key={value}>{value}</option>)}</select></td></tr>)}{!jobs.length && <tr><td colSpan={5}>No job postings yet.</td></tr>}</tbody></table></div></section><section className="panel"><div className="panel-head"><h2>Create job posting</h2></div><form className="panel-body" onSubmit={saveJob}><div className="form-grid"><div className="field"><label htmlFor="job-reference">Job reference</label><input id="job-reference" name="reference" required pattern="JOB-[A-Z0-9-]{2,24}" placeholder="JOB-HR-01" /></div><div className="field"><label htmlFor="job-title">Position title</label><input id="job-title" name="title" required minLength={3} /></div><div className="field"><label htmlFor="job-department">Department</label><input id="job-department" name="department" required defaultValue="Human Resources" /></div><div className="field"><label htmlFor="job-type">Employment type</label><select id="job-type" name="employmentType"><option>Full-time</option><option>Part-time</option><option>Contract</option></select></div><div className="field"><label htmlFor="job-location">Location</label><input id="job-location" name="location" required defaultValue="Davao City" /></div><div className="field"><label htmlFor="job-status">Initial status</label><select id="job-status" name="status"><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option></select></div><div className="field full"><label htmlFor="job-description">Role description</label><textarea id="job-description" name="description" required minLength={30} /></div><div className="field full"><label htmlFor="job-requirements">Requirements</label><textarea id="job-requirements" name="requirements" required minLength={10} /></div></div><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save job posting"}</button></form></section><section className="panel"><div className="panel-head"><div><h2>Career applications</h2><small>Candidate documents are private and available only to HR-authorized staff.</small></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Received</th><th>Applicant</th><th>Position</th><th>Documents</th><th>Stage</th></tr></thead><tbody>{applicants.map(applicant => <tr key={applicant.id}><td>{date(applicant.submittedAt)}</td><td>{applicant.fullName}<small><a href={`mailto:${applicant.email}`}>{applicant.email}</a></small></td><td>{applicant.jobPosting.title}<small>{applicant.jobPosting.reference}</small></td><td>{applicant.documents.map(file => <a key={file.id} className="action-button" href={`${platform}/api/admin/career-documents/${encodeURIComponent(file.id)}`}>{file.kind}: {file.fileName}</a>)}</td><td><select aria-label={`Stage for ${applicant.fullName}`} value={applicant.status} onChange={event => void changeStatus(applicant, event.target.value)}>{["NEW", "IN_REVIEW", "INTERVIEW", "OFFERED", "DECLINED", "CLOSED"].map(value => <option key={value}>{value}</option>)}</select></td></tr>)}{!applicants.length && <tr><td colSpan={5}>No career applications received yet.</td></tr>}</tbody></table></div></section></>;
}
