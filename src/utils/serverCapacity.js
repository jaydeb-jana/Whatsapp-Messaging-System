const os = require('os');
const fs = require('fs');
const path = require('path');

const PER_ACCOUNT_RAM_MB = 120;
const PER_ACCOUNT_DISK_MB = 150;
const SINGLE_NODE_SAFE_CEILING = 50;

/**
 * Calculate how many WhatsApp accounts this host/server can safely link and run
 * concurrently based on CPU cores/clock speed, RAM capacity/availability, and disk space.
 *
 * @param {Object} [overrides] Optional overrides for testing different hardware profiles
 */
function calculateServerCapacity(overrides = {}) {
  const cpus = os.cpus() || [];
  const cpuCores = overrides.cpuCores ?? (cpus.length || 1);
  const rawCpuModel = overrides.cpuModel ?? (cpus[0]?.model || 'Server CPU');
  const cpuModel = rawCpuModel.replace(/\s+/g, ' ').trim();
  const rawSpeed = overrides.cpuSpeedMHz ?? (cpus[0]?.speed || 0);
  const cpuSpeedMHz = rawSpeed > 0 ? rawSpeed : 2200;
  const cpuSpeedGHz = Number((cpuSpeedMHz / 1000).toFixed(2));

  // CPU multiplier relative to a 2.2 GHz baseline vCPU
  const speedFactor = Math.max(0.6, Math.min(2.0, cpuSpeedMHz / 2200));
  const loadAvg1m = overrides.loadAvg1m ?? (os.loadavg()[0] || 0);
  const loadRatio = cpuCores > 0 ? loadAvg1m / cpuCores : 0;

  // Reduce CPU headroom slightly if host CPU is heavily loaded (> 75% sustained load)
  const loadHeadroom = loadRatio > 0.75 ? 0.75 : 0.85;
  const cpuSafeLimit = Math.max(1, Math.floor(cpuCores * 4 * speedFactor * loadHeadroom));

  // Memory (RAM) analysis
  const totalRamBytes = overrides.totalRamBytes ?? os.totalmem();
  const freeRamBytes = overrides.freeRamBytes ?? os.freemem();
  const totalRamMB = Math.max(256, Math.round(totalRamBytes / (1024 * 1024)));
  const freeRamMB = Math.max(64, Math.round(freeRamBytes / (1024 * 1024)));
  const totalRamGB = Number((totalRamMB / 1024).toFixed(2));
  const freeRamGB = Number((freeRamMB / 1024).toFixed(2));

  // Reserve baseline RAM for OS + Express + MongoDB WiredTiger
  const baseReserveMB = totalRamMB <= 1536
    ? Math.round(totalRamMB * 0.35)
    : Math.min(2048, Math.round(totalRamMB * 0.30)) + 256;

  const hostingBudgetMB = Math.max(120, totalRamMB - baseReserveMB);

  // Blend host capacity (40%) with live available RAM (60%)
  let effectiveSafeRamMB = Math.round(hostingBudgetMB * 0.40 + freeRamMB * 0.60);

  // Apply strict protection on low-memory containers or severe memory exhaustion
  if (totalRamMB <= 2048 || freeRamMB < 150) {
    effectiveSafeRamMB = Math.min(effectiveSafeRamMB, Math.max(140, Math.round(freeRamMB * 1.15)));
  }

  const ramSafeLimit = Math.max(1, Math.floor(effectiveSafeRamMB / PER_ACCOUNT_RAM_MB));

  // Disk storage analysis
  let freeDiskGB = 50;
  let totalDiskGB = 100;
  let diskSafeLimit = SINGLE_NODE_SAFE_CEILING;

  if (typeof overrides.freeDiskMB === 'number') {
    const freeDiskMB = Math.max(0, overrides.freeDiskMB);
    freeDiskGB = Number((freeDiskMB / 1024).toFixed(1));
    totalDiskGB = overrides.totalDiskGB ?? freeDiskGB;
    diskSafeLimit = freeDiskMB > 500
      ? Math.max(1, Math.floor((freeDiskMB - 500) / PER_ACCOUNT_DISK_MB))
      : 1;
  } else {
    try {
      const storageTarget = path.resolve(__dirname, '../../storage');
      const targetPath = fs.existsSync(storageTarget) ? storageTarget : process.cwd();
      const stats = fs.statfsSync(targetPath);
      const bsize = Number(stats.bsize || 4096);
      const freeDiskMB = Math.round((Number(stats.bavail || stats.bfree || 0) * bsize) / (1024 * 1024));
      const totalDiskMB = Math.round((Number(stats.blocks || 0) * bsize) / (1024 * 1024));
      freeDiskGB = Number((freeDiskMB / 1024).toFixed(1));
      totalDiskGB = Number((totalDiskMB / 1024).toFixed(1));
      diskSafeLimit = freeDiskMB > 500
        ? Math.max(1, Math.floor((freeDiskMB - 500) / PER_ACCOUNT_DISK_MB))
        : 1;
    } catch (diskErr) {
      // Fallback if statfsSync unavailable
      diskSafeLimit = SINGLE_NODE_SAFE_CEILING;
    }
  }

  // Final safe maximum is constrained by the tightest system resource + Node process cap
  const uncappedMin = Math.min(cpuSafeLimit, ramSafeLimit, diskSafeLimit);
  const safeMaxAccounts = Math.max(1, Math.min(uncappedMin, SINGLE_NODE_SAFE_CEILING));

  let limitingFactor = 'CPU Power';
  if (uncappedMin > SINGLE_NODE_SAFE_CEILING) {
    limitingFactor = 'Node Process Cap';
  } else if (safeMaxAccounts === ramSafeLimit && ramSafeLimit <= cpuSafeLimit && ramSafeLimit <= diskSafeLimit) {
    limitingFactor = 'Available Memory (RAM)';
  } else if (safeMaxAccounts === diskSafeLimit && diskSafeLimit < cpuSafeLimit) {
    limitingFactor = 'Disk Space';
  }

  let healthStatus = 'Optimal';
  if (freeRamMB < 350 || loadRatio > 0.85) {
    healthStatus = 'High Load';
  } else if (freeRamMB < 900 || loadRatio > 0.6) {
    healthStatus = 'Moderate';
  }

  return {
    safeMaxAccounts,
    limitingFactor,
    healthStatus,
    limits: {
      cpu: cpuSafeLimit,
      ram: ramSafeLimit,
      disk: diskSafeLimit,
      processCap: SINGLE_NODE_SAFE_CEILING
    },
    cpu: {
      cores: cpuCores,
      model: cpuModel,
      speedMHz: cpuSpeedMHz,
      speedGHz: cpuSpeedGHz,
      loadAvg1m: Number(loadAvg1m.toFixed(2))
    },
    memory: {
      totalMB: totalRamMB,
      freeMB: freeRamMB,
      totalGB: totalRamGB,
      freeGB: freeRamGB,
      usedPercent: Math.min(100, Math.round(((totalRamMB - freeRamMB) / totalRamMB) * 100)),
      perAccountBudgetMB: PER_ACCOUNT_RAM_MB
    },
    disk: {
      totalGB: totalDiskGB,
      freeGB: freeDiskGB
    },
    calculatedAt: new Date().toISOString()
  };
}

module.exports = {
  calculateServerCapacity,
  PER_ACCOUNT_RAM_MB,
  PER_ACCOUNT_DISK_MB,
  SINGLE_NODE_SAFE_CEILING
};
