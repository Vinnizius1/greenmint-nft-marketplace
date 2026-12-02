import { z } from 'zod'
import { EthDecimalSchema, NftEditionSchema } from './nft.schema'
import { OrderStatusSchema } from './order.schema'

export const NftUpdatedEventSchema = z.object({
  eventType: z.literal('nft.updated'),
  eventId: z.string(),
  entityId: z.string(),
  version: z.number().int().min(1),
  occurredAt: z.string(),
  payload: z.object({
    nftId: z.string(),
    primaryPriceEth: EthDecimalSchema,
    editions: z.array(NftEditionSchema),
    updatedAt: z.string(),
  }),
})

export type NftUpdatedEvent = z.infer<typeof NftUpdatedEventSchema>

export const OrderUpdatedEventSchema = z.object({
  eventType: z.literal('order.updated'),
  eventId: z.string(),
  entityId: z.string(),
  targetUserId: z.string(),
  version: z.number().int().min(1),
  occurredAt: z.string(),
  payload: z.object({
    orderId: z.string(),
    status: OrderStatusSchema,
    txHash: z.string().nullable(),
    explorerUrl: z.string().nullable(),
    failureReason: z.string().nullable(),
    updatedAt: z.string(),
  }),
})

export type OrderUpdatedEvent = z.infer<typeof OrderUpdatedEventSchema>
