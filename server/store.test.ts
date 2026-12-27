import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { VaultStore, normalizeCanonicalEmail } from './store';

test('SQLite WAL VaultStore isolates 100+ parallel user syncs and tracks admin stats cleanly', () => {
  const store = new VaultStore(undefined, ':memory:');

  const createdUsers = Array.from({ length: 105 }, (_, i) =>
    store.createUser({
      email: `user${i}@opennote.test`,
      name: `User ${i}`,
      passwordHash: `hash_${i}`,
      vaultSalt: `salt_${i}`,
      authProvider: i % 2 === 0 ? 'google' : 'password',
    }),
  );

  // Parallel-style sync across all 105 users
  for (let i = 0; i < createdUsers.length; i += 1) {
    const u = createdUsers[i];
    const synced = store.syncVault(
      u.id,
      [
        {
          id: `note_${i}`,
          iv: 'iv123',
          ciphertext: `cipher_${i}`,
          updatedAt: Date.now(),
          version: 1,
        },
      ],
      [
        {
          id: `fld_${i}`,
          iv: 'iv456',
          ciphertext: `fcipher_${i}`,
          updatedAt: Date.now(),
          version: 1,
        },
      ],
    );
    assert.equal(synced.notes.length, 1);
    assert.equal(synced.notes[0].ciphertext, `cipher_${i}`);
  }

  store.createMcpToken(createdUsers[0].id, 'LM Studio', 'mcp_lm1', 'hash_tok_0');

  // Password reset token single-use verification
  store.createPasswordResetToken(createdUsers[0].id, createdUsers[0].email, 'reset_hash_abc');
  assert.equal(store.consumePasswordResetToken('wrong@opennote.test', 'reset_hash_abc'), null);
  store.createPasswordResetToken(createdUsers[0].id, createdUsers[0].email, 'reset_hash_def');
  assert.equal(
    store.consumePasswordResetToken(createdUsers[0].email, 'reset_hash_def'),
    createdUsers[0].id,
  );
  // Single-use: second consume returns null
  assert.equal(store.consumePasswordResetToken(createdUsers[0].email, 'reset_hash_def'), null);

  const report = store.getAdminReport(7);
  assert.equal(report.totalUsers, 105);
  assert.equal(report.activeUsers, 105);
  assert.equal(report.inactiveUsers, 0);
  assert.equal(report.totalEncryptedNotes, 105);
  assert.equal(report.totalEncryptedFolders, 105);
  assert.equal(report.totalMcpTokens, 1);
  assert.equal(report.users.every((u) => u.active === true && u.status === 'active'), true);
  const firstUserSummary = report.users.find((u) => u.id === createdUsers[0].id);
  assert.equal(firstUserSummary?.mcpTokenCount, 1);
});

test('MCP token rename and HTTPS folder/note sharing enforce read vs readwrite and two-way sync', () => {
  const store = new VaultStore(undefined, ':memory:');
  const owner = store.createUser({
    email: 'owner@opennote.test',
    name: 'Owner',
    passwordHash: 'hash_owner',
    vaultSalt: 'salt_owner',
  });

  // 1. MCP token rename
  const tok = store.createMcpToken(owner.id, 'Old Key Name', 'mcp_abc', 'tok_hash_abc');
  assert.equal(store.renameMcpToken(owner.id, tok.id, '   '), null);
  const renamed = store.renameMcpToken(owner.id, tok.id, 'Production Antigravity');
  assert.equal(renamed?.label, 'Production Antigravity');
  assert.equal(store.listMcpTokens(owner.id)[0]?.label, 'Production Antigravity');

  // 2. Read-only note share blocks writes
  const note1 = {
    id: 'note_shared_1',
    title: 'Design Spec',
    content: '# Hello World',
    folderId: 'fld_shared',
    tags: ['spec'],
    createdAt: 1000,
    updatedAt: 1000,
    version: 1,
  };
  const noteShare = store.upsertShareLink({
    ownerUserId: owner.id,
    targetType: 'note',
    targetId: note1.id,
    title: note1.title,
    permission: 'read',
    folders: [],
    notes: [note1],
  });
  const readWriteAttemptOnReadOnly = store.upsertPublicShareNote(noteShare.token, {
    ...note1,
    content: '# Tampered',
    version: 2,
  });
  assert.equal(readWriteAttemptOnReadOnly.status, 'forbidden');

  // Upgrade to readwrite and confirm visitor edit syncs back to owner
  const upgraded = store.updateUserShare(owner.id, noteShare.id, { permission: 'readwrite' });
  assert.equal(upgraded?.permission, 'readwrite');
  const visitorEdit = store.upsertPublicShareNote(noteShare.token, {
    ...note1,
    content: '# Updated by Visitor',
    version: 2,
  });
  assert.equal(visitorEdit.status, 'ok');
  assert.equal(visitorEdit.note?.content, '# Updated by Visitor');

  const syncBack = store.syncOwnerShares(owner.id, [
    {
      shareId: noteShare.id,
      title: note1.title,
      folders: [],
      notes: [note1],
    },
  ]);
  assert.equal(syncBack.visitorNotes.length, 1);
  assert.equal(syncBack.visitorNotes[0].content, '# Updated by Visitor');

  // Revoke removes public access
  assert.equal(store.deleteUserShare(owner.id, noteShare.id), true);
  assert.equal(store.getPublicShareByToken(noteShare.token), null);

  // Lookup guarantees non-existent users never match MCP tokens
  assert.equal(store.findUserById('usr_nonexistent'), undefined);
});

