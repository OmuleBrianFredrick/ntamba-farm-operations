import { randomUUID } from 'node:crypto'

const json = (response, status, body) => response.status(status).json(body)

function required(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function safeReference(value) {
  return value.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48)
}

async function authenticatedUser(request) {
  const authorization = request.headers.authorization
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY
  if (!authorization?.startsWith('Bearer ') || !url || !key) return null

  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: authorization },
  })
  return response.ok ? response.json() : null
}

export default async function handler(request, response) {
  if (request.method !== 'POST') return json(response, 405, { error: 'Method not allowed.' })

  try {
    const user = await authenticatedUser(request)
    if (!user) return json(response, 401, { error: 'Sign in again before starting a payment.' })

    const secret = process.env.FLW_SECRET_KEY
    const appUrl = process.env.APP_URL?.replace(/\/$/, '')
    if (!secret || !appUrl) return json(response, 503, { error: 'Online payments are not configured yet.' })

    const { amount, currency = 'UGX', customer, invoiceReference, description } = request.body ?? {}
    const numericAmount = Number(amount)
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || currency !== 'UGX' || !required(invoiceReference)
      || !required(customer?.email) || !required(customer?.name)) {
      return json(response, 400, { error: 'Enter a positive UGX amount, invoice reference, customer name and customer email.' })
    }

    const txRef = `NTF-${safeReference(invoiceReference)}-${randomUUID()}`
    const gateway = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tx_ref: txRef,
        amount: String(Math.round(numericAmount)),
        currency: 'UGX',
        redirect_url: `${appUrl}/finance?payment=return`,
        customer: { email: customer.email.trim(), name: customer.name.trim(), phonenumber: customer.phone?.trim() || undefined },
        customizations: { title: 'Ntamba Farm Operations payment', description: description?.trim() || `Invoice ${invoiceReference.trim()}` },
        meta: { invoice_reference: invoiceReference.trim(), started_by: user.id },
      }),
    })
    const body = await gateway.json().catch(() => null)
    if (!gateway.ok || !body?.data?.link) {
      console.error('Flutterwave checkout creation failed', { status: gateway.status, message: body?.message })
      return json(response, 502, { error: 'The payment provider could not create a checkout. Please try again later.' })
    }

    return json(response, 200, { checkoutUrl: body.data.link, txRef })
  } catch (error) {
    console.error('Checkout creation failed', error)
    return json(response, 500, { error: 'Unable to start the payment securely.' })
  }
}
