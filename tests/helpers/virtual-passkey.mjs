import { generateKeyPairSync, randomBytes, createHash, sign } from 'node:crypto';

export function virtualPasskey() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = Buffer.concat([Buffer.from([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 0x20]),
    Buffer.from(jwk.x, 'base64url'), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y, 'base64url')]);
  const id = randomBytes(32).toString('base64url');
  return { id, publicKey: cose,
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
