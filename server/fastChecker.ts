import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import zlib from 'node:zlib';

export type FastCheckStatus =
  | 'LIVE'
  | 'BANNED'
  | 'NO_PLAYER'
  | 'INVALID_AUTH'
  | 'RATE_LIMITED'
  | 'ERROR';

export interface FastCheckResult {
  status: FastCheckStatus;
  message: string;
  characterName: string;
  level: number;
  experience: number;
  ruby: number;
  rankName: string;
  characterUid: string;
  banStatus: string;
  elapsedMs: number;
  rateLimited: boolean;
  errorCode?: number;
}

const DEFAULT_GATEWAY_HOST = '148.222.93.36';
const DEFAULT_GATEWAY_PORT = 6670;

const AUTH_ENDPOINTS: Array<{ host: string; port: number }> = [
  { host: 'mconnect.gxx.garenanow.com', port: 19000 },
  { host: '103.247.205.14', port: 19000 },
  { host: '103.247.205.15', port: 19000 },
  { host: '103.247.205.16', port: 19000 },
  { host: '103.247.205.17', port: 19000 },
  { host: '103.247.205.18', port: 19000 },
  { host: '103.247.205.19', port: 19000 },
  { host: '103.247.205.20', port: 19000 },
  { host: '103.247.205.21', port: 19000 },
  { host: '103.247.205.22', port: 19000 },
  { host: '103.247.205.23', port: 19000 },
];

// Config from checker_golang/pkg/protocol/protocol_config.json
const PROTOCOL_CONFIG = {
  sdkUrl: 'https://itop.kg.garena.vn',
  sdkKey: '4dfd535a3a2ef92644301c3e3ce87c9f',
  loginBodyB64:
    'AwAAhwMAAI0AAAAwQW5kcm9pZCBPUyA5IC8gQVBJLTI4IChQUTNBLjE5MDYwNS4wMDMvMzc5MzI2NSkAAAAAEXNhbXN1bmcgU00tRzk2ME4AAAAABU5VTEwAAAAACldpLUZpL0xBTgAAAAAAAAAACTEuNjQuMS43AAAABdUAAAAFMDAwMAAAAAAIMTc2ODU3NwD//////////wAAAAEAAAAACVNNLUc5NjBOAAAAAAtWaWV0bmFtZXNlAAAAAAEAAAAAAQAAAAPAAAACHAAAAA5wbGFjZWhvbGRlciwzAAAAAAMAAAAlOWE3MjFkNmYtY2IxYi00YTRmLTg1YWMtYzU1NDNiOWE3MmI3AAAAAAEAAAAAITE3OTI4Mjg2NjA4OTctMzY0NzQ4MTA5ODM5NzExMzMyAAAACzEAAGwEAABLJAAAgwUAAD7zAAAAAAAAAAAAAAAAAAAD8wEBAAEAAAAwQVBRVC1QQy1SRVFVRVNULUNMSUVOVDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAAAAvwV9QAAAAhMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAAAAAAAAAAAAEAAAAAITAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwAAAAAAAAAQAAGvyBAAAAAAEAAAAAAQAAAAAHZ29vZ2xlAAAAABUtNzQ1NTM5ODg5NjIxMjAzMTQwMQAAAAABAAAAAAAAAAABAQAAAAthbmhwaGE1NTYyAA==',
  reconnectBodyB64:
    'AAAD8wMAAIcDAACNAAAAMEFQUVQtUEMtUkVRVUVTVC1DTElFTlQwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwAAAAC/BX1AAa/IEAAAAAABUtNzQ1NTM5ODg5NjIxMjAzMTQwMQA=',
  baseResourcePackedVersion: 50331789, // 0x0300008d (1.64.1.13)
  protocolVersion: 5510,
  loginResourceOffset: 4,
  reconnectResourceOffset: 8,
};

const MAX_AUTO_RESOURCE_VER_BUMP = 20;
const ERR_CODE_RESOURCE_VERSION_MISMATCH = 91121;
let currentResourcePackedVersion = PROTOCOL_CONFIG.baseResourcePackedVersion;

let endpointCursor = 0;
let pktCounter = (Date.now() & 0x1ffff) + 1;

function nextAuthEndpoint() {
  const ep = AUTH_ENDPOINTS[endpointCursor % AUTH_ENDPOINTS.length];
  endpointCursor = (endpointCursor + 1) >>> 0;
  return ep;
}

function nextRequestId(): number {
  pktCounter = (pktCounter + 1) >>> 0;
  return (((pktCounter << 13) & 0x7fffffff) | 4354) >>> 0;
}

