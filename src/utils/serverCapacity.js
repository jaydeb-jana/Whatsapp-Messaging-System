const os = require('os');
const fs = require('fs');
const path = require('path');

const PER_ACCOUNT_RAM_MB = 120;
const PER_ACCOUNT_DISK_MB = 150;
const SINGLE_NODE_SAFE_CEILING = 50;
const UNLIMITED_CGROUP_BYTES = 1e15; // ~1 PB sentinel used by cgroups v1 when uncapped

function readTrimmedFile(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8').trim();
    }
  } catch (err) {
    // ignore permission or missing cgroup file
  }
  return null;
}

function readFirstExisting(paths) {
  for (const p of paths) {
    const val = readTrimmedFile(p);
    if (val !== null) return val;
  }
  return null;
}

/**
 * Inspect Linux cgroups (v2 & v1) and Node's constrainedMemory API to detect
 * real container CPU and RAM quotas on cloud platforms (Render, Docker, K8s, Railway, Fly).
 */
function detectContainerQuotas(hostTotalRamBytes, reader = readFirstExisting) {
  let cpuQuotaCores = null;
  let memoryLimitBytes = null;
  let memoryUsedBytes = null;
  let quotaSource = null;

  // 1. CPU Quota: cgroup v2 (/sys/fs/cgroup/cpu.max) -> "<quota> <period>" or "max <period>"
  const cpuMaxRaw = reader(['/sys/fs/cgroup/cpu.max']);
  if (cpuMaxRaw) {
    const [quotaStr, periodStr] = cpuMaxRaw.split(/\s+/);
    const quota = Number(quotaStr);
    const period = Number(periodStr) || 100000;
    if (quotaStr !== 'max' && Number.isFinite(quota) && quota > 0 && period > 0) {
      cpuQuotaCores = Number((quota / period).toFixed(2));
      quotaSource = 'cgroup-v2';
    }
  }

  // Fallback CPU Quota: cgroup v1 (cpu.cfs_quota_us / cpu.cfs_period_us)
  if (cpuQuotaCores === null) {
    const quotaV1Raw = reader([
      '/sys/fs/cgroup/cpu/cpu.cfs_quota_us',
      '/sys/fs/cgroup/cpu,cpuacct/cpu.cfs_quota_us'
    ]);
    const periodV1Raw = reader([
      '/sys/fs/cgroup/cpu/cpu.cfs_period_us',
      '/sys/fs/cgroup/cpu,cpuacct/cpu.cfs_period_us'
    ]);
    const quotaV1 = Number(quotaV1Raw);
    const periodV1 = Number(periodV1Raw) || 100000;
    if (Number.isFinite(quotaV1) && quotaV1 > 0 && periodV1 > 0) {
      cpuQuotaCores = Number((quotaV1 / periodV1).toFixed(2));
      quotaSource = 'cgroup-v1';
    }
  }

  // 2. Memory Limit: cgroup v2 (/sys/fs/cgroup/memory.max)
  const memMaxV2Raw = reader(['/sys/fs/cgroup/memory.max']);
  if (memMaxV2Raw && memMaxV2Raw !== 'max') {
    const limit = Number(memMaxV2Raw);
    if (Number.isFinite(limit) && limit > 0 && limit < hostTotalRamBytes) {
      memoryLimitBytes = limit;
      quotaSource = quotaSource || 'cgroup-v2';
    }
  }

  // Fallback Memory Limit: cgroup v1 (memory.limit_in_bytes)
  if (memoryLimitBytes === null) {
    const memLimitV1Raw = reader([
      '/sys/fs/cgroup/memory/memory.limit_in_bytes',
      '/sys/fs/cgroup/memory.limit_in_bytes'
    ]);
    const limitV1 = Number(memLimitV1Raw);
    if (
      Number.isFinite(limitV1) &&
      limitV1 > 0 &&
      limitV1 < UNLIMITED_CGROUP_BYTES &&
      limitV1 < hostTotalRamBytes
    ) {
      memoryLimitBytes = limitV1;
      quotaSource = quotaSource || 'cgroup-v1';
    }
  }

  // Fallback Memory Limit: Node.js built-in process.constrainedMemory()
  if (memoryLimitBytes === null && typeof process.constrainedMemory === 'function') {
    const constrained = process.constrainedMemory();
    if (constrained && constrained > 0 && constrained < hostTotalRamBytes) {
      memoryLimitBytes = constrained;
      quotaSource = quotaSource || 'node-constrained';
    }
  }

  // 3. Container Memory Usage (working set excluding inactive file cache when available)
  if (memoryLimitBytes !== null) {
    const memCurrentRaw = reader([
      '/sys/fs/cgroup/memory.current',
      '/sys/fs/cgroup/memory/memory.usage_in_bytes'
    ]);
    let currentBytes = Number(memCurrentRaw);

    if (Number.isFinite(currentBytes) && currentBytes > 0) {
      const memStatRaw = reader([
        '/sys/fs/cgroup/memory.stat',
        '/sys/fs/cgroup/memory/memory.stat'
      ]);
      if (memStatRaw) {
        const match = /^(?:inactive_file|total_inactive_file)\s+(\d+)/m.exec(memStatRaw);
        if (match) {
          const inactiveFile = Number(match[1]);
          if (Number.isFinite(inactiveFile) && inactiveFile < currentBytes) {
            currentBytes -= inactiveFile;
          }
        }
      }
      memoryUsedBytes = currentBytes;
    } else {
      memoryUsedBytes = process.memoryUsage().rss;
    }
  }

  const isRender = process.env.RENDER === 'true' || Boolean(process.env.RENDER_SERVICE_ID);
  let hasDockerEnv = false;
  try {
    hasDockerEnv = fs.existsSync('/.dockerenv');
  } catch (e) {}

  const isContainer = cpuQuotaCores !== null || memoryLimitBytes !== null || isRender || hasDockerEnv;

  return {
    isContainer,
    isRender,
    quotaSource,
    cpuQuotaCores,
    memoryLimitBytes,
    memoryUsedBytes
  };
}

