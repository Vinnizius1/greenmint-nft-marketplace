import { z } from 'zod'
import { BlockchainNetworkSchema, EthDecimalSchema, NftEditionLabelSchema } from './nft.schema'
import { EvmAddressSchema, WalletProviderSchema } from './wallet.schema'

export const OrderStatusSchema = z.enum(['pending', 'confirmed', 'rejected'])
export type OrderStatus = z.infer<typeof OrderStatusSchema>

export const WalletSimulationOutcomeSchema = z.enum(['approve', 'reject', 'disconnect'])
export type WalletSimulationOutcome = z.infer<typeof WalletSimulationOutcomeSchema>

export const CreateOrderRequestSchema = z.object({
  quoteId: z.string().min(1),
  quoteHash: z.string().min(1),
  expectedTotalEth: EthDecimalSchema,
  walletId: z.string().min(1, 'Selecione uma carteira cadastrada.'),
  network: BlockchainNetworkSchema,
  walletSimulation: WalletSimulationOutcomeSchema.default('approve'),
  collectorDisplayName: z.string().trim().min(2, 'Informe o nome de exibição.'),
  collectorUsername: z.string().trim().min(2, 'Informe o nome de usuário.'),
  collectorEmail: z.string().trim().email('Informe um e-mail válido.'),
  collectorEnsName: z.string().trim().optional(),
  collectorNote: z.string().trim().max(300).optional(),
  couponCode: z.string().nullable().optional(),
  purchasedItems: z
    .array(
      z.object({
        nftId: z.string(),
        editionId: z.string(),
        quantity: z.number().int().min(1),
      }),
    )
    .min(1, 'O carrinho precisa ter pelo menos 1 item.'),
})

export type CreateOrderRequest = z.infer<typeof CreateOrderRequestSchema>

export const OrderItemSnapshotSchema = z.object({
  nftId: z.string(),
  tokenId: z.string(),
  title: z.string(),
  imageUrl: z.string(),
  editionId: z.string(),
  editionLabel: NftEditionLabelSchema,
  quantity: z.number().int().min(1),
  unitPriceEth: EthDecimalSchema,
  lineTotalEth: EthDecimalSchema,
})

export type OrderItemSnapshot = z.infer<typeof OrderItemSnapshotSchema>

export const OrderReceiptSchema = z.object({
  id: z.string(),
  userId: z.string(),
  idempotencyKey: z.string(),
  status: OrderStatusSchema,
  failureReason: z.string().nullable(),
  txHash: z.string().nullable(),
  explorerUrl: z.string().nullable(),
  walletSnapshot: z.object({
    walletId: z.string(),
    label: z.string(),
    provider: WalletProviderSchema,
    address: EvmAddressSchema,
  }),
  network: BlockchainNetworkSchema,
  collectorSnapshot: z.object({
    displayName: z.string(),
    username: z.string(),
    email: z.string(),
    ensName: z.string().optional(),
    note: z.string().optional(),
  }),
  itemsSnapshot: z.array(OrderItemSnapshotSchema),
  subtotalEth: EthDecimalSchema,
  discountEth: EthDecimalSchema,
  couponCode: z.string().nullable(),
  networkFeeEth: EthDecimalSchema,
  totalEth: EthDecimalSchema,
  version: z.number().int().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type OrderReceipt = z.infer<typeof OrderReceiptSchema>