function formatPackedResourceVersion(v: number): string {
  if ((v & 0xffffff00) >>> 0 === 0x03000000 && (v & 0xff) >= 0x80) {
    return `1.64.1.${v - 0x03000080}`;
  }
  return `0x${(v >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
}

function advanceResourceVersionOnMismatch(sentVer: number): { newVer: number; canRetry: boolean } {
  const base = PROTOCOL_CONFIG.baseResourcePackedVersion;
  if (sentVer > 0 && currentResourcePackedVersion > sentVer) {
    return { newVer: currentResourcePackedVersion, canRetry: true };
  }
  if (currentResourcePackedVersion >= base + MAX_AUTO_RESOURCE_VER_BUMP) {
    return { newVer: currentResourcePackedVersion, canRetry: false };
  }
  currentResourcePackedVersion += 1;
  return { newVer: currentResourcePackedVersion, canRetry: true };
}

// ---------------- XTEA (Garena proprietary 8B IV + CBC + checksum) ----------------

const XTEA_DELTA = 0x9e3779b9;
const XTEA_ROUNDS = 32;
const XTEA_SUM_INIT = 0xc6ef3720;

function xteaEncBlock(v0In: number, v1In: number, k: [number, number, number, number]): [number, number] {
  let v0 = v0In >>> 0;
  let v1 = v1In >>> 0;
  let s = 0;
  for (let i = 0; i < XTEA_ROUNDS; i++) {
    const mid0 = ((((v1 << 4) ^ (v1 >>> 5)) >>> 0) + v1) >>> 0;
    const keypart0 = (s + k[s & 3]) >>> 0;
    v0 = (v0 + (mid0 ^ keypart0)) >>> 0;
    s = (s + XTEA_DELTA) >>> 0;
    const mid1 = ((((v0 << 4) ^ (v0 >>> 5)) >>> 0) + v0) >>> 0;
    const keypart1 = (s + k[(s >>> 11) & 3]) >>> 0;
    v1 = (v1 + (mid1 ^ keypart1)) >>> 0;
  }
  return [v0, v1];
}

function xteaDecBlock(v0In: number, v1In: number, k: [number, number, number, number]): [number, number] {
  let v0 = v0In >>> 0;
  let v1 = v1In >>> 0;
  let s = XTEA_SUM_INIT;
  for (let i = 0; i < XTEA_ROUNDS; i++) {
    const mid1 = ((((v0 << 4) ^ (v0 >>> 5)) >>> 0) + v0) >>> 0;
    const keypart1 = (s + k[(s >>> 11) & 3]) >>> 0;
    v1 = (v1 - (mid1 ^ keypart1)) >>> 0;
    s = (s - XTEA_DELTA) >>> 0;
    const mid0 = ((((v1 << 4) ^ (v1 >>> 5)) >>> 0) + v1) >>> 0;
    const keypart0 = (s + k[s & 3]) >>> 0;
    v0 = (v0 - (mid0 ^ keypart0)) >>> 0;
  }
  return [v0, v1];
}

function parseXteaKey(key: Buffer): [number, number, number, number] {
  if (key.length < 16) throw new Error('XTEA key must be at least 16 bytes');
  return [
    key.readUInt32LE(0),
    key.readUInt32LE(4),
    key.readUInt32LE(8),
    key.readUInt32LE(12),
  ];
}

export function xteaEncrypt(data: Buffer, key: Buffer): Buffer {
  const k = parseXteaKey(key);
  let padLen = 8 - (data.length % 8);
  if (padLen === 0) padLen = 8;
  const padded = Buffer.alloc(data.length + padLen);
  data.copy(padded);
  padded.fill(padLen, data.length);

  const randomBlock = crypto.randomBytes(8);
  const [ev0, ev1] = xteaEncBlock(randomBlock.readUInt32LE(0), randomBlock.readUInt32LE(4), k);
  const encRandom = Buffer.alloc(8);
  encRandom.writeUInt32LE(ev0, 0);
  encRandom.writeUInt32LE(ev1, 4);

  const chunks: Buffer[] = [encRandom];
  const mask64 = 0xffffffffffffffffn;
  let ptSum = randomBlock.readBigUInt64LE(0);
  let prev = encRandom;
  let lastCt = encRandom;

  for (let i = 0; i < padded.length; i += 8) {
    const ptBlock = padded.subarray(i, i + 8);
    ptSum = (ptSum + ptBlock.readBigUInt64LE(0)) & mask64;

    const v0 = (ptBlock.readUInt32LE(0) ^ prev.readUInt32LE(0)) >>> 0;
    const v1 = (ptBlock.readUInt32LE(4) ^ prev.readUInt32LE(4)) >>> 0;
    const [cv0, cv1] = xteaEncBlock(v0, v1, k);

    const ct = Buffer.alloc(8);
    ct.writeUInt32LE(cv0, 0);
    ct.writeUInt32LE(cv1, 4);
    prev = ct;
    lastCt = ct;
    chunks.push(ct);
  }

  const checkInput = (lastCt.readBigUInt64LE(0) ^ ptSum) & mask64;
  const checkBuf = Buffer.alloc(8);
  checkBuf.writeBigUInt64LE(checkInput, 0);
  const [ch0, ch1] = xteaEncBlock(checkBuf.readUInt32LE(0), checkBuf.readUInt32LE(4), k);
  const encCheck = Buffer.alloc(8);
  encCheck.writeUInt32LE(ch0, 0);
  encCheck.writeUInt32LE(ch1, 4);
  chunks.push(encCheck);

  return Buffer.concat(chunks);
}

export function xteaDecrypt(data: Buffer, key: Buffer): Buffer {
  const k = parseXteaKey(key);
  if (data.length < 24 || data.length % 8 !== 0) {
    throw new Error('xtea: invalid ciphertext length');
  }
  const iv = data.subarray(0, 8);
  const body = data.subarray(8, data.length - 8);
  const encCheck = data.subarray(data.length - 8);

  const [rv0, rv1] = xteaDecBlock(iv.readUInt32LE(0), iv.readUInt32LE(4), k);
  const mask64 = 0xffffffffffffffffn;
  let ptSum = BigInt(rv0 >>> 0) | (BigInt(rv1 >>> 0) << 32n);

  const outChunks: Buffer[] = [];
  let prev = iv;
  let lastCt = iv;

  for (let i = 0; i < body.length; i += 8) {
    const block = body.subarray(i, i + 8);
    const [dv0, dv1] = xteaDecBlock(block.readUInt32LE(0), block.readUInt32LE(4), k);
    const p0 = (dv0 ^ prev.readUInt32LE(0)) >>> 0;
    const p1 = (dv1 ^ prev.readUInt32LE(4)) >>> 0;

    const plain = Buffer.alloc(8);
    plain.writeUInt32LE(p0, 0);
    plain.writeUInt32LE(p1, 4);
    ptSum = (ptSum + plain.readBigUInt64LE(0)) & mask64;
    outChunks.push(plain);
    prev = block;
    lastCt = block;
  }

  const [dch0, dch1] = xteaDecBlock(encCheck.readUInt32LE(0), encCheck.readUInt32LE(4), k);
  const gotCheck = BigInt(dch0 >>> 0) | (BigInt(dch1 >>> 0) << 32n);
  const wantCheck = (lastCt.readBigUInt64LE(0) ^ ptSum) & mask64;
  if (gotCheck !== wantCheck) {
    throw new Error('xtea: checksum mismatch');
  }

  const out = Buffer.concat(outChunks);
  if (out.length === 0) throw new Error('xtea: empty plaintext');
  const pad = out[out.length - 1];
  if (pad < 1 || pad > 8 || pad > out.length) {
    throw new Error('xtea: invalid PKCS7 padding length');
  }
  for (let j = out.length - pad; j < out.length; j++) {
    if (out[j] !== pad) {
      throw new Error('xtea: invalid PKCS7 padding bytes');
    }
  }
  return out.subarray(0, out.length - pad);
}

// ---------------- Protobuf wire helpers ----------------

function varintEnc(nIn: number | bigint): Buffer {
  let num = typeof nIn === 'bigint' ? nIn : BigInt(nIn >>> 0);
  const bytes: number[] = [];
  while (num > 127n) {
    bytes.push(Number((num & 127n) | 128n));
    num >>= 7n;
  }
  bytes.push(Number(num & 127n));
  return Buffer.from(bytes);
}

function pfVarint(tag: number, n: number | bigint): Buffer {
  return Buffer.concat([varintEnc((tag << 3) | 0), varintEnc(n)]);
}

function pfBytes(tag: number, b: Buffer): Buffer {
  return Buffer.concat([varintEnc((tag << 3) | 2), varintEnc(b.length), b]);
}

function pfStr(tag: number, s: string): Buffer {
  return pfBytes(tag, Buffer.from(s, 'utf8'));
}

function readVarint(data: Buffer, posIn: number): { val: bigint; pos: number; ok: boolean } {
  let val = 0n;
  let shift = 0n;
  let pos = posIn;
  for (let step = 0; step < 10; step++) {
    if (pos >= data.length) return { val: 0n, pos, ok: false };
    const b = data[pos++];
    val |= BigInt(b & 127) << shift;
    if ((b & 128) === 0) return { val, pos, ok: true };
    shift += 7n;
  }
  return { val: 0n, pos, ok: false };
}

type ProtoFieldMap = Record<number, bigint | Buffer>;

function protoDecode(data: Buffer): ProtoFieldMap {
  const fields: ProtoFieldMap = {};
  let pos = 0;
  while (pos < data.length) {
    const keyRes = readVarint(data, pos);
    if (!keyRes.ok) return fields;
    pos = keyRes.pos;
    const key = Number(keyRes.val);
    const fieldNumber = key >> 3;
    const wireType = key & 7;
    if (wireType === 0) {
      const valRes = readVarint(data, pos);
      if (!valRes.ok) return fields;
      pos = valRes.pos;
      fields[fieldNumber] = valRes.val;
    } else if (wireType === 2) {
      const lenRes = readVarint(data, pos);
      if (!lenRes.ok) return fields;
      pos = lenRes.pos;
      const len = Number(lenRes.val);
      if (lenRes.val < 0n || lenRes.val > BigInt(data.length - pos)) return fields;
      fields[fieldNumber] = data.subarray(pos, pos + len);
      pos += len;
    } else {
      return fields;
    }
  }
  return fields;
}

// ---------------- Garena TCP 19000 Auth ----------------

const CLIENT_PLATFORM_ANDROID = 17;
const CLIENT_VERSION = 283;
const CLIENT_TYPE = 4352;
const CMD_LOGIN_PREPARE = 256;
const CMD_LOGIN = 257;
const CMD_APP_OAUTH_LOGIN = 439;
const CMD_C2S_REQUEST = 2;
const LIEN_QUAN_APP_ID = 100054;
const PACKET_VERSION = ((CLIENT_PLATFORM_ANDROID << 24) + CLIENT_VERSION) >>> 0;

const PREPARE_ERR_MAP: Record<number, string> = {
  1: 'Lỗi chưa xác định',
  2: 'Tham số đăng nhập không hợp lệ',
  3: 'Sai mật khẩu hoặc tài khoản Garena',
  4: 'Phiên đăng nhập không hợp lệ',
  5: 'Lỗi máy chủ Garena',
  101: 'Tài khoản không tồn tại',
  103: 'Garena từ chối xác thực (Khóa)',
  104: 'Phiên bản client quá cũ',
  105: 'Garena yêu cầu CAPTCHA',
  110: 'Garena không giải mã được gói tin',
  111: 'Tài khoản đã đăng nhập',
  112: 'Thiếu bước chuẩn bị đăng nhập',
  120: 'Phiên đăng nhập bị chặn',
  138: 'Trạng thái tài khoản không hợp lệ',
  156: 'Kiểu xác thực không hợp lệ',
  159: 'Giới hạn IP',
  170: 'Tài khoản chưa có mật khẩu',
  173: 'Tài khoản bị ban',
  174: 'Tài khoản bị ban bảo mật',
};

function garenaAccountType(acc: string): number {
  if (acc.includes('@')) return 2;
  if (/^\d+$/.test(acc)) return 3;
  return 1;
}

function buildRawFramePayload(cmd: number, body: Buffer, requestId: number): Buffer {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.concat([
    pfVarint(1, PACKET_VERSION),
    pfVarint(2, requestId),
    pfVarint(3, CMD_C2S_REQUEST),
    pfVarint(4, cmd),
    pfVarint(6, now),
  ]);
  const headerLenBuf = Buffer.alloc(2);
  headerLenBuf.writeUInt16BE(header.length, 0);
  return Buffer.concat([headerLenBuf, header, body]);
}

function lengthPrefixFrame(data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(data.length, 0);
  return Buffer.concat([lenBuf, data]);
}

function buildFrame(cmd: number, body: Buffer, requestId: number): Buffer {
  return lengthPrefixFrame(buildRawFramePayload(cmd, body, requestId));
}

function buildEncFrame(cmd: number, body: Buffer, sessionKey: Buffer, requestId: number): Buffer {
  return lengthPrefixFrame(xteaEncrypt(buildRawFramePayload(cmd, body, requestId), sessionKey));
}

function decodeFramePayload(payload: Buffer): { header: ProtoFieldMap; body: Buffer } {
  if (payload.length < 2) throw new Error('ERR_FRAME_TOO_SHORT');
  const headerLen = payload.readUInt16BE(0);
  if (2 + headerLen > payload.length) throw new Error('ERR_FRAME_MALFORMED');
  return {
    header: protoDecode(payload.subarray(2, 2 + headerLen)),
    body: payload.subarray(2 + headerLen),
  };
}

class SocketReader {
  private socket: net.Socket;
  private buf: Buffer = Buffer.alloc(0);
  private waiters: Array<() => void> = [];
  private ended = false;
  private err: Error | null = null;

  constructor(socket: net.Socket) {
    this.socket = socket;
    socket.on('data', (chunk: Buffer) => {
      this.buf = this.buf.length === 0 ? chunk : Buffer.concat([this.buf, chunk]);
      const w = this.waiters.splice(0);
      for (const fn of w) fn();
    });
    socket.on('error', (e) => {
      this.err = e;
      const w = this.waiters.splice(0);
      for (const fn of w) fn();
    });
    socket.on('close', () => {
      this.ended = true;
      const w = this.waiters.splice(0);
      for (const fn of w) fn();
    });
  }

  private waitData(deadlineMs: number): Promise<void> {
    if (this.err) return Promise.reject(this.err);
    if (this.ended) return Promise.reject(new Error('Kết nối bị đóng'));
    const rem = deadlineMs - Date.now();
    if (rem <= 0) return Promise.reject(new Error('Hết thời gian chờ phản hồi'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(onEvent);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error('Hết thời gian chờ phản hồi'));
      }, rem);
      const onEvent = () => {
        clearTimeout(timer);
        if (this.err) reject(this.err);
        else resolve();
      };
      this.waiters.push(onEvent);
    });
  }

  async readExact(size: number, deadlineMs: number): Promise<Buffer> {
    while (this.buf.length < size) {
      if (this.err) throw this.err;
      if (this.ended) throw new Error('Kết nối bị đóng trước khi đủ dữ liệu');
      await this.waitData(deadlineMs);
    }
    const out = this.buf.subarray(0, size);
    this.buf = this.buf.subarray(size);
    return out;
  }

  async readAvailable(deadlineMs: number): Promise<Buffer> {
    while (this.buf.length === 0) {
      if (this.err) throw this.err;
      if (this.ended) throw new Error('ERR_CONNECTION_CLOSED');
      await this.waitData(deadlineMs);
    }
    const out = this.buf;
    this.buf = Buffer.alloc(0);
    return out;
  }
}

function connectTcpDirect(host: string, port: number, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`Timeout kết nối TCP tới ${host}:${port}`));
    }, timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    });
  });
}

function writeSocketAll(socket: net.Socket, data: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.destroyed) return reject(new Error('Socket đã đóng'));
    socket.write(data, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

interface GarenaAuthResult {
  ok: boolean;
  fatal?: boolean;
  wrongPass?: boolean;
  isRequireGrant?: boolean;
  rateLimited?: boolean;
  code: number;
  accessToken: string;
  openId: string;
  error?: string;
}

function mapGarenaErrorCode(rc: number, checkWrongPass: boolean): GarenaAuthResult {
  const desc = PREPARE_ERR_MAP[rc] || `Mã lỗi Garena ${rc}`;
  const isFatal = rc === 101 || rc === 103 || rc === 173 || rc === 174 || rc === 105 || rc === 159 || (checkWrongPass && rc === 3);
  const wrongPass = rc === 101 || (checkWrongPass && rc === 3);
  const rateLimited = rc === 105 || rc === 159;
  return {
    ok: false,
    fatal: isFatal,
    wrongPass,
    rateLimited,
    code: rc,
    accessToken: '',
    openId: '',
    error: `${desc} (mã ${rc})`,
  };
}

async function readMatchingGarenaFrame(
  reader: SocketReader,
  cmd: number,
  reqId: number,
  deadlineMs: number,
  sessionKey?: Buffer
): Promise<{ header: ProtoFieldMap; body: Buffer }> {
  for (let i = 0; i < 8; i++) {
    const sizeBuf = await reader.readExact(4, deadlineMs);
    const size = sizeBuf.readUInt32LE(0);
    if (size <= (sessionKey ? 0 : 2) || size > 65536) {
      throw new Error(`Invalid Garena frame length: ${size}`);
    }
    const raw = await reader.readExact(size, deadlineMs);
    try {
      const payload = sessionKey ? xteaDecrypt(raw, sessionKey) : raw;
      const { header, body } = decodeFramePayload(payload);
      const cmdVal = Number((header[4] as bigint) ?? 0n);
      const reqVal = Number((header[2] as bigint) ?? 0n);
      if (cmdVal === cmd && reqVal === reqId) {
        return { header, body };
      }
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg === 'ERR_FRAME_TOO_SHORT' || msg === 'ERR_FRAME_MALFORMED' || (sessionKey && msg.includes('xtea:'))) {
        continue;
      }
      throw err;
    }
  }
  throw new Error('Không nhận được phản hồi khớp từ máy chủ Garena');
}

async function garenaTcpLoginOnce(
  account: string,
  password: string,
  timeoutMs: number
): Promise<GarenaAuthResult> {
  const ep = nextAuthEndpoint();
  const socket = await connectTcpDirect(ep.host, ep.port, timeoutMs);
  const reader = new SocketReader(socket);
  const deadlineMs = Date.now() + timeoutMs;

  try {
    // 1. LoginPrepare
    const randKey = crypto.randomBytes(16);
    const prepInner = Buffer.concat([
      pfVarint(1, 0),
      pfVarint(2, garenaAccountType(account)),
      pfStr(3, account),
      pfVarint(4, CLIENT_TYPE),
      pfVarint(5, CLIENT_VERSION),
    ]);
    const prepBody = Buffer.concat([
      pfBytes(1, randKey),
      pfBytes(2, xteaEncrypt(prepInner, randKey)),
    ]);
    const prepReqId = nextRequestId();
    await writeSocketAll(socket, buildFrame(CMD_LOGIN_PREPARE, prepBody, prepReqId));
    const { header: prepHdr, body: prepPayload } = await readMatchingGarenaFrame(reader, CMD_LOGIN_PREPARE, prepReqId, deadlineMs);
    const prepRc = Number((prepHdr[5] as bigint) ?? 0n);
    if (prepRc !== 0) return mapGarenaErrorCode(prepRc, false);

    const prepReply = protoDecode(prepPayload);
    const replyKey = prepReply[1];
    const replyData = prepReply[2];
    if (!Buffer.isBuffer(replyKey) || !Buffer.isBuffer(replyData) || replyKey.length === 0 || replyData.length === 0) {
      return { ok: false, code: 0, accessToken: '', openId: '', error: 'Dữ liệu phản hồi chuẩn bị Garena rỗng' };
    }
    const prepData = protoDecode(xteaDecrypt(replyData, replyKey));
    const salt = Buffer.isBuffer(prepData[1]) ? prepData[1].toString('utf8') : '';
    const verifyCode = Buffer.isBuffer(prepData[2]) ? prepData[2].toString('utf8') : '';

    // 2. Login
    const md5Hex = crypto.createHash('md5').update(password, 'utf8').digest('hex');
    const innerHex = crypto.createHash('sha256').update(md5Hex + salt, 'utf8').digest('hex');
    const xteaKey = crypto.createHash('sha256').update(innerHex + verifyCode, 'utf8').digest().subarray(0, 16);
    const deviceId = crypto.randomBytes(16);

    const loginInner = Buffer.concat([
      pfBytes(1, Buffer.from(md5Hex, 'utf8')),
      pfVarint(2, 0),
      pfBytes(3, pfVarint(2, 4608)),
      pfBytes(4, deviceId),
    ]);
    const loginBody = pfBytes(1, xteaEncrypt(loginInner, xteaKey));
    const loginReqId = nextRequestId();
    await writeSocketAll(socket, buildFrame(CMD_LOGIN, loginBody, loginReqId));
    const { header: loginHdr, body: loginPayload } = await readMatchingGarenaFrame(reader, CMD_LOGIN, loginReqId, deadlineMs);
    const loginRc = Number((loginHdr[5] as bigint) ?? 0n);
    if (loginRc !== 0) return mapGarenaErrorCode(loginRc, true);

    const loginReply = protoDecode(loginPayload);
    const encReply = loginReply[1];
    if (!Buffer.isBuffer(encReply) || encReply.length === 0) {
      return { ok: false, code: 0, accessToken: '', openId: '', error: 'Dữ liệu phiên đăng nhập Garena rỗng' };
    }
    const replyDecoded = protoDecode(xteaDecrypt(encReply, xteaKey));
    const sessionKey = replyDecoded[2];
    if (!Buffer.isBuffer(sessionKey) || sessionKey.length !== 16) {
      return { ok: false, code: 0, accessToken: '', openId: '', error: 'Session key Garena không hợp lệ' };
    }

    // 3. OAuth Token (FAST mode: empty redirectURI, responseType 2)
    const oauthBody = Buffer.concat([
      pfVarint(1, LIEN_QUAN_APP_ID),
      pfStr(2, ''),
      pfVarint(3, 2),
      pfStr(4, ''),
      pfVarint(5, 1),
      pfVarint(6, CLIENT_PLATFORM_ANDROID),
    ]);

    let oauthHdr: ProtoFieldMap = {};
    let oauthPayload: Buffer = Buffer.alloc(0);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 120));
      const oauthReqId = nextRequestId();
      await writeSocketAll(socket, buildEncFrame(CMD_APP_OAUTH_LOGIN, oauthBody, sessionKey, oauthReqId));
      const res = await readMatchingGarenaFrame(reader, CMD_APP_OAUTH_LOGIN, oauthReqId, deadlineMs, sessionKey);
      const rc = Number((res.header[5] as bigint) ?? 0n);
      if (rc === 3 && attempt === 0) continue;
      oauthHdr = res.header;
      oauthPayload = res.body;
      break;
    }

    const oauthRc = Number((oauthHdr[5] as bigint) ?? 0n);
    if (oauthRc === 141) {
      return {
        ok: false,
        fatal: true,
        isRequireGrant: true,
        code: 141,
        accessToken: '',
        openId: '',
        error: 'Chưa tạo nhân vật hoặc chưa cấp quyền Liên Quân (mã 141)',
      };
    }
    if (oauthRc !== 0) {
      return {
        ok: false,
        fatal: oauthRc === 103 || oauthRc === 173 || oauthRc === 174 || oauthRc === 105 || oauthRc === 159,
        rateLimited: oauthRc === 105 || oauthRc === 159,
        code: oauthRc,
        accessToken: '',
        openId: '',
        error: `Garena từ chối cấp OAuth Token Liên Quân (mã ${oauthRc})`,
      };
    }

    const oauthFields = protoDecode(oauthPayload);
    const accessToken = Buffer.isBuffer(oauthFields[1]) ? oauthFields[1].toString('utf8') : '';
    const openId = Buffer.isBuffer(oauthFields[4]) ? oauthFields[4].toString('utf8') : '';
    if (!accessToken || !openId) {
      return { ok: false, code: 0, accessToken: '', openId: '', error: 'Không lấy được OAuth Access Token Liên Quân' };
    }

    return { ok: true, code: 0, accessToken, openId };
  } finally {
    socket.destroy();
  }
}

async function garenaTcpLoginFast(account: string, password: string, timeoutMs: number): Promise<GarenaAuthResult> {
  const deadline = Date.now() + timeoutMs;
  let lastRes: GarenaAuthResult = { ok: false, code: 0, accessToken: '', openId: '', error: 'Garena Auth lỗi' };
  for (let attempt = 0; attempt < 2; attempt++) {
    const rem = deadline - Date.now();
    if (attempt > 0 && rem < 1500) break;
    try {
      const res = await garenaTcpLoginOnce(account, password, Math.min(rem, timeoutMs));
      lastRes = res;
      if (res.ok || res.fatal || res.isRequireGrant || res.code !== 0) return res;
    } catch (err) {
      lastRes = { ok: false, code: 0, accessToken: '', openId: '', error: `Kết nối Garena lỗi: ${(err as Error).message}` };
    }
  }
  return lastRes;
}

// ---------------- iTop / MSDK HTTP ----------------

interface ItopResponse {
  ret: number;
  msg: string;
  token: string;
  openid: string;
  uid: string;
  pf: string;
}

function deterministicDeviceUuid(user: string): string {
  const hex = crypto.createHash('md5').update(`device:${user}`, 'utf8').digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function postMsdkLogin(channelId: string, payload: Record<string, unknown>, timeoutMs: number): Promise<ItopResponse> {
  const ts = Math.floor(Date.now() / 1000);
  const query = new URLSearchParams();
  query.set('channelid', channelId);
  query.set('gameid', '1137');
  query.set('lang', 'vi');
  query.set('os', '1');
  query.set('ts', String(ts));
  query.set('version', '5.12.1');
  const queryString = query.toString();
  const bodyStr = JSON.stringify(payload);

  const path = 'v2/auth/login';
  const sigInput = `/${path}?${queryString}${PROTOCOL_CONFIG.sdkKey}${bodyStr}`;
  const sig = crypto.createHash('md5').update(sigInput, 'utf8').digest('hex') + '1';
  const reqUrl = `${PROTOCOL_CONFIG.sdkUrl}/${path}?${queryString}&sig=${sig}`;

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(reqUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 10; SM-G988N Build/QP1A.190711.020)',
        },
        body: bodyStr,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) {
        lastErr = new Error(`iTop HTTP status ${resp.status}`);
      } else {
        return (await resp.json()) as ItopResponse;
      }
    } catch (err) {
      clearTimeout(timer);
      lastErr = err as Error;
    }
    if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
  }
  throw lastErr || new Error('Không kết nối được iTop MSDK');
}

async function itopAuthLogin(accessToken: string, openId: string, user: string, timeoutMs: number): Promise<ItopResponse> {
  const payload = {
    device_info: {
      uuid: deterministicDeviceUuid(user),
      device_language: 'vi',
      app_version: '1.64.1.7.176857764',
      screen_dpi: '1.5',
      resolution: '960*540',
      trade_mark: 'disable',
      manufacturer: 'disable',
      model: 'disable',
      apn: 'disable',
      ram_info: '1566527488',
      rom_info: '28995375104',
      cpu_info: '-1',
      imei: '',
      qimei: '',
      oaid: '',
      xid: '',
      qimei36: '',
    },
    channel_dis: '00000000',
    scenes: 1,
    scenes_version: 2,
    region: ['', '', ''],
    channel_info: {
      token: accessToken,
      uid: openId,
      login_type: 0,
      cgToken: '',
    },
  };
  const res = await postMsdkLogin('10', payload, timeoutMs);
  if (res.ret !== 0) {
    throw new Error(`MSDK từ chối đăng nhập OAuth (ret=${res.ret}): ${res.msg || ''}`);
  }
  return res;
}

// ---------------- SSRF Guard for Redirect 997 ----------------

function isBlockedIpv4(ip4: string): boolean {
  const parts = ip4.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // link-local
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true; // multicast + broadcast
  return false;
}

function isBlockedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase();
  if (net.isIPv4(ip)) return isBlockedIpv4(ip);
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) {
      return true;
    }
    if (ip.startsWith('::ffff:')) {
      const v4 = ip.slice('::ffff:'.length);
      if (net.isIPv4(v4)) return isBlockedIpv4(v4);
    }
    return false;
  }
  return true;
}

async function resolvePublicHost(hostRaw: string): Promise<string> {
  const host = hostRaw.trim().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost') throw new Error(`Host nội bộ bị chặn (${host})`);
  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw new Error(`IP nội bộ bị chặn (${host})`);
    return host;
  }
  const addrs = await dns.lookup(host, { all: true });
  const publicAddr = addrs.find((a) => !isBlockedIp(a.address));
  if (!publicAddr) throw new Error(`Không phân giải được IP công khai cho ${host}`);
  return publicAddr.address;
}

// ---------------- TSF4G Game Gateway (0x1001 / 0x1002 / 0x2001 / 1002 -> 1003) ----------------

const TSF4G_PREFIX = Buffer.from([0x33, 0x66, 0x00, 0x08, 0x00, 0x08]);
const TSF4G_OPTIONS = Buffer.from([0x02, 0x03, 0x00, 0x00, 0x27, 0x10, 0x00, 0x00, 0x00, 0x65, 0x80, 0x31, 0x03]);
const TSF4G_RESERVED = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0]);
const TSF4G_FOOTER = Buffer.from('tsf4g', 'ascii');
const TSF4G_FIXED_IV = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);

const CMD_CLIENT_HELLO = 0x1001;
const CMD_SERVER_HELLO = 0x1002;
const CMD_AUTH_TOKEN = 0x2001;
const CMD_GAME_DATA = 0x4013;
const CMD_DISCONNECT = 0x5002;

const MSG_PING = 5306;
const MSG_PONG = 5307;
const MSG_REDIRECT = 997;
const MSG_REGISTER_REQUIRED = 1007;
const MSG_LOGIN_REQUEST = 1002;
const MSG_LOGIN_RESPONSE = 1003;
const MSG_LOGIN_FINISHED = 1013;
const MSG_LOGIN_PROMPT = 1014;
const MSG_ERROR_NOTIFICATION = 1190;
const MSG_RECONNECT_NOTICE = 1040;
const MSG_RECONNECT_REQUEST = 1041;
const MSG_RECONNECT_ACK = 1261;
const MSG_LOGIN_RESTRICTED = 1042;
const MSG_LADDER_RANK_NTF = 2601;
const MSG_RANK_SUMMARY_NTF = 22931;

const RANK_GRADE_NAMES = [
  'Chưa đấu hạng',
  'Đồng III', 'Đồng II', 'Đồng I',
  'Bạc III', 'Bạc II', 'Bạc I',
  'Vàng IV', 'Vàng III', 'Vàng II', 'Vàng I',
  'Bạch Kim V', 'Bạch Kim IV', 'Bạch Kim III', 'Bạch Kim II', 'Bạch Kim I',
  'Kim Cương V', 'Kim Cương IV', 'Kim Cương III', 'Kim Cương II', 'Kim Cương I',
  'Tinh Anh V', 'Tinh Anh IV', 'Tinh Anh III', 'Tinh Anh II', 'Tinh Anh I',
  'Cao Thủ', 'Chiến Tướng',
  'Đại Cao Thủ IV', 'Đại Cao Thủ III', 'Đại Cao Thủ II', 'Đại Cao Thủ I',
  'Thách Đấu',
];

function formatAoVRank(grade: number, stars: number, hasStars: boolean): string {
  if (grade === 0) return RANK_GRADE_NAMES[0];
  const base = grade < RANK_GRADE_NAMES.length ? RANK_GRADE_NAMES[grade] : `Hạng #${grade}`;
  if (hasStars && (stars > 0 || grade >= 26)) {
    return `${base} (${stars}★)`;
  }
  return base;
}

