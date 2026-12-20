const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

// Only the forced server command determines the destination.
module.exports = function upload({ ssh, key }, channel, cwd, files, verify = false) {
  if (!['web', 'public', 'staff', 'android'].includes(channel)) throw Error('Invalid channel')
  if (!/^[\w.-]+@[\w.-]+$/.test(ssh) || ssh.startsWith('-')) throw Error('Invalid SSH target')
  ssh = ssh.replace(/^root@/, 'lustrepublish@')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lustre-upload-'))
  let fd
  try {
    const tar = path.join(dir, 'bundle.tar')
    execFileSync('tar', ['-cf', tar, '--', ...files], { cwd, stdio: 'inherit' })
    fd = fs.openSync(tar, 'r')
    const sshBin = process.platform === 'win32' ? path.join(process.env.ProgramFiles, 'Git', 'usr', 'bin', 'ssh.exe') : 'ssh'
    execFileSync(sshBin, ['-F','none','-o','KexAlgorithms=mlkem768x25519-sha256,sntrup761x25519-sha512','-T','-i',key,'-o','IdentitiesOnly=yes','-o','IdentityAgent=none',
      '-o','StrictHostKeyChecking=yes','-o','BatchMode=yes','-o','ConnectTimeout=25',
      ssh, (verify ? 'check ' : 'publish ') + channel], { stdio: [fd,'inherit','inherit'] })
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
    fs.rmSync(dir, { recursive:true, force:true })
  }
}
