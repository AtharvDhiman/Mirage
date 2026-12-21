import {
  attest,
  privateAvailable,
  privateProgram,
  teeValidator,
} from '../../../packages/arena-lab/private.ts'
const endpoint = await attest()
const installed = await privateAvailable()
console.log(
  JSON.stringify(
    {
      utc: new Date().toISOString(),
      endpoint,
      validator: teeValidator.toBase58(),
      attested: true,
      privateProgram: privateProgram.toBase58(),
      installed,
      evidence: 'Read-only. No authenticated role or protected account was tested.',
    },
    null,
    2,
  ),
)