function decodeRankFrom1003(body: Buffer): number | null {
  const marker = Buffer.from([0x02, 0xc7, 0xe0, 0x31]);
  const idx = body.indexOf(marker);
  if (idx < 10 || idx + marker.length > body.length) return null;
  for (let i = idx - 9; i < idx; i++) {
    if (body[i] !== 0) return null;
  }
  const grade = body[idx - 10];
  return grade <= 40 ? grade : null;
}

function decodeRankFrom2601(body: Buffer): { grade: number; stars: number } | null {
  if (body.length < 21) return null;
  const grade = body[0];
  const stars = body.readUInt32BE(17);
  if (grade > 40 || stars > 5000) return null;
  return { grade, stars };
}

function decodeRankFrom22931(body: Buffer): { grade: number; stars: number } | null {
  if (body.length < 6 || body[0] > 10) return null;
  const grade = body[1];
  const stars = body.readUInt32BE(2);
  if (grade > 40 || stars > 5000) return null;
  return { grade, stars };
}

function readRubyFrom1003(body: Buffer): number | null {
  const marker = Buffer.from([0x00, 0x00, 0x00, 0x0a]);
  const nowSec = Math.floor(Date.now() / 1000);
  const matches: number[] = [];
  let at = 0;

  while (true) {
    const idx = body.indexOf(marker, at);
    if (idx < 0) break;
    at = idx + 1;

    let pos = idx + 4;
    if (pos + 40 > body.length) continue;
    const ruby = body.readUInt32BE(pos + 6 * 4);
    pos += 40;

    if (pos + 4 > body.length) continue;
    const size = body.readUInt32BE(pos);
    pos += 4;
    if (size < 1 || size > 1024 || pos + size > body.length) continue;
    const assetRaw = body.subarray(pos, pos + size);
    pos += size;
    if (assetRaw[assetRaw.length - 1] !== 0) continue;
    let asciiOk = true;
    for (let i = 0; i < assetRaw.length - 1; i++) {
      if (assetRaw[i] < 0x20 || assetRaw[i] > 0x7e) {
        asciiOk = false;
        break;
      }
    }
    if (!asciiOk) continue;

    if (pos + 2 + 400 + 4 + 2 > body.length) continue;
    const visitor = body[pos];
    const newbie = body[pos + 1];
    if ((visitor !== 0 && visitor !== 1) || newbie > 10) continue;
    pos += 2 + 400;

    const firstLogin = body.readUInt32BE(pos);
    pos += 4;
    if (firstLogin < 1200000000 || firstLogin > nowSec + 86400) continue;

    const mulCount = body.readUInt16BE(pos);
    pos += 2;
    if (mulCount > 4 || pos + 10 * mulCount > body.length) continue;

    let mulOk = true;
    for (let i = 0; i < mulCount; i++) {
      const kind = body[pos];
      const ratio = body.readUInt32BE(pos + 1);
      const timeType = body[pos + 5];
      pos += 10;
      if (kind < 1 || kind > 4 || (timeType !== 1 && timeType !== 2) || ratio > 40000) {
        mulOk = false;
        break;
      }
    }
    if (mulOk) matches.push(ruby);
  }

  return matches.length === 1 ? matches[0] : null;
}

