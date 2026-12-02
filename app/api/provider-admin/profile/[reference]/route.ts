import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireProviderAdmin } from '@/services/providerAdminSession';
import { getSupabaseAdmin } from '@/services/supabaseAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_IMAGE_BYTES = 500 * 1024;
const PROVIDER_FIELDS = 'id, name, first_name, last_name, category, location, bio, image_url, banner_url, portfolio_urls, proof_of_work, portfolio_images, status, approval_status, updated_at';
type Context = { params: Promise<{ reference: string }> };
type Database = ReturnType<typeof getSupabaseAdmin>;

class ProfileError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

function json(value: object, status = 200) {
  return NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store, max-age=0' } });
}

function errorResponse(error: unknown) {
  if (error instanceof ProfileError) return json({ error: error.message }, error.status);
  if (error instanceof Error && error.name === 'UnauthorisedError') return json({ error: 'Sign in to open the profile editor.' }, 401);
  console.error('Admin provider profile request failed:', error);
  return json({ error: 'Unable to complete this profile request. Please try again.' }, 500);
}

function imageLinks(...collections: unknown[]) {
  return [...new Set(collections.flatMap(items => {
    if (Array.isArray(items)) return items;
    if (typeof items !== 'string') return [];
    if (/^https:\/\//i.test(items)) return [items];
    try {
      const parsed = JSON.parse(items);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  })
    .filter((url): url is string => typeof url === 'string' && /^https:\/\//i.test(url)))].slice(0, 10);
}

async function loadProfile(db: Database, reference: string) {
  const match = /^(application-)?([1-9]\d*)$/.exec(reference);
  const id = Number(match?.[2]);
  if (!Number.isSafeInteger(id)) throw new ProfileError('Profile not found.', 404);
  const applicationId = match?.[1] ? id : null;
  let providerId: number | null = applicationId ? null : id;

  if (applicationId) {
    const { data: app, error } = await db.from('artisan_applications')
      .select('id, status, first_name, last_name, trade, location, bio, portfolio_images, images')
      .eq('id', applicationId).maybeSingle();
    if (error) throw error;
    if (!app) throw new ProfileError('Application not found.', 404);
    if (app.status === 'pending') {
      return {
        applicationId, providerId, revision: null, published: false,
        provider: { id: 0, name: null, first_name: app.first_name, last_name: app.last_name,
          category: app.trade, location: app.location, bio: app.bio, image_url: null, banner_url: null,
          portfolio_urls: imageLinks(app.portfolio_images, app.images) },
      };
    }
    if (app.status !== 'awaiting_claim') throw new ProfileError('This application is no longer awaiting approval. Open the current record from the dashboard.', 409);

    const { data: invite, error: inviteError } = await db.from('provider_claim_invites')
      .select('artisan_id').eq('application_id', applicationId).in('status', ['pending', 'sent', 'claimed'])
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (inviteError) throw inviteError;
    if (!invite) throw new ProfileError('Open the linked provider from the dashboard.', 409);
    providerId = invite.artisan_id;
  }

  const { data, error } = await db.from('artisans').select(PROVIDER_FIELDS).eq('id', providerId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ProfileError('Profile not found.', 404);
  const published = data.status === 'active' && data.approval_status === 'approved';
  if (!published && (data.status !== 'draft' || !['pending', 'awaiting_claim', 'claimed_pending_approval'].includes(data.approval_status || 'pending'))) {
    throw new ProfileError('This profile is unavailable for approval.', 409);
  }
  const { status: _status, approval_status: _approval, updated_at: revision, proof_of_work, portfolio_images, ...provider } = data;
  return { applicationId, providerId, revision, published, provider: { ...provider, portfolio_urls: imageLinks(provider.portfolio_urls, proof_of_work, portfolio_images) } };
}

async function jpeg(file: FormDataEntryValue, label: string) {
  if (!(file instanceof File) || file.type !== 'image/jpeg' || file.size < 3 || file.size > MAX_IMAGE_BYTES) {
    throw new ProfileError(`${label} could not be processed. Choose the image again.`, 400);
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.readUIntBE(0, 3) !== 0xffd8ff) throw new ProfileError(`${label} could not be opened.`, 400);
  return bytes;
}

export async function GET(request: Request, { params }: Context) {
  try {
    requireProviderAdmin(request);
    const { reference } = await params;
    const { provider, revision, published } = await loadProfile(getSupabaseAdmin(), reference);
    return json({ provider, revision, published });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    requireProviderAdmin(request);
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) return json({ error: 'Cross-origin requests are not allowed.' }, 403);
    const { reference } = await params;
    const db = getSupabaseAdmin();
    const { applicationId, providerId, provider, revision, published } = await loadProfile(db, reference);
    const form = await request.formData();
    if (form.get('agreed') !== 'true') throw new ProfileError('Confirm you have permission to publish this profile and its photos.', 400);
    if (form.get('revision') !== (revision ?? '')) throw new ProfileError('This profile has changed. Reload it before saving.', 409);
    const bio = form.get('bio');
    if (typeof bio !== 'string' || bio.trim().length > 600) throw new ProfileError('Use a profile description of 600 characters or fewer.', 400);
    const work = form.getAll('portfolio');
    if (work.length > Math.min(5, 10 - provider.portfolio_urls.length)) throw new ProfileError('The profile can hold up to ten work photos. Choose fewer new photos.', 400);
    const files = await Promise.all([
      ...['profile', 'banner'].flatMap(key => {
        const file = form.get(key);
        return file ? [{ key, file }] : [];
      }),
      ...work.map((file, index) => ({ key: `work-${index + 1}`, file })),
    ].map(async ({ key, file }) => ({ key, bytes: await jpeg(file, key.startsWith('work-') ? 'A work photo' : 'The profile image') })));

    const bucket = db.storage.from('artisan_media');
    const uploaded: string[] = [];
    const prefix = `admin-profiles/${randomUUID()}`;
    let imageUrl = provider.image_url;
    let bannerUrl = form.get('resetBanner') === 'true' ? null : provider.banner_url;
    const portfolio = [...provider.portfolio_urls];
    let saving = false;
    try {
      for (const { key, bytes } of files) {
        const path = `${prefix}/${key}.jpg`;
        const { error } = await bucket.upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error;
        uploaded.push(path);
        const { data: { publicUrl } } = bucket.getPublicUrl(path);
        if (key === 'profile') imageUrl = publicUrl;
        else if (key === 'banner') bannerUrl = publicUrl;
        else portfolio.push(publicUrl);
      }

      saving = true;
      const { data: savedId, error } = await db.rpc('admin_save_provider_profile', {
        p_provider_id: providerId, p_application_id: applicationId, p_revision: revision,
        p_profile: { bio: bio.trim() || null, image_url: imageUrl, banner_url: bannerUrl, portfolio_urls: portfolio },
      });
      if (error?.code === 'P0001') throw new ProfileError(error.message, 409);
      if (error?.code === '23505') throw new ProfileError('This provider already exists. Open the current profile from the dashboard.', 409);
      if (error || !savedId) throw error || new Error('Provider save returned no identifier.');
      return json({ providerId: savedId, message: published ? 'Your changes are live on the provider profile.' : 'The provider profile is live in the Skills Connect Pro directory.' });
    } catch (error) {
      if (uploaded.length) {
        // PostgREST errors have a code on rejection. An interrupted response may have committed.
        if (!saving || error instanceof ProfileError || (typeof error === 'object' && error !== null && 'code' in error && error.code !== '')) {
          await bucket.remove(uploaded);
        }
      }
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
