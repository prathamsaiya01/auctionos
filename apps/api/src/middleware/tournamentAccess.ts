import { Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '@auctionos/database';
import { UserRole } from '@auctionos/shared';
import { AuthenticatedRequest } from './auth';
import { config } from '../config/env';

export type HostPermissionKey =
  | 'canConfigure'
  | 'canManageTeams'
  | 'canManagePlayers'
  | 'canRunAuction'
  | 'canAdjustPurse'
  | 'canManageOwners';

export interface ResolvedHostAccess {
  tournament: {
    id: string;
    organizationId: string;
    createdById: string;
    status: string;
    name: string;
  };
  isCreator: boolean;
  memberRole: string;
}

const PRIVILEGED_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.TOURNAMENT_ADMIN,
  UserRole.AUCTIONEER,
  UserRole.ASSISTANT_AUCTIONEER
]);

export async function verifyHostTournamentAccess(
  user: AuthenticatedRequest['user'] | undefined,
  tournamentId: string,
  requiredPermission?: HostPermissionKey
): Promise<{ ok: true; access: ResolvedHostAccess } | { ok: false; status: number; message: string }> {
  if (!user) {
    return { ok: false, status: 401, message: 'Authentication required.' };
  }

  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      id: true,
      organizationId: true,
      createdById: true,
      status: true,
      name: true,
      parentTournamentId: true
    }
  });

  if (!tournament) {
    return { ok: false, status: 404, message: 'Tournament not found.' };
  }

  if (user.role === UserRole.SUPER_ADMIN) {
    return {
      ok: true,
      access: {
        tournament,
        isCreator: tournament.createdById === user.id,
        memberRole: 'SUPER_ADMIN'
      }
    };
  }

  if (tournament.createdById === user.id) {
    return {
      ok: true,
      access: {
        tournament,
        isCreator: true,
        memberRole: 'CREATOR'
      }
    };
  }

  const member = await prisma.tournamentMember.findUnique({
    where: {
      tournamentId_userId: {
        tournamentId,
        userId: user.id
      }
    },
    select: {
      role: true,
      permissionsJson: true,
      isActive: true
    }
  });

  if (member) {
    if (!member.isActive) {
      return {
        ok: false,
        status: 403,
        message: 'Your tournament operator access has been deactivated.'
      };
    }

    if (
      requiredPermission &&
      member.role !== 'CREATOR' &&
      member.role !== 'CO_HOST'
    ) {
      const perms = (member.permissionsJson as Record<string, any>) || {};
      if (perms[requiredPermission] === false) {
        return {
          ok: false,
          status: 403,
          message: `Missing permission '${requiredPermission}' for this tournament.`
        };
      }
      // Explicitly require opt-in for sensitive admin/auction/purse operations for plain OPERATOR role
      if (member.role === 'OPERATOR' && perms[requiredPermission] !== true) {
        return {
          ok: false,
          status: 403,
          message: `Operator permission '${requiredPermission}' is not granted for this tournament.`
        };
      }
    }

    return {
      ok: true,
      access: {
        tournament,
        isCreator: false,
        memberRole: member.role
      }
    };
  }

  if (!PRIVILEGED_ROLES.has(user.role)) {
    return {
      ok: false,
      status: 403,
      message: 'Forbidden: Only authorized tournament hosts or operators can perform this action.'
    };
  }

  // Strictly enforce tournament-scoped host accounts (authorizedTournamentId) when set
  const tournamentScopeIds = tournament.parentTournamentId
    ? [tournament.id, tournament.parentTournamentId]
    : [tournament.id];
  if (user.authorizedTournamentId && !tournamentScopeIds.includes(user.authorizedTournamentId)) {
    return {
      ok: false,
      status: 403,
      message: 'Forbidden: Host account is restricted to a different tournament.'
    };
  }

  // Prevent cross-organization access when organizationId is present on a non-creator account
  if (user.organizationId && user.organizationId !== tournament.organizationId) {
    return {
      ok: false,
      status: 403,
      message: 'Forbidden: You do not belong to the organization owning this tournament.'
    };
  }

  return {
    ok: true,
    access: {
      tournament,
      isCreator: false,
      memberRole: user.role
    }
  };
}

export async function requireHostTournamentAccess(
  req: AuthenticatedRequest,
  res: Response,
  tournamentId: string,
  requiredPermission?: HostPermissionKey
): Promise<ResolvedHostAccess | null> {
  const result = await verifyHostTournamentAccess(req.user, tournamentId, requiredPermission);
  if (!result.ok) {
    res.status(result.status).json({ success: false, message: result.message });
    return null;
  }
  return result.access;
}

