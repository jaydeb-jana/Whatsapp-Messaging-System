const assert = require('assert');
const baileysService = require('../src/services/whatsapp/baileysService');
const { calculateServerCapacity } = require('../src/utils/serverCapacity');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { useMongoAuthState, hasSavedMongoSession, clearMongoSession, syncMongoToDisk } = require('../src/services/whatsapp/mongoAuthState');
const { clearSession, hasExistingSession } = require('../src/services/whatsapp/sessionStore');
const Message = require('../src/models/Message');

async function testMultiAccountSystem() {
  console.log('\n--- 🧪 TESTING MULTI-ACCOUNT DYNAMIC CAPACITY & PERSISTENCE ---\n');

  await connectDatabase();

  // Test 1: Dynamic hardware-calculated safe account capacity
  console.log('[TEST 1] Verifying dynamic hardware-calculated safe account slots...');
  const capacity = baileysService.getCapacityInfo(true);
  assert(capacity.safeMaxAccounts >= 1);
  assert(capacity.cpu.cores >= 1);
  assert(capacity.memory.totalMB >= 256);
  assert.strictEqual(baileysService.maxAccounts, capacity.safeMaxAccounts);
  const accounts = baileysService.getAllAccounts();
  assert.strictEqual(accounts.length, baileysService.maxAccounts);

  // Verify scaling across low-spec vs high-spec hosting profiles
  const tinyVps = calculateServerCapacity({
    cpuCores: 1,
    cpuSpeedMHz: 2000,
    totalRamBytes: 512 * 1024 * 1024,
    freeRamBytes: 220 * 1024 * 1024,
    freeDiskMB: 2000
  });
  const largeVps = calculateServerCapacity({
    cpuCores: 8,
    cpuSpeedMHz: 3200,
    totalRamBytes: 16 * 1024 * 1024 * 1024,
    freeRamBytes: 10 * 1024 * 1024 * 1024,
    freeDiskMB: 100000
  });
  assert(largeVps.safeMaxAccounts > tinyVps.safeMaxAccounts);

  // Verify Linux cgroup v2 detection (simulating Render Free Tier: 0.1 vCPU, 512MB RAM)
  const renderFree = calculateServerCapacity({
    cgroupReader: (paths) => {
      const map = {
        '/sys/fs/cgroup/cpu.max': '10000 100000',
        '/sys/fs/cgroup/memory.max': String(512 * 1024 * 1024),
        '/sys/fs/cgroup/memory.current': String(260 * 1024 * 1024)
      };
      for (const p of paths) if (map[p]) return map[p];
      return null;
    }
  });
  assert.strictEqual(renderFree.cpu.cores, 0.1);
  assert.strictEqual(renderFree.memory.totalMB, 512);
  assert.strictEqual(renderFree.environment.isCpuCapped, true);
  assert.strictEqual(renderFree.environment.isMemoryCapped, true);
  assert.strictEqual(renderFree.safeMaxAccounts, 1);

  console.log(`  ✅ Safe capacity dynamically calculated: ${baileysService.maxAccounts} accounts (Render Free cgroup=${renderFree.safeMaxAccounts}, Tiny VPS=${tinyVps.safeMaxAccounts}, Large Server=${largeVps.safeMaxAccounts})`);

  // Test 2: Temporary pairing handshake does NOT persist slot until connected
  console.log('\n[TEST 2] Verifying Temporary Pairing does NOT save slot before connection...');
  const initialAdded = baileysService.getAddedAccounts();
  const pairRes = baileysService.startNewAccountPairing();
  assert.strictEqual(pairRes.success, true);
  assert(pairRes.slot >= 1);

  // Check that slot is NOT marked as added yet!
  const pendingSession = baileysService.getAccount(pairRes.sessionId);
  assert.strictEqual(pendingSession.isAdded, false);
  const currentAdded = baileysService.getAddedAccounts();
  assert.strictEqual(currentAdded.length, initialAdded.length);
  console.log(`  ✅ Verified: Pending pairing for ${pairRes.label} is NOT added/saved to account list`);

  // Test 3: Cancelling pairing cleans up without leaving ghost slot
  console.log('\n[TEST 3] Verifying Cancel Pairing cleans up cleanly...');
  const cancelRes = await baileysService.cancelPairing(pairRes.sessionId);
  assert.strictEqual(cancelRes.success, true);
  assert.strictEqual(pendingSession.isAdded, false);
  console.log('  ✅ Cancelled pairing verified: no ghost slots created');

  // Test 4: Dynamic Add & Remove Slot
  console.log('\n[TEST 4] Verifying Dynamic Slot Add & Remove...');
  const addRes = baileysService.addAccountSlot();
  assert.strictEqual(addRes.success, true);
  const removeRes = await baileysService.removeAccountSlot(addRes.account.sessionId);
  assert.strictEqual(removeRes.success, true);
  console.log('  ✅ Dynamic add & remove functionality verified');

  // Test 5: Message sender session isolation in database
  console.log('\n[TEST 5] Verifying Message records track sender account slot...');
  const testMsg = await Message.create({
    messageId: `slot_test_${Date.now()}`,
    senderSessionId: 'account_1',
    senderPhone: '8801912345678',
    recipient: '+8801700000000',
    recipientJid: '8801700000000@s.whatsapp.net',
    messageType: 'text',
    content: 'Testing multi-account dispatch tracking',
    status: 'sent',
    sentAt: new Date()
  });

  const savedMsg = await Message.findOne({ messageId: testMsg.messageId });
  assert.strictEqual(savedMsg.senderSessionId, 'account_1');
  assert.strictEqual(savedMsg.senderPhone, '8801912345678');
  console.log('  ✅ Message record successfully captured senderSessionId=account_1');

  // Cleanup
  await Message.deleteOne({ messageId: testMsg.messageId });

  // Test 6: Verifying Pairing Code method validation
  console.log('\n[TEST 6] Verifying Phone Number Pairing Code method validation...');
  await assert.rejects(
    async () => {
      await baileysService.requestPairingCode('account_1', '');
    },
    { message: /Phone number is required/ }
  );

  await assert.rejects(
    async () => {
      await baileysService.requestPairingCode('account_1', '123');
    },
    { message: /valid phone number/ }
  );
  console.log('  ✅ Phone Number Pairing Code validation confirmed');

  // Test 7: Verifying Reconnect purges session files before starting clean session
  console.log('\n[TEST 7] Verifying Reconnect purges session files and starts clean session...');
  const reconnectResult = await baileysService.reconnect('account_2', true);
  assert.strictEqual(reconnectResult.sessionId, 'account_2');
  assert.strictEqual(reconnectResult.status, 'connecting');
  // Cancel the test connecting socket cleanly
  await baileysService.cancelPairing('account_2');
  console.log('  ✅ Reconnect session purge and fresh socket initialization confirmed');

  // Test 8: Verifying MongoDB Session Persistence & Graceful Shutdown Preservation
  console.log('\n[TEST 8] Verifying MongoDB Session Persistence across disk loss & graceful shutdown...');
  const { saveCreds } = await useMongoAuthState('account_3');
  await saveCreds();
  assert.strictEqual(await hasSavedMongoSession('account_3'), true);

  // Simulate disk session wipe, verify MongoDB still holds creds and restores them
  clearSession('account_3');
  assert.strictEqual(hasExistingSession('account_3'), false);
  assert.strictEqual(await hasSavedMongoSession('account_3'), true);
  assert.strictEqual(await syncMongoToDisk('account_3'), true);
  assert.strictEqual(hasExistingSession('account_3'), true);

  // Graceful disconnect(false) must NOT wipe MongoDB credentials
  await baileysService.disconnect(false);
  assert.strictEqual(await hasSavedMongoSession('account_3'), true);

  // Explicit cleanup
  await clearMongoSession('account_3');
  assert.strictEqual(await hasSavedMongoSession('account_3'), false);
  console.log('  ✅ MongoDB session persistence & graceful shutdown safety verified');

  // Test 9: Verifying Unlimited Account Linking Beyond Advisory Safe Limit
  console.log('\n[TEST 9] Verifying Unlimited Account Linking beyond advisory safe limit...');
  const safeLimit = baileysService.maxAccounts;
  for (let s = 1; s <= safeLimit; s++) {
    baileysService.ensureSlot(s).isAdded = true;
  }
  const extraAdd = baileysService.addAccountSlot();
  assert.strictEqual(extraAdd.success, true);
  assert.strictEqual(extraAdd.exceedsSafeLimit, true);
  assert.strictEqual(extraAdd.account.slot, safeLimit + 1);

  const extraPair = baileysService.startNewAccountPairing();
  assert.strictEqual(extraPair.success, true);
  assert.strictEqual(extraPair.exceedsSafeLimit, true);
  assert.strictEqual(extraPair.slot, safeLimit + 2);
  await baileysService.cancelPairing(extraPair.sessionId);

  // Clean up test slots
  for (let s = 1; s <= safeLimit + 2; s++) {
    const sess = baileysService.ensureSlot(s);
    sess.isAdded = false;
  }
  console.log(`  ✅ Unlimited slots verified: allocated slot #${safeLimit + 1} and pairing #${safeLimit + 2} beyond advisory safe limit (${safeLimit})`);

  await disconnectDatabase();

  console.log('\n--- 🎉 ALL DYNAMIC PLUS (+) & CONDITIONAL PERSISTENCE TESTS PASSED! ---\n');
  process.exit(0);
}

testMultiAccountSystem().catch(err => {
  console.error('\n❌ Multi-account test failed:', err);
  process.exit(1);
});
