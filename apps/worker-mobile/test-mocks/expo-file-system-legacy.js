module.exports = {
  cacheDirectory: 'file:///cache/',
  getInfoAsync: jest.fn(async () => ({ exists: false })),
  readAsStringAsync: jest.fn(async () => ''),
  writeAsStringAsync: jest.fn(async () => undefined),
  copyAsync: jest.fn(async () => undefined),
  deleteAsync: jest.fn(async () => undefined),
  getContentUriAsync: jest.fn(async (uri) =>
    String(uri).replace(
      'file://',
      'content://com.bridgehive.worker.FileSystemFileProvider',
    ),
  ),
  EncodingType: { Base64: 'base64', UTF8: 'utf8' },
};