/**
 * Verifies optional public read access:
 * - Publicly visible active/upcoming/completed tournaments are open without login
 * - Private (`isPublic: false`), DRAFT, or ARCHIVED tournaments require an authenticated host/member or approved owner of that tournament
 */
export async function resolvePublicOrMemberTournament(
  req: AuthenticatedRequest,
  idOrSlug: string
): Promise<{
  ok: true;
  tournament: any;
} | {
  ok: false;
  status: number;
  message: string;
}> {
  const tournament = await prisma.tournament.findFirst({
    where: {
      OR: [{ id: idOrSlug }, { slug: idOrSlug }]
    },
    include: {
      organization: { select: { id: true, name: true, slug: true, logoUrl: true } },
      settings: true,
      parentTournament: {
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          sport: true,
          season: true,
          organizerName: true,
          childAuctions: {
            where: {
              isPublic: true,
              status: { notIn: ['DRAFT', 'ARCHIVED'] }
            },
            select: {
              id: true,
              name: true,
              slug: true,
              categoryLabel: true,
              status: true,
              scheduledAt: true,
              _count: { select: { teams: true, players: true } },
              auctions: { select: { id: true, status: true, isPaused: true, mode: true }, take: 1 }
            },
            orderBy: { createdAt: 'asc' }
          }
        }
      },
      childAuctions: {
        where: {
          isPublic: true,
          status: { notIn: ['DRAFT', 'ARCHIVED'] }
        },
        select: {
          id: true,
          name: true,
          slug: true,
          categoryLabel: true,
          status: true,
          scheduledAt: true,
          _count: { select: { teams: true, players: true } },
          auctions: { select: { id: true, status: true, isPaused: true, mode: true }, take: 1 }
        },
        orderBy: { createdAt: 'asc' }
      },
      customFields: {
        where: { isVisible: true },
        orderBy: { displayOrder: 'asc' }
      },
      auctions: {
        select: { id: true, name: true, status: true, isPaused: true, mode: true, countdownSeconds: true },
        orderBy: { createdAt: 'asc' }
      },
      _count: { select: { teams: true, players: true, auctions: true } }
    }
  });

  if (!tournament) {
    return { ok: false, status: 404, message: 'Tournament not found.' };
  }

  const isPubliclyAccessible =
    tournament.isPublic &&
    tournament.status !== 'DRAFT' &&
    tournament.status !== 'ARCHIVED';

  if (isPubliclyAccessible) {
    return { ok: true, tournament };
  }

  // Private / Draft / Archived -> check Bearer token optionally attached on public route
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.substring(7)
    : (req.query.token as string | undefined);

  if (!token) {
    return {
      ok: false,
      status: 403,
      message: 'This tournament is private or not yet published.'
    };
  }

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as { id: string; role: UserRole };
    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        authorizedTournamentId: true,
        orgMemberships: { select: { organizationId: true }, take: 1 }
      }
    });

    if (!user || !user.isActive) {
      return { ok: false, status: 403, message: 'Tournament is private.' };
    }

    if (user.role === UserRole.TEAM_OWNER || user.role === UserRole.TEAM_MANAGER) {
      const hasMembership = await prisma.teamMembership.findFirst({
        where: {
          userId: user.id,
          status: 'APPROVED',
          team: { tournamentId: tournament.id }
        },
        select: { id: true }
      });
      if (hasMembership || user.authorizedTournamentId === tournament.id) {
        return { ok: true, tournament };
      }
      return { ok: false, status: 403, message: 'Tournament is private.' };
    }

    const hostResult = await verifyHostTournamentAccess(
      {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role as UserRole,
        organizationId: user.orgMemberships[0]?.organizationId || null,
        authorizedTournamentId: user.authorizedTournamentId
      },
      tournament.id
    );

    if (hostResult.ok) {
      return { ok: true, tournament };
    }
    return { ok: false, status: 403, message: 'Tournament is private.' };
  } catch {
    return { ok: false, status: 403, message: 'Tournament is private.' };
  }
}

export interface ScopedCategorySummary {
  tournamentId: string;
  tournamentName: string;
  categoryKey: string;
  categoryLabel: string;
  season?: string | null;
  status: string;
  auctionId: string | null;
  auctionStatus: string | null;
}

