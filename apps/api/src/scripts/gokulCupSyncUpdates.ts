import path from 'path';
import { randomUUID } from 'crypto';
import dotenv from 'dotenv';
import { CricketRole, prisma } from '@auctionos/database';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

export type GokulCategory = 'LEGENDS' | 'MEN' | 'WOMEN';

export interface PhotoCorrectionEntry {
  group: 'WOMEN' | 'MEN';
  index: number;
  fullName: string;
  sourceUrl: string | null;
  keepExistingReason?: string;
}

export interface NewPlayerEntry {
  category: GokulCategory;
  fullName: string;
  age: number | null;
}

export interface UrlCheckResult {
  sourceUrl: string;
  normalizedUrl: string;
  accessible: boolean;
  status: number | string;
  contentType: string;
  reason?: string;
}

export interface UpdatePlanOptions {
  organizationId?: string;
  tournamentIds?: Partial<Record<GokulCategory, string>>;
  apply?: boolean;
  verifyUrls?: boolean;
  urlChecker?: (rawUrl: string) => Promise<UrlCheckResult>;
}

export interface PhotoCorrectionSummaryItem {
  index: number;
  listedGroup: 'WOMEN' | 'MEN';
  matchedCategory: GokulCategory | null;
  playerId: string | null;
  playerNumber: number | null;
  fullName: string;
  matchedDbName: string | null;
  status:
    | 'WOULD_UPDATE'
    | 'UPDATED'
    | 'ALREADY_CURRENT'
    | 'INTENTIONAL_KEEP'
    | 'FAILED_URL'
    | 'UNMATCHED_OR_AMBIGUOUS';
  normalizedUrl: string | null;
  httpStatus?: number | string;
  contentType?: string;
  note?: string;
}

export interface NewPlayerSummaryItem {
  category: GokulCategory;
  fullName: string;
  age: number | null;
  playerNumber: number | null;
  basePrice: string | null;
  status: 'WOULD_CREATE' | 'CREATED' | 'ALREADY_EXISTS';
  playerId: string | null;
  lotSequenceOrder: number | null;
}

export interface GokulUpdateReport {
  mode: 'DRY_RUN' | 'APPLY';
  tournaments: Record<GokulCategory, { id: string; name: string; auctionId: string | null }>;
  countsBefore: Record<GokulCategory, number> & { TOTAL: number };
  countsAfter: Record<GokulCategory, number> & { TOTAL: number };
  imageCorrections: {
    totalEntries: number;
    entriesWithUrls: number;
    intentionalKeepCount: number;
    updatedCount: number;
    alreadyCurrentCount: number;
    failedUrlCount: number;
    unmatchedOrAmbiguousCount: number;
    items: PhotoCorrectionSummaryItem[];
  };
  newPlayers: {
    totalRequested: number;
    createdCount: number;
    alreadyExistsCount: number;
    byCategoryCreated: Record<GokulCategory, number>;
    items: NewPlayerSummaryItem[];
  };
}