class LobbyCipher {
  private key: Buffer;

  constructor(key: Buffer) {
    if (key.length !== 16) throw new Error('AES key must be 16 bytes');
    this.key = Buffer.from(key);
  }

  encrypt(data: Buffer): Buffer {
    let padding = 16 - (data.length % 16);
    if (padding < 6) padding += 16;
    const rndLen = padding - 6;
    const rnd = rndLen > 0 ? crypto.randomBytes(rndLen) : Buffer.alloc(0);
    const raw = Buffer.concat([data, rnd, TSF4G_FOOTER, Buffer.from([padding])]);

    const cipher = crypto.createCipheriv('aes-128-cbc', this.key, TSF4G_FIXED_IV);
    cipher.setAutoPadding(false);
    return Buffer.concat([cipher.update(raw), cipher.final()]);
  }

  decrypt(ciphertext: Buffer): Buffer {
    if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) {
      throw new Error('Invalid TSF4G ciphertext length');
    }
    const decipher = crypto.createDecipheriv('aes-128-cbc', this.key, TSF4G_FIXED_IV);
    decipher.setAutoPadding(false);
    const raw = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const padding = raw[raw.length - 1];
    if (padding < 6 || padding > 21 || padding > raw.length) {
      throw new Error('Invalid TSF4G padding');
    }
    const footer = raw.subarray(raw.length - 6, raw.length - 1);
    if (!footer.equals(TSF4G_FOOTER)) {
      throw new Error('TSF4G footer mismatch');
    }
    return raw.subarray(0, raw.length - padding);
  }
}

