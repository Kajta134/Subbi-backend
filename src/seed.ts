import 'dotenv/config';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { hashPassword } from './common/passwords';
import { loadConfig } from './config';
import type { PrismaClient } from './generated/prisma/client';
import { PrismaService } from './prisma/prisma.service';
import type { PaymentDto, SubscriptionDto } from './subscriptions/subscription.dto';

/**
 * Konto demonstracyjne z historią subskrypcji: `npm run db:seed`.
 * Można uruchamiać wielokrotnie – odtwarza hasło i listę subskrypcji tylko tego konta.
 */
export const DEMO_USER = { email: 'example@email.com', password: 'password', name: 'Jan Przykładowy' };

/** Okres rozliczeń: płatności `price` co `period` od `start` do `end` (bez końca = trwa). */
type DemoPayment = { start: Date; end?: Date; price: number; period: PaymentDto['period'] };
type DemoSubscription = Pick<SubscriptionDto, 'name' | 'category' | 'symbol' | 'colorHex'> & { payments: DemoPayment[] };

/** Historia liczona względem `now`, żeby wykres ostatnich 6 miesięcy zawsze był ciekawy. */
export function demoSubscriptions(now = new Date()): DemoSubscription[] {
  /** Dzień miesiąca (1–28) sprzed `months` miesięcy. */
  const ago = (months: number, day: number, hour = 9, minute = 0) =>
    new Date(now.getFullYear(), now.getMonth() - months, day, hour, minute);
  const inDays = (days: number, hour = 9) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  const monthly = (price: number, start: Date, end?: Date): DemoPayment => ({ start, end, price, period: 'month' });
  const yearly = (price: number, start: Date, end?: Date): DemoPayment => ({ start, end, price, period: 'year' });

  const netflix = { symbol: 'brand:netflix', colorHex: 0xe50914, category: 'entertainment' } as const;
  const spotify = { symbol: 'brand:spotify', colorHex: 0x1db954, category: 'entertainment' } as const;
  const youtube = { symbol: 'brand:youtube', colorHex: 0xff0000, category: 'entertainment' } as const;
  const hbo = { symbol: 'brand:hbomax', colorHex: 0x6c2bd9, category: 'entertainment' } as const;
  const disney = { symbol: 'brand:disneyplus', colorHex: 0x113ccf, category: 'entertainment' } as const;
  const appleTv = { symbol: 'brand:appletv', colorHex: 0x2c2c2e, category: 'entertainment' } as const;
  const icloud = { symbol: 'brand:icloud', colorHex: 0x3b82f6, category: 'tools' } as const;
  const microsoft = { symbol: 'brand:microsoft365', colorHex: 0xd83b01, category: 'tools' } as const;
  const adobe = { symbol: 'brand:adobe', colorHex: 0xfa0f00, category: 'tools' } as const;
  const dropbox = { symbol: 'brand:dropbox', colorHex: 0x0061ff, category: 'tools' } as const;
  const chatgpt = { symbol: 'brand:chatgpt', colorHex: 0x10a37f, category: 'tools' } as const;
  const claude = { symbol: 'brand:claude', colorHex: 0xd97757, category: 'tools' } as const;
  const notion = { symbol: 'brand:notion', colorHex: 0x3a3a3c, category: 'tools' } as const;
  const gym = { symbol: 'dumbbell.fill', colorHex: 0xff9f0a, category: 'other' } as const;
  const press = { symbol: 'newspaper.fill', colorHex: 0x5e6ad2, category: 'other' } as const;

  return [
    // Stali bywalcy – z podwyżkami cen (zmiana zawsze od kolejnej płatności).
    { name: 'iCloud+', ...icloud, payments: [monthly(4.99, ago(30, 2, 8, 15), ago(10, 2, 8, 15)), monthly(9.99, ago(10, 2, 8, 15))] },
    { name: 'Spotify', ...spotify, payments: [monthly(19.99, ago(26, 6, 10), ago(7, 6, 10)), monthly(23.99, ago(7, 6, 10))] },
    { name: 'Netflix', ...netflix, payments: [monthly(43, ago(20, 12, 18, 30), ago(4, 12, 18, 30)), monthly(49, ago(4, 12, 18, 30))] },
    { name: 'YouTube', ...youtube, payments: [monthly(29.99, ago(9, 17, 12))] },

    // Roczne: Microsoft 365 podrożał przy ostatnim odnowieniu (2 miesiące temu).
    { name: 'Microsoft 365', ...microsoft, payments: [yearly(299.99, ago(26, 14), ago(2, 14)), yearly(349.99, ago(2, 14))] },
    // Disney+ przeszedł z płatności miesięcznej na roczną (skok 4 miesiące temu, potem spadek).
    { name: 'Disney+', ...disney, payments: [monthly(37.99, ago(16, 21, 20), ago(4, 21, 20)), yearly(379.9, ago(4, 21, 20))] },

    // Nowości: zamiana asystenta AI, prenumerata i okres próbny (pierwsza płatność dopiero za 5 dni).
    { name: 'Claude', ...claude, payments: [monthly(89.99, ago(1, 9, 14, 45))] },
    { name: 'Prenumerata prasy', ...press, payments: [monthly(34.9, ago(3, 1, 6))] },
    { name: 'Notion', ...notion, payments: [monthly(39.99, inDays(5, 11))] },

    // HBO Max: wyłączony po jednym serialu, włączony ponownie na nowy sezon – już po wyższej cenie.
    { name: 'HBO Max', ...hbo, payments: [monthly(29.99, ago(8, 19, 21), ago(5, 22, 22, 10)), monthly(34.99, ago(2, 19, 21))] },

    // Porządki: Dropbox zastąpiony przez iCloud+.
    { name: 'Dropbox', ...dropbox, payments: [monthly(49.99, ago(14, 8), ago(4, 20, 19))] },
    // Adobe tylko na czas zlecenia.
    { name: 'Adobe', ...adobe, payments: [monthly(119.99, ago(5, 3, 13), ago(3, 25, 16, 40))] },
    // Zapał do siłowni minął po kilku miesiącach.
    { name: 'Siłownia', ...gym, payments: [monthly(139, ago(7, 5, 7), ago(2, 16, 9, 30))] },
    // ChatGPT ustąpił miejsca Claude.
    { name: 'ChatGPT', ...chatgpt, payments: [monthly(99.99, ago(6, 10, 15), ago(1, 7, 17))] },
    // Okres próbny anulowany przed pierwszą płatnością – nigdy nic nie kosztował (okres bez płatności: start = koniec).
    { name: 'Apple TV+', ...appleTv, payments: [monthly(34.99, ago(4, 15, 23, 5), ago(4, 15, 23, 5))] },
  ];
}

