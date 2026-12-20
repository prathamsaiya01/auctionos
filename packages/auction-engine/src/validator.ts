import {
  AuctionStatus,
  LotStatus
} from '@auctionos/shared';
import { calculateNextBid, BidTierRule } from './increment';
import { calculatePurseState } from './purse';

export interface BidValidationContext {
  auctionStatus: AuctionStatus;
  isPaused: boolean;
  lotStatus: LotStatus;
  currentBid: number;
  basePrice: number;
  bidAmount: number;
  highestBidderTeamId?: string | null;
  teamId: string;
  teamRemainingPurse: number;
  teamSquadCount: number;
  maxSquadLimit: number;
  minSquadLimit: number;
  minBasePrice?: number;
  totalKitty?: number;
  amountSpent?: number;
  customTiers?: BidTierRule[];
  incrementType?: string | null;
  fixedIncrement?: number | null;
}

export interface ValidationResult {
  isValid: boolean;
  errorCode?: string;
  errorMessage?: string;
}

export function validateBid(ctx: BidValidationContext): ValidationResult {
  if (ctx.auctionStatus !== AuctionStatus.LIVE) {
    return {
      isValid: false,
      errorCode: 'AUCTION_NOT_LIVE',
      errorMessage: `Auction is currently ${ctx.auctionStatus}. Bidding is not allowed.`
    };
  }

  if (ctx.isPaused) {
    return {
      isValid: false,
      errorCode: 'AUCTION_PAUSED',
      errorMessage: 'The auctioneer has paused the auction. Please wait for resumption.'
    };
  }

  if (ctx.lotStatus !== LotStatus.ACTIVE) {
    return {
      isValid: false,
      errorCode: 'LOT_NOT_ACTIVE',
      errorMessage: `Current player lot is ${ctx.lotStatus}, not active for bidding.`
    };
  }

  // Disallow outbidding oneself
  if (ctx.highestBidderTeamId && ctx.highestBidderTeamId === ctx.teamId) {
    return {
      isValid: false,
      errorCode: 'ALREADY_HIGHEST_BIDDER',
      errorMessage: 'Your team already holds the highest bid.'
    };
  }

  // Check squad limits
  if (ctx.teamSquadCount >= ctx.maxSquadLimit) {
    return {
      isValid: false,
      errorCode: 'MAX_SQUAD_REACHED',
      errorMessage: `Your squad is full (${ctx.teamSquadCount}/${ctx.maxSquadLimit} players).`
    };
  }

  // Validate exact bid amount
  const { nextBid } = calculateNextBid(ctx.currentBid, ctx.basePrice, ctx.customTiers, {
    incrementType: ctx.incrementType,
    fixedIncrement: ctx.fixedIncrement
  });
  if (ctx.bidAmount < nextBid) {
    return {
      isValid: false,
      errorCode: 'BID_TOO_LOW',
      errorMessage: `Bid amount must be at least ₹${nextBid.toLocaleString()} (current minimum).`
    };
  }

  // Compute authoritative purse state (including On Hold & Maximum Bid)
  const purse = calculatePurseState({
    totalKitty: ctx.totalKitty ?? ctx.teamRemainingPurse,
    amountSpent: ctx.amountSpent ?? 0,
    playersPurchased: ctx.teamSquadCount,
    maxSquadSize: ctx.maxSquadLimit,
    minBasePrice: ctx.minBasePrice ?? 0,
    minSquadSize: ctx.minSquadLimit
  });

  // Validate available unspent balance
  if (ctx.bidAmount > purse.availableBalance) {
    return {
      isValid: false,
      errorCode: 'INSUFFICIENT_PURSE',
      errorMessage: `Insufficient team purse. Available: ₹${purse.availableBalance.toLocaleString('en-IN')}, Required: ₹${ctx.bidAmount.toLocaleString('en-IN')}`
    };
  }

  // Enforce Maximum Bid rule (protects On Hold reserve for remaining squad slots)
  if (ctx.bidAmount > purse.maximumBid) {
    return {
      isValid: false,
      errorCode: 'MAX_BID_EXCEEDED',
      errorMessage: `Cannot place bid of ₹${ctx.bidAmount.toLocaleString('en-IN')}. Maximum allowed bid is ₹${purse.maximumBid.toLocaleString('en-IN')} (₹${purse.onHold.toLocaleString('en-IN')} on hold for ${purse.remainingSlots} remaining squad slot${purse.remainingSlots === 1 ? '' : 's'}).`
    };
  }

  return { isValid: true };
}