const MAX_DECOMPRESSED_BYTES = 8 << 20;

function expandLz4Block(src: Buffer): Buffer {
  let ip = 0;
  const outBytes: number[] = [];

  while (ip < src.length) {
    const token = src[ip++];
    let litLen = token >>> 4;
    if (litLen === 15) {
      while (true) {
        if (ip >= src.length) throw new Error('Unexpected end of LZ4 literals');
        const s = src[ip++];
        litLen += s;
        if (s !== 255) break;
      }
    }
    if (ip + litLen > src.length) throw new Error('LZ4 literal length exceeds input');
    if (outBytes.length + litLen > MAX_DECOMPRESSED_BYTES) throw new Error('LZ4 output limit exceeded');
    for (let i = 0; i < litLen; i++) outBytes.push(src[ip + i]);
    ip += litLen;
    if (ip >= src.length) break;

    if (ip + 2 > src.length) throw new Error('Unexpected end of LZ4 offset');
    const offset = src[ip] | (src[ip + 1] << 8);
    ip += 2;
    if (offset === 0 || offset > outBytes.length) throw new Error('Invalid LZ4 offset');

    let matched = token & 0x0f;
    if (matched === 15) {
      while (true) {
        if (ip >= src.length) throw new Error('Unexpected end of LZ4 match length');
        const s = src[ip++];
        matched += s;
        if (s !== 255) break;
      }
    }
    const matchLen = matched + 4;
    if (outBytes.length + matchLen > MAX_DECOMPRESSED_BYTES) throw new Error('LZ4 output limit exceeded');
    for (let i = 0; i < matchLen; i++) {
      outBytes.push(outBytes[outBytes.length - offset]);
    }
  }
  return Buffer.from(outBytes);
}

