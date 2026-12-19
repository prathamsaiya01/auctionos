import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SOCKET_EVENTS } from '@auctionos/shared';
import { ChatRoomConnectionController } from '../components/chat/chatConnection';

test('Auctioneer, Display, and Login headers remove leftmost KVO logo and match GKUG font family/size to SHREE GOREGAON KVO', () => {
  const auctioneerPath = path.join(__dirname, '../app/auctions/[id]/auctioneer/page.tsx');
  const displayPath = path.join(__dirname, '../app/display/[id]/page.tsx');
  const loginPath = path.join(__dirname, '../app/login/page.tsx');

  const auctioneerSrc = fs.readFileSync(auctioneerPath, 'utf8');
  const displaySrc = fs.readFileSync(displayPath, 'utf8');
  const loginSrc = fs.readFileSync(loginPath, 'utf8');

  // Leftmost kvo_mandal_logo.png must be removed from all three header/banner views
  assert.doesNotMatch(auctioneerSrc, /kvo_mandal_logo\.png/);
  assert.doesNotMatch(displaySrc, /kvo_mandal_logo\.png/);
  assert.doesNotMatch(loginSrc, /kvo_mandal_logo\.png/);

  // Sponsor logos & GokulCupBanner in auctioneer page must remain intact
  assert.match(auctioneerSrc, /gokul_optics\.png/);
  assert.match(auctioneerSrc, /gokul_bags\.png/);
  assert.match(auctioneerSrc, /<GokulCupBanner size="compact" \/>/);

  // GKUG typography in Auctioneer banner matches SHREE GOREGAON KVO font family and font size
  assert.match(
    auctioneerSrc,
    /<h2 className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider uppercase text-royal-cream leading-tight">\s*SHREE GOREGAON KVO\s*<\/h2>\s*<h2 className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider uppercase text-royal-cream leading-tight">\s*JAIN PRAGATI MANDAL\s*<\/h2>\s*<p className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider text-royal-cream leading-tight">\s*GKUG – Goregaon Kutchi United Group\s*<\/p>/
  );

  // Display header matches GKUG font family and font size to SHREE GOREGAON KVO JAIN PRAGATI MANDAL
  assert.match(
    displaySrc,
    /<h2 className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider uppercase text-\[#FFF7E6\] leading-tight">\s*SHREE GOREGAON KVO JAIN PRAGATI MANDAL\s*<\/h2>\s*<p className="text-xs sm:text-sm font-serif-royal font-bold tracking-wider text-\[#FFF7E6\] leading-tight">\s*GKUG – Goregaon Kutchi United Group\s*<\/p>/
  );
});

test('SharedLiveChat exposes Admin-only Clear Chat control with exact confirmation dialog copy', () => {
  const chatSrc = fs.readFileSync(
    path.join(__dirname, '../components/chat/SharedLiveChat.tsx'),
    'utf8'
  );
  assert.match(chatSrc, /data-testid="admin-clear-chat-button"/);
  assert.match(chatSrc, /Clear Chat/);
  assert.match(chatSrc, /title="Clear Chat History\?"/);
  assert.match(
    chatSrc,
    /description="Are you sure you want to erase all messages from the chat\? This action cannot be undone\."/
  );
  assert.match(chatSrc, /cancelLabel="Cancel"/);
  assert.match(chatSrc, /confirmLabel="Clear All Messages"/);
});

test('ChatRoomConnectionController invokes onChatCleared only for matching tournamentId', () => {
  const listeners = new Map<string, (...args: any[]) => void>();
  const mockSocket = {
    connected: true,
    emit: () => {},
    on: (ev: string, fn: (...args: any[]) => void) => listeners.set(ev, fn),
    off: (ev: string) => listeners.delete(ev)
  };

  let clearedCalls = 0;
  const ctrl = new ChatRoomConnectionController(
    mockSocket,
    { tournamentId: 't-men' },
    {
      onStatusChange: () => {},
      onJoined: () => {},
      onMessage: () => {},
      onMessageDeleted: () => {},
      onChatCleared: () => {
        clearedCalls += 1;
      },
      onRoomStateUpdated: () => {},
      onRoomControlsUpdated: () => {},
      onChatError: () => {}
    }
  );
  ctrl.attach();

  const handler = listeners.get(SOCKET_EVENTS.CHAT_CLEARED);
  assert.ok(handler, 'CHAT_CLEARED listener must be registered');

  handler!({ tournamentId: 't-other' });
  assert.equal(clearedCalls, 0);

  handler!({ tournamentId: 't-men', deletedCount: 5 });
  assert.equal(clearedCalls, 1);

  ctrl.destroy();
});