export const PHOTO_CORRECTION_ENTRIES: PhotoCorrectionEntry[] = [
  // A. WOMEN – Image Corrections (49)
  { group: 'WOMEN', index: 1, fullName: 'KINJAL DIPESH SHAH', sourceUrl: 'https://drive.google.com/file/d/1xlKuKHwJbRFWqNRJqfOfScm9rKsI6S9r/view' },
  { group: 'WOMEN', index: 2, fullName: 'JIAH AJAY SHAH', sourceUrl: 'https://drive.google.com/file/d/1vENcdfI1qrrkjCgg0EVZz8j55VSTyiat/view' },
  { group: 'WOMEN', index: 3, fullName: 'HARSHIKA SANJAY GANGAR', sourceUrl: 'https://drive.google.com/file/d/17qqME6FMPTAJ5cw5S1Gn3yM5P5QyWJkW/view' },
  { group: 'WOMEN', index: 4, fullName: 'STUTI SHASHANK CHHEDA', sourceUrl: 'https://drive.google.com/file/d/1zLCvJqnQJMvxo0wbFkmMwXTLPZXSbYko/view' },
  { group: 'WOMEN', index: 5, fullName: 'RISHVI KUNAL GALA', sourceUrl: 'https://drive.google.com/file/d/1FfVxdt0q218tLvhmLexONqR2FSv51u3r/view' },
  { group: 'WOMEN', index: 6, fullName: 'SHEFALI KUNAL GALA', sourceUrl: 'https://drive.google.com/open?id=1y0A1UevVixFuPp7_4urHbd5I-9z3-ro3' },
  { group: 'WOMEN', index: 7, fullName: 'ARCHI MEGH SHAH', sourceUrl: 'https://drive.google.com/open?id=1RYz1atU6yCMlsGqqvbPLrSeSNwp4ENGA' },
  { group: 'WOMEN', index: 8, fullName: 'CHARMI NIKHIL HARIA', sourceUrl: 'https://drive.google.com/open?id=1ri4Cow7XqTRP8dXGx_-dVPhuBCwpcWsS' },
  { group: 'WOMEN', index: 9, fullName: 'AARCHI DEEPAK GOSAR', sourceUrl: 'https://drive.google.com/open?id=12kwZcLIRRMpCqeY3MKc_EQ5ebi7cqppq' },
  { group: 'WOMEN', index: 10, fullName: 'JIA VIRAL SHAH', sourceUrl: 'https://drive.google.com/open?id=15aJ3nyEsWw5PkHurqn-VF-jcP4dvKHvd' },
  { group: 'WOMEN', index: 11, fullName: 'KINJAL JINESH BAHUA', sourceUrl: 'https://drive.google.com/open?id=1SUBt2vWN6-vL1wcGc6LUgozL2YZsadiq' },
  { group: 'WOMEN', index: 12, fullName: 'JINAL AADESH DEDHIA', sourceUrl: 'https://drive.google.com/open?id=1zK7n2Pfk-956rgwuoFYn8Y4yE8V6vcJ1' },
  { group: 'WOMEN', index: 13, fullName: 'MITALI DEEP GALA', sourceUrl: 'https://drive.google.com/file/d/1UQxoJ91YnOb7BQlUwBP9H89veqj1v6a8/view?usp=drivesdk' },
  { group: 'WOMEN', index: 14, fullName: 'VIBHA ARPIT DEDHIA', sourceUrl: 'https://drive.google.com/open?id=1O12jJuTY3GH31ywnUpBw9GBB5Ib-jm0S' },
  { group: 'WOMEN', index: 15, fullName: 'BHUMI MALAY SHAH', sourceUrl: 'https://drive.google.com/open?id=11RWs4YdWe6c63jZXrXs5OxNPcMA4q2mh' },
  { group: 'WOMEN', index: 16, fullName: 'NITI HITESH GALA', sourceUrl: 'https://drive.google.com/open?id=1EzSBr2qBWhsw0o0V-Dn7EIt_V2yGpFAX' },
  { group: 'WOMEN', index: 17, fullName: 'URMI DILIP SAVLA', sourceUrl: 'https://drive.google.com/open?id=1xNjhwrEv4Zo2ED6VPdvm76LenXqszklK' },
  { group: 'WOMEN', index: 18, fullName: 'MANSI ANKIT DEDHIA', sourceUrl: 'https://drive.google.com/open?id=1CEuhofTer7zC_2UWo0IC8O6jfXo0LbmP' },
  { group: 'WOMEN', index: 19, fullName: 'RICHA HARISH CHHEDA', sourceUrl: 'https://drive.google.com/file/d/12F2aZLwMIvKh33rZVMaXegd7nbOywTYB/view' },
  { group: 'WOMEN', index: 20, fullName: 'DEEPA RITESH SHAH', sourceUrl: 'https://drive.google.com/open?id=1wb9aHXPaPgDz1CXNoPYNkwsIC4GFUWqE' },
  { group: 'WOMEN', index: 21, fullName: 'SHRIYA RITESH SHAH', sourceUrl: 'https://drive.google.com/open?id=1xBDgxRTwjmNvlWd2ppbSWMs92uIIL_rv' },
  { group: 'WOMEN', index: 22, fullName: 'SHRUTI VIVEQ CHHEDA', sourceUrl: 'https://drive.google.com/open?id=1J_IOPJMOxhhdH5A454JfCTBIJyge6tsa' },
  { group: 'WOMEN', index: 23, fullName: 'POOJA TUSHAR CHHEDA', sourceUrl: 'https://drive.google.com/open?id=1Na2EaPmqoQVx9bNkAA9Jx95m0q73LMVC' },
  { group: 'WOMEN', index: 24, fullName: 'CHINMAYI UPEN GADA', sourceUrl: 'https://drive.google.com/file/d/1dWoaxGQQcACkqNgGDM6ZxJV-le6gFgon/view' },
  { group: 'WOMEN', index: 25, fullName: 'KHUSHBU ANUP RAJPUT', sourceUrl: 'https://drive.google.com/file/d/1xQ6p_bp8QUhQS6Aj7CyHEtUcDiEDZ2FB/view' },
  { group: 'WOMEN', index: 26, fullName: 'PURVI SAMEER SHAH', sourceUrl: 'https://drive.google.com/open?id=10GfEeCxCYqyTnrT2mlHVAEfREA6SttK6' },
  { group: 'WOMEN', index: 27, fullName: 'MEETA DHIREN GANGAR', sourceUrl: 'https://drive.google.com/open?id=18NTukLLYXMJp-pUquBvTWtlcjnQlMVpi' },
  { group: 'WOMEN', index: 28, fullName: 'PANKTI TUSHAR MARU', sourceUrl: 'https://drive.google.com/open?id=1K7qBKLhVzqjshrtdqFVmo913tDtGRqdW' },
  { group: 'WOMEN', index: 29, fullName: 'HARSHVI ASHWIN HARIA', sourceUrl: 'https://drive.google.com/open?id=1AO9pt0TcKDlobmU45JD9ehNUZxs3Dg0Y' },
  { group: 'WOMEN', index: 30, fullName: 'Jaini Mohan Gada (Shah)', sourceUrl: 'https://drive.google.com/open?id=18_dvoiphM7miktG2zAreXDP0aiPCYIuN' },
  { group: 'WOMEN', index: 31, fullName: 'PREKSHA VIPUL KAKKA', sourceUrl: 'https://drive.google.com/open?id=1CU7lCOwlzr2gXRyfHvLPvB7-bvisCiul' },
  { group: 'WOMEN', index: 32, fullName: 'HASTI TARACHAND GOSAR', sourceUrl: 'https://drive.google.com/file/d/11fQkLAZmrAJilgFNobc04paBNqmJDfkC/view' },
  { group: 'WOMEN', index: 33, fullName: 'SHWETA DHAVAL VORA', sourceUrl: 'https://drive.google.com/open?id=1F5OuvsVLrqU6hD9qH7cGV4GZMfN2MJ0w' },
  { group: 'WOMEN', index: 34, fullName: 'SURABHI RAJ GALA', sourceUrl: 'https://drive.google.com/file/d/16oFueQ8fTBdOxg4rGuHHqvBy9sMDWYyu/view' },
  { group: 'WOMEN', index: 35, fullName: 'MAITRY TEJAS GALA', sourceUrl: 'https://drive.google.com/file/d/1ZQVAdBUMvxDX9QOdISkcvytTKaMsdb8i/view' },
  { group: 'WOMEN', index: 36, fullName: 'JAYATI CHIRAG GOGRI', sourceUrl: 'https://drive.google.com/open?id=12_rKLlzTf3uKyRSrY28bVfq2yoHELRe5' },
  { group: 'WOMEN', index: 37, fullName: 'FORAM AKSHAY NANDU', sourceUrl: 'https://drive.google.com/open?id=1CWdoytvMNTJQHSZhfJklL0AzBUQjwCDJ' },
  { group: 'WOMEN', index: 38, fullName: 'PRISHA RITESH BHEDA', sourceUrl: 'https://drive.google.com/file/d/1K1VsJU-meLBgbCBGp79eHrvPul0rkEim/view' },
  { group: 'WOMEN', index: 39, fullName: 'Neha Nirav Satiya Nirav Satiya', sourceUrl: 'https://drive.google.com/open?id=1muXh1AL9QadelGWIU9qI3TCYBtmb9oix' },
  { group: 'WOMEN', index: 40, fullName: 'DARSHI PARESH SATRA', sourceUrl: 'https://drive.google.com/open?id=1AI0Tr433K1fKzclyiG3XO2dUr2xJnRuk' },
  { group: 'WOMEN', index: 41, fullName: 'DOLLY HASMUKH SAVLA', sourceUrl: 'https://drive.google.com/open?id=1ff1ehXi0TabraxKoi64H4s9PSmGUpDm_' },
  { group: 'WOMEN', index: 42, fullName: 'NIDHI VIJAY DEDHIA', sourceUrl: 'https://drive.google.com/open?id=1aXZzQOLFHlBQIyoeeyvFBhNYsQDk2NCZ' },
  { group: 'WOMEN', index: 43, fullName: 'GEETA BHARAT GADA', sourceUrl: 'https://drive.google.com/open?id=1DJQxzPdEhaVN_Q4HU4yhqhJ0l5pYrfDL' },
  { group: 'WOMEN', index: 44, fullName: 'REKHA PARESH SHETHIA', sourceUrl: 'https://drive.google.com/open?id=1_bAU8QHRMPPUwXvlii0qqZ7PzqCNOCUA' },
  { group: 'WOMEN', index: 45, fullName: 'DARSHI PARESH SHETHIA', sourceUrl: 'https://drive.google.com/open?id=1yEm_cuDfxHWatJ25o8PcHBqy5_kZgWBv' },
  { group: 'WOMEN', index: 46, fullName: 'BHAVNA HIMAY MARU', sourceUrl: null, keepExistingReason: 'Keep existing/default initial image. Do not change.' },
  { group: 'WOMEN', index: 47, fullName: 'DIPTI KAMLESH MAMANIYA', sourceUrl: 'https://drive.google.com/open?id=1X016xm6Ymdy6BKeuPEPvA4uvsBNKF-K_' },
  { group: 'WOMEN', index: 48, fullName: 'BHUMIKA HIMESH GALA', sourceUrl: 'https://drive.google.com/open?id=1neKGsOlYm4NsHQ-EJ-_PMHRDSMhZgKZD' },
  { group: 'WOMEN', index: 49, fullName: 'ISHANI NEEL DEDHIYA', sourceUrl: 'https://drive.google.com/open?id=19a30SQdTW4GaVZ9MaaG25vg56qCkxIf2' },

  // B. Listed under MEN in prompt (players #1-#25 correspond to GOKUL CUP – LEGENDS)
  { group: 'MEN', index: 1, fullName: 'JAYESH HIRJI DEDHIA', sourceUrl: 'https://drive.google.com/file/d/1WimfLulytP_1iYxI1Nv9uuN_5UnGO2fG/view' },
  { group: 'MEN', index: 2, fullName: 'BHARAT CHAMPSHI KARANI', sourceUrl: 'https://drive.google.com/file/d/1cEjPnki_K4fLMfcG9roUnpVUZb5vsVU3/view' },
  { group: 'MEN', index: 3, fullName: 'KEKIN DINESH GOGRI', sourceUrl: 'https://drive.google.com/file/d/1dZRwV0ngP2W33Yes3RYw0-Sbj-Dgp4zo/view' },
  { group: 'MEN', index: 4, fullName: 'JAYESH VISANJI GALA', sourceUrl: 'https://drive.google.com/file/d/1eOvong_jQ2ttDdUkZ0zqG-d-zoOi37HF/view' },
  { group: 'MEN', index: 5, fullName: 'HARESH HARILAL DEDHIA', sourceUrl: 'https://drive.google.com/file/d/1ZTXJQqsJ1Zy4l9__lBtKAh3tb5TZDwM2/view' },
  { group: 'MEN', index: 6, fullName: 'ASHISH DEVCHAND GALA', sourceUrl: 'https://drive.google.com/file/d/1npUlKOo5gDGFuh4t2qVfK3756jYDMkct/view' },
  { group: 'MEN', index: 7, fullName: 'UPEN RAMNIKLAL GADA', sourceUrl: 'https://drive.google.com/file/d/1K0UOAOzvH1nzRaOFPm7ybWWbxsmmLNKg/view' },
  { group: 'MEN', index: 8, fullName: 'PRAFUL PREMJI MARU', sourceUrl: 'https://drive.google.com/file/d/1PUrnBBvGDoh-XqtIFLbnUMn1Up7i9W1u/view' },
  { group: 'MEN', index: 9, fullName: 'VIJAY POPATLAL GALA', sourceUrl: null, keepExistingReason: 'Keep the existing/default initial player image. Do not change.' },
  { group: 'MEN', index: 10, fullName: 'NIMESH SHANTILAL DEDHIA', sourceUrl: 'https://drive.google.com/file/d/1_XJgchbw3jF_Haq_SCX8pyXTaB5SG4xP/view' },
  { group: 'MEN', index: 11, fullName: 'YOGESH NANJI GALA', sourceUrl: 'https://drive.google.com/file/d/1kuWQTvz0VOMFfz3e9KQJyTeg7HvDwRLS/view' },
  { group: 'MEN', index: 12, fullName: 'KHUSHAL NANJI GALA', sourceUrl: 'https://drive.google.com/file/d/1_FSRCLqNiLBBUB9VtnPYkVCE3OyW7Rgl/view' },
  { group: 'MEN', index: 13, fullName: 'BHARAT AMRUTLAL CHHEDA', sourceUrl: 'https://drive.google.com/file/d/1l86NuvaG8kWleHZwWdKvvH19QimLs3LQ/view' },
  { group: 'MEN', index: 14, fullName: 'VIJAY HIRJI DEDHIA', sourceUrl: 'https://drive.google.com/file/d/19_Sl6XTjLOfDKQlPkfYF66uoc3DiQFWe/view' },
  { group: 'MEN', index: 15, fullName: 'ATUL BHANJI GALA', sourceUrl: 'https://drive.google.com/file/d/1uXa6QTh2YSAtUZkXkPN-mmiu4M7jRMX5/view' },
  { group: 'MEN', index: 16, fullName: 'VASANT KHIMJI FURIA', sourceUrl: 'https://drive.google.com/file/d/1UVDhNi1mn2ZfMflmaErj3-CpeOdzCaQg/view' },
  { group: 'MEN', index: 17, fullName: 'PARAS HARAKHCHAND DEDHIA', sourceUrl: 'https://drive.google.com/file/d/1a6Pg5878E8szPh9NKF-Kboet5GMxHk0X/view' },
  { group: 'MEN', index: 18, fullName: 'PIYUSH ZAVERILAL SHAH', sourceUrl: 'https://drive.google.com/file/d/1yT6Q9PeZBKi6-_s2xrL68y2e0Z4pb7jX/view' },
  { group: 'MEN', index: 19, fullName: 'NIPUL KANTILAL RAMBHIA', sourceUrl: 'https://drive.google.com/file/d/1nvnm5inKBrdL0ouDBE-whqGfgNLT5UdB/view' },
  { group: 'MEN', index: 20, fullName: 'JITENDRA SHAMJI SHAH', sourceUrl: 'https://drive.google.com/file/d/1ZmlRloWYdb7VAE_jThz225Yn9WE5aWVJ/view' },
  { group: 'MEN', index: 21, fullName: 'RAJESH HIRJI DEDHIA', sourceUrl: 'https://drive.google.com/file/d/1OKTz7wY8s1J1gb_L5eWkZHcJ1qxqgwu6/view' },
  { group: 'MEN', index: 22, fullName: 'KISHOR GANGAR', sourceUrl: 'https://drive.google.com/file/d/1KyVgaqGi07qixGy4ILbxTuTpmKLPXOx5/view' },
  { group: 'MEN', index: 23, fullName: 'MAHENDRA KHIMJI DEDHIA', sourceUrl: null, keepExistingReason: 'Keep the existing/default initial or normal image. Do not change.' },
  { group: 'MEN', index: 24, fullName: 'RITESH SHAH', sourceUrl: null, keepExistingReason: 'No image URL supplied. Preserve the existing image.' },
  { group: 'MEN', index: 25, fullName: 'JAYESH M RAMBHIA', sourceUrl: null, keepExistingReason: 'No image URL supplied. Preserve the existing image.' }
];