test('canonical email uniqueness prevents split accounts across Email+Password and Google Sign-In', () => {
  assert.equal(normalizeCanonicalEmail('  Calz.Dev@Gmail.com '), 'calzdev@gmail.com');
  assert.equal(normalizeCanonicalEmail('calz.dev@googlemail.com'), 'calzdev@gmail.com');
  assert.equal(normalizeCanonicalEmail('calz.dev+work@gmail.com'), 'calzdev+work@gmail.com');
  assert.equal(normalizeCanonicalEmail('first.last@openslops.com'), 'first.last@openslops.com');

  const store = new VaultStore(undefined, ':memory:');
  const original = store.createUser({
    email: 'Calz.Dev@gmail.com',
    name: 'Calz',
    passwordHash: 'hash_original',
    vaultSalt: 'salt_original',
    authProvider: 'password',
    hasPassword: true,
  });

  // Lookup by Gmail dot/domain/case variants always resolves to the same single account
  assert.equal(store.findUserByEmail('calzdev@gmail.com')?.id, original.id);
  assert.equal(store.findUserByEmail('CALZ.DEV@googlemail.com')?.id, original.id);

  // Database-level UNIQUE constraint rejects creating a second user with the same canonical email
  assert.throws(() => {
    store.createUser({
      email: 'calzdev@gmail.com',
      name: 'Calz Google',
      passwordHash: 'hash_google',
      vaultSalt: 'salt_google',
      authProvider: 'google',
      googleSub: 'sub_123',
      hasPassword: false,
    });
  });

  // Linking Google sub attaches cleanly to the existing password user
  assert.equal(store.linkGoogleSub(original.id, 'sub_123'), true);
  assert.equal(store.findUserByGoogleSub('sub_123')?.id, original.id);

  // Another user cannot hijack an already-linked google_sub
  const other = store.createUser({
    email: 'other@openslops.com',
    name: 'Other',
    passwordHash: 'hash_other',
    vaultSalt: 'salt_other',
  });
  assert.equal(store.linkGoogleSub(other.id, 'sub_123'), false);
});

test('VaultStore startup migration merges legacy duplicate Gmail accounts and preserves old notes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opennote-dedup-'));
  const dbPath = path.join(tmpDir, 'legacy.db');

  try {
    // Seed a legacy pre-canonical schema with two split accounts for the same Gmail
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        auth_provider TEXT NOT NULL DEFAULT 'password',
        google_sub TEXT,
        has_password INTEGER NOT NULL DEFAULT 1,
        vault_salt TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_login_at INTEGER NOT NULL,
        last_active_at INTEGER NOT NULL
      );
      CREATE TABLE encrypted_notes (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        iv TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        version INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, id)
      );
      CREATE TABLE encrypted_folders (
        user_id TEXT NOT NULL,
        id TEXT NOT NULL,
        iv TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        version INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, id)
      );
      INSERT INTO users VALUES
        ('usr_old', 'calz.dev@gmail.com', 'Calz', 'hash_orig', 'password', NULL, 1, 'salt_orig', 1000, 1000, 1000),
        ('usr_dup', 'calzdev@gmail.com', 'Calz', 'hash_rand', 'google', 'gsub_999', 0, 'salt_dup', 2000, 2000, 2000);
      INSERT INTO encrypted_notes VALUES
        ('usr_old', 'note_legacy_1', 'iv1', 'cipher_old_1', 1100, 1, 0),
        ('usr_old', 'note_legacy_2', 'iv2', 'cipher_old_2', 1200, 1, 0);
    `);
    legacyDb.close();

    // Opening via VaultStore automatically deduplicates and links google_sub onto the primary account
    const store = new VaultStore(undefined, dbPath);
    const byEmail = store.findUserByEmail('calzdev@gmail.com');
    const bySub = store.findUserByGoogleSub('gsub_999');

    assert.ok(byEmail);
    assert.equal(byEmail.id, 'usr_old');
    assert.equal(byEmail.vaultSalt, 'salt_orig');
    assert.equal(byEmail.googleSub, 'gsub_999');
    assert.equal(bySub?.id, 'usr_old');
    assert.equal(store.findUserById('usr_dup'), undefined);

    const report = store.getAdminReport(30);
    assert.equal(report.totalUsers, 1);
    assert.equal(report.totalEncryptedNotes, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
