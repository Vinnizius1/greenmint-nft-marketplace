import { z } from 'zod'
import { BlockchainNetworkSchema } from './nft.schema'

export const WalletProviderSchema = z.enum(['metamask', 'walletconnect', 'coinbase'])
export type WalletProvider = z.infer<typeof WalletProviderSchema>

export const WALLET_PROVIDER_LABELS: Record<WalletProvider, string> = {
  metamask: 'MetaMask',
  walletconnect: 'WalletConnect',
  coinbase: 'Coinbase Wallet',
}

export const EvmAddressSchema = z
  .string()
  .trim()
  .regex(/^0x[a-fA-F0-9]{40}$/, 'Informe um endereço Ethereum válido (0x + 40 caracteres hex).')

export const WalletSchema = z.object({
  id: z.string(),
  userId: z.string(),
  label: z.string(),
  provider: WalletProviderSchema,
  network: BlockchainNetworkSchema,
  address: EvmAddressSchema,
  ensName: z.string().optional(),
  isPrimary: z.boolean(),
  isConnected: z.boolean(),
  updatedAt: z.string(),
})

export type Wallet = z.infer<typeof WalletSchema>

export const UpsertWalletRequestSchema = z.object({
  label: z.string().trim().min(2, 'Informe um nome para a carteira.').max(40, 'Nome muito longo.'),
  provider: WalletProviderSchema,
  network: BlockchainNetworkSchema,
  address: EvmAddressSchema,
  ensName: z
    .string()
    .trim()
    .refine((val) => val === '' || val.endsWith('.eth'), {
      message: 'ENS opcional deve terminar com .eth.',
    })
    .optional(),
  isPrimary: z.boolean(),
})

export type UpsertWalletRequest = z.infer<typeof UpsertWalletRequestSchema>
