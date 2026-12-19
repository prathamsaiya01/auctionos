import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import authRoutes from './modules/auth/authRoutes';
import orgRoutes from './modules/organizations/organizationRoutes';
import tournamentRoutes from './modules/tournaments/tournamentRoutes';
import teamRoutes from './modules/teams/teamRoutes';
import invitationRoutes from './modules/invitations/invitationRoutes';
import playerRoutes from './modules/players/playerRoutes';
import importRoutes from './modules/imports/importRoutes';
import auctionRoutes from './modules/auctions/auctionRoutes';
import notificationRoutes from './modules/notifications/notificationRoutes';
import publicRoutes from './modules/public/publicRoutes';
import ownerOnboardingRoutes from './modules/ownerOnboarding/ownerOnboardingRoutes';
import posterRoutes from './modules/posters/posterRoutes';
import chatRoutes from './modules/chat/chatRoutes';
import marqueeDraftRoutes from './modules/marqueeDraft/marqueeDraftRoutes';
import { errorHandler } from './middleware/errorHandler';
import { isAllowedOrigin } from './config/env';
import { getBuildIdentity } from './config/buildIdentity';
import { bigIntJsonReplacer } from './utils/jsonSafe';

export function createApp(): express.Application {
  const app = express();
  app.set('json replacer', bigIntJsonReplacer);

  // Security & Utility Middleware
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error('CORS origin not allowed'));
      }
    },
    credentials: true
  }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(morgan('dev'));

  // Health check endpoint
  app.get('/health', (req, res) => {
    res.json({
      status: 'healthy',
      service: 'AUCTIONOS_API',
      timestamp: new Date().toISOString()
    });
  });

  // Public deployment identity: only a validated Git SHA is returned.
  app.get('/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getBuildIdentity());
  });

  // REST API Routes under /api/v1
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/organizations', orgRoutes);
  app.use('/api/v1/tournaments', tournamentRoutes);
  app.use('/api/v1/teams', teamRoutes);
  app.use('/api/v1/invitations', invitationRoutes);
  app.use('/api/v1/players', playerRoutes);
  app.use('/api/v1/imports', importRoutes);
  app.use('/api/v1/auctions', auctionRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/public', publicRoutes);
  app.use('/api/v1/owner-onboarding', ownerOnboardingRoutes);
  app.use('/api/v1/posters', posterRoutes);
  app.use('/api/v1/chat', chatRoutes);
  app.use('/api/v1/marquee-draft', marqueeDraftRoutes);

  // Central Error Handler
  app.use(errorHandler);

  return app;
}
