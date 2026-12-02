export const env = {
  enableMsw: import.meta.env.VITE_ENABLE_MSW !== 'false',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  wsPath: import.meta.env.VITE_WS_PATH || '/socket.io',
} as const
