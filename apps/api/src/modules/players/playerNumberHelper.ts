import { prisma } from '@auctionos/database';

/**
 * Resolves a unique integer playerNumber strictly scoped to a tournament/auction instance.
 * - If requestedNumber is provided, validates it is positive integer & not already taken in tournamentId.
 * - Otherwise auto-assigns (MAX(playerNumber) + 1) atomically inside the active transaction.
 */
export async function resolveUniquePlayerNumber(
  tx: Pick<typeof prisma, 'player'>,
  tournamentId: string,
  requestedNumber?: number | null,
  excludePlayerId?: string
): Promise<number> {
  if (requestedNumber !== undefined && requestedNumber !== null) {
    const num = Math.floor(Number(requestedNumber));
    if (!Number.isFinite(num) || num < 1 || num > 999999) {
      const err: any = new Error('Player number must be an integer between 1 and 999999.');
      err.statusCode = 400;
      throw err;
    }

    const collision = await tx.player.findFirst({
      where: {
        tournamentId,
        playerNumber: num,
        ...(excludePlayerId ? { id: { not: excludePlayerId } } : {})
      },
      select: { id: true, fullName: true }
    });

    if (collision) {
      const formatted = `#${String(num).padStart(3, '0')}`;
      const err: any = new Error(`Player number ${formatted} is already assigned to "${collision.fullName}" in this auction.`);
      err.statusCode = 409;
      throw err;
    }

    return num;
  }

  const maxAgg = await tx.player.aggregate({
    where: { tournamentId },
    _max: { playerNumber: true }
  });

  return Math.max(0, Number(maxAgg._max.playerNumber ?? 0)) + 1;
}
