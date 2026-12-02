import { HttpStatus } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiError } from '../common/api-error';
import { Trim } from '../common/transforms';
import type { Payment, Subscription } from '../generated/prisma/client';

export const PERIODS = ['month', 'year'] as const;
export const CATEGORIES = ['entertainment', 'tools', 'other'] as const;
/** Ten sam limit sprawdza formularz w aplikacji (`Subscription.maxPrice`). */
export const MAX_PRICE = 10_000;
/** Najwięcej wpisów w historii jednej subskrypcji. */
export const MAX_PAYMENTS = 1000;

/**
 * Wpis historii rozliczeń (`Payment` w aplikacji iOS): od `startDate` płatności `price` co `period`
 * – `startDate`, `startDate` + okres, … – przed `endDate`.
 */
export class PaymentDto {
  @ApiProperty({ format: 'date-time', example: '2026-10-22T22:00:00.000Z', description: 'Pierwsza płatność w tym okresie (ISO 8601)' })
  @IsISO8601({ strict: true }, { message: 'Nieprawidłowa data rozpoczęcia płatności.' })
  startDate: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-11-25T18:30:00.000Z',
    description: 'Koniec okresu (ISO 8601) – zmiana ceny/okresu albo dezaktywacja; brak pola lub null = trwa (tylko ostatni wpis)',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'Nieprawidłowa data zakończenia płatności.' })
  endDate?: string | null;

  @ApiProperty({ example: 22.99, minimum: 0, maximum: MAX_PRICE })
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'Cena musi być liczbą.' })
  @Min(0, { message: 'Cena nie może być ujemna.' })
  @Max(MAX_PRICE, { message: 'Cena subskrypcji może wynosić najwyżej 10 000.' })
  price: number;

  @ApiProperty({ enum: PERIODS, example: 'month' })
  @IsIn(PERIODS, { message: 'Okres rozliczenia musi być „month” lub „year”.' })
  period: (typeof PERIODS)[number];

  static from(p: Payment): PaymentDto {
    return {
      startDate: p.startDate.toISOString(),
      // Dla trwającego okresu pole jest pomijane – tak samo koduje je aplikacja.
      ...(p.endDate && { endDate: p.endDate.toISOString() }),
      price: p.price,
      period: p.period as PaymentDto['period'],
    };
  }
}

/** Kształt zgodny z `Subscription` (Codable) w aplikacji iOS. */
export class SubscriptionDto {
  @ApiProperty({ format: 'uuid', example: '3F2B8C1E-7A4D-4E9B-9C2F-1D5E6A7B8C9D', description: 'Nadawany przez aplikację' })
  @IsUUID('all', { message: 'Nieprawidłowy identyfikator subskrypcji.' })
  id: string;

  @ApiProperty({ example: 'Netflix', maxLength: 100 })
  @Trim()
  @IsString({ message: 'Podaj nazwę subskrypcji.' })
  @MinLength(1, { message: 'Podaj nazwę subskrypcji.' })
  @MaxLength(100, { message: 'Nazwa subskrypcji jest za długa.' })
  name: string;

  @ApiProperty({ enum: CATEGORIES, example: 'entertainment' })
  @IsIn(CATEGORIES, { message: 'Nieznana kategoria.' })
  category: (typeof CATEGORIES)[number];

  @ApiProperty({ example: 'play.rectangle.fill', description: 'Nazwa SF Symbol' })
  @IsString({ message: 'Nieprawidłowa ikona.' })
  @MinLength(1, { message: 'Nieprawidłowa ikona.' })
  @MaxLength(100, { message: 'Nieprawidłowa ikona.' })
  symbol: string;

  @ApiProperty({ example: 15010068, minimum: 0, maximum: 0xffffff, description: 'Kolor RGB jako liczba (0xRRGGBB)' })
  @IsInt({ message: 'Nieprawidłowy kolor.' })
  @Min(0, { message: 'Nieprawidłowy kolor.' })
  @Max(0xffffff, { message: 'Nieprawidłowy kolor.' })
  colorHex: number;

  @ApiProperty({
    type: [PaymentDto],
    description:
      'Historia rozliczeń od najstarszej. Wpisy następują po sobie bez nakładania się; tylko ostatni może nie mieć `endDate` (subskrypcja aktywna).',
  })
  @IsArray({ message: 'Podaj historię płatności subskrypcji.' })
  @ArrayMinSize(1, { message: 'Podaj historię płatności subskrypcji.' })
  @ArrayMaxSize(MAX_PAYMENTS, { message: `Historia płatności może mieć najwyżej ${MAX_PAYMENTS} wpisów.` })
  @ValidateNested({ each: true })
  @Type(() => PaymentDto)
  payments: PaymentDto[];

  static from(s: Subscription & { payments: Payment[] }): SubscriptionDto {
    return {
      id: s.id,
      name: s.name,
      category: s.category as SubscriptionDto['category'],
      symbol: s.symbol,
      colorHex: s.colorHex,
      payments: s.payments.map(PaymentDto.from),
    };
  }
}

/**
 * Sprawdza spójność historii (czego nie wyrażą dekoratory): koniec nie przed początkiem,
 * wpisy po kolei bez nakładania się, otwarty (bez `endDate`) może być tylko ostatni.
 * Pole błędu ma postać `3.payments.1.startDate`.
 */
export function validateHistory(list: SubscriptionDto[]): void {
  list.forEach((s, i) => {
    s.payments.forEach((p, j) => {
      const field = (name: string) => `${i}.payments.${j}.${name}`;
      const start = Date.parse(p.startDate);
      const end = p.endDate ? Date.parse(p.endDate) : undefined;
      if (end === undefined && j < s.payments.length - 1) {
        throw new ApiError(HttpStatus.BAD_REQUEST, 'Tylko ostatni okres płatności może nie mieć daty zakończenia.', field('endDate'));
      }
      if (end !== undefined && end < start) {
        throw new ApiError(HttpStatus.BAD_REQUEST, 'Okres płatności nie może kończyć się przed rozpoczęciem.', field('endDate'));
      }
      const prev = s.payments[j - 1];
      if (prev?.endDate && start < Date.parse(prev.endDate)) {
        throw new ApiError(HttpStatus.BAD_REQUEST, 'Okresy płatności nie mogą na siebie nachodzić.', field('startDate'));
      }
    });
  });
}