export const NEW_GOKUL_PLAYERS: NewPlayerEntry[] = [
  { category: 'LEGENDS', fullName: 'Ritesh Jayantilal Dedhia', age: null },
  { category: 'LEGENDS', fullName: 'Paresh Hirji Dedhia', age: null },
  { category: 'LEGENDS', fullName: 'Bhavesh Furia', age: null },
  { category: 'LEGENDS', fullName: 'Rahul D Shah', age: null },
  { category: 'WOMEN', fullName: 'Sejal Rishi Mota', age: 42 },
  { category: 'WOMEN', fullName: 'Daksha Shah', age: 61 },
  { category: 'WOMEN', fullName: 'Kajal Upen Gada', age: 49 },
  { category: 'MEN', fullName: 'Shlok Rupesh Nagda', age: null }
];

export function normalizePlayerName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function normalizeDrivePhotoUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const openMatch = trimmed.match(/drive\.google\.com\/open\?id=([A-Za-z0-9_-]+)/i);
  if (openMatch) {
    return `https://drive.google.com/thumbnail?id=${openMatch[1]}&sz=w800`;
  }
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
  if (fileMatch) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w800`;
  }
  const ucMatch = trimmed.match(/drive\.google\.com\/uc\?(?:[^#]*&)?id=([A-Za-z0-9_-]+)/i);
  if (ucMatch) {
    return `https://drive.google.com/thumbnail?id=${ucMatch[1]}&sz=w800`;
  }
  return trimmed;
}

