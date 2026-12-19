import dotenv from 'dotenv';
import path from 'path';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma, UserRole } from '@auctionos/database';

// Load workspace root .env when present without overriding explicit environment variables (e.g. Render/Docker)
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const ALLOWED_BOOTSTRAP_ROLES = [
  UserRole.TOURNAMENT_ADMIN,
  UserRole.ORG_ADMIN,
  UserRole.SUPER_ADMIN
] as const;

export type BootstrapAdminRole = (typeof ALLOWED_BOOTSTRAP_ROLES)[number];

export interface BootstrapStagingOptions {
  email?: string;
  password?: string;
  fullName?: string;
  role?: string;
  orgName?: string;
  orgSlug?: string;
}

export interface BootstrapStagingResult {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    isVerified: boolean;
    isActive: boolean;
  };
  organization: {
    id: string;
    name: string;
    slug: string;
  };
  membership: {
    id: string;
    role: string;
  };
  userCreated: boolean;
  orgCreated: boolean;
  membershipCreated: boolean;
}

function toSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

const baseEnvSchema = z.object({
  email: z
    .string({ required_error: 'BOOTSTRAP_ADMIN_EMAIL is required.' })
    .trim()
    .min(1, 'BOOTSTRAP_ADMIN_EMAIL is required.')
    .email('BOOTSTRAP_ADMIN_EMAIL must be a valid email address.')
    .transform((v) => v.toLowerCase()),
  fullName: z
    .string()
    .trim()
    .min(2, 'BOOTSTRAP_ADMIN_NAME must be at least 2 characters.')
    .max(120, 'BOOTSTRAP_ADMIN_NAME is too long.'),
  role: z.enum(ALLOWED_BOOTSTRAP_ROLES, {
    errorMap: () => ({
      message: `BOOTSTRAP_ADMIN_ROLE must be one of: ${ALLOWED_BOOTSTRAP_ROLES.join(', ')}.`
    })
  }),
  orgName: z
    .string()
    .trim()
    .min(2, 'BOOTSTRAP_ORG_NAME must be at least 2 characters.')
    .max(120, 'BOOTSTRAP_ORG_NAME is too long.'),
  orgSlug: z
    .string()
    .trim()
    .min(2, 'BOOTSTRAP_ORG_SLUG must be at least 2 characters.')
    .max(80, 'BOOTSTRAP_ORG_SLUG is too long.')
    .regex(/^[a-z0-9-]+$/, 'BOOTSTRAP_ORG_SLUG must contain only lowercase letters, numbers, and hyphens.')
});

const passwordSchema = z
  .string({ required_error: 'BOOTSTRAP_ADMIN_PASSWORD is required when creating the initial Host Admin user.' })
  .min(8, 'BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters.')
  .max(128, 'BOOTSTRAP_ADMIN_PASSWORD must be at most 128 characters.');

/**
 * Idempotently bootstraps the initial Host Admin user, Organization, OrganizationMembership (OWNER),
 * and active Subscription using existing password hashing (bcryptjs cost 10) and role rules.
 * Reads secrets exclusively from arguments/environment variables; never stores or logs plaintext passwords.
 */
export async function bootstrapStagingAdmin(
  options: BootstrapStagingOptions = {}
): Promise<BootstrapStagingResult> {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL environment variable is required to run staging bootstrap.');
  }

  const rawOrgName = (options.orgName ?? process.env.BOOTSTRAP_ORG_NAME ?? 'Gokul Cup Organization').trim();
  const rawOrgSlug = options.orgSlug ?? process.env.BOOTSTRAP_ORG_SLUG ?? toSlug(rawOrgName);
  const parsedConfig = baseEnvSchema.safeParse({
    email: options.email ?? process.env.BOOTSTRAP_ADMIN_EMAIL,
    fullName: options.fullName ?? process.env.BOOTSTRAP_ADMIN_NAME ?? 'Gokul Cup Host Admin',
    role: (options.role ?? process.env.BOOTSTRAP_ADMIN_ROLE ?? UserRole.TOURNAMENT_ADMIN).trim().toUpperCase(),
    orgName: rawOrgName,
    orgSlug: toSlug(rawOrgSlug)
  });

  if (!parsedConfig.success) {
    const details = parsedConfig.error.issues.map((i) => i.message).join(' ');
    throw new Error(`Invalid bootstrap configuration: ${details}`);
  }

  const { email, fullName, role, orgName, orgSlug } = parsedConfig.data;
  const rawPassword = options.password ?? process.env.BOOTSTRAP_ADMIN_PASSWORD;

  return prisma.$transaction(async (tx) => {
    let userCreated = false;
    let user = await tx.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } }
    });

    if (!user) {
      const parsedPassword = passwordSchema.safeParse(rawPassword);
      if (!parsedPassword.success) {
        const msg = parsedPassword.error.issues.map((i) => i.message).join(' ');
        throw new Error(`Cannot create initial Host Admin "${email}": ${msg}`);
      }

      const passwordHash = await bcrypt.hash(parsedPassword.data, 10);
      user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          role,
          isActive: true,
          isVerified: true,
          mustChangePassword: false,
          authorizedTournamentId: null
        }
      });
      userCreated = true;
    } else {
      if (!ALLOWED_BOOTSTRAP_ROLES.includes(user.role as BootstrapAdminRole)) {
        throw new Error(
          `Refusing to escalate existing user "${user.email}" with role "${user.role}". Provide a host/admin email instead.`
        );
      }
      if (!user.isActive) {
        throw new Error(
          `Existing host/admin user "${user.email}" is deactivated (isActive=false). Reactivate or use another admin email.`
        );
      }
    }

    let orgCreated = false;
    let org = await tx.organization.findUnique({
      where: { slug: orgSlug }
    });

    if (!org) {
      org = await tx.organization.create({
        data: {
          name: orgName,
          slug: orgSlug,
          primaryColor: '#650F13',
          isVerified: true,
          subscription: {
            create: {
              plan: 'PROFESSIONAL',
              status: 'ACTIVE'
            }
          }
        }
      });
      orgCreated = true;
    } else {
      await tx.subscription.upsert({
        where: { organizationId: org.id },
        update: {},
        create: {
          organizationId: org.id,
          plan: 'PROFESSIONAL',
          status: 'ACTIVE'
        }
      });
    }

    const existingMembership = await tx.organizationMembership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: org.id,
          userId: user.id
        }
      }
    });

    let membershipCreated = false;
    const membership =
      existingMembership ??
      (await (async () => {
        membershipCreated = true;
        return tx.organizationMembership.create({
          data: {
            organizationId: org.id,
            userId: user.id,
            role: 'OWNER'
          }
        });
      })());

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        isVerified: user.isVerified,
        isActive: user.isActive
      },
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug
      },
      membership: {
        id: membership.id,
        role: membership.role
      },
      userCreated,
      orgCreated,
      membershipCreated
    };
  });
}

if (require.main === module) {
  bootstrapStagingAdmin()
    .then((result) => {
      console.log('STAGING BOOTSTRAP COMPLETE (credentials omitted for security):');
      console.log(JSON.stringify(result, null, 2));
    })
    .catch((err: any) => {
      console.error(`STAGING BOOTSTRAP FAILED: ${err?.message || err}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
