import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionDto, validateHistory } from './subscription.dto';

@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<SubscriptionDto[]> {
    const rows = await this.prisma.subscription.findMany({
      where: { userId },
      orderBy: { position: 'asc' },
      include: { payments: { orderBy: { position: 'asc' } } },
    });
    return rows.map(SubscriptionDto.from);
  }

  /** Zastępuje całą listę użytkownika razem z historią płatności (w jednej transakcji). */
  async replace(userId: string, list: SubscriptionDto[]): Promise<SubscriptionDto[]> {
    const ids = new Set(list.map((s) => s.id.toLowerCase()));
    if (ids.size !== list.length) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'Lista zawiera powtórzone identyfikatory subskrypcji.');
    }
    validateHistory(list);

    await this.prisma.$transaction([
      this.prisma.payment.deleteMany({ where: { userId } }),
      this.prisma.subscription.deleteMany({ where: { userId } }),
      this.prisma.subscription.createMany({
        data: list.map((s, position) => ({
          userId,
          position,
          id: s.id,
          name: s.name,
          category: s.category,
          symbol: s.symbol,
          colorHex: s.colorHex,
        })),
      }),
      this.prisma.payment.createMany({
        data: list.flatMap((s) =>
          s.payments.map((p, position) => ({
            userId,
            subscriptionId: s.id,
            position,
            startDate: new Date(p.startDate),
            endDate: p.endDate ? new Date(p.endDate) : null,
            price: p.price,
            period: p.period,
          })),
        ),
      }),
    ]);
    return this.list(userId);
  }
}
