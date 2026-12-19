export const SOCKET_EVENTS = {
  // Connection / Lifecycle
  AUCTION_JOIN: 'auction:join',
  AUCTION_JOINED: 'auction:joined',
  AUCTION_LEAVE: 'auction:leave',
  AUCTION_STATE_SNAPSHOT: 'auction:state:snapshot',
  AUCTION_STARTED: 'auction:started',
  AUCTION_PAUSED: 'auction:paused',
  AUCTION_RESUMED: 'auction:resumed',
  AUCTION_COMPLETED: 'auction:completed',
  AUCTION_RESET: 'auction:reset',
  LIFECYCLE_PHASE_CHANGED: 'tournament:lifecycle:changed',

  // Player Lots
  PLAYER_ANNOUNCED: 'player:announced',
  PLAYER_SOLD: 'player:sold',
  PLAYER_UNSOLD: 'player:unsold',

  // Bidding
  BID_SUBMIT: 'bid:submit',
  BID_PLACED: 'bid:placed',
  BID_REJECTED: 'bid:rejected',
  BID_REVERSED: 'bid:reversed',

  // Ledger / Squad
  PURSE_UPDATED: 'purse:updated',
  SQUAD_UPDATED: 'team:squad:updated',
  TEAM_OWNER_UPDATED: 'team:owner:updated',
  PLAYER_RETAINED: 'team:player:retained',
  PLAYER_RETENTION_REMOVED: 'team:player:retention_removed',

  // Countdown & sync
  COUNTDOWN_UPDATED: 'auction:countdown:updated',
  CONNECTION_STATUS: 'connection:status',

  // Notifications
  NOTIFICATION_SENT: 'notification:sent',

  // Shared Live Tournament Chat
  CHAT_JOIN: 'chat:join',
  CHAT_JOINED: 'chat:joined',
  CHAT_LEAVE: 'chat:leave',
  CHAT_MESSAGE: 'chat:message',
  CHAT_SYSTEM_EVENT: 'chat:system_event',
  CHAT_MESSAGE_DELETED: 'chat:message:deleted',
  CHAT_CLEARED: 'chat:cleared',
  CHAT_STATE_UPDATED: 'chat:state:updated',
  CHAT_ERROR: 'chat:error',

  // Ephemeral Multiplayer Reactions & Stickers
  REACTION_SEND: 'reaction:send',
  REACTION_RECEIVED: 'reaction:received',
  REACTION_STATE: 'reaction:state',
  REACTION_ERROR: 'reaction:error',

  // Host Room Controls & Lot Sequence
  ROOM_CONTROLS_UPDATED: 'room:controls:updated',
  SEQUENCE_UPDATED: 'auction:sequence:updated',

  // Mystery Marquee Player Draft
  MARQUEE_JOIN: 'marquee:join',
  MARQUEE_LEAVE: 'marquee:leave',
  MARQUEE_STATE_SNAPSHOT: 'marquee:state:snapshot',
  MARQUEE_CONFIG_LOCKED: 'marquee:config:locked',
  MARQUEE_AUTO_FILLED: 'marquee:auto_filled',
  MARQUEE_ORDER_DRAWN: 'marquee:order:drawn',
  MARQUEE_CEREMONY_STARTED: 'marquee:ceremony:started',
  MARQUEE_SELECTION_STARTED: 'marquee:selection:started',
  MARQUEE_TURN_ACTIVATED: 'marquee:turn:activated',
  MARQUEE_CARD_SELECTED: 'marquee:card:selected',
  MARQUEE_SELECTION_COMPLETED: 'marquee:selection:completed',
  MARQUEE_ALL_SELECTIONS_COMPLETED: 'marquee:all_selections:completed',
  MARQUEE_REVEAL_STARTED: 'marquee:reveal:started',
  MARQUEE_REVEAL_COMPLETED: 'marquee:reveal:completed',
  MARQUEE_DRAFT_FINALIZED: 'marquee:draft:finalized',
  MARQUEE_PLAYER_ALLOCATED: 'marquee:player:allocated',
  MARQUEE_DRAFT_CORRECTED: 'marquee:draft:corrected',
  MARQUEE_SELECTION_UNDONE: 'marquee:selection:undone'
} as const;

export const DEFAULT_BID_TIERS = [
  { minAmount: 500, maxAmount: 2000, increment: 100 },
  { minAmount: 2001, maxAmount: 5000, increment: 250 },
  { minAmount: 5001, maxAmount: 10000, increment: 500 },
  { minAmount: 10001, maxAmount: 50000, increment: 1000 },
  { minAmount: 50001, maxAmount: 10000000, increment: 2500 }
];

export const SOCKET_ROOMS = {
  tournament: (tournamentId: string) => `tournament:${tournamentId}`,
  tournamentChat: (tournamentId: string) => `tournament:${tournamentId}:chat`,
  auction: (auctionId: string) => `auction:${auctionId}`,
  auctionPublic: (auctionId: string) => `auction:${auctionId}:public`,
  auctionAdmins: (auctionId: string) => `auction:${auctionId}:admins`,
  auctionTeam: (auctionId: string, teamId: string) => `auction:${auctionId}:team:${teamId}`,
  marqueeDraft: (tournamentId: string, categoryKey: string) =>
    `marquee:${tournamentId}:${categoryKey.toUpperCase()}`,
  marqueeDraftHost: (tournamentId: string, categoryKey: string) =>
    `marquee:${tournamentId}:${categoryKey.toUpperCase()}:host`
};
