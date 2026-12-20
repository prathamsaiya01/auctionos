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
      tournamentExperience?: string | null;
      awards?: string | null;
      specialSkills?: string | null;
      preferredBattingPosition?: string | null;
      preferredBowlingType?: string | null;
      statsSource?: string | null;
      auctioneerNotes?: string | null;
      additionalNotes?: string | null;
    } | null;
  };
  bidHistory: BidHistoryItem[];
}

export interface RetainedPlayerDto {
  id: string;
  tournamentId: string;
  teamId: string;
  playerId: string;
  retentionPrice: number;
  acquisitionType?: 'RETAINED';
  notes?: string | null;
  retainedAt: string;
  isRetained: true;
  playerName?: string;
  playerPhotoUrl?: string | null;
  playerRole?: CricketRole;
  playerCategory?: string | null;
  playerNumber?: number | null;
  player: {
    id: string;
    playerNumber?: number | null;
    fullName: string;
    name?: string;
    displayName?: string | null;
    photoUrl?: string | null;
    role: CricketRole;
    playerCategory?: string | null;
    category?: string | null;
    basePrice: number;
    city?: string | null;
  };
}

export interface PurseSummary {
  totalKitty: number;
  amountSpent: number;
  onHold: number;
  maximumBid: number;
  availableBalance: number;
  playersPurchased: number;
  maxSquadSize: number;
  minSquadSize: number;
  remainingSlots: number;
  minBasePrice: number;
  utilizationPercent: number;
  isSquadFull: boolean;
  canBid: boolean;
  retainedCount?: number;
  retainedSpent?: number;
  auctionCount?: number;
  auctionSpent?: number;
}

export interface TeamPurseSnapshot {
  teamId: string;
  name: string;
  abbreviation: string;
  ownerName?: string | null;
  logoUrl?: string | null;
  logoStatus?: string | null;
  color?: string | null;
  initialPurse: number;
  remainingPurse: number;
  spentPurse: number;
  squadCount: number;
  maxSquadLimit: number;
  minSquadLimit: number;
  // Authoritative server-computed purse management metrics
  totalKitty: number;
  amountSpent: number;
  onHold: number;
  maximumBid: number;
  availableBalance: number;
  remainingSlots: number;
  minBasePrice: number;
  utilizationPercent: number;
  isSquadFull: boolean;
  canBid: boolean;
  retainedCount?: number;
  retainedSpent?: number;
  auctionCount?: number;
  auctionSpent?: number;
  retainedPlayers?: RetainedPlayerDto[];
}

export type UnifiedAuctionLifecyclePhase =
  | 'MARQUEE_SETUP'
  | 'MARQUEE_IN_PROGRESS'
  | 'MARQUEE_REVEALED'
  | 'LIVE_AUCTION'
  | 'AUCTION_PAUSED'
  | 'AUCTION_COMPLETED';

