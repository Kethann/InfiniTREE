import * as filesystem from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateTreeShares } from './tree-sharing.mjs';
import FamilyHistory from './family-history.js';

export function validateCircleDatabase(database) {
  if (!database || database.version !== 1 || !['users','sessions','families','invites'].every(key => Array.isArray(database[key]))) throw new Error('Unsupported circle data.');
  const identifiers = records => {
    const found = new Set();
    for (const record of records) {
      if (!record || typeof record.id !== 'string' || !record.id || found.has(record.id)) throw new Error('Invalid or duplicate record identifier.');
      found.add(record.id);
    }
    return found;
  };
  const users = identifiers(database.users);
  const families = identifiers(database.families);
  identifiers(database.invites);
  const emails = new Set();
  for (const user of database.users) {
    if (typeof user.email !== 'string' || emails.has(user.email) || typeof user.salt !== 'string' || !user.salt || !/^[a-f0-9]{128}$/.test(user.hash)) throw new Error('Invalid account data.');
    emails.add(user.email);
  }
  for (const session of database.sessions) {
    if (!session || !users.has(session.userId) || !/^[a-f0-9]{64}$/.test(session.hash) || typeof session.csrf !== 'string' || !Number.isFinite(session.expiresAt)) throw new Error('Invalid session data.');
  }
  for (const family of database.families) {
    if (!users.has(family.ownerId) || !['members','people','links','posts','events'].every(key => Array.isArray(family[key]))) throw new Error('Invalid family data.');
    const people = identifiers(family.people);
    const members = new Set();
    for (const member of family.members) {
      if (!users.has(member.userId) || members.has(member.userId) || (member.personId && !people.has(member.personId))) throw new Error('Invalid family membership.');
      members.add(member.userId);
    }
    if (!members.has(family.ownerId)) throw new Error('Family owner is missing.');
    FamilyHistory.validateEntries(family.history === undefined ? [] : family.history);
    for (const entry of family.history || []) {
      if (!users.has(entry.authorId) || !Number.isSafeInteger(entry.revision) || entry.revision < 1) throw new Error('Invalid family-history author or revision.');
    }
    for (const link of family.links) {
      if (!people.has(link.from) || !people.has(link.to)) throw new Error('Invalid family connection.');
      if (link.description !== undefined && (typeof link.description !== 'string' || link.description.length>2000)) throw new Error('Invalid relationship description.');
      if (link.kind !== undefined && (link.type !== 'parent' || !['birth','adoptive','step'].includes(link.kind))) throw new Error('Invalid parent relationship type.');
      if (link.union !== undefined && (link.type !== 'partner' || !['partner','married'].includes(link.union))) throw new Error('Invalid partnership record.');
    }
    for (const record of [...family.posts,...family.events]) {
      if (!users.has(record.authorId) || (record.audience !== undefined && !['family','selected','private'].includes(record.audience)) || (record.audience === 'selected' && !Array.isArray(record.recipients))) throw new Error('Invalid shared record.');
    }
    for (const post of family.posts) if (!Array.isArray(post.comments) || !Array.isArray(post.likes)) throw new Error('Invalid family post.');
    for (const event of family.events) if (!Array.isArray(event.responses)) throw new Error('Invalid family occasion.');
  }
  for (const invite of database.invites) if (!families.has(invite.familyId)) throw new Error('Invalid invitation family.');
  validateTreeShares(database);
  return database;
}

export async function openCircleStorage(dataDir, { io = filesystem } = {}) {
  await io.mkdir(dataDir, {recursive:true,mode:0o700});
  const filename = path.join(dataDir,'circles.json');
  const lockname = path.join(dataDir,'circles.lock');
  const backupDir = path.join(dataDir,'backups');
  let lock;
  try { lock = await io.open(lockname,'wx',0o600); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('Circle storage is locked. Stop the other server first. After a crash, verify no server uses this directory before removing circles.lock.');
    throw error;
  }
  let closed = false;
  const release = async () => {
    await lock.close();
    await io.unlink(lockname);
  };
  const atomicWrite = async (target, contents) => {
    const temporary = target + '.' + randomUUID() + '.tmp';
    let handle;
    try {
      handle = await io.open(temporary,'wx',0o600);
      await handle.writeFile(contents,'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      await io.rename(temporary,target);
    } finally {
      if (handle) await handle.close().catch(() => {});
      await io.unlink(temporary).catch(() => {});
    }
  };
  const backupNames = async () => (await io.readdir(backupDir)).filter(name => /^circles-\d+-[a-f0-9-]+\.json$/.test(name)).sort();
  let current;
  let original;
  let backupClock = 0;
  let queue = Promise.resolve();
  try {
    await lock.writeFile(JSON.stringify({pid:process.pid,createdAt:new Date().toISOString()}));
    await lock.sync();
    await io.mkdir(backupDir,{recursive:true,mode:0o700});
    const existingBackups = await backupNames();
    backupClock = Number(existingBackups.at(-1)?.split('-')[1] || 0);
    try { original = await io.readFile(filename,'utf8'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      if (existingBackups.length) throw new Error('The primary database is missing but recovery copies exist. Restore a verified copy; a blank database will not be created.');
      original = JSON.stringify({version:1,users:[],sessions:[],families:[],invites:[]});
      await atomicWrite(filename,original);
    }
    current = validateCircleDatabase(JSON.parse(original));
  } catch (error) {
    await release();
    throw new Error('Circle data could not be opened. Existing data has not been replaced: ' + error.message);
  }
  return {
    read: () => structuredClone(current),
    write(next) {
      if (closed) return Promise.reject(new Error('Circle storage is closed.'));
      const candidate = structuredClone(next);
      const task = queue.then(async () => {
        validateCircleDatabase(candidate);
        const saved = JSON.stringify(candidate);
        if (await io.readFile(filename,'utf8') !== original) throw new Error('Circle data changed outside this server. Restart after reviewing the files; no data was overwritten.');
        backupClock = Math.max(Date.now(),backupClock + 1);
        const backup = path.join(backupDir,'circles-' + backupClock + '-' + randomUUID() + '.json');
        await atomicWrite(backup,original);
        await atomicWrite(filename,saved);
        original = saved;
        current = candidate;
        try {
          const names = await backupNames();
          for (const name of names.slice(0,Math.max(0,names.length - 10))) await io.unlink(path.join(backupDir,name));
        } catch (error) { console.warn('Circle backup cleanup failed:',error.message); }
      });
      queue = task.catch(() => {});
      return task;
    },
    async close() {
      if (closed) return;
      closed = true;
      await queue;
      await release();
    }
  };
}
