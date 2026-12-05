import { generateKeyPairSync, randomBytes, createHash, sign } from 'node:crypto';

export function virtualPasskey() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = Buffer.concat([Buffer.from([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 0x20]),
    Buffer.from(jwk.x, 'base64url'), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y, 'base64url')]);
  const id = randomBytes(32).toString('base64url');
  return { id, publicKey: cose,
    registration(challenge, { origin = 'http://localhost:5173', rpId = 'localhost', uv = true } = {}) {
      const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge, origin, crossOrigin: false }));
      const credentialId = Buffer.from(id, 'base64url'), length = Buffer.alloc(2); length.writeUInt16BE(credentialId.length);
      const authData = Buffer.concat([createHash('sha256').update(rpId).digest(), Buffer.from([uv ? 0x45 : 0x41]),
        Buffer.alloc(4), Buffer.alloc(16), length, credentialId, cose]);
      // CBOR map { fmt: 'none', attStmt: {}, authData: bytes }; use the real server verifier.
      const attestation = Buffer.concat([Buffer.from('a363666d74646e6f6e656761747453746d74a068617574684461746158', 'hex'),
        Buffer.from([authData.length]), authData]);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: {
        clientDataJSON: clientData.toString('base64url'), attestationObject: attestation.toString('base64url'), transports: ['internal']
      } };
    },
    assertion(challenge, { origin = 'http://localhost:5173', rpId = 'localhost', counter = 1, uv = true } = {}) {
      const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin, crossOrigin: false }));
      const count = Buffer.alloc(4); count.writeUInt32BE(counter);
      const authData = Buffer.concat([createHash('sha256').update(rpId).digest(), Buffer.from([uv ? 5 : 1]), count]);
      const signature = sign('sha256', Buffer.concat([authData, createHash('sha256').update(clientData).digest()]), privateKey);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: {
        clientDataJSON: clientData.toString('base64url'), authenticatorData: authData.toString('base64url'),
        signature: signature.toString('base64url'), userHandle: null
      } };
    }
  };
}
