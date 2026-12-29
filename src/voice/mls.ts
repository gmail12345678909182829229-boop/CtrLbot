/**
 * The keys of an encrypted call. Discord encrypts voice end to end: everyone in the call shares a
 * group (MLS, RFC 9420) and derives from it one secret per person who talks.
 * What Discord expects on top of MLS is described at daveprotocol.com.
 */
import {
  createCommit, createGroup, decode, defaultCredentialTypes, defaultExtensionTypes, defaultKeyPackageEqualityConfig,
  defaultKeyRetentionConfig, defaultPaddingConfig, defaultProposalTypes, encode, generateKeyPackage, getCiphersuiteImpl,
  getGroupMembers, joinGroup, keyPackageEncoder, mlsExporter, mlsMessageDecoder, mlsMessageEncoder, processMessage, protocolVersions, wireformats,
  type AuthenticationService, type CiphersuiteImpl, type ClientState, type Credential, type Decoder, type ExternalSender,
  type IncomingMessageCallback, type KeyPackage, type MlsContext, type PrivateKeyPackage
} from 'ts-mls'

const SUITE = 'MLS_128_DHKEMP256_AES128GCM_SHA256_P256'
const FOREVER = 2n ** 64n - 1n
const LABEL = 'Discord Secure Frames v0'

const idBytes = (id: string, little = false): Uint8Array => {
  const out = new Uint8Array(8)
  new DataView(out.buffer).setBigUint64(0, BigInt(id), little)
  return out
}
const same = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i])
const userOf = (c: Credential): string => {
  if (c.credentialType !== defaultCredentialTypes.basic) return ''
  const { identity } = c as { identity: Uint8Array }
  return identity.length === 8 ? String(new DataView(identity.buffer, identity.byteOffset, 8).getBigUint64(0)) : ''
}

/** Length of a vector, as MLS writes it: 1, 2 or 4 bytes. */
function readLength(b: Uint8Array, at: number): [length: number, next: number] {
  const size = 1 << (b[at] >> 6)
  let length = b[at] & 0x3f
  for (let i = 1; i < size; i++) length = length * 256 + b[at + i]
  if (size === 8 || at + size + length > b.length) throw new Error('Bad vector')
  return [length, at + size]
}
function readVector(b: Uint8Array, at: number): [bytes: Uint8Array, next: number] {
  const [length, start] = readLength(b, at)
  return [b.slice(start, start + length), start + length]
}

/**
 * To repair a call, or when someone comes back quickly, Discord takes them out and puts them back in at once.
 * The library checks each newcomer against the group as it is, and refuses someone who is about to leave it:
 * this check is done without those. The commit itself is still checked against the real group.
 */
const withoutLeavers = (state: ClientState): ClientState => {
  const leaving = new Set(Object.values(state.unappliedProposals).flatMap(({ proposal }) => (proposal.proposalType === defaultProposalTypes.remove ? [(proposal as { remove: { removed: number } }).remove.removed * 2] : [])))
  return leaving.size ? { ...state, ratchetTree: state.ratchetTree.map((node, i) => (leaving.has(i) ? undefined : node)) } : state
}

/** A Welcome travels without the four bytes that announce it. */
const WELCOME = new Uint8Array([0, protocolVersions.mls10, 0, wireformats.mls_welcome])

/**
 * The library writes its signing key in the short form (33 bytes). MLS asks for the long one (65 bytes) and
 * Discord ignores, without a word, everything signed by a key in the short form.
 */
async function makeSuite(): Promise<CiphersuiteImpl> {
  const base = await getCiphersuiteImpl(SUITE)
  return {
    ...base,
    signature: {
      sign: (key, message) => base.signature.sign(key, message),
      verify: (key, message, signature) => base.signature.verify(key, message, signature),
      keygen: async () => {
        const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
        const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
        const signKey = Uint8Array.from(atob(d!.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
        return { signKey, publicKey: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)) }
      }
    }
  }
}

let suite: Promise<CiphersuiteImpl> | undefined

