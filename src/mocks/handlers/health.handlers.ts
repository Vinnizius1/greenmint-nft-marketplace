import { http, HttpResponse } from 'msw'

export const healthHandlers = [
  http.get(/\/api\/v1\/health$/, () => {
    return HttpResponse.json({
      status: 'ok',
      mocked: true,
      timestamp: new Date().toISOString(),
    })
  }),
]