function encodeTsf4gPacket(kind: number, direction: number, seq: number, extra: Buffer | null, payload: Buffer | null): Buffer {
  const exLen = extra ? extra.length : 0;
  const pLen = payload ? payload.length : 0;
  const headerSize = 21 + exLen;
  const h = Buffer.alloc(21);
  TSF4G_PREFIX.copy(h, 0);
  h.writeUInt16BE(kind, 6);
  h[8] = direction;
  h.writeUInt32BE(seq >>> 0, 9);
  h.writeUInt32BE(headerSize >>> 0, 13);
  h.writeUInt32BE(pLen >>> 0, 17);
  return Buffer.concat([h, extra || Buffer.alloc(0), payload || Buffer.alloc(0)]);
}

function buildClientHello(uid: bigint): Buffer {
  const text = Buffer.from(`${uid.toString()}\x00`, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(text.length, 0);
  const extra = Buffer.concat([TSF4G_OPTIONS, lenBuf, text, TSF4G_RESERVED]);
  return encodeTsf4gPacket(CMD_CLIENT_HELLO, 0, 1, extra, null);
}

function encodeTdrString(val: string, maxLen: number): Buffer {
  const raw = Buffer.from(val, 'utf8');
  if (raw.includes(0)) throw new Error('TDR string contains null byte');
  if (maxLen > 0 && raw.length + 1 > maxLen) throw new Error('TDR string exceeds maxLen');
  const out = Buffer.alloc(4 + raw.length + 1);
  out.writeUInt32BE(raw.length + 1, 0);
  raw.copy(out, 4);
  out[out.length - 1] = 0;
  return out;
}

function buildLoginRequestWithVersion(
  garenaOpenId: string,
  msdkUidStr: string,
  characterUid: bigint,
  charName: string
): { payload: Buffer; sentVer: number } {
  const data = Buffer.from(PROTOCOL_CONFIG.loginBodyB64, 'base64');
  const garenaBytes = Buffer.from(garenaOpenId, 'ascii');
  const msdkBytes = Buffer.from(msdkUidStr, 'ascii');
  if (garenaBytes.length !== 32 || msdkBytes.length !== 32) {
    throw new Error(`Invalid OpenID lengths (${garenaBytes.length}, ${msdkBytes.length})`);
  }

  const sentVer = currentResourcePackedVersion;
  data.writeUInt32BE(sentVer >>> 0, PROTOCOL_CONFIG.loginResourceOffset);
  garenaBytes.copy(data, 411);
  msdkBytes.copy(data, 457);
  data.writeBigUInt64BE(characterUid, 552);

  const origTdr = encodeTdrString('anhpha5562', 64);
  if (!data.subarray(data.length - origTdr.length).equals(origTdr)) {
    throw new Error('login_body template signature mismatch');
  }
  const fallbackNum = String(characterUid % 100000000n).padStart(8, '0');
  const nameTdr = encodeTdrString(charName || `lv${fallbackNum}`, 64);
  return {
    payload: Buffer.concat([data.subarray(0, data.length - origTdr.length), nameTdr]),
    sentVer,
  };
}

function buildReconnectRequestWithVersion(world: number): { payload: Buffer; sentVer: number } {
  const data = Buffer.from(PROTOCOL_CONFIG.reconnectBodyB64, 'base64');
  if (world > 0) data.writeUInt32BE(world >>> 0, 0);
  const sentVer = currentResourcePackedVersion;
  data.writeUInt32BE(sentVer >>> 0, PROTOCOL_CONFIG.reconnectResourceOffset);
  const length = data.readUInt32BE(12);
  const flag = 16 + length + 1;
  if (length < 1 || flag >= data.length) throw new Error('Invalid reconnect_body layout');
  data[flag] = 1;
  return { payload: data, sentVer };
}

interface RawTsf4gFrame {
  kind: number;
  seq: number;
  extra: Buffer;
  body: Buffer;
}

class Tsf4gTcpClient {
  private socket: net.Socket;
  private reader: SocketReader;
  private inBuf: Buffer = Buffer.alloc(0);
  private pending: RawTsf4gFrame[] = [];
  cipher: LobbyCipher | null = null;
  clientSeq = 2;
  serverSeq = 0;
  logicalSeq = 0;

  constructor(socket: net.Socket) {
    this.socket = socket;
    this.reader = new SocketReader(socket);
  }

  private extractFrames(): void {
    while (this.inBuf.length >= 21) {
      if (!this.inBuf.subarray(0, 6).equals(TSF4G_PREFIX)) {
        throw new Error('Invalid TSF4G frame prefix');
      }
      const kind = this.inBuf.readUInt16BE(6);
      const dir = this.inBuf[8];
      const seq = this.inBuf.readUInt32BE(9);
      const hSize = this.inBuf.readUInt32BE(13);
      const bSize = this.inBuf.readUInt32BE(17);
      if (hSize < 21 || hSize > 65536 || (dir !== 0 && dir !== 1)) {
        throw new Error('Invalid TSF4G frame header');
      }
      const total = hSize + bSize;
      if (total > 16 * 1024 * 1024) throw new Error('TSF4G frame exceeds size limit');
      if (this.inBuf.length < total) break;

      const extra = hSize > 21 ? Buffer.from(this.inBuf.subarray(21, hSize)) : Buffer.alloc(0);
      const body = bSize > 0 ? Buffer.from(this.inBuf.subarray(hSize, total)) : Buffer.alloc(0);
      this.pending.push({ kind, seq, extra, body });
      this.inBuf = this.inBuf.subarray(total);
    }
  }

  async readRawPacket(deadlineMs: number): Promise<RawTsf4gFrame> {
    while (this.pending.length === 0) {
      const chunk = await this.reader.readAvailable(deadlineMs);
      this.inBuf = this.inBuf.length === 0 ? chunk : Buffer.concat([this.inBuf, chunk]);
      this.extractFrames();
    }
    return this.pending.shift()!;
  }

  async sendPacketWithSeq(kind: number, seq: number, extra: Buffer | null, payload: Buffer | null): Promise<void> {
    let finalPayload = payload;
    if (this.cipher && payload && payload.length > 0) {
      finalPayload = this.cipher.encrypt(payload);
    }
    await writeSocketAll(this.socket, encodeTsf4gPacket(kind, 0, seq, extra, finalPayload));
  }

  async sendGame(msg: number, body: Buffer, explicitAck?: number): Promise<void> {
    this.clientSeq = (this.clientSeq + 1) >>> 0;
    this.logicalSeq = (this.logicalSeq + 1) >>> 0;
    const ackVal = explicitAck !== undefined ? explicitAck : this.serverSeq;

    const header = Buffer.alloc(20 + body.length);
    header.writeUInt32BE(this.clientSeq, 0);
    header.writeUInt32BE(msg >>> 0, 4);
    header.writeUInt32BE(PROTOCOL_CONFIG.protocolVersion >>> 0, 8);
    header.writeUInt32BE(ackVal >>> 0, 12);
    header.writeUInt32BE(this.logicalSeq, 16);
    body.copy(header, 20);

    const payload = this.cipher ? this.cipher.encrypt(header) : header;
    await writeSocketAll(
      this.socket,
      encodeTsf4gPacket(CMD_GAME_DATA, 0, this.clientSeq, Buffer.from([0]), payload)
    );
  }

  async receiveGame(deadlineMs: number): Promise<{ msg: number; body: Buffer; reserve: number }> {
    while (true) {
      const frame = await this.readRawPacket(deadlineMs);
      if (frame.kind === CMD_DISCONNECT) {
        throw new Error('ERR_SESSION_CLOSED');
      }
      if (frame.kind !== CMD_GAME_DATA) continue;
      if (!this.cipher) throw new Error('Lobby cipher not initialized');

      let clear = this.cipher.decrypt(frame.body);
      if (frame.extra.length > 0 && (frame.extra[0] & 2) !== 0) {
        clear = zlib.inflateSync(clear, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
      }
      if (frame.extra.length > 0 && (frame.extra[0] & 1) !== 0) {
        clear = expandLz4Block(clear);
      }
      if (clear.length < 16) throw new Error('Game frame shorter than 16B header');

      const msg = clear.readUInt32BE(0);
      const serverSeq = clear.readUInt32BE(8);
      const reserve = clear.readUInt32BE(12);
      const body = clear.subarray(16);
      this.serverSeq = serverSeq;

      if (msg === MSG_PING) {
        await this.sendGame(MSG_PONG, body).catch(() => {});
        continue;
      }
      if (msg === MSG_LOGIN_RESTRICTED && body.length >= 4) {
        const code = body.readInt32BE(0);
        if (code !== 0) {
          const err = new Error(`LOGIN_RESTRICTED:${code}`);
          (err as Error & { restrictCode?: number }).restrictCode = code;
          throw err;
        }
      }

      return { msg, body, reserve };
    }
  }
}

function applyGatewayLoginCode(
  out: FastCheckResult,
  code: number
): boolean {
  if (code === 91126) {
    out.status = 'BANNED';
    out.banStatus = 'BAN (Mã 91126)';
    out.message = 'Tài khoản bị khóa (Game Server 91126)';
    out.errorCode = 91126;
    return true;
  }
  if (code === 141 || code === 150) {
    out.status = 'NO_PLAYER';
    out.characterName = 'Chưa tạo NV';
    out.level = 0;
    out.message = `Chưa tạo nhân vật Liên Quân (Mã ${code})`;
    out.errorCode = code;
    return true;
  }
  return false;
}

function decodeLoginResponse1003(out: FastCheckResult, body: Buffer): void {
  if (body.length < 4) throw new Error('Gói tin 1003 không hợp lệ');
  const code = body.readInt32BE(0);
  if (applyGatewayLoginCode(out, code)) return;
  if (code !== 0) throw new Error(`Game từ chối (Mã ${code})`);
  if (body.length < 32) throw new Error(`Gói tin 1003 quá ngắn (${body.length}B)`);

  out.characterUid = body.readBigUInt64BE(8).toString();
  out.level = body.readUInt32BE(24);
  out.experience = body.readUInt32BE(28);
  out.banStatus = 'NO BAN';
  out.status = 'LIVE';

  if (body.length >= 56) {
    const nameLen = body.readUInt32BE(52);
    if (nameLen >= 1 && nameLen <= 64 && 56 + nameLen <= body.length) {
      const charName = body.subarray(56, 56 + nameLen).toString('utf8').replace(/\0+$/, '').trim();
      if (charName) out.characterName = charName;
    }
  }

  const ruby = readRubyFrom1003(body);
  if (ruby !== null) out.ruby = ruby;

  if (!out.rankName.includes('★')) {
    const grade = decodeRankFrom1003(body);
    if (grade !== null) out.rankName = formatAoVRank(grade, 0, false);
  }
}

async function runGatewayFastCheck(
  identity: { msdkUid: bigint; openId: string; msdkOpenId: string; token: string },
  out: FastCheckResult,
  timeoutMs: number
): Promise<void> {
  const maxGatewayHops = 3;
  const maxAutoVerRetries = 8;

  let host = DEFAULT_GATEWAY_HOST;
  let port = DEFAULT_GATEWAY_PORT;
  let verRetries = 0;
  let lastErr: Error | null = null;

  for (let hop = 0; hop < maxGatewayHops; ) {
    let resolvedHost: string;
    try {
      resolvedHost = await resolvePublicHost(host);
    } catch (err) {
      lastErr = err as Error;
      break;
    }

    let socket: net.Socket;
    try {
      socket = await connectTcpDirect(resolvedHost, port, timeoutMs);
    } catch (err) {
      lastErr = err as Error;
      hop++;
      continue;
    }

    const client = new Tsf4gTcpClient(socket);
    const deadlineMs = Date.now() + timeoutMs + 5000;
    let sentResVer = 0;
    let got2601 = false;
    let got1003 = false;
    let redirected = false;
    let versionMismatchCode = 0;

    try {
      await writeSocketAll(socket, buildClientHello(identity.msdkUid));
      const hello = await client.readRawPacket(deadlineMs);
      if (hello.kind === CMD_DISCONNECT) {
        throw new Error('Máy chủ ngắt kết nối khi chào sảnh');
      }
      if (hello.kind !== CMD_SERVER_HELLO || hello.extra.length < 18 || hello.extra[0] !== 2 || hello.extra[1] !== 16) {
        throw new Error('ServerHello thiếu khóa AES-128');
      }
      client.cipher = new LobbyCipher(hello.extra.subarray(2, 18));

      // 0x2001 Auth token (prefix 'J' for Garena OAuth)
      const tokenBuf = Buffer.from(`J${identity.token}`, 'utf8');
      const authHeader = Buffer.from([
        0xff, 0xff, 0x00, 0x04,
        0x31, 0x31, 0x33, 0x37, // "1137"
        0x00, 0x3f, 0x01,
      ]);
      const tLen = Buffer.alloc(2);
      tLen.writeUInt16BE(tokenBuf.length, 0);
      const auth = Buffer.concat([authHeader, tLen, tokenBuf, Buffer.alloc(19)]);
      await client.sendPacketWithSeq(CMD_AUTH_TOKEN, 2, null, auth);

      while (Date.now() < deadlineMs) {
        let pkt: { msg: number; body: Buffer; reserve: number };
        try {
          pkt = await client.receiveGame(deadlineMs);
        } catch (err) {
          const restrictCode = (err as Error & { restrictCode?: number }).restrictCode;
          if (restrictCode && applyGatewayLoginCode(out, restrictCode)) {
            return;
          }
          if (got1003) {
            return;
          }
          throw err;
        }

        if (pkt.msg === MSG_REDIRECT) {
          if (pkt.body.length < 6) throw new Error('Gói chuyển máy chủ 997 quá ngắn');
          const len = pkt.body.readUInt32BE(0);
          if (len < 2 || len > 64 || pkt.body.length < 6 + len) throw new Error('Địa chỉ 997 không hợp lệ');
          host = pkt.body.subarray(4, 4 + len).toString('utf8').replace(/\0+$/, '').trim();
          port = pkt.body.readUInt16BE(4 + len);
          redirected = true;
          break;
        }

        if (pkt.msg === MSG_LOGIN_PROMPT) {
          const built = buildLoginRequestWithVersion(identity.openId, identity.msdkOpenId, identity.msdkUid, '');
          sentResVer = built.sentVer;
          await client.sendGame(MSG_LOGIN_REQUEST, built.payload);
          continue;
        }

        if (pkt.msg === MSG_RECONNECT_NOTICE) {
          if (pkt.body.length !== 9) {
            if (got1003) return;
            throw new Error('Gói 1040 không hợp lệ');
          }
          const world = pkt.body.readInt32BE(1);
          client.logicalSeq = pkt.reserve >>> 0;
          const ack = client.serverSeq > 0 ? (client.serverSeq - 1) >>> 0 : 0;
          await client.sendGame(MSG_RECONNECT_ACK, Buffer.from([0, 0, 0, 0, 0, 0, 0, 31]), ack).catch(() => {});
          const recon = buildReconnectRequestWithVersion(world);
          sentResVer = recon.sentVer;
          await client.sendGame(MSG_RECONNECT_REQUEST, recon.payload, ack).catch(() => {});
          continue;
        }

        if (pkt.msg === MSG_ERROR_NOTIFICATION) {
          if (!got1003 && pkt.body.length >= 4) {
            const code = pkt.body.readUInt32BE(0);
            if (code === ERR_CODE_RESOURCE_VERSION_MISMATCH) {
              versionMismatchCode = code;
              break;
            }
            if (code > 0) {
              throw new Error(`Máy chủ game từ chối (Mã 1190/${code})`);
            }
          }
          continue;
        }

        if (pkt.msg === MSG_REGISTER_REQUIRED) {
          out.status = 'NO_PLAYER';
          out.characterName = 'Chưa tạo NV';
          out.level = 0;
          out.message = 'Chưa tạo nhân vật Liên Quân (Lỗi 1007)';
          return;
        }

        if (pkt.msg === MSG_LADDER_RANK_NTF) {
          const r = decodeRankFrom2601(pkt.body);
          if (r) {
            out.rankName = formatAoVRank(r.grade, r.stars, true);
            got2601 = true;
          }
          continue;
        }

        if (pkt.msg === MSG_RANK_SUMMARY_NTF && !got2601) {
          const r = decodeRankFrom22931(pkt.body);
          if (r) out.rankName = formatAoVRank(r.grade, r.stars, true);
          continue;
        }

        if (pkt.msg === MSG_LOGIN_RESPONSE) {
          decodeLoginResponse1003(out, pkt.body);
          if (out.status === 'LIVE') {
            got1003 = true;
            const details = [
              `Lv.${out.level}`,
              out.characterName ? `Ingame: ${out.characterName}` : '',
              out.rankName ? `Rank: ${out.rankName}` : '',
              out.ruby > 0 ? `Ruby: ${out.ruby}` : '',
            ]
              .filter(Boolean)
              .join(' • ');
            out.message = `SỐNG (${details})`;
          }
          // FAST mode stops immediately once 1003 arrives
          return;
        }

        if (pkt.msg === MSG_LOGIN_FINISHED && got1003) {
          return;
        }
      }
    } catch (err) {
      lastErr = err as Error;
    } finally {
      socket.destroy();
    }

    if (redirected) {
      hop++;
      continue;
    }

    if (versionMismatchCode === ERR_CODE_RESOURCE_VERSION_MISMATCH) {
      if (verRetries < maxAutoVerRetries) {
        const adv = advanceResourceVersionOnMismatch(sentResVer);
        if (adv.canRetry) {
          verRetries++;
          host = DEFAULT_GATEWAY_HOST;
          port = DEFAULT_GATEWAY_PORT;
          hop = 0;
          continue;
        }
      }
      lastErr = new Error(
        `Game đã đổi phiên bản tài nguyên (Mã ${versionMismatchCode}, đã thử tới ${formatPackedResourceVersion(currentResourcePackedVersion)})`
      );
      break;
    }

    if (!got1003 && lastErr) {
      break;
    }
    break;
  }

  if (out.status === 'ERROR') {
    out.message = lastErr ? `Lỗi Gateway: ${lastErr.message}` : 'Không nhận được phản hồi 1003 từ Gateway';
  }
}

/**
 * Check nhanh 1 tài khoản Garena Liên Quân (chế độ FAST: TCP 19000 -> MSDK -> Gateway 1001/1003, Direct không proxy).
 */
export async function checkGarenaAccountFast(
  credentials: string,
  timeoutMs = 12000
): Promise<FastCheckResult> {
  const startedAt = Date.now();
  const out: FastCheckResult = {
    status: 'ERROR',
    message: '',
    characterName: '',
    level: 0,
    experience: 0,
    ruby: 0,
    rankName: '',
    characterUid: '',
    banStatus: '',
    elapsedMs: 0,
    rateLimited: false,
  };

  const parts = credentials.trim().split('|');
  const username = (parts[0] || '').trim();
  const password = parts.slice(1).join('|').trim();
  if (!username || !password) {
    out.message = 'Định dạng tài khoản không hợp lệ (cần tài khoản|mật khẩu)';
    out.elapsedMs = Date.now() - startedAt;
    return out;
  }

  // Step 1: Garena TCP 19000
  const authRes = await garenaTcpLoginFast(username, password, timeoutMs);
  if (!authRes.ok) {
    out.errorCode = authRes.code || undefined;
    if (authRes.code === 173 || authRes.code === 174) {
      out.status = 'BANNED';
      out.banStatus = `GARENA KHÓA (Mã ${authRes.code})`;
      out.message = `Tài khoản Garena bị khóa (mã ${authRes.code})`;
    } else if (authRes.isRequireGrant || authRes.code === 141) {
      out.status = 'NO_PLAYER';
      out.message = 'Chưa tạo nhân vật Liên Quân (Mã 141)';
    } else if (authRes.rateLimited || authRes.code === 105 || authRes.code === 159) {
      out.status = 'RATE_LIMITED';
      out.rateLimited = true;
      out.message = `${authRes.error || 'Garena giới hạn IP / CAPTCHA'} — Nên dừng check tạm thời`;
    } else if (authRes.wrongPass || authRes.code === 101 || authRes.code === 103 || authRes.code === 3 || authRes.fatal) {
      out.status = 'INVALID_AUTH';
      out.message = authRes.error || 'Sai mật khẩu hoặc tài khoản không hợp lệ';
    } else {
      out.status = 'ERROR';
      out.message = authRes.error || 'Garena Auth thất bại';
    }
    out.elapsedMs = Date.now() - startedAt;
    return out;
  }

  // Step 2: iTop / MSDK HTTP (Channel 10)
  let itopRes: ItopResponse;
  try {
    itopRes = await itopAuthLogin(authRes.accessToken, authRes.openId, username, timeoutMs);
  } catch (err) {
    out.status = 'ERROR';
    out.message = `Lỗi iTop MSDK: ${(err as Error).message}`;
    out.elapsedMs = Date.now() - startedAt;
    return out;
  }

  let msdkUid = 0n;
  try {
    msdkUid = BigInt(itopRes.openid || '0');
  } catch {
    msdkUid = 0n;
  }
  if (msdkUid <= 0n || !itopRes.token) {
    out.status = 'ERROR';
    out.message = `iTop trả về OpenID không hợp lệ (${itopRes.openid})`;
    out.elapsedMs = Date.now() - startedAt;
    return out;
  }

  // Step 3: AoV Game Gateway 0x1001 -> 1003 (FAST)
  await runGatewayFastCheck(
    {
      msdkUid,
      openId: authRes.openId,
      msdkOpenId: itopRes.uid,
      token: itopRes.token,
    },
    out,
    timeoutMs
  );

  out.elapsedMs = Date.now() - startedAt;
  return out;
}