/** Tworzy konto demo (albo odtwarza jego stan). Zwraca liczbę zapisanych subskrypcji. */
export async function seedDemo(prisma: PrismaClient, now = new Date()): Promise<number> {
  const { email, name, password } = DEMO_USER;
  const passwordHash = await hashPassword(password);
  const list = demoSubscriptions(now);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { email },
      create: { email, name, passwordHash },
      update: { name, passwordHash },
    });
    await tx.payment.deleteMany({ where: { userId: user.id } });
    await tx.subscription.deleteMany({ where: { userId: user.id } });
    // Identyfikatory wielkimi literami, jak z aplikacji iOS.
    const rows = list.map(({ payments, ...s }, position) => ({ ...s, payments, userId: user.id, position, id: randomUUID().toUpperCase() }));
    await tx.subscription.createMany({ data: rows.map(({ payments: _, ...s }) => s) });
    await tx.payment.createMany({
      data: rows.flatMap((s) =>
        s.payments.map((p, position) => ({
          userId: user.id,
          subscriptionId: s.id,
          position,
          startDate: p.start,
          endDate: p.end ?? null,
          price: p.price,
          period: p.period,
        })),
      ),
    });
  });
  return list.length;
}

async function main() {
  // Hasło konta demo jest publicznie znane.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seeder nie działa przy NODE_ENV=production (konto demo ma jawne hasło).');
  }
  const config = loadConfig();
  const prisma = new PrismaService(config);
  try {
    const count = await seedDemo(prisma);
    console.log(`[subbi] Konto demo: ${DEMO_USER.email} / ${DEMO_USER.password}, subskrypcje: ${count} (baza: ${config.databaseUrl})`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error('[subbi] Seeder:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