export class CallGroup {
  private ctx!: MlsContext
  private sender: ExternalSender | null = null
  private own: { publicPackage: KeyPackage; privatePackage: PrivateKeyPackage } | null = null
  private state: ClientState | null = null
  /** The commits sent for the current epoch, and what the group becomes if Discord picks one. */
  private pending: { commit: Uint8Array; next: ClientState }[] = []

  // Who is who is checked by `known`: Discord itself vouches for the people of the call.
  private authService: AuthenticationService = {
    batchSize: 64,
    validateCredentialBatch: async (batches) =>
      batches.flat().every((x) => userOf(x.credential) || (this.sender && same(x.signaturePublicKey, this.sender.signaturePublicKey))) ? { kind: 'ok' } : { kind: 'error', error: 'Unexpected credential' }
  }

  /** @param known Is this person in the call, according to Discord? */
  constructor(
    private userId: string,
    private channelId: string,
    private known: (userId: string) => boolean
  ) {}

  /** Starts over: a new key package to send, and a group with only this bot in it. */
  async reset(): Promise<Uint8Array> {
    suite ??= makeSuite()
    this.ctx = {
      cipherSuite: await suite,
      authService: this.authService,
      clientConfig: {
        keyRetentionConfig: { ...defaultKeyRetentionConfig, retainKeysForEpochs: 0 },
        lifetimeConfig: { maximumTotalLifetime: FOREVER, validateLifetimeOnReceive: false },
        keyPackageEqualityConfig: defaultKeyPackageEqualityConfig,
        paddingConfig: defaultPaddingConfig
      }
    }
    this.state = null
    this.pending = []
    this.own = await generateKeyPackage({
      credential: { credentialType: defaultCredentialTypes.basic, identity: idBytes(this.userId) },
      capabilities: { versions: [protocolVersions.mls10], ciphersuites: [this.ctx.cipherSuite.id], extensions: [], proposals: [], credentials: [defaultCredentialTypes.basic] },
      lifetime: { notBefore: 0n, notAfter: FOREVER },
      cipherSuite: this.ctx.cipherSuite
    })
    await this.start()
    // Bare, as Discord's own library sends it, although the protocol text wraps it in a message.
    return encode(keyPackageEncoder, this.own.publicPackage)
  }

  /** Discord's own key: only its proposals to add or remove someone are accepted. */
  async setSender(b: Uint8Array): Promise<void> {
    const [signaturePublicKey, at] = readVector(b, 0)
    if (b[at] || b[at + 1] !== defaultCredentialTypes.basic) throw new Error('Unexpected credential')
    const [identity] = readVector(b, at + 2)
    this.sender = { signaturePublicKey, credential: { credentialType: defaultCredentialTypes.basic, identity } }
    if (!this.established) await this.start()
  }

  private get established(): boolean {
    return !!this.state && this.state.groupContext.epoch > 0n
  }

  private async start(): Promise<void> {
    if (!this.sender || !this.own) return
    this.pending = []
    this.state = await createGroup({
      context: this.ctx,
      groupId: idBytes(this.channelId),
      keyPackage: this.own.publicPackage,
      privateKeyPackage: this.own.privatePackage,
      extensions: [{ extensionType: defaultExtensionTypes.external_senders, extensionData: [this.sender] }]
    })
  }

  private accept: IncomingMessageCallback = (m) => {
    const list = m.kind === 'proposal' ? [m.proposal] : m.proposals
    return list.every(({ proposal, senderLeafIndex }) => {
      if (senderLeafIndex !== undefined) return false
      if (proposal.proposalType === defaultProposalTypes.remove) return true
      if (proposal.proposalType !== defaultProposalTypes.add) return false
      // A commit repeats proposals already checked: the person may have left since.
      return m.kind === 'commit' || this.known(userOf((proposal as { add: { keyPackage: KeyPackage } }).add.keyPackage.leafNode.credential))
    }) ? 'accept' : 'reject'
  }