export interface TournamentCategoryScope {
  primaryTournament: {
    id: string;
    name: string;
    season: string | null;
    status: string;
    isEventSeries: boolean;
    categoryLabel: string | null;
    parentTournamentId: string | null;
  };
  categories: ScopedCategorySummary[];
  scopeTournaments: Array<{
    id: string;
    name: string;
    season: string | null;
    status: string;
    categoryKey: string;
    categoryLabel: string;
    settings: {
      minSquadLimit: number | null;
      maxSquadLimit: number | null;
      minBasePrice: bigint | null;
      basePriceRulesJson: any;
    } | null;
    auctions: Array<{
      id: string;
      status: string;
      isPaused: boolean;
      rules: {
        minSquadLimit: number | null;
        maxSquadLimit: number | null;
        minBasePrice: bigint | null;
      } | null;
    }>;
  }>;
  scopeTournamentIds: string[];
}

export function normalizeCategoryKey(categoryLabel?: string | null, name?: string | null): string {
  const source = `${categoryLabel || ''} ${name || ''}`.toUpperCase();
  if (source.includes('WOMEN') || source.includes("WOMEN'S")) return 'WOMEN';
  if (source.includes('LEGEND')) return 'LEGENDS';
  if (source.includes('MEN') || source.includes("MEN'S")) return 'MEN';
  const cleaned = (categoryLabel || '').trim().toUpperCase();
  return cleaned || 'GENERAL';
}

function categorySortOrder(key: string): number {
  if (key === 'MEN') return 1;
  if (key === 'WOMEN') return 2;
  if (key === 'LEGENDS') return 3;
  return 9;
}

/**
 * Resolves a tournament and optionally all sibling category tournaments within its Event Series
 * (ordered MEN -> WOMEN -> LEGENDS) for multi-category Host administration.
 */
export async function resolveTournamentCategoryScope(
  tournamentId: string,
  includeAllCategories: boolean
): Promise<TournamentCategoryScope | null> {
  const baseSelect = {
    id: true,
    name: true,
    season: true,
    status: true,
    isEventSeries: true,
    categoryLabel: true,
    parentTournamentId: true,
    settings: {
      select: {
        minSquadLimit: true,
        maxSquadLimit: true,
        minBasePrice: true,
        basePriceRulesJson: true
      }
    },
    auctions: {
      orderBy: { createdAt: 'asc' as const },
      take: 1,
      select: {
        id: true,
        status: true,
        isPaused: true,
        rules: {
          select: { minSquadLimit: true, maxSquadLimit: true, minBasePrice: true }
        }
      }
    }
  };

  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    select: {
      ...baseSelect,
      parentTournament: {
        select: {
          id: true,
          childAuctions: {
            select: baseSelect,
            orderBy: { createdAt: 'asc' }
          }
        }
      },
      childAuctions: {
        select: baseSelect,
        orderBy: { createdAt: 'asc' }
      }
    }
  });

  if (!tournament) return null;

  const siblingCandidates = tournament.parentTournament
    ? tournament.parentTournament.childAuctions
    : tournament.childAuctions;

  const rawList =
    includeAllCategories && siblingCandidates.length > 0
      ? siblingCandidates
      : [tournament];

  const enriched = rawList
    .map((item) => {
      const categoryKey = normalizeCategoryKey(item.categoryLabel, item.name);
      return {
        id: item.id,
        name: item.name,
        season: item.season ?? null,
        status: item.status,
        categoryKey,
        categoryLabel: item.categoryLabel || categoryKey,
        settings: item.settings,
        auctions: item.auctions
      };
    })
    .sort((a, b) => {
      const orderDiff = categorySortOrder(a.categoryKey) - categorySortOrder(b.categoryKey);
      return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name);
    });

  const categories: ScopedCategorySummary[] = enriched.map((item) => ({
    tournamentId: item.id,
    tournamentName: item.name,
    categoryKey: item.categoryKey,
    categoryLabel: item.categoryLabel,
    season: item.season,
    status: item.status,
    auctionId: item.auctions[0]?.id ?? null,
    auctionStatus: item.auctions[0]?.status ?? null
  }));

  return {
    primaryTournament: {
      id: tournament.id,
      name: tournament.name,
      season: tournament.season ?? null,
      status: tournament.status,
      isEventSeries: tournament.isEventSeries,
      categoryLabel: tournament.categoryLabel ?? null,
      parentTournamentId: tournament.parentTournamentId ?? null
    },
    categories,
    scopeTournaments: enriched,
    scopeTournamentIds: enriched.map((item) => item.id)
  };
}
