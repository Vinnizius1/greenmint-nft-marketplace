import { wsHandlers } from '../ws-hub'
import { accountHandlers } from './account.handlers'
import { authHandlers } from './auth.handlers'
import { cartHandlers } from './cart.handlers'
import { favoritesHandlers } from './favorites.handlers'
import { healthHandlers } from './health.handlers'
import { nftsHandlers } from './nfts.handlers'
import { ordersHandlers } from './orders.handlers'
import { scenarioHandlers } from './scenario.handlers'

export const handlers = [
  ...healthHandlers,
  ...authHandlers,
  ...nftsHandlers,
  ...favoritesHandlers,
  ...cartHandlers,
  ...ordersHandlers,
  ...accountHandlers,
  ...scenarioHandlers,
  ...wsHandlers,
]
