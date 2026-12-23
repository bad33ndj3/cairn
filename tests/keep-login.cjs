// A Linux computer without a key store forgets the login when cairn quits. To measure a restart, this keeps the invented login of a test.
const { safeStorage } = require('electron')
if (process.platform === 'linux') {
  safeStorage.isAsyncEncryptionAvailable = async () => true
  safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret'
  safeStorage.encryptStringAsync = async (text) => Buffer.from(text)
  safeStorage.decryptStringAsync = async (bytes) => ({ result: bytes.toString(), shouldReEncrypt: false })
}
