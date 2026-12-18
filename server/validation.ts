import { z } from 'zod';
import { CURRENCIES, FEE_RESPONSIBILITIES, METHODS, STATUSES } from '../shared/domain.js';
export const text = z.string().trim().min(1).max(200);
export const note = z.string().trim().max(4000).default('');
export const currency = z.enum(CURRENCIES);
export const dataset = z.enum(['live', 'demo']);
export const amount = z
  .string()
  .regex(/^\d{1,12}(?:\.\d{1,8})?$/, 'Enter a non-negative amount with valid decimal places.');
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v);
    return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === v;
  }, 'Enter a valid date.');
export const timestamp = z.iso
  .datetime()
  .refine((v) => Date.parse(v) <= Date.now() + 60_000, 'Event times cannot be in the future.')
  .transform((v) => new Date(v).toISOString());
export const partySchema = z
  .object({
    kind: z.enum(['client', 'supplier']),
    name: text,
    contactName: z.string().trim().max(150).default(''),
    email: z.union([z.email().max(254), z.literal('')]).default(''),
    phone: z.string().trim().max(80).default(''),
    country: text,
    currency,
    currencies: z.array(currency).min(1).max(6),
    methods: z.array(z.enum(METHODS)).min(1).max(5),
    acceptsDigital: z.boolean().default(false),
    canUseDigital: z.boolean().default(false),
    verificationNote: note,
    dataset,
    version: z.number().int().positive().optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if ((p.acceptsDigital || p.canUseDigital) && p.verificationNote.length < 10)
      ctx.addIssue({
        code: 'custom',
        path: ['verificationNote'],
        message: 'Record the verification source, contact and date (at least 10 characters).',
      });
    if (p.canUseDigital && !p.acceptsDigital)
      ctx.addIssue({
        code: 'custom',
        message: 'Independent asset use requires confirmed acceptance.',
      });
    if (p.kind === 'client' && (p.acceptsDigital || p.canUseDigital))
      ctx.addIssue({
        code: 'custom',
        message: 'Digital-asset verification belongs to a supplier record.',
      });
    if (!p.currencies.includes(p.currency))
      ctx.addIssue({
        code: 'custom',
        path: ['currency'],
        message: 'Preferred currency must also be a supported currency.',
      });
  });
export const orderSchema = z
  .object({
    reference: text.optional(),
    description: text,
    clientId: text.optional(),
    newClient: z
      .object({
        name: text,
        country: text,
        currency,
        email: z.union([z.email(), z.literal('')]).default(''),
      })
      .strict()
      .optional(),
    supplierId: text.optional(),
    newSupplier: z
      .object({
        name: text,
        country: text,
        currency,
        method: z.enum(METHODS),
        email: z.union([z.email(), z.literal('')]).default(''),
      })
      .strict()
      .optional(),
    clientCurrency: currency,
    supplierCurrency: currency,
    clientQuote: amount.nullable(),
    supplierQuote: amount.nullable(),
    expectedDate: z.union([date, z.literal('')]).default(''),
    stage: text,
    notes: note,
    dataset,
    version: z.number().int().positive().optional(),
  })
  .strict();
export const paymentSchema = z
  .object({
    reference: text.optional(),
    orderId: text,
    direction: z.enum(['incoming', 'outgoing']),
    currency,
    settlementCurrency: currency,
    method: z.enum(METHODS),
    expected: amount,
    confirmObligation: z.literal(true, {
      error: 'Confirm that this amount is owed; a quotation alone is not a debt.',
    }),
    submitForApproval: z.boolean().default(false),
    confirmAdditional: z.boolean().default(false),
    orderVersion: z.number().int().positive().optional(),
    dueDate: date,
    requestedAt: timestamp,
    notes: note,
    dataset,
    fxRate: z
      .string()
      .regex(/^\d{1,8}(?:\.\d{1,8})?$/)
      .refine((v) => Number(v) > 0),
  })
  .strict();
export const transitionSchema = z
  .object({
    status: z.enum(STATUSES),
    version: z.number().int().positive(),
    occurredAt: timestamp.optional(),
    confirmed: z.literal(true, { error: 'Confirm this event from the available evidence.' }),
    transactionRef: z.string().trim().max(200).default(''),
    amount: amount.optional(),
    note,
  })
  .strict();
export const reconciliationSchema = z
  .object({
    version: z.number().int().positive(),
    bankFee: amount.nullable(),
    intermediaryFee: amount.nullable(),
    fxCost: amount.nullable(),
    otherFee: amount.nullable(),
    deductedFee: amount.nullable(),
    feeResponsibility: z.enum(FEE_RESPONSIBILITIES),
    recipientFee: amount.default('0'),
    feeAgreementNote: note,
    fxRate: z
      .string()
      .regex(/^\d{1,8}(?:\.\d{1,8})?$/)
      .refine((v) => Number(v) > 0),
    initiated: amount.nullable(),
    received: amount.nullable(),
    usable: amount.nullable(),
    reason: z.string().trim().min(5).max(2000),
  })
  .strict();
export const accountSchema = z
  .object({
    name: text,
    email: z
      .email()
      .max(254)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(12).max(128),
    role: z.enum(['admin', 'finance', 'approver']).default('finance'),
  })
  .strict();

export const reviewSchema = z
  .object({
    version: z.number().int().positive(),
    outcome: z.enum(['uncertain', 'still_processing', 'not_sent']),
    confirmed: z.literal(true),
    note: z.string().trim().min(5).max(4000),
  })
  .strict();
export const replacementSchema = z
  .object({
    version: z.number().int().positive(),
    confirmed: z.literal(true),
    note: z.string().trim().min(5).max(4000),
  })
  .strict();
