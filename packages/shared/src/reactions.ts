export type ReactionCategory =
  | 'CLASSIC'
  | 'DESI_MADNESS'
  | 'AUCTION_FEVER'
  | 'CRICKET_FEVER';

export type ReactionAnimationPreset =
  | 'pop-float'
  | 'bounce-sparkle'
  | 'heart-burst'
  | 'flame-explosion'
  | 'bouncing-face'
  | 'scale-shake'
  | 'falling-money'
  | 'dramatic-shake'
  | 'facepalm-shake'
  | 'comic-pop'
  | 'eye-pop'
  | 'coin-spin'
  | 'launch-up'
  | 'diamond-sparkle'
  | 'bomb-boom'
  | 'crown-sparkle'
  | 'rising-arrows'
  | 'stop-pop'
  | 'bat-impact'
  | 'fire-trail'
  | 'lightning-strike'
  | 'trophy-confetti'
  | 'cheering-hands'
  | 'confetti-boom';

export interface ReactionDefinition {
  id: string;
  category: ReactionCategory;
  name: string;
  shortLabel: string;
  emoji: string;
  assetPath: string;
  animation: ReactionAnimationPreset;
  accentColor: string;
  soundCue?: 'pop' | 'cheer' | 'explosion' | 'chime';
}

export interface DialogueStickerVariation {
  id: string;
  phrase: string;
  linkedReactionId: string;
  badgeGradient: string;
  textColor: string;
}

export const REACTION_CATEGORY_META: Array<{
  key: ReactionCategory;
  label: string;
  badgeEmoji: string;
}> = [
  { key: 'CLASSIC', label: 'Classic', badgeEmoji: '👍' },
  { key: 'DESI_MADNESS', label: 'Desi Madness', badgeEmoji: '💸' },
  { key: 'AUCTION_FEVER', label: 'Auction Fever', badgeEmoji: '🚀' },
  { key: 'CRICKET_FEVER', label: 'Cricket Fever', badgeEmoji: '🏏' }
];

