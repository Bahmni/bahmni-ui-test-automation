import * as fs from 'fs';

/**
 * Lists the file names stored in a zip, read from its local file headers (signature PK\x03\x04).
 * Dependency-free and only meant for checking what a downloaded export contains.
 */
export function listZipEntryNames(filePath: string): string[] {
  const buf = fs.readFileSync(filePath);
  const names: string[] = [];
  let offset = 0;
  while ((offset = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), offset)) !== -1) {
    const nameLength = buf.readUInt16LE(offset + 26);
    const extraLength = buf.readUInt16LE(offset + 28);
    const compressedSize = buf.readUInt32LE(offset + 18);
    names.push(buf.toString('utf8', offset + 30, offset + 30 + nameLength));
    offset += 30 + nameLength + extraLength + compressedSize;
  }
  return names;
}
