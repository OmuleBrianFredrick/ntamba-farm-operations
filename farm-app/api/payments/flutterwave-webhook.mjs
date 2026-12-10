import { timingSafeEqual } from 'node:crypto'

function sameSecret(received, expected) {
  if (typeof received !== 'string' || typeof expected !== 'string') return false
  const left = Buffer.from(received)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).end()
  const secretHash = process.env.FLW_WEBHOOK_SECRET_HASH
  if (!secretHash || !sameSecret(request.headers['verif-hash'], secretHash)) return response.status(401).end()

  const event = request.body
  const transactionId = event?.data?.id
  const txRef = event?.data?.tx_ref
  if (!transactionId || typeof txRef !== 'string' || !txRef.startsWith('NTF-')) return response.status(200).end()

  try {
    const verification = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(transactionId)}/verify`, {
      headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` },
    })
    const verified = await verification.json().catch(() => null)
    const transaction = verified?.data
    if (!verification.ok || transaction?.status !== 'successful' || transaction?.currency !== 'UGX' || transaction?.tx_ref !== txRef) {
      console.warn('Flutterwave transaction verification did not pass', { transactionId, txRef })
      return response.status(200).end()
    }

    // A verified gateway result must be matched to a persistent payment intent before
    // posting a receipt to the accounting ledger. That store is intentionally not
    // changed here while Supabase payment persistence remains out of scope.
    console.info('Verified Flutterwave payment awaiting ledger posting', { transactionId, txRef, amount: transaction.amount })
    return response.status(200).end()
  } catch (error) {
    console.error('Flutterwave webhook processing failed', error)
    return response.status(500).end()
  }
}