export const REACTION_CATALOG: ReactionDefinition[] = [
  // CATEGORY A: CLASSIC REACTIONS
  {
    id: 'like',
    category: 'CLASSIC',
    name: 'LIKE',
    shortLabel: 'Like',
    emoji: '👍',
    assetPath: '/reactions/classic/like.webp',
    animation: 'pop-float',
    accentColor: '#3B82F6',
    soundCue: 'pop'
  },
  {
    id: 'clap',
    category: 'CLASSIC',
    name: 'CLAP',
    shortLabel: 'Clap',
    emoji: '👏',
    assetPath: '/reactions/classic/clap.webp',
    animation: 'bounce-sparkle',
    accentColor: '#8B5CF6',
    soundCue: 'cheer'
  },
  {
    id: 'love',
    category: 'CLASSIC',
    name: 'LOVE',
    shortLabel: 'Love',
    emoji: '❤️',
    assetPath: '/reactions/classic/love.webp',
    animation: 'heart-burst',
    accentColor: '#EF4444',
    soundCue: 'pop'
  },
  {
    id: 'fire',
    category: 'CLASSIC',
    name: 'FIRE',
    shortLabel: 'Fire',
    emoji: '🔥',
    assetPath: '/reactions/classic/fire.webp',
    animation: 'flame-explosion',
    accentColor: '#F97316',
    soundCue: 'explosion'
  },
  {
    id: 'lol',
    category: 'CLASSIC',
    name: 'LOL',
    shortLabel: 'LOL',
    emoji: '😂',
    assetPath: '/reactions/classic/lol.webp',
    animation: 'bouncing-face',
    accentColor: '#FACC15',
    soundCue: 'pop'
  },
  {
    id: 'omg',
    category: 'CLASSIC',
    name: 'OMG',
    shortLabel: 'OMG',
    emoji: '😱',
    assetPath: '/reactions/classic/omg.webp',
    animation: 'scale-shake',
    accentColor: '#A855F7',
    soundCue: 'pop'
  },

  // CATEGORY B: DESI MADNESS
  {
    id: 'paisa-hi-paisa',
    category: 'DESI_MADNESS',
    name: 'PAISA HI PAISA',
    shortLabel: 'Paisa Hi Paisa',
    emoji: '💸',
    assetPath: '/reactions/desi/paisa-hi-paisa.webp',
    animation: 'falling-money',
    accentColor: '#22C55E',
    soundCue: 'chime'
  },
  {
    id: 'baap-re-baap',
    category: 'DESI_MADNESS',
    name: 'BAAP RE BAAP',
    shortLabel: 'Baap Re Baap',
    emoji: '😵',
    assetPath: '/reactions/desi/baap-re-baap.webp',
    animation: 'dramatic-shake',
    accentColor: '#C084FC',
    soundCue: 'pop'
  },
  {
    id: 'kya-kar-rahe-ho',
    category: 'DESI_MADNESS',
    name: 'KYA KAR RAHE HO',
    shortLabel: 'Facepalm',
    emoji: '🤦',
    assetPath: '/reactions/desi/facepalm.webp',
    animation: 'facepalm-shake',
    accentColor: '#FB7185',
    soundCue: 'pop'
  },
  {
    id: 'clown-moment',
    category: 'DESI_MADNESS',
    name: 'CLOWN MOMENT',
    shortLabel: 'Clown',
    emoji: '🤡',
    assetPath: '/reactions/desi/clown.webp',
    animation: 'comic-pop',
    accentColor: '#F43F5E',
    soundCue: 'pop'
  },
  {
    id: 'yeh-kya-dekh-liya',
    category: 'DESI_MADNESS',
    name: 'YEH KYA DEKH LIYA',
    shortLabel: 'Eyes Pop',
    emoji: '👀',
    assetPath: '/reactions/desi/eyes.webp',
    animation: 'eye-pop',
    accentColor: '#FDE047',
    soundCue: 'pop'
  },
  {
    id: 'kharida-hai',
    category: 'DESI_MADNESS',
    name: 'KHARIDA HAI',
    shortLabel: 'Kharida Hai',
    emoji: '🤑',
    assetPath: '/reactions/desi/kharida-hai.webp',
    animation: 'coin-spin',
    accentColor: '#10B981',
    soundCue: 'chime'
  },

  // CATEGORY C: AUCTION FEVER
  {
    id: 'bid-to-the-moon',
    category: 'AUCTION_FEVER',
    name: 'BID TO THE MOON',
    shortLabel: 'To The Moon',
    emoji: '🚀',
    assetPath: '/reactions/auction/rocket.webp',
    animation: 'launch-up',
    accentColor: '#EF4444',
    soundCue: 'explosion'
  },
  {
    id: 'steal-deal',
    category: 'AUCTION_FEVER',
    name: 'STEAL DEAL',
    shortLabel: 'Steal Deal',
    emoji: '💎',
    assetPath: '/reactions/auction/steal-deal.webp',
    animation: 'diamond-sparkle',
    accentColor: '#38BDF8',
    soundCue: 'chime'
  },
  {
    id: 'bomb-bid',
    category: 'AUCTION_FEVER',
    name: 'BOMB BID',
    shortLabel: 'Bomb Bid',
    emoji: '💣',
    assetPath: '/reactions/auction/bomb-bid.webp',
    animation: 'bomb-boom',
    accentColor: '#F97316',
    soundCue: 'explosion'
  },
  {
    id: 'king-pick',
    category: 'AUCTION_FEVER',
    name: 'KING PICK',
    shortLabel: 'King Pick',
    emoji: '👑',
    assetPath: '/reactions/auction/king-pick.webp',
    animation: 'crown-sparkle',
    accentColor: '#FBBF24',
    soundCue: 'chime'
  },
  {
    id: 'aur-badhao',
    category: 'AUCTION_FEVER',
    name: 'AUR BADHAO',
    shortLabel: 'Aur Badhao',
    emoji: '⬆️',
    assetPath: '/reactions/auction/aur-badhao.webp',
    animation: 'rising-arrows',
    accentColor: '#60A5FA',
    soundCue: 'pop'
  },
  {
    id: 'roko-zara',
    category: 'AUCTION_FEVER',
    name: 'ROKO ZARA',
    shortLabel: 'Roko Zara',
    emoji: '🛑',
    assetPath: '/reactions/auction/roko-zara.webp',
    animation: 'stop-pop',
    accentColor: '#DC2626',
    soundCue: 'pop'
  },

  // CATEGORY D: CRICKET FEVER
  {
    id: 'what-a-shot',
    category: 'CRICKET_FEVER',
    name: 'WHAT A SHOT',
    shortLabel: 'What A Shot',
    emoji: '🏏',
    assetPath: '/reactions/cricket/what-a-shot.webp',
    animation: 'bat-impact',
    accentColor: '#F59E0B',
    soundCue: 'cheer'
  },
  {
    id: 'sixer',
    category: 'CRICKET_FEVER',
    name: 'SIXER',
    shortLabel: 'Sixer',
    emoji: '💥',
    assetPath: '/reactions/cricket/sixer.webp',
    animation: 'fire-trail',
    accentColor: '#EA580C',
    soundCue: 'explosion'
  },
  {
    id: 'game-changer',
    category: 'CRICKET_FEVER',
    name: 'GAME CHANGER',
    shortLabel: 'Game Changer',
    emoji: '🎯',
    assetPath: '/reactions/cricket/game-changer.webp',
    animation: 'lightning-strike',
    accentColor: '#FACC15',
    soundCue: 'explosion'
  },
  {
    id: 'champions',
    category: 'CRICKET_FEVER',
    name: 'CHAMPIONS',
    shortLabel: 'Champions',
    emoji: '🏆',
    assetPath: '/reactions/cricket/champions.webp',
    animation: 'trophy-confetti',
    accentColor: '#EAB308',
    soundCue: 'cheer'
  },
  {
    id: 'full-support',
    category: 'CRICKET_FEVER',
    name: 'FULL SUPPORT',
    shortLabel: 'Full Support',
    emoji: '🙌',
    assetPath: '/reactions/cricket/full-support.webp',
    animation: 'cheering-hands',
    accentColor: '#3B82F6',
    soundCue: 'cheer'
  },
  {
    id: 'celebration',
    category: 'CRICKET_FEVER',
    name: 'CELEBRATION',
    shortLabel: 'Celebration',
    emoji: '🎉',
    assetPath: '/reactions/cricket/celebration.webp',
    animation: 'confetti-boom',
    accentColor: '#EC4899',
    soundCue: 'cheer'
  }
];

