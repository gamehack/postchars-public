import { inflateSync } from 'node:zlib';

const fail = (reason) => { throw new Error('Invalid PostChars sharing PNG: ' + reason); };
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// A deliberately narrow contract for the one owned cover, not a general PNG parser.
export function verifyCover(image) {
  const width = 1200, height = 630;
  if (image.length > 5 * 1024 * 1024 || image.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') fail('size or signature');
  let offset = 8, header = false, last = '', ended = false, rgb8 = false, idat = [];
  while (offset < image.length) {
    if (image.length - offset < 12) fail('truncated chunk header');
    const n = image.readUInt32BE(offset);
    const end = offset + 12 + n;
    if (end > image.length) fail('truncated chunk data');
    const type = image.toString('ascii',offset+4,offset+8);
    if (!/^[A-Za-z]{4}$/.test(type)) fail('chunk name');
    if (crc32(image.subarray(offset+4,end-4)) !== image.readUInt32BE(end-4)) fail(type + ' CRC');
    const data = image.subarray(offset+8,end-4);
    if (!header && type !== 'IHDR') fail('IHDR must be first');
    if (type === 'IHDR') {
      if (header || n !== 13 || data.readUInt32BE(0) !== width || data.readUInt32BE(4) !== height) fail('expected 1200x630 dimensions');
      rgb8 = data.subarray(8).toString('hex') === '0802000000';
      header = true;
    } else if (type === 'IDAT') {
      if (idat.length && last !== 'IDAT') fail('nonconsecutive IDAT');
      idat.push(data);
    } else if (type === 'IEND') {
      if (n || !idat.length || end !== image.length) fail('IEND or trailing data');
      ended = true;
      break;
    } else if (type !== 'PLTE' && /^[A-Z]/.test(type)) {
      fail('unknown critical chunk');
    }
    last = type;
    offset = end;
  }
  if (!ended) fail('missing IEND');
  if (!rgb8) fail('expected RGB8 non-interlaced');
  const stride = 1 + width * 3;
  const expected = stride * height;
  let pixels;
  const compressed = Buffer.concat(idat);
  try {
    const result = inflateSync(compressed,{maxOutputLength:expected, info:true});
    if (result.engine.bytesWritten !== compressed.length) throw new Error('unused compressed bytes');
    pixels = result.buffer;
  } catch { fail('invalid, trailing or oversized image stream'); }
  if (pixels.length !== expected) fail('wrong raster length');
  for (let row = 0; row < height; row++) if (pixels[row * stride] > 4) fail('invalid row filter');
}

