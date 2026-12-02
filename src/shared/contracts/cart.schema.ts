import { z } from 'zod'
import { BlockchainNetworkSchema, EthDecimalSchema, NftEditionLabelSchema } from './nft.schema'

export const CartItemSchema = z.object({
  nftId: z.string(),
  editionId: z.string(),
  quantity: z.number().int().min(1),
  addedUnitPriceEth: EthDecimalSchema,
  addedAt: z.string(),
})

export type CartItem = z.infer<typeof CartItemSchema>

export const CartResponseSchema = z.object({
  ownerKey: z.string(),
  items: z.array(CartItemSchema),
  updatedAt: z.string(),
})

export type CartResponse = z.infer<typeof CartResponseSchema>

export const UpsertCartItemRequestSchema = z.object({
  nftId: z.string().min(1),
  editionId: z.string().min(1),
  quantity: z.number().int().min(1),
  mode: z.enum(['set', 'increment']).default('set'),
})

export type UpsertCartItemRequest = z.infer<typeof UpsertCartItemRequestSchema>

export const MergeCartRequestSchema = z.object({
  guestOwnerKey: z.string().optional(),
})

export type MergeCartRequest = z.infer<typeof MergeCartRequestSchema>

export const QuoteRequestSchema = z.object({
  couponCode: z.string().trim().nullable().optional(),
  network: BlockchainNetworkSchema.default('ethereum'),
})

export type QuoteRequest = z.infer<typeof QuoteRequestSchema>

export const QuoteLineItemSchema = z.object({
  nftId: z.string(),
  slug: z.string(),
  tokenId: z.string(),
  title: z.string(),
  imageUrl: z.string(),
  editionId: z.string(),
  editionLabel: NftEditionLabelSchema,
  quantity: z.number().int().min(1),
  unitPriceEth: EthDecimalSchema,
  addedUnitPriceEth: EthDecimalSchema,
  lineTotalEth: EthDecimalSchema,
  availableSupply: z.number().int().min(0),
  priceChanged: z.boolean(),
  insufficientStock: z.boolean(),
})

export type QuoteLineItem = z.infer<typeof QuoteLineItemSchema>

export const CartQuoteSchema = z.object({
  quoteId: z.string(),
  quotedAt: z.string(),
  network: BlockchainNetworkSchema,
  items: z.array(QuoteLineItemSchema),
  subtotalEth: EthDecimalSchema,
  discountEth: EthDecimalSchema,
  couponCode: z.string().nullable(),
  couponDescription: z.string().nullable(),
  networkFeeEth: EthDecimalSchema,
  totalEth: EthDecimalSchema,
  hasStockConflict: z.boolean(),
  hasPriceChange: z.boolean(),
  quoteHash: z.string(),
})

export type CartQuote = z.infer<typeof CartQuoteSchema>