export interface AuctionSnapshot {
  auctionId: string;
  tournamentId: string;
  tournamentName: string;
  parentTournamentId?: string | null;
  parentTournamentName?: string | null;
  categoryLabel?: string | null;
  lifecyclePhase?: UnifiedAuctionLifecyclePhase;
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
  minBasePrice?: number;
  minSquadLimit?: number;
  maxSquadLimit?: number;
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
  unsoldLots?: Array<{
    lotId: string;
    sequenceOrder: number;
    playerId: string;
    playerNumber?: number;
    playerName: string;
    playerRole: CricketRole;
    basePrice: number;
    photoUrl?: string | null;
  }>;
  queuedCount?: number;
  unsoldCount?: number;
  canStartUnsoldRound?: boolean;
  recentSoldLots: Array<{
    purchaseId?: string;
    lotId: string;
    playerId: string;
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
  bidIncrement?: number;
  isPaused: boolean;
  sequenceLocked?: boolean;
  randomizedAt?: string | null;
  soldAudioCursorSeconds?: number;
  soldAudioDurationSeconds?: number;
  soldAudioPlayCount?: number;
  roomControls?: {
    isChatEnabled: boolean;
    isReactionsEnabled: boolean;
  };
  serverTimestamp: string;
}

export interface SoldAudioSegmentPayload {
  eventId: string;
  auctionId: string;
  tournamentId: string;
  segmentStart: number;
  segmentEnd: number;
  nextCursor: number;
  durationSeconds: number;
  playCount: number;
}

export interface PlayerSoldEventPayload {
  eventId?: string;
  auctionId: string;
  tournamentId?: string;
  lotId: string;
  lotNumber?: number | null;
  purchaseId: string;
  playerId?: string;
  playerNumber?: number | null;
  playerName: string;
  playerRole?: CricketRole | string | null;
  playerCategory?: string | null;
  playerPhotoUrl?: string | null;
  teamId: string;
  winningTeamId: string;
  teamName: string;
  winningTeamAbbr?: string | null;
  winningTeamColor?: string | null;
  teamLogo?: string | null;
  winningTeamLogoUrl?: string | null;
  soldPrice: number;
  soldAt?: string;
  audioSegment?: SoldAudioSegmentPayload | null;
}

export interface PlayerUnsoldEventPayload {
  eventId: string;
  auctionId: string;
  tournamentId: string;
  lotId: string;
  lotNumber?: number | null;
  playerId?: string | null;
  playerNumber?: number | null;
  playerName: string;
  playerRole?: CricketRole | string | null;
  playerCategory?: string | null;
  playerPhotoUrl?: string | null;
  basePrice: number;
  version?: number;
  unsoldAt: string;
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
  | 'UNSOLD_ROUND_STARTED'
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

// -------------------------------------------------------------
// MYSTERY MARQUEE PLAYER DRAFT TYPES
// -------------------------------------------------------------

export type MarqueeCategoryKey = 'MEN' | 'WOMEN' | 'LEGENDS' | string;

export type MarqueeSelectionMode =
  | 'HIDDEN_CARDS'
  | 'DIRECT_ONLY'
  | 'PENDING_CONFIRMATION';

export interface MarqueeTeamRef {
  id: string;
  name: string;
  abbreviation: string;
  logoUrl?: string | null;
  color?: string | null;
}

export interface MarqueeRevealedPlayerDto {
  id: string;
  playerNumber?: number | null;
  fullName: string;
  displayName?: string | null;
  photoUrl?: string | null;
  role: CricketRole | string;
  playerCategory: string;
  city?: string | null;
  basePrice: number;
  marqueePrice?: number | null;
  allocationStatus: string;
}

export interface MarqueeDraftCardDto {
  id: string;
  cardNumber: number;
  status: 'AVAILABLE' | 'SELECTED' | 'REVEALED';
  isAllocated?: boolean;
  isMasked?: boolean;
  marqueeFee?: number | null;
  selectedByTeamId?: string | null;
  selectedByTeam?: MarqueeTeamRef | null;
  selectionPosition?: number | null;
  allocationMethod?: 'OWNER' | 'MANUAL' | 'AUTO_FILL' | string;
  allocatedByUserId?: string | null;
  allocationReason?: string | null;
  selectedAt?: string | null;
  revealedAt?: string | null;
  /**
   * STRICT PRIVACY INVARIANT:
   * Always null for host, owners, and spectators until authorized Grand Reveal (status REVEALED or COMPLETED).
   */
  playerId?: string | null;
  player?: MarqueeRevealedPlayerDto | null;
}

export type MarqueeAllocationStageLabel =
  | 'Waiting for Allocation'
  | 'Allocating Players'
  | 'Allocation Complete'
  | 'Ready for Grand Reveal'
  | 'Revealed';

export interface MarqueeBlindPoolSummaryDto {
  categoryKey: MarqueeCategoryKey;
  strictRosterEnforced: boolean;
  eligiblePoolCount: number;
  requiredHiddenCount: number;
  allocatedHiddenCount: number;
  unassignedHiddenCount: number;
  directAllocationCount: number;
  isAllocationComplete: boolean;
  allocationStageLabel: MarqueeAllocationStageLabel;
}

export interface MarqueeDirectAllocationDto {
  id: string;
  teamId?: string | null;
  team?: MarqueeTeamRef | null;
  targetTeamName?: string | null;
  playerId: string;
  player?: MarqueeRevealedPlayerDto | null;
  allocationFee: number;
  reason?: string | null;
  isLinkedTeam: boolean;
}

export interface MarqueeSelectionOrderDto {
  id: string;
  teamId: string;
  team: MarqueeTeamRef;
  position: number;
  hasSelected: boolean;
  isSkipped: boolean;
  selectedAt?: string | null;
}

export interface MarqueeAllocationDto {
  id: string;
  cardId?: string | null;
  cardNumber?: number | null;
  isDirectAllocation?: boolean;
  teamId: string;
  team: MarqueeTeamRef;
  playerId: string;
  player: MarqueeRevealedPlayerDto;
  selectionPosition?: number | null;
  allocationFee: number;
  allocationMethod?: 'OWNER' | 'MANUAL' | 'DIRECT' | string;
  allocatedByUserId?: string | null;
  allocationReason?: string | null;
  status: string;
  purchaseId?: string | null;
  selectedAt?: string | null;
  revealedAt?: string | null;
  allocatedAt: string;
  correctedAt?: string | null;
  correctionReason?: string | null;
}

export interface MarqueeDraftSnapshotDto {
  id: string | null;
  tournamentId: string;
  tournamentName: string;
  categoryKey: MarqueeCategoryKey;
  categoryLabel: string;
  status:
    | 'NOT_CONFIGURED'
    | 'CONFIGURATION_IN_PROGRESS'
    | 'CONFIGURATION_LOCKED'
    | 'ORDER_DRAWN'
    | 'SELECTION_IN_PROGRESS'
    | 'READY_FOR_REVEAL'
    | 'REVEAL_IN_PROGRESS'
    | 'REVEALED'
    | 'COMPLETED';
  selectionMode: MarqueeSelectionMode | string;
  requiredTotalFranchises?: number | null;
  version: number;
  viewerRole?: 'HOST' | 'OWNER' | 'SPECTATOR' | 'REVEAL';
  isRevealed: boolean;
  isFinalized: boolean;
  isPublicVisible: boolean;
  allocationFee: number;
  cardBackImageUrl?: string | null;
  cardFrontImageUrl?: string | null;
  ceremonyBgImageUrl?: string | null;
  participatingTeamIds: string[];
  participatingTeams: MarqueeTeamRef[];
  totalFranchises: number;
  totalCards: number;
  allocatedCount?: number;
  requiredHiddenCount?: number;
  selectedCount: number;
  remainingCount: number;
  blindPool?: MarqueeBlindPoolSummaryDto | null;
  currentTurnPosition: number | null;
  currentTurnTeamId: string | null;
  currentTurnTeam: MarqueeTeamRef | null;
  configLockedAt?: string | null;
  orderDrawnAt?: string | null;
  selectionStartedAt?: string | null;
  revealedAt?: string | null;
  revealedById?: string | null;
  finalizedAt?: string | null;
  finalizedById?: string | null;
  completedAt?: string | null;
  cards: MarqueeDraftCardDto[];
  directAllocations: MarqueeDirectAllocationDto[];
  selectionOrder: MarqueeSelectionOrderDto[];
  allocations: MarqueeAllocationDto[];
}

export interface MarqueeHostDraftDto extends MarqueeDraftSnapshotDto {
  viewerRole: 'HOST';
  blindPool: MarqueeBlindPoolSummaryDto;
}

export interface MarqueeOwnerDraftDto extends MarqueeDraftSnapshotDto {
  viewerRole: 'OWNER';
}

export interface MarqueeSpectatorDraftDto extends MarqueeDraftSnapshotDto {
  viewerRole: 'SPECTATOR';
}

export interface MarqueeRevealedDraftDto extends MarqueeDraftSnapshotDto {
  viewerRole: 'REVEAL';
  isRevealed: true;
}

export interface MarqueeFinalizationConflictDto {
  type: 'EXISTING_PURCHASE' | 'EXISTING_MARQUEE_ALLOCATION';
  playerId: string;
  playerNumber: number | null;
  playerName: string;
  teamId: string;
  teamName: string;
  acquisitionType: string;
  amount: number;
  purchaseId?: string | null;
  lotId?: string | null;
  draftId?: string | null;
  message: string;
}
