import { Buffer } from 'buffer'

// web3.js and the Anchor browser build both expect a Buffer implementation.
if (typeof globalThis.Buffer === 'undefined') globalThis.Buffer = Buffer