export async function verifyImageUrlAccessibility(rawUrl: string): Promise<UrlCheckResult> {
  const normalizedUrl = normalizeDrivePhotoUrl(rawUrl);
  try {
    const res = await fetch(normalizedUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'
      }
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.body && typeof res.body.cancel === 'function') {
      await res.body.cancel().catch(() => undefined);
    }
    const accessible = res.ok && contentType.toLowerCase().startsWith('image/');
    let reason: string | undefined;
    if (!accessible) {
      if (res.url.includes('accounts.google.com')) {
        reason = 'Google Drive file requires authentication / is not publicly shared';
      } else if (!res.ok) {
        reason = `HTTP ${res.status} returned instead of an accessible image`;
      } else {
        reason = `Non-image content-type "${contentType}" returned`;
      }
    }
    return {
      sourceUrl: rawUrl,
      normalizedUrl,
      accessible,
      status: res.status,
      contentType,
      reason
    };
  } catch (err: any) {
    return {
      sourceUrl: rawUrl,
      normalizedUrl,
      accessible: false,
      status: 'FETCH_ERROR',
      contentType: '',
      reason: String(err?.message || err)
    };
  }
}

async function resolveGokulTournaments(options: UpdatePlanOptions) {
  const categories: GokulCategory[] = ['LEGENDS', 'MEN', 'WOMEN'];

  if (
    options.tournamentIds?.LEGENDS &&
    options.tournamentIds?.MEN &&
    options.tournamentIds?.WOMEN
  ) {
    const rows = await prisma.tournament.findMany({
      where: {
        id: {
          in: [
            options.tournamentIds.LEGENDS,
            options.tournamentIds.MEN,
            options.tournamentIds.WOMEN
          ]
        }
      },
      include: {
        settings: true,
        auctions: { orderBy: { createdAt: 'asc' }, select: { id: true } }
      }
    });
    const byId = new Map(rows.map((t) => [t.id, t]));
    return {
      LEGENDS: byId.get(options.tournamentIds.LEGENDS)!,
      MEN: byId.get(options.tournamentIds.MEN)!,
      WOMEN: byId.get(options.tournamentIds.WOMEN)!
    };
  }

  const candidates = await prisma.tournament.findMany({
    where: {
      isEventSeries: false,
      ...(options.organizationId ? { organizationId: options.organizationId } : {}),
      categoryLabel: { in: categories },
      name: { contains: 'GOKUL CUP', mode: 'insensitive' }
    },
    include: {
      settings: true,
      auctions: { orderBy: { createdAt: 'asc' }, select: { id: true } }
    },
    orderBy: { createdAt: 'desc' }
  });

  const resolved: Partial<Record<GokulCategory, (typeof candidates)[number]>> = {};
  for (const cat of categories) {
    const matching = candidates.filter((t) => t.categoryLabel === cat);
    if (matching.length === 0) {
      throw new Error(`Could not resolve GOKUL CUP – ${cat} tournament.`);
    }
    if (matching.length > 1) {
      throw new Error(
        `Multiple GOKUL CUP – ${cat} tournaments found (${matching.map((m) => m.id).join(', ')}). Pass explicit organizationId or tournamentIds.`
      );
    }
    resolved[cat] = matching[0];
  }

  return resolved as Record<GokulCategory, (typeof candidates)[number]>;
}