/**
 * Calculate how many WhatsApp accounts this host/server can safely link and run
 * concurrently based on container/host CPU cores/clock speed, RAM capacity/availability,
 * and disk space.
 *
 * @param {Object} [overrides] Optional overrides for testing different hardware/container profiles
 */
function calculateServerCapacity(overrides = {}) {
  const hostTotalRamBytes = overrides.totalRamBytes ?? os.totalmem();
  const hostFreeRamBytes = overrides.freeRamBytes ?? os.freemem();

  const container = overrides.cgroupReader
    ? detectContainerQuotas(hostTotalRamBytes, overrides.cgroupReader)
    : (overrides.cpuCores || overrides.totalRamBytes ? { isContainer: false, isRender: false, quotaSource: null, cpuQuotaCores: null, memoryLimitBytes: null, memoryUsedBytes: null } : detectContainerQuotas(hostTotalRamBytes));

  const cpus = os.cpus() || [];
  const hostCpuCores = cpus.length || 1;
  const cpuCores = overrides.cpuCores ?? container.cpuQuotaCores ?? hostCpuCores;
  const isCpuCapped = container.cpuQuotaCores !== null && overrides.cpuCores === undefined;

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

  // Memory (RAM) analysis (prefers container cgroup quota over shared host RAM!)
  const isMemoryCapped = container.memoryLimitBytes !== null && overrides.totalRamBytes === undefined;
  const totalRamBytes = isMemoryCapped ? container.memoryLimitBytes : hostTotalRamBytes;
  const freeRamBytes = isMemoryCapped
    ? Math.max(32 * 1024 * 1024, container.memoryLimitBytes - (container.memoryUsedBytes || process.memoryUsage().rss))
    : hostFreeRamBytes;

  const totalRamMB = Math.max(256, Math.round(totalRamBytes / (1024 * 1024)));
  const freeRamMB = Math.max(32, Math.round(freeRamBytes / (1024 * 1024)));
  const totalRamGB = Number((totalRamMB / 1024).toFixed(2));
  const freeRamGB = Number((freeRamMB / 1024).toFixed(2));

  // Reserve baseline RAM for OS + Express + MongoDB WiredTiger
  const baseReserveMB = totalRamMB <= 1536
    ? Math.round(totalRamMB * 0.35)
    : Math.min(2048, Math.round(totalRamMB * 0.30)) + 256;

  const hostingBudgetMB = Math.max(120, totalRamMB - baseReserveMB);

  // Blend host capacity (40%) with live available RAM (60%)
  let effectiveSafeRamMB = Math.round(hostingBudgetMB * 0.40 + freeRamMB * 0.60);

  // Apply strict protection on low-memory containers (<= 2GB) or severe memory exhaustion
  if (totalRamMB <= 2048 || freeRamMB < 150) {
    effectiveSafeRamMB = Math.min(effectiveSafeRamMB, Math.max(120, Math.round(freeRamMB * 1.15)));
  }

  const ramSafeLimit = Math.max(1, Math.floor(effectiveSafeRamMB / PER_ACCOUNT_RAM_MB));

  // Disk storage analysis
  let freeDiskGB = 50;
  let totalDiskGB = 100;
  let diskSafeLimit = SINGLE_NODE_SAFE_CEILING;
  let isSharedCloudDisk = false;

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

      // Cloud containers like Render expose shared AWS host overlayfs sizes (100+ GB)
      if (container.isContainer && container.isRender) {
        isSharedCloudDisk = true;
      }
    } catch (diskErr) {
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
    limitingFactor = isMemoryCapped ? 'Container RAM Limit' : 'Available Memory (RAM)';
  } else if (safeMaxAccounts === cpuSafeLimit && isCpuCapped) {
    limitingFactor = 'Container vCPU Quota';
  } else if (safeMaxAccounts === diskSafeLimit && diskSafeLimit < cpuSafeLimit) {
    limitingFactor = 'Disk Space';
  }

  let healthStatus = 'Optimal';
  if (freeRamMB < 200 || (totalRamMB > 2048 && freeRamMB < 350) || loadRatio > 0.85) {
    healthStatus = 'High Load';
  } else if (freeRamMB < 900 || loadRatio > 0.6) {
    healthStatus = 'Moderate';
  }

  return {
    safeMaxAccounts,
    limitingFactor,
    healthStatus,
    environment: {
      isContainer: container.isContainer,
      isRender: container.isRender,
      quotaSource: container.quotaSource,
      isCpuCapped,
      isMemoryCapped,
      isSharedCloudDisk
    },
    limits: {
      cpu: cpuSafeLimit,
      ram: ramSafeLimit,
      disk: diskSafeLimit,
      processCap: SINGLE_NODE_SAFE_CEILING
    },
    cpu: {
      cores: cpuCores,
      hostCores: hostCpuCores,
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
  detectContainerQuotas,
  PER_ACCOUNT_RAM_MB,
  PER_ACCOUNT_DISK_MB,
  SINGLE_NODE_SAFE_CEILING
};
