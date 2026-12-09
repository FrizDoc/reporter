const os = require('os');
const fs = require('fs');

function readOsRelease() {
  try {
    const text = fs.readFileSync('/etc/os-release', 'utf8');
    const data = {};
    for (const line of text.split('\n')) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m) data[m[1]] = m[2].replace(/^"|"$/g, '');
    }
    return data;
  } catch {
    return {};
  }
}

function diskUsage(mount = '/') {
  try {
    const s = fs.statfsSync(mount);
    const total = s.blocks * s.bsize;
    const free = s.bavail * s.bsize;
    return { mount, totalBytes: total, freeBytes: free, usedBytes: total - free };
  } catch {
    return null;
  }
}

function networkInterfaces() {
  const result = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.internal) continue;
      result.push({ interface: name, family: a.family, address: a.address, mac: a.mac });
    }
  }
  return result;
}

function getServerDetails() {
  const release = readOsRelease();
  const cpus = os.cpus();
  return {
    hostname: os.hostname(),
    os: {
      name: release.PRETTY_NAME || `${os.type()} ${os.release()}`,
      platform: os.platform(),
      kernel: os.release(),
      arch: os.arch(),
    },
    cpu: {
      model: cpus[0] ? cpus[0].model : 'unknown',
      cores: cpus.length,
      loadAverage: os.loadavg().map((n) => Number(n.toFixed(2))),
    },
    memory: {
      totalBytes: os.totalmem(),
      freeBytes: os.freemem(),
      usedBytes: os.totalmem() - os.freemem(),
    },
    disk: diskUsage('/'),
    network: networkInterfaces(),
    uptimeSeconds: Math.floor(os.uptime()),
    nodeVersion: process.version,
    collectedAt: new Date().toISOString(),
  };
}

module.exports = { getServerDetails };