export async function runGokulCupTargetedUpdates(
  options: UpdatePlanOptions = {}
): Promise<GokulUpdateReport> {
  const apply = Boolean(options.apply);
  const verifyUrls = options.verifyUrls !== false;
  const checkUrl = options.urlChecker || verifyImageUrlAccessibility;

  const tournaments = await resolveGokulTournaments(options);
  const categories: GokulCategory[] = ['LEGENDS', 'MEN', 'WOMEN'];

  // Verify Google Drive URLs concurrently in controlled batches before starting any DB transaction
  const urlChecks = new Map<string, UrlCheckResult>();
  const urlEntries = PHOTO_CORRECTION_ENTRIES.filter((e) => Boolean(e.sourceUrl));
  for (let i = 0; i < urlEntries.length; i += 10) {
    const batch = urlEntries.slice(i, i + 10);
    const batchResults = await Promise.all(
      batch.map(async (entry) => {
        const raw = entry.sourceUrl!;
        if (!verifyUrls) {
          return {
            key: raw,
            res: {
              sourceUrl: raw,
              normalizedUrl: normalizeDrivePhotoUrl(raw),
              accessible: true,
              status: 200,
              contentType: 'image/jpeg'
            } as UrlCheckResult
          };
        }
        return { key: raw, res: await checkUrl(raw) };
      })
    );
    for (const item of batchResults) {
      urlChecks.set(item.key, item.res);
    }
  }

  // Execute read/plan/mutation inside an atomic transaction
  try {
    return await prisma.$transaction(
      async (tx) => {
        const existingByCategory: Record<GokulCategory, Array<any>> = {
          LEGENDS: [],
          MEN: [],
          WOMEN: []
        };
        const lotsByCategory: Record<GokulCategory, Array<{ playerId: string; sequenceOrder: number }>> = {
          LEGENDS: [],
          MEN: [],
          WOMEN: []
        };

        for (const cat of categories) {
          const t = tournaments[cat];
          existingByCategory[cat] = await tx.player.findMany({
            where: { tournamentId: t.id },
            orderBy: { playerNumber: 'asc' },
            select: {
              id: true,
              tournamentId: true,
              playerNumber: true,
              fullName: true,
              photoUrl: true,
              age: true,
              basePrice: true
            }
          });

          const auctionId = t.auctions[0]?.id;
          if (auctionId) {
            lotsByCategory[cat] = await tx.auctionLot.findMany({
              where: { auctionId },
              select: { playerId: true, sequenceOrder: true }
            });
          }
        }

        const countsBefore = {
          LEGENDS: existingByCategory.LEGENDS.length,
          MEN: existingByCategory.MEN.length,
          WOMEN: existingByCategory.WOMEN.length,
          TOTAL:
            existingByCategory.LEGENDS.length +
            existingByCategory.MEN.length +
            existingByCategory.WOMEN.length
        };

        // Index players by category+normalizedName AND globally across all 3 tournaments
        const byCatName = new Map<string, Array<{ cat: GokulCategory; player: any }>>();
        const byGlobalName = new Map<string, Array<{ cat: GokulCategory; player: any }>>();

        for (const cat of categories) {
          for (const p of existingByCategory[cat]) {
            const norm = normalizePlayerName(p.fullName);
            const catKey = `${cat}::${norm}`;
            if (!byCatName.has(catKey)) byCatName.set(catKey, []);
            byCatName.get(catKey)!.push({ cat, player: p });

            if (!byGlobalName.has(norm)) byGlobalName.set(norm, []);
            byGlobalName.get(norm)!.push({ cat, player: p });
          }
        }

        const correctionItems: PhotoCorrectionSummaryItem[] = [];
        const plannedPhotoUpdates: Array<{ playerId: string; photoUrl: string }> = [];

        for (const entry of PHOTO_CORRECTION_ENTRIES) {
          const norm = normalizePlayerName(entry.fullName);
          const inListedCat = byCatName.get(`${entry.group}::${norm}`) || [];
          const globalMatches = byGlobalName.get(norm) || [];

          let matched: { cat: GokulCategory; player: any } | null = null;
          let matchNote: string | undefined;

          if (inListedCat.length === 1) {
            matched = inListedCat[0];
          } else if (inListedCat.length === 0 && globalMatches.length === 1) {
            // Listed under MEN in prompt, uniquely matched in GOKUL CUP – LEGENDS
            matched = globalMatches[0];
            matchNote = `Listed under ${entry.group}; matched uniquely in ${matched.cat}`;
          }

          if (!entry.sourceUrl) {
            correctionItems.push({
              index: entry.index,
              listedGroup: entry.group,
              matchedCategory: matched?.cat ?? null,
              playerId: matched?.player.id ?? null,
              playerNumber: matched?.player.playerNumber ?? null,
              fullName: entry.fullName,
              matchedDbName: matched?.player.fullName ?? null,
              status: 'INTENTIONAL_KEEP',
              normalizedUrl: null,
              note: [entry.keepExistingReason, matchNote].filter(Boolean).join(' | ')
            });
            continue;
          }

          const urlResult = urlChecks.get(entry.sourceUrl)!;

          if (!matched) {
            correctionItems.push({
              index: entry.index,
              listedGroup: entry.group,
              matchedCategory: null,
              playerId: null,
              playerNumber: null,
              fullName: entry.fullName,
              matchedDbName: null,
              status: 'UNMATCHED_OR_AMBIGUOUS',
              normalizedUrl: urlResult.normalizedUrl,
              httpStatus: urlResult.status,
              contentType: urlResult.contentType,
              note: urlResult.accessible
                ? `No unambiguous exact match found in ${entry.group} or across Gokul Cup`
                : `No exact match found AND Drive URL inaccessible (${urlResult.reason || urlResult.status})`
            });
            continue;
          }

          if (!urlResult.accessible) {
            correctionItems.push({
              index: entry.index,
              listedGroup: entry.group,
              matchedCategory: matched.cat,
              playerId: matched.player.id,
              playerNumber: matched.player.playerNumber,
              fullName: entry.fullName,
              matchedDbName: matched.player.fullName,
              status: 'FAILED_URL',
              normalizedUrl: urlResult.normalizedUrl,
              httpStatus: urlResult.status,
              contentType: urlResult.contentType,
              note: [urlResult.reason || `HTTP ${urlResult.status}`, matchNote].filter(Boolean).join(' | ')
            });
            continue;
          }

          if (matched.player.photoUrl === urlResult.normalizedUrl) {
            correctionItems.push({
              index: entry.index,
              listedGroup: entry.group,
              matchedCategory: matched.cat,
              playerId: matched.player.id,
              playerNumber: matched.player.playerNumber,
              fullName: entry.fullName,
              matchedDbName: matched.player.fullName,
              status: 'ALREADY_CURRENT',
              normalizedUrl: urlResult.normalizedUrl,
              httpStatus: urlResult.status,
              contentType: urlResult.contentType,
              note: matchNote
            });
            continue;
          }

          plannedPhotoUpdates.push({
            playerId: matched.player.id,
            photoUrl: urlResult.normalizedUrl
          });

          correctionItems.push({
            index: entry.index,
            listedGroup: entry.group,
            matchedCategory: matched.cat,
            playerId: matched.player.id,
            playerNumber: matched.player.playerNumber,
            fullName: entry.fullName,
            matchedDbName: matched.player.fullName,
            status: apply ? 'UPDATED' : 'WOULD_UPDATE',
            normalizedUrl: urlResult.normalizedUrl,
            httpStatus: urlResult.status,
            contentType: urlResult.contentType,
            note: matchNote
          });
        }

        if (apply && plannedPhotoUpdates.length > 0) {
          await Promise.all(
            plannedPhotoUpdates.map((upd) =>
              tx.player.update({
                where: { id: upd.playerId },
                data: { photoUrl: upd.photoUrl }
              })
            )
          );
        }

        // Plan & apply the 8 new players idempotently
        const newPlayerItems: NewPlayerSummaryItem[] = [];
        const playersToCreate: any[] = [];
        const statsToCreate: any[] = [];
        const lotsToCreate: any[] = [];

        const usedNumbersByCat: Record<GokulCategory, Set<number>> = {
          LEGENDS: new Set(existingByCategory.LEGENDS.map((p) => p.playerNumber).filter((n) => typeof n === 'number')),
          MEN: new Set(existingByCategory.MEN.map((p) => p.playerNumber).filter((n) => typeof n === 'number')),
          WOMEN: new Set(existingByCategory.WOMEN.map((p) => p.playerNumber).filter((n) => typeof n === 'number'))
        };
        const maxNumByCat: Record<GokulCategory, number> = {
          LEGENDS: existingByCategory.LEGENDS.reduce((m, p) => (p.playerNumber > m ? p.playerNumber : m), 0),
          MEN: existingByCategory.MEN.reduce((m, p) => (p.playerNumber > m ? p.playerNumber : m), 0),
          WOMEN: existingByCategory.WOMEN.reduce((m, p) => (p.playerNumber > m ? p.playerNumber : m), 0)
        };
        const nextLotSeqByCat: Record<GokulCategory, number> = {
          LEGENDS: lotsByCategory.LEGENDS.reduce((m, l) => (l.sequenceOrder > m ? l.sequenceOrder : m), 0),
          MEN: lotsByCategory.MEN.reduce((m, l) => (l.sequenceOrder > m ? l.sequenceOrder : m), 0),
          WOMEN: lotsByCategory.WOMEN.reduce((m, l) => (l.sequenceOrder > m ? l.sequenceOrder : m), 0)
        };

        const byCategoryCreated: Record<GokulCategory, number> = {
          LEGENDS: 0,
          MEN: 0,
          WOMEN: 0
        };

        for (const np of NEW_GOKUL_PLAYERS) {
          const norm = normalizePlayerName(np.fullName);
          const existingMatch = (byCatName.get(`${np.category}::${norm}`) || [])[0]?.player;

          if (existingMatch) {
            newPlayerItems.push({
              category: np.category,
              fullName: existingMatch.fullName,
              age: existingMatch.age ?? np.age,
              playerNumber: existingMatch.playerNumber,
              basePrice: String(existingMatch.basePrice),
              status: 'ALREADY_EXISTS',
              playerId: existingMatch.id,
              lotSequenceOrder: null
            });
            continue;
          }

          let assignedNum = maxNumByCat[np.category] + 1;
          while (usedNumbersByCat[np.category].has(assignedNum)) {
            assignedNum += 1;
          }
          usedNumbersByCat[np.category].add(assignedNum);
          maxNumByCat[np.category] = assignedNum;

          const t = tournaments[np.category];
          const defaultBasePrice = t.settings?.minBasePrice ?? BigInt(2000);
          const playerId = randomUUID();
          const auctionId = t.auctions[0]?.id ?? null;

          let assignedLotSeq: number | null = null;
          if (auctionId) {
            nextLotSeqByCat[np.category] += 1;
            assignedLotSeq = nextLotSeqByCat[np.category];
            lotsToCreate.push({
              id: randomUUID(),
              auctionId,
              playerId,
              sequenceOrder: assignedLotSeq,
              basePrice: defaultBasePrice,
              status: 'QUEUED'
            });
          }

          playersToCreate.push({
            id: playerId,
            tournamentId: t.id,
            playerNumber: assignedNum,
            fullName: np.fullName,
            displayName: np.fullName.split(' ')[0],
            dateOfBirth: null,
            age: np.age,
            city: null,
            photoUrl: null,
            role: CricketRole.ALL_ROUNDER,
            playerCategory: np.category,
            previousTeam: null,
            notes: null,
            basePrice: defaultBasePrice,
            profileStatus: 'INCOMPLETE',
            isVerified: true
          });

          statsToCreate.push({
            id: randomUUID(),
            playerId
          });

          byCategoryCreated[np.category] += 1;
          newPlayerItems.push({
            category: np.category,
            fullName: np.fullName,
            age: np.age,
            playerNumber: assignedNum,
            basePrice: defaultBasePrice.toString(),
            status: apply ? 'CREATED' : 'WOULD_CREATE',
            playerId,
            lotSequenceOrder: assignedLotSeq
          });
        }

        if (apply && playersToCreate.length > 0) {
          await tx.player.createMany({ data: playersToCreate });
          await tx.playerStatistics.createMany({ data: statsToCreate });
          if (lotsToCreate.length > 0) {
            await tx.auctionLot.createMany({ data: lotsToCreate });
          }
        }

        const countsAfter = apply
          ? {
              LEGENDS: await tx.player.count({ where: { tournamentId: tournaments.LEGENDS.id } }),
              MEN: await tx.player.count({ where: { tournamentId: tournaments.MEN.id } }),
              WOMEN: await tx.player.count({ where: { tournamentId: tournaments.WOMEN.id } }),
              TOTAL: 0
            }
          : {
              LEGENDS: countsBefore.LEGENDS + byCategoryCreated.LEGENDS,
              MEN: countsBefore.MEN + byCategoryCreated.MEN,
              WOMEN: countsBefore.WOMEN + byCategoryCreated.WOMEN,
              TOTAL: 0
            };
        countsAfter.TOTAL = countsAfter.LEGENDS + countsAfter.MEN + countsAfter.WOMEN;

        const updatedCount = correctionItems.filter((i) => i.status === 'UPDATED' || i.status === 'WOULD_UPDATE').length;
        const alreadyCurrentCount = correctionItems.filter((i) => i.status === 'ALREADY_CURRENT').length;
        const intentionalKeepCount = correctionItems.filter((i) => i.status === 'INTENTIONAL_KEEP').length;
        const failedUrlCount = correctionItems.filter((i) => i.status === 'FAILED_URL').length;
        const unmatchedOrAmbiguousCount = correctionItems.filter((i) => i.status === 'UNMATCHED_OR_AMBIGUOUS').length;

        return {
          mode: apply ? 'APPLY' : 'DRY_RUN',
          tournaments: {
            LEGENDS: { id: tournaments.LEGENDS.id, name: tournaments.LEGENDS.name, auctionId: tournaments.LEGENDS.auctions[0]?.id ?? null },
            MEN: { id: tournaments.MEN.id, name: tournaments.MEN.name, auctionId: tournaments.MEN.auctions[0]?.id ?? null },
            WOMEN: { id: tournaments.WOMEN.id, name: tournaments.WOMEN.name, auctionId: tournaments.WOMEN.auctions[0]?.id ?? null }
          },
          countsBefore,
          countsAfter,
          imageCorrections: {
            totalEntries: PHOTO_CORRECTION_ENTRIES.length,
            entriesWithUrls: PHOTO_CORRECTION_ENTRIES.filter((e) => Boolean(e.sourceUrl)).length,
            intentionalKeepCount,
            updatedCount,
            alreadyCurrentCount,
            failedUrlCount,
            unmatchedOrAmbiguousCount,
            items: correctionItems
          },
          newPlayers: {
            totalRequested: NEW_GOKUL_PLAYERS.length,
            createdCount: byCategoryCreated.LEGENDS + byCategoryCreated.MEN + byCategoryCreated.WOMEN,
            alreadyExistsCount: newPlayerItems.filter((i) => i.status === 'ALREADY_EXISTS').length,
            byCategoryCreated,
            items: newPlayerItems
          }
        };
      },
      { maxWait: 20000, timeout: 60000 }
    );
  } catch (err: any) {
    const rawMsg = String(err?.message || err);
    if (
      err?.code === 'P2028' ||
      rawMsg.includes('Transaction not found') ||
      rawMsg.includes('Transaction API error')
    ) {
      throw new Error(
        `Update transaction rolled back cleanly without partial changes (${rawMsg}). If running against Neon pooled URL, retry with Neon's direct (unpooled) connection string.`
      );
    }
    throw new Error(`Gokul Cup targeted update rolled back cleanly: ${rawMsg}`);
  }
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  const skipUrlCheck = process.argv.includes('--skip-url-check');
  const orgArg = process.argv.find((a) => a.startsWith('--org='))?.slice('--org='.length);

  (async () => {
    try {
      const report = await runGokulCupTargetedUpdates({
        apply,
        verifyUrls: !skipUrlCheck,
        organizationId: orgArg
      });
      console.log(JSON.stringify(report, null, 2));
    } catch (err: any) {
      console.error(`GOKUL CUP UPDATE FAILED: ${err?.message || err}`);
      process.exitCode = 1;
    } finally {
      await prisma.$disconnect();
    }
  })();
}
