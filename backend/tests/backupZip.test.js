const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { inflateRawSync } = require('node:zlib');
const { createZipBufferFromDirectory, createZipBufferFromTextFiles } = require('../services/backupService');

// Read the central directory so the test checks actual ZIP contents, including
// archives that use streamed data descriptors after each file.
const unzipFiles = (buffer) => {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end -= 1;
  assert.ok(end >= 0, 'ZIP end-of-directory record exists');
  const count = buffer.readUInt16LE(end + 10);
  let offset = buffer.readUInt32LE(end + 16);
  const files = {};
  for (let i = 0; i < count; i += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
    const method = buffer.readUInt16LE(offset + 10);
    const size = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    assert.equal(buffer.readUInt32LE(localOffset), 0x04034b50);
    const dataOffset = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28);
    const compressed = buffer.subarray(dataOffset, dataOffset + size);
    assert.ok(method === 0 || method === 8, `supported ZIP compression method: ${method}`);
    files[name] = (method === 8 ? inflateRawSync(compressed) : compressed).toString('utf8');
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
};

test('in-memory backup ZIP contains the expected sanitized paths and text', async () => {
  const zip = await createZipBufferFromTextFiles({ '../customers.txt': 'Customer A', 'sales.txt': 'Sale 1' }, 'COMPLETE-BACKUP');
  assert.deepEqual(unzipFiles(zip), {
    'COMPLETE-BACKUP/customers.txt': 'Customer A',
    'COMPLETE-BACKUP/sales.txt': 'Sale 1',
  });
});

test('local directory backup ZIP contains nested files', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'shop-backup-zip-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  await fs.mkdir(path.join(directory, 'nested'));
  await fs.writeFile(path.join(directory, 'nested', 'note.txt'), 'Saved note');
  const zip = await createZipBufferFromDirectory(directory, 'backup');
  const files = unzipFiles(zip);
  assert.equal(files['backup/nested/note.txt'], 'Saved note');
});
