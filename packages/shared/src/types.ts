import {
  UserRole,
  TournamentStatus,
  AuctionMode,
  AuctionStatus,
  LotStatus,
  BidSource,
  CricketRole,
  BattingStyle,
  BowlingStyle,
  InvitationStatus,
  NotificationChannel,
  NotificationType,
  NotificationStatus
} from './enums';

export interface UserSessionDto {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole;
  organizationId?: string | null;
  teamMemberships?: Array<{
    teamId: string;
    tournamentId: string;
    role: string;
    isPrimaryOwner: boolean;
  }>;
}

export interface BidHistoryItem {
  id: string;
  bidAmount: number;
  bidSource: BidSource;
  teamId: string;
  teamName: string;
  teamAbbr: string;
  teamColor?: string | null;
  teamLogo?: string | null;
  bidderName?: string | null;
  createdAt: string;
  sequence: number;
}

export interface CurrentPlayerSnapshot {
  lotId: string;
  sequenceOrder: number;
  status: LotStatus;
  basePrice: number;
  currentBid: number;
  highestBidderTeamId?: string | null;
  highestBidderTeamName?: string | null;
  highestBidderTeamLogo?: string | null;
  highestBidderTeamColor?: string | null;
  bidsCount: number;
  player: {
    id: string;
    playerNumber?: number;
    fullName: string;
    displayName?: string | null;
    photoUrl?: string | null;
    role: CricketRole;
    category?: string | null;
    city?: string | null;
    state?: string | null;
    age?: number | null;
    battingStyle?: BattingStyle | null;
    bowlingStyle?: BowlingStyle | null;
    previousTeam?: string | null;
    notes?: string | null;
    customFieldsJson?: Record<string, any> | null;
    stats?: {
      matches?: number | null;
      innings?: number | null;
      runs?: number | null;
      highestScore?: number | null;
      battingAverage?: number | null;
      strikeRate?: number | null;
      centuries?: number | null;
      fifties?: number | null;
      fours?: number | null;
      sixes?: number | null;
      wickets?: number | null;
      overs?: number | null;
      runsConceded?: number | null;
      bowlingAverage?: number | null;
      economy?: number | null;
      bestBowling?: string | null;
      fiveWicketHauls?: number | null;
      catches?: number | null;
      stumpings?: number | null;
      dismissals?: number | null;
      wicketkeepingExperience?: string | null;
      fieldingAchievements?: string | null;
      achievements?: string | null;
      playerIntro?: string | null;
      strengths?: string | null;
      experience?: string | null;
      captaincyExperience?: string | null;
      auctioneerNotes?: string | null;
    } | null;
  };
  bidHistory: BidHistoryItem[];
}

export interface TeamPurseSnapshot {
  teamId: string;
  name: string;
  abbreviation: string;
  logoUrl?: string | null;
  color?: string | null;
  initialPurse: number;
  remainingPurse: number;
  spentPurse: number;
  squadCount: number;
  maxSquadLimit: number;
  minSquadLimit: number;
  canBid: boolean;
}

export interface AuctionSnapshot {
  auctionId: string;
  tournamentId: string;
  tournamentName: string;
  parentTournamentId?: string | null;
  parentTournamentName?: string | null;
  categoryLabel?: string | null;
  tournamentBranding?: {
    logoUrl?: string | null;
    bannerUrl?: string | null;
    organizerName?: string | null;
    themeJson?: Record<string, any> | null;
    showcaseConfigJson?: Record<string, any> | null;
  } | null;
  name: string;
  mode: AuctionMode;
  status: AuctionStatus;
  currency: string;
  version: number;
  currentLot?: CurrentPlayerSnapshot | null;
  nextLots: Array<{
    lotId: string;
    sequenceOrder: number;
    playerId: string;
    playerNumber?: number;
    playerName: string;
    playerRole: CricketRole;
    basePrice: number;
    photoUrl?: string | null;
  }>;
  recentSoldLots: Array<{
    purchaseId?: string;
    lotId: string;
    lotNumber?: number | null;
    playerNumber?: number | null;
    playerName: string;
    playerPhoto?: string | null;
    playerRole: CricketRole;
    soldPrice: number;
    teamId: string;
    teamName: string;
    teamAbbr?: string | null;
    teamColor?: string | null;
    teamLogo?: string | null;
    soldAt: string;
  }>;
  teams: TeamPurseSnapshot[];
  countdownSeconds?: number;
  countdownRemainingSeconds?: number | null;
  countdownEndsAt?: string | null;
  nextBidAmount: number;
  isPaused: boolean;
  sequenceLocked?: boolean;
  randomizedAt?: string | null;
  roomControls?: {
    isChatEnabled: boolean;
    isReactionsEnabled: boolean;
  };
  serverTimestamp: string;
}

export interface AuctionRealtimeEvent<T = any> {
  eventId: string;
  auctionId: string;
  sequenceNumber: number;
  auctionVersion: number;
  serverTimestamp: string;
  type: string;
  payload: T;
}

export type ChatMessageType = 'USER_MESSAGE' | 'SYSTEM_EVENT' | 'ANNOUNCEMENT';
export type ChatSenderRole = 'HOST' | 'OWNER' | 'AUDIENCE' | 'SYSTEM';

export type ChatSystemEventType =
  | 'AUCTION_STARTED'
  | 'CATEGORY_CHANGED'
  | 'PLAYER_NOMINATED'
  | 'BID_RECORDED'
  | 'LEADING_FRANCHISE_CHANGED'
  | 'SOLD'
  | 'UNSOLD'
  | 'TRANSACTION_REVERSED'
  | 'AUCTION_PAUSED'
  | 'AUCTION_RESUMED'
  | 'AUCTION_COMPLETED'
  | 'CHAT_ENABLED'
  | 'CHAT_DISABLED'
  | 'REACTIONS_ENABLED'
  | 'REACTIONS_DISABLED'
  | 'ANNOUNCEMENT';

export interface ChatMessageItem {
  id: string;
  tournamentId: string;
  auctionId?: string | null;
  senderType: ChatMessageType;
  senderRole: ChatSenderRole;
  senderUserId?: string | null;
  guestSessionId?: string | null;
  senderName: string;
  senderSubLabel?: string | null;
  message: string;
  eventType?: ChatSystemEventType | string | null;
  eventKey?: string | null;
  metadata?: Record<string, any> | null;
  isPinned?: boolean;
  isDeleted: boolean;
  createdAt: string;
}

export interface ChatRoomState {
  tournamentId: string;
  isChatEnabled: boolean;
  isReactionsEnabled: boolean;
  slowModeSeconds: number;
  pinnedAnnouncement?: ChatMessageItem | null;
}

export interface ReactionLeaderboardEntry {
  reactionId: string;
  count: number;
  recentCount: number;
}

export interface ReactionStatePayload {
  roomId: string;
  isReactionsEnabled: boolean;
  totalReactions: number;
  activeReactorsCount: number;
  counts: Record<string, number>;
  leaderboard: ReactionLeaderboardEntry[];
  trending: ReactionLeaderboardEntry[];
}

export interface ReactionReceivedPayload {
  roomId: string;
  auctionId?: string | null;
  reactionId: string;
  dialogueId?: string | null;
  dialoguePhrase?: string | null;
  userId: string;
  displayName: string;
  senderRole: ChatSenderRole;
  senderSubLabel?: string | null;
  timestamp: number;
  eventId: string;
  state: ReactionStatePayload;
}
