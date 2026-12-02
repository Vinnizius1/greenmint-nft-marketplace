import { wsHandlers } from '../ws-hub'
import { healthHandlers } from './health.handlers'

export const handlers = [...healthHandlers, ...wsHandlers]
