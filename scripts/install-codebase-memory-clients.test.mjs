import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { parseConfig, migrateOpenCode, setOpenCodeTimeout, fileEditor, configureOpenCode, renderPiExtension } from './codebase-memory-config.mjs';
import { TASK_TOOLS } from './codebase-memory-client.mjs';

test('[CBM-JSONC] migration preserves first, middle, last and nested configurations', () => {
  const target = 'codebase-memory-mcp';
  for (const position of [0, 1, 2]) {
    const entries = [['one', { command: ['one'] }], ['two', { command: ['two'] }]];
    entries.splice(position, 0, [target, { type: 'local', environment: { CBM: 'value', nested: { enabled: true } }, command: ['node', 'old'] }]);
    const before = { mcp: Object.fromEntries(entries), unrelated: { servers: ['keep'] } };
    const after = JSON.parse(migrateOpenCode(JSON.stringify(before)));
    delete before.mcp[target];
    assert.deepEqual(after, before);
  }
  const jsonc = `// retained header\n{ "mcp": { /* server one */ "one": {"command":["one"]},\n"codebase-memory-mcp":{"environment":{"nested":{"x":1}}},\n/* retained server two */ "two":{"command":["two"]}, }, "other":true, }`;
  const migrated = migrateOpenCode(jsonc);
  assert.ok(migrated.includes('// retained header'));
  assert.ok(migrated.includes('/* retained server two */'));
  assert.deepEqual(parseConfig(migrated).mcp, { one: { command: ['one'] }, two: { command: ['two'] } });
  const both = '{"mcp":{"codebase-memory-mcp":{"command":["legacy"]},"servers":{"codebase-memory-mcp":{"command":["current"]},"other":{"command":["other"]}}}}';
  assert.deepEqual(parseConfig(migrateOpenCode(both)).mcp.servers, parseConfig(both).mcp.servers);
  const timeout = setOpenCodeTimeout('// keep\n'+migrateOpenCode(both));
  assert.ok(timeout.includes('// keep'));
  assert.deepEqual(parseConfig(timeout).mcp.servers['codebase-memory-mcp'].timeout, { startup:120000, request:120000 });
  assert.throws(() => migrateOpenCode('{"mcp": { broken } }'), /valid JSONC/);
});

test('[CBM-BACKUP] original bytes survive migration, native CLI and timeout writes or failure', () => {
  const base = path.resolve('.tmp'); mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(path.join(base, 'cbm-backup-test-'));
  try {
    for (const legacy of [true, false]) for (const fail of [true, false]) {
      const scenario = path.join(dir, `${legacy}-${fail}`); mkdirSync(scenario);
      const backups = path.join(scenario, 'backup'); mkdirSync(backups);
      const file = path.join(scenario, 'opencode.jsonc');
      const bytes = Buffer.from('// 原始配置\r\n'+JSON.stringify({ mcp: legacy ? { 'codebase-memory-mcp': { command: ['old'], environment: { x: 1 } } } : { servers: { 'codebase-memory-mcp': { command:['old'] } } } })+'\r\n');
      writeFileSync(file, bytes);
      const editor = fileEditor(backups);
      const add = () => {
        assert.deepEqual(readFileSync(path.join(backups,readdirSync(backups)[0])), bytes, 'backup precedes native mutation');
        writeFileSync(file, '{"mcp":{"servers":{"codebase-memory-mcp":{"command":["new"]}}}}');
        if (fail) throw new Error('native CLI failure');
      };
      if (fail) assert.throws(() => configureOpenCode(file,editor,add), /native CLI failure/);
      else configureOpenCode(file,editor,add);
      editor.update(file, text => text+'\n');
      assert.equal(readdirSync(backups).length,1);
      assert.deepEqual(readFileSync(path.join(backups,readdirSync(backups)[0])),bytes);
    }
    const file = path.join(dir,'invalid.jsonc'); writeFileSync(file,'{ broken');
    const backups = path.join(dir,'invalid-backup'); mkdirSync(backups);
    let called = false;
    assert.throws(()=>configureOpenCode(file,fileEditor(backups),()=>called=true),/valid JSONC/);
    assert.equal(called,false); assert.equal(readFileSync(file,'utf8'),'{ broken');
  } finally {
    if (!dir.startsWith(base+path.sep)) throw new Error('Unsafe test cleanup');
    rmSync(dir,{recursive:true,force:true});
  }
});

test('[CBM-PI-NODE] generated extension can initialize and call the Node client from Node and native Pi hosts', { timeout: 90000 }, async t => {
  const base = path.resolve('.tmp');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(path.join(base, 'cbm-pi-host-'));
  try {
    const sessionUrl = new URL('./codebase-memory-session.mjs', import.meta.url).href;
    const extension = renderPiExtension(sessionUrl, TASK_TOOLS, process.execPath);
    const extensionUrl = 'data:text/javascript;base64,' + Buffer.from(extension).toString('base64');
    for (const native of [false, true]) {
      await t.test(native ? 'native Pi host (pi.exe)' : 'Node host', () => {
        const host = native ? path.join(dir, 'pi.exe') : process.execPath;
        const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
          import assert from 'node:assert/strict';
          import register from ${JSON.stringify(extensionUrl)};
          Object.defineProperty(process, 'execPath', { value: ${JSON.stringify(host)} });
          const handlers = new Map();
          const tools = new Map();
          register({
            on: (name, handler) => handlers.set(name, handler),
            registerTool: tool => tools.set(tool.name, tool),
          });
          const ctx = { cwd: process.cwd() };
          try {
            await handlers.get('session_start')({}, ctx);
            const result = await tools.get('prepare_codebase_task').execute('test', {}, undefined, undefined, ctx);
            assert.deepEqual(result.details, { status: 'unselected', repositories: [] });
          } finally {
            handlers.get('session_shutdown')();
          }
        `], { cwd: dir, env: { ...process.env, GIT_CEILING_DIRECTORIES: base }, encoding: 'utf8', timeout: 40000 });
        assert.ifError(result.error);
        assert.equal(result.status, 0, result.stderr);
      });
    }
  } finally {
    assert.ok(dir.startsWith(base + path.sep));
    rmSync(dir, { recursive: true, force: true });
  }
});
