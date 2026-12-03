import { z } from 'zod'

export const OrderSettlementModeSchema = z.enum([
  'instant_confirm',
  'delayed_confirm',
  'delayed_reject',
  'timeout_after_create',
])

export type OrderSettlementMode = z.infer<typeof OrderSettlementModeSchema>

export const MockScenarioStateSchema = z.object({
  latencyMs: z.number().int().min(0).max(10_000),
  jitterMs: z.number().int().min(0).max(5_000),
  outOfOrderSearch: z.boolean(),
  forceNextErrorStatus: z.union([z.null(), z.literal(500), z.literal(503)]),
  forceNextErrorCount: z.number().int().min(1).max(10).default(1),
  expireNextAuthRequest: z.boolean(),
  orderSettlementMode: OrderSettlementModeSchema,
  settlementDelayMs: z.number().int().min(0).max(15_000),
})

export type MockScenarioState = z.infer<typeof MockScenarioStateSchema>