export const REACTION_MAP: Record<string, ReactionDefinition> = Object.fromEntries(
  REACTION_CATALOG.map((r) => [r.id, r])
);

// 12 Official Desi Cricket Auction Dialogue Sticker Variations
export const DIALOGUE_VARIATIONS: DialogueStickerVariation[] = [
  { id: 'dlg-arey-bhai', phrase: 'AREY BHAI BHAI BHAI!', linkedReactionId: 'baap-re-baap', badgeGradient: 'from-amber-400 to-orange-500', textColor: 'text-slate-950' },
  { id: 'dlg-roko-zara', phrase: 'ROKO ZARA!', linkedReactionId: 'roko-zara', badgeGradient: 'from-rose-600 to-red-700', textColor: 'text-white' },
  { id: 'dlg-aur-badhao', phrase: 'AUR BADHAO!', linkedReactionId: 'aur-badhao', badgeGradient: 'from-blue-500 to-indigo-600', textColor: 'text-white' },
  { id: 'dlg-khel-gaye', phrase: 'KHEL GAYE GURU!', linkedReactionId: 'what-a-shot', badgeGradient: 'from-emerald-400 to-teal-600', textColor: 'text-slate-950' },
  { id: 'dlg-kya-pick', phrase: 'KYA PICK HAI!', linkedReactionId: 'king-pick', badgeGradient: 'from-yellow-400 to-amber-500', textColor: 'text-slate-950' },
  { id: 'dlg-paisa-vasool', phrase: 'PAISA VASOOL!', linkedReactionId: 'paisa-hi-paisa', badgeGradient: 'from-green-500 to-emerald-700', textColor: 'text-white' },
  { id: 'dlg-dil-jeet', phrase: 'DIL JEET LIYA!', linkedReactionId: 'love', badgeGradient: 'from-pink-500 to-rose-600', textColor: 'text-white' },
  { id: 'dlg-full-support', phrase: 'FULL SUPPORT!', linkedReactionId: 'full-support', badgeGradient: 'from-sky-500 to-blue-700', textColor: 'text-white' },
  { id: 'dlg-ab-aayega', phrase: 'AB AAYEGA MAZAA!', linkedReactionId: 'fire', badgeGradient: 'from-orange-500 to-red-600', textColor: 'text-white' },
  { id: 'dlg-game-changer', phrase: 'GAME CHANGER!', linkedReactionId: 'game-changer', badgeGradient: 'from-violet-500 to-fuchsia-600', textColor: 'text-white' },
  { id: 'dlg-kat-gaya', phrase: 'KAT GAYA BHAI!', linkedReactionId: 'clown-moment', badgeGradient: 'from-red-500 to-pink-600', textColor: 'text-white' },
  { id: 'dlg-lolllll', phrase: 'LOLLLLL!', linkedReactionId: 'lol', badgeGradient: 'from-yellow-300 to-lime-400', textColor: 'text-slate-950' }
];

export const DIALOGUE_MAP: Record<string, DialogueStickerVariation> = Object.fromEntries(
  DIALOGUE_VARIATIONS.map((d) => [d.id, d])
);