  /** Notes who comes and goes. Returns the commit to send, if there is something to commit. */
  async proposals(b: Uint8Array): Promise<Uint8Array | null> {
    if (!this.state) return null
    const [list] = readVector(b, 1)
    let state = this.state
    for (let at = 0; at < list.length; ) {
      if (b[0] === 1) {
        const [ref, next] = readVector(list, at)
        at = next
        const { [btoa(String.fromCharCode(...ref))]: _, ...rest } = state.unappliedProposals
        state = { ...state, unappliedProposals: rest }
        continue
      }
      const read = (mlsMessageDecoder as Decoder<unknown>)(list, at) as [any, number] | undefined
      if (!read) throw new Error('Bad proposal')
      at += read[1]
      const r = await processMessage({ context: this.ctx, state: withoutLeavers(state), message: read[0], callback: this.accept })
      state = { ...state, unappliedProposals: r.newState.unappliedProposals }
    }
    this.state = state
    if (!Object.keys(state.unappliedProposals).length) return null
    const { commit, welcome, newState } = await createCommit({ context: this.ctx, state, wireAsPublicMessage: true, ratchetTreeExtension: true })
    const bytes = encode(mlsMessageEncoder, commit)
    this.pending = [...this.pending.slice(-15), { commit: bytes, next: newState }]
    return new Uint8Array([...bytes, ...(welcome ? encode(mlsMessageEncoder, welcome).slice(WELCOME.length) : [])])
  }

  /** The commit Discord picked. False when it does not concern this bot, which waits to be welcomed. */
  async commit(b: Uint8Array): Promise<boolean> {
    const mine = this.pending.find((x) => same(x.commit, b))
    if (mine) {
      this.state = mine.next
      this.pending = []
      return true
    }
    if (!this.established) return false
    const message = decode(mlsMessageDecoder, b)
    if (!message || message.wireformat !== wireformats.mls_public_message) throw new Error('Bad commit')
    const r = await processMessage({ context: this.ctx, state: this.state!, message, callback: this.accept })
    if (r.kind !== 'newState' || r.actionTaken === 'reject') throw new Error('Commit refused')
    if (r.newState.groupActiveState.kind !== 'active') {
      this.state = null
      return false
    }
    this.state = r.newState
    this.pending = []
    this.members()
    return true
  }

  async welcome(b: Uint8Array): Promise<void> {
    const message = decode(mlsMessageDecoder, new Uint8Array([...WELCOME, ...b]))
    if (!message || message.wireformat !== wireformats.mls_welcome || !this.own || !this.sender) throw new Error('Bad welcome')
    const state = await joinGroup({ context: this.ctx, welcome: message.welcome, keyPackage: this.own.publicPackage, privateKeys: this.own.privatePackage })
    const [only, ...more] = state.groupContext.extensions
    const senders = only?.extensionType === defaultExtensionTypes.external_senders ? (only.extensionData as ExternalSender[]) : []
    if (!same(state.groupContext.groupId, idBytes(this.channelId)) || more.length || senders.length !== 1 || !same(senders[0].signaturePublicKey, this.sender.signaturePublicKey)) throw new Error('Unexpected group')
    this.state = state
    this.pending = []
    if (!this.members().every((id) => id === this.userId || this.known(id))) throw new Error('Unexpected person')
  }

  get size(): number {
    return this.state ? getGroupMembers(this.state).length : 0
  }

  /** Same, without the check. */
  safeMembers(): string[] {
    return this.established ? getGroupMembers(this.state!).map((l) => userOf(l.credential)) : []
  }

  members(): string[] {
    const ids = this.state ? getGroupMembers(this.state).map((l) => userOf(l.credential)) : []
    if (new Set(ids).size !== ids.length) throw new Error('Someone is there twice')
    return ids
  }

  /** The secret behind each person's voice, for the current epoch. */
  async secrets(): Promise<Record<string, Uint8Array>> {
    const out: Record<string, Uint8Array> = {}
    if (this.established)
      for (const id of this.members()) out[id] = await mlsExporter(this.state!.keySchedule.exporterSecret, LABEL, idBytes(id, true), 16, this.ctx.cipherSuite)
    return out
  }
}
